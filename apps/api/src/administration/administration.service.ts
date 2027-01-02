import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type {
  CompanyActivity,
  Companies,
  CompanyInput,
  Conflict,
  ManagerInput,
  ManagerList,
  Managers,
  Notes,
  Role,
  SetupStep,
} from '@radarepp/schema';
import { setupSteps } from '@radarepp/schema';
import { and, desc, eq, exists, inArray, max, type SQL, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { AccessService } from '../access/access.service.js';
import { account, companies, managers, user } from '../access/schema.js';
import { describeError, explain } from '../db/errors.js';
import { ENV, type Env } from '../env.js';
import { openPool } from '../db/pool.js';
import { inAccount } from '../system/error-log.js';
import { dayOf } from '../today.js';
import { notes } from './schema.js';

/** What the database answers about each account. */
interface ActivityRow extends Record<string, unknown> {
  company_id: string;
  scans: number;
  last_scan_at: string | null;
  done: SetupStep[];
}

/** Client companies and who enters. Its role, `radarepp_admin`, cannot read what a company keeps. */
@Injectable()
export class AdministrationService implements OnApplicationShutdown {
  private readonly logger = new Logger(AdministrationService.name);
  private readonly pool: pg.Pool;
  private readonly db: NodePgDatabase;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(AccessService) private readonly access: AccessService,
  ) {
    this.pool = openPool(env.ADMIN_DATABASE_URL, 2);
    this.db = drizzle(this.pool);
  }

  async list(): Promise<Companies> {
    const found = await this.db.select().from(companies).orderBy(companies.name);
    const people = await this.managers();
    return {
      companies: found.map(({ createdAt, id, name, slug, active }) => ({
        id,
        name,
        slug,
        active,
        createdOn: dayOf(createdAt),
        managers: people.filter((person) => person.companyId === id).map(shown),
      })),
    };
  }

  /** The database counts: this role cannot read what a company keeps. */
  async activity(): Promise<CompanyActivity> {
    const { rows } = await this.db.execute<ActivityRow>(
      sql`select * from administration.account_activity()`,
    );
    const entries = await this.db
      .select({ companyId: managers.companyId, last: max(managers.lastEntryAt) })
      .from(managers)
      .groupBy(managers.companyId);
    const last = new Map(entries.map((one) => [one.companyId, one.last]));
    return {
      accounts: rows.map((row) => ({
        companyId: row.company_id,
        lastEntryAt: last.get(row.company_id)?.toISOString() ?? null,
        lastScanAt: row.last_scan_at && new Date(row.last_scan_at).toISOString(),
        scans: row.scans,
        pending: setupSteps.filter((step) => !row.done.includes(step)),
      })),
    };
  }

  async notes(companyId: string): Promise<Notes> {
    const found = await this.db
      .select()
      .from(notes)
      .where(eq(notes.companyId, companyId))
      .orderBy(desc(notes.createdAt));
    return {
      notes: found.map(({ id, text, writtenBy, createdAt }) => ({
        id,
        text,
        writtenBy,
        createdAt: createdAt.toISOString(),
      })),
    };
  }

  async addNote(companyId: string, text: string, writtenBy: string): Promise<void> {
    const [company] = await this.db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.id, companyId));
    if (!company) throw new NotFoundException();
    await this.db.insert(notes).values({ companyId, text, writtenBy });
  }

  async removeNote(id: string): Promise<void> {
    const removed = await this.db.delete(notes).where(eq(notes.id, id)).returning({ id: notes.id });
    if (removed.length === 0) throw new NotFoundException();
  }

  /** For the managers of one company. Every query keeps to it. */
  async ofCompany(companyId: string): Promise<Managers> {
    const found = await this.managers(eq(managers.companyId, companyId));
    return { managers: found.map(shown) };
  }

  private managers(where?: SQL) {
    return this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: managers.role,
        companyId: managers.companyId,
        entered: exists(
          this.db.select({ id: account.userId }).from(account).where(eq(account.userId, user.id)),
        ).mapWith(Boolean),
      })
      .from(managers)
      .innerJoin(user, eq(user.id, managers.userId))
      .where(where)
      .orderBy(user.name);
  }

  async save(input: CompanyInput, id?: string): Promise<string> {
    const [saved] = await (
      id
        ? this.db.update(companies).set(input).where(eq(companies.id, id)).returning()
        : this.db.insert(companies).values(input).returning()
    ).catch(explain('ADDRESS_TAKEN'));
    if (!saved) throw new NotFoundException();
    return saved.id;
  }

  /** The person chooses the password with the link of the invitation. */
  async addManager(companyId: string, { name, email, role }: ManagerInput): Promise<void> {
    const id = await this.db
      .transaction(async (tx) => {
        const [saved] = await tx
          .insert(user)
          .values({ name, email, emailVerified: true })
          .returning({ id: user.id });
        if (!saved) throw new Error('The manager was not saved');
        await tx.insert(managers).values({ userId: saved.id, companyId, role });
        return saved.id;
      })
      .catch(explain('EMAIL_TAKEN'));
    await this.invite(id);
  }

  async setRole(userId: string, role: Role, companyId?: string): Promise<void> {
    const changed = await this.db
      .update(managers)
      .set({ role })
      .where(one(userId, companyId))
      .returning({ id: managers.userId });
    if (changed.length === 0) throw new NotFoundException();
  }

  /** Also again, for someone who lost the first one. */
  async invite(userId: string, companyId?: string): Promise<void> {
    const [found] = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        company: { name: companies.name, slug: companies.slug },
      })
      .from(managers)
      .innerJoin(user, eq(user.id, managers.userId))
      .innerJoin(companies, eq(companies.id, managers.companyId))
      .where(one(userId, companyId));
    if (!found) throw new NotFoundException();
    await this.access.invite(found, found.company).catch((error: unknown) => {
      if (error instanceof ConflictException) throw error;
      inAccount(found.company.slug, () => {
        this.logger.error('The invitation was not sent', describeError(error));
      });
      throw new ConflictException({ code: 'MAIL_NOT_SENT' } satisfies Conflict);
    });
  }

  /** Goes out at once. What that person signed or approved keeps the name. */
  async removeManager(userId: string, companyId?: string): Promise<void> {
    const removed = await this.db
      .delete(user)
      .where(
        inArray(
          user.id,
          this.db.select({ id: managers.userId }).from(managers).where(one(userId, companyId)),
        ),
      )
      .returning({ id: user.id });
    if (removed.length === 0) throw new NotFoundException();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

/** That manager, and only if it is of that company when there is one. */
const one = (userId: string, companyId?: string) =>
  and(eq(managers.userId, userId), companyId ? eq(managers.companyId, companyId) : undefined);

const shown = ({ id, name, email, role, entered }: ManagerList[number]) => ({
  id,
  name,
  email,
  role,
  entered,
});
