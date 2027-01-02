import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  type Agreement,
  bill,
  type Billing,
  type BillingSettings,
  type Charge,
  isCharged,
  money,
  monthName,
  operator,
  type PaymentInput,
  periodName,
  type Users,
} from '@radarepp/schema';
import { and, desc, eq, gte, inArray, isNull, lte, notExists, or, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { AccessService } from '../access/access.service.js';
import { companies } from '../access/schema.js';
import { describeError } from '../db/errors.js';
import { openPool } from '../db/pool.js';
import { ENV, type Env } from '../env.js';
import { type Mail, MailService } from '../mail.service.js';
import { inAccount } from '../system/error-log.js';
import { addDays, today } from '../today.js';
import { agreements, charges, payments, settings } from './schema.js';

const HOUR = 60 * 60_000;

/** Until someone writes the real ones. A month that costs nothing is not charged. */
const START: BillingSettings = {
  prices: {
    currency: 'CRC',
    tiers: [50, 200, 500].map((upTo) => ({ upTo, price: 0 })),
    guard: 0,
    station: 0,
  },
  dueDays: 15,
  noticeDays: 7,
};

/** What each account pays. Of the people of a company it only knows how many they are. */
@Injectable()
export class BillingService implements OnApplicationShutdown {
  private readonly logger = new Logger(BillingService.name);
  private readonly pool: pg.Pool;
  private readonly db: NodePgDatabase;
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(AccessService) private readonly access: AccessService,
    @Inject(MailService) private readonly mail: MailService,
  ) {
    this.pool = openPool(env.ADMIN_DATABASE_URL, 2);
    this.db = drizzle(this.pool);
  }

  async read(): Promise<Billing> {
    const day = today();
    const month = day.slice(0, 7);
    const rules = await this.settings();
    const users = await this.activeUsers(month);
    const accounts = await this.db
      .select({
        id: companies.id,
        name: companies.name,
        active: companies.active,
        agreement: agreements,
      })
      .from(companies)
      .leftJoin(agreements, eq(agreements.companyId, companies.id))
      .orderBy(companies.name);
    return {
      settings: rules,
      accounts: accounts.map(({ agreement, ...account }) => ({
        ...account,
        users: users.get(account.id) ?? NOBODY,
        agreement: agreement && agreed(agreement),
      })),
      charges: await this.charges(day, rules.noticeDays),
    };
  }

  private async settings(): Promise<BillingSettings> {
    const [saved] = await this.db.select().from(settings);
    if (!saved) return START;
    const { prices, dueDays, noticeDays } = saved;
    return { prices, dueDays, noticeDays };
  }

  async saveSettings(input: BillingSettings): Promise<void> {
    await this.db
      .insert(settings)
      .values(input)
      .onConflictDoUpdate({ target: settings.id, set: input });
  }

  /** Counts from the next charge. Those already made keep their prices. */
  async agree(companyId: string, input: Agreement): Promise<void> {
    const [company] = await this.db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.id, companyId));
    if (!company) throw new NotFoundException();
    await this.db
      .insert(agreements)
      .values({ companyId, ...input })
      .onConflictDoUpdate({ target: agreements.companyId, set: input });
  }

  async setInvoice(id: string, invoice: string): Promise<void> {
    const saved = await this.db
      .update(charges)
      .set({ invoice })
      .where(eq(charges.id, id))
      .returning({ id: charges.id });
    if (saved.length === 0) throw new NotFoundException();
  }

  async pay(id: string, input: PaymentInput): Promise<void> {
    await this.withCharge(id, async (tx, charge, paid) => {
      if (input.paidOn > today() || input.amount > charge.total - paid) {
        throw new BadRequestException();
      }
      await tx.insert(payments).values({ ...input, chargeId: id });
    });
  }

  /** For one that was written by mistake. */
  async removePayment(id: string): Promise<void> {
    const removed = await this.db
      .delete(payments)
      .where(eq(payments.id, id))
      .returning({ id: payments.id });
    if (removed.length === 0) throw new NotFoundException();
  }

  /** It stays in the history, and nobody owes it. */
  async cancel(id: string): Promise<void> {
    await this.withCharge(id, async (tx, _, paid) => {
      if (paid > 0) throw new BadRequestException();
      await tx.update(charges).set({ voidedAt: new Date() }).where(eq(charges.id, id));
    });
  }

  /** Locks it, so two payments at once cannot add up to more than what is owed. */
  private async withCharge(
    id: string,
    work: (
      tx: Pick<NodePgDatabase, 'insert' | 'update'>,
      charge: typeof charges.$inferSelect,
      paid: number,
    ) => Promise<void>,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [charge] = await tx
        .select()
        .from(charges)
        .where(and(eq(charges.id, id), isNull(charges.voidedAt)))
        .for('update');
      if (!charge) throw new NotFoundException();
      const made = await tx.select().from(payments).where(eq(payments.chargeId, id));
      await work(tx, charge, added(made));
    });
  }

  private async charges(day: string, noticeDays: number): Promise<Charge[]> {
    const paid = this.db
      .select({ total: sql`coalesce(sum(${payments.amount}), 0)` })
      .from(payments)
      .where(eq(payments.chargeId, charges.id));
    const found = await this.db
      .select()
      .from(charges)
      .where(
        or(
          gte(charges.month, addDays(day, -365).slice(0, 7)),
          and(isNull(charges.voidedAt), sql`${charges.total} > (${paid})`),
        ),
      )
      .orderBy(desc(charges.month), charges.dueOn);
    const made = found.length
      ? await this.db
          .select()
          .from(payments)
          .where(
            inArray(
              payments.chargeId,
              found.map(({ id }) => id),
            ),
          )
          .orderBy(payments.paidOn)
      : [];
    const byCharge = Map.groupBy(made, ({ chargeId }) => chargeId);
    return found.map((charge) => {
      const { id, companyId, month, every, plant, contractors, currency, lines, total, dueOn } =
        charge;
      const mine = byCharge.get(id) ?? [];
      const paid = added(mine);
      const status = charge.voidedAt
        ? 'void'
        : paid >= total
          ? 'paid'
          : dueOn < day
            ? 'overdue'
            : dueOn <= addDays(day, noticeDays)
              ? 'soon'
              : 'open';
      return {
        id,
        companyId,
        month,
        every,
        users: { plant, contractors },
        currency,
        lines,
        total,
        paid,
        dueOn,
        invoice: charge.invoice,
        status,
        payments: mine.map(({ id, amount, paidOn, method }) => ({ id, amount, paidOn, method })),
      };
    });
  }

  /** The database counts them: this role cannot read who they are. */
  private async activeUsers(month: string): Promise<Map<string, Users>> {
    const { rows } = await this.db.execute<{ company_id: string } & Users>(
      sql`select * from billing.active_users(${`${month}-01`})`,
    );
    return new Map(
      rows.map(({ company_id, plant, contractors }) => [company_id, { plant, contractors }]),
    );
  }

  /** Every hour. Running it again repeats nothing. */
  start(): void {
    const work = () => {
      this.run().catch((error: unknown) => {
        this.logger.error('The charges were not reviewed', describeError(error));
      });
    };
    work();
    this.timer = setInterval(work, HOUR);
  }

  async run(day = today()): Promise<void> {
    const rules = await this.settings();
    await this.closeMonth(day, rules);
    await this.remind(day, rules);
  }

  /** Charges the month that ended, and the year that started in it. Once for each account. */
  private async closeMonth(day: string, { dueDays }: BillingSettings): Promise<void> {
    const month = addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7);
    const found = await this.db
      .select({ agreement: agreements })
      .from(agreements)
      .innerJoin(companies, and(eq(companies.id, agreements.companyId), eq(companies.active, true)))
      .where(
        and(
          lte(agreements.startsOn, month),
          notExists(
            this.db
              .select({ id: charges.id })
              .from(charges)
              .where(and(eq(charges.companyId, agreements.companyId), eq(charges.month, month))),
          ),
        ),
      );
    const waiting = found.filter(({ agreement }) => isCharged(agreed(agreement), month));
    if (waiting.length === 0) return;
    const users = await this.activeUsers(month);
    const values = waiting
      .map(({ agreement }) => {
        const counted = users.get(agreement.companyId) ?? NOBODY;
        return {
          companyId: agreement.companyId,
          month,
          every: agreement.every,
          ...counted,
          currency: agreement.prices.currency,
          ...bill(agreed(agreement), counted),
          dueOn: addDays(day, dueDays),
        };
      })
      .filter(({ total }) => total > 0);
    if (values.length === 0) return;
    const made = await this.db
      .insert(charges)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: charges.id });
    if (made.length > 0) await this.tell(await this.owners(), readyMail(month, made.length));
  }

  /** Before it is due and right after, to the account and to who runs the platform. */
  private async remind(day: string, { noticeDays }: BillingSettings): Promise<void> {
    const owed = (await this.charges(day, noticeDays)).filter(
      ({ status }) => status === 'soon' || status === 'overdue',
    );
    if (owed.length === 0) return;
    const owners = await this.owners();
    for (const charge of owed) {
      const late = charge.status === 'overdue';
      const sent = late ? charges.overdueNoticeAt : charges.remindedAt;
      // Marked first: a notice that fails is in the records, and never goes out twice.
      const [mine] = await this.db
        .update(charges)
        .set(late ? { overdueNoticeAt: new Date() } : { remindedAt: new Date() })
        .where(and(eq(charges.id, charge.id), isNull(sent)))
        .returning({ id: charges.id });
      if (!mine) continue;
      const [account] = await this.db
        .select({ name: companies.name, slug: companies.slug, email: agreements.email })
        .from(companies)
        .leftJoin(agreements, eq(agreements.companyId, companies.id))
        .where(eq(companies.id, charge.companyId));
      if (!account) continue;
      const theirs = account.email
        ? [account.email]
        : await this.access.managerEmails(charge.companyId);
      await inAccount(account.slug, () =>
        this.tell([...theirs, ...owners], owedMail(account.name, charge)),
      );
    }
  }

  private async owners(): Promise<string[]> {
    return (await this.access.administrators()).map(({ email }) => email);
  }

  /** One address that fails does not leave the others without the notice. */
  private async tell(people: string[], mail: Omit<Mail, 'to'>): Promise<void> {
    for (const to of new Set(people)) {
      await this.mail.send({ to, ...mail }).catch((error: unknown) => {
        this.logger.error('A notice of a charge was not sent', describeError(error));
      });
    }
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.pool.end();
  }
}

const NOBODY: Users = { plant: 0, contractors: 0 };

const added = (made: { amount: number }[]) => made.reduce((sum, { amount }) => sum + amount, 0);

const agreed = (row: typeof agreements.$inferSelect): Agreement => {
  const { prices, guard, stations, every, startsOn, email } = row;
  return { prices, guard, stations, every, startsOn, email };
};

const written = (day: string) =>
  new Intl.DateTimeFormat('es-CR', { dateStyle: 'long', timeZone: 'UTC' }).format(
    Date.parse(`${day}T00:00:00Z`),
  );

const readyMail = (month: string, count: number): Omit<Mail, 'to'> => ({
  subject: `Cobros de ${monthName(month)} listos`,
  text: `Ya están los cobros de ${monthName(month)}: ${count === 1 ? '1 cuenta' : `${count} cuentas`}.

Entrá a RadarEPP, en Cobros, para revisarlos y anotar el número de cada factura.

RadarEPP
`,
});

const owedMail = (name: string, charge: Charge): Omit<Mail, 'to'> => {
  const { total, paid, currency, dueOn, invoice, status } = charge;
  const late = status === 'overdue';
  return {
    subject: `${late ? 'Venció' : 'Está por vencer'} el pago de RadarEPP de ${name}`,
    text: `${name}:

El pago de RadarEPP, ${periodName(charge)}, ${late ? 'venció' : 'vence'} el ${written(dueOn)}.

Monto pendiente: ${money(total - paid, currency)}${invoice ? `\nFactura: ${invoice}` : ''}

Si ya pagaste o tenés una duda, escribinos a ${operator.email} o por WhatsApp al ${operator.whatsapp}.

RadarEPP
`,
  };
};
