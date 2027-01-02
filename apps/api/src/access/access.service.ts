import type { Conflict } from '@radarepp/schema';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  type OnApplicationShutdown,
  UnauthorizedException,
} from '@nestjs/common';
import {
  type AccessDenied,
  type Me,
  type PlatformAccess,
  type Providers,
  type Role,
} from '@radarepp/schema';
import { fromNodeHeaders } from 'better-auth/node';
import { and, eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type pg from 'pg';
import { Database, type Transaction } from '../db/database.js';
import { ENV, type Env } from '../env.js';
import { openPool } from '../db/pool.js';
import { readToken } from '../link-token.js';
import { MailService } from '../mail.service.js';
import { accountOf, addressOf, platformAccessOf, slugAt } from './accounts.js';
import { type Auth, createAuth, forgetLinks, passwordAddress } from './auth.js';
import { administrators, companies, managers, user } from './schema.js';

/** Someone may not open the invitation the same day. */
const INVITATION_DAYS = 7;
/** Of one company in a day, so nobody uses the invitations to fill the mail of others. */
const MAX_INVITATIONS = 50;

/** Who runs the platform, or helps to. */
export interface PlatformUser {
  name: string;
  access: PlatformAccess;
}

export interface Manager {
  id: string;
  name: string;
  email: string;
  companyId: string;
  role: Role;
  secondStep: boolean;
  /** Runs the platform, and is looking inside this company. */
  administrator: boolean;
}

/** Who is asking, and for which company. Uses the `radarepp_auth` role, which sees no company data. */
@Injectable()
export class AccessService implements OnApplicationShutdown {
  readonly auth: Auth;
  readonly providers: Providers;
  private readonly pool: pg.Pool;
  private readonly db: NodePgDatabase;
  /** In memory: there is one server. */
  private readonly invitations = new Map<string, { count: number; until: number }>();

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(Database) private readonly database: Database,
    @Inject(MailService) private readonly mail: MailService,
  ) {
    this.pool = openPool(env.AUTH_DATABASE_URL);
    this.db = drizzle(this.pool);
    this.auth = createAuth(env, this.db, mail);
    this.providers = {
      google: env.GOOGLE_CLIENT_ID !== '',
      microsoft: env.MICROSOFT_CLIENT_ID !== '',
    };
  }

  async identify(headers: IncomingHttpHeaders): Promise<Manager> {
    const user = await this.session(headers);
    const { id, name, email } = user;
    const person = { id, name, email, secondStep: Boolean(user.twoFactorEnabled) };
    const access = await platformAccessOf(this.db, id);
    if (access) {
      if (!person.secondStep) throw new ForbiddenException(denied('SECOND_STEP_REQUIRED'));
      // Only an administrator enters the accounts.
      const companyId = access === 'administrator' ? await this.companyAt(headers) : undefined;
      if (!companyId) {
        throw new ForbiddenException({ ...denied('ADMINISTRATOR'), access } satisfies AccessDenied);
      }
      return { ...person, companyId, role: 'safety', administrator: true };
    }
    const account = await accountOf(this.db, id);
    const here = slugAt(headers);
    // The session of one company is worthless at the address of another.
    if (here !== undefined && here !== account?.slug) {
      throw new UnauthorizedException(denied('SIGN_IN_REQUIRED'));
    }
    if (!account?.active) throw new ForbiddenException(denied('COMPANY_REQUIRED'));
    if (here === undefined) {
      throw new ForbiddenException({
        code: 'OTHER_ADDRESS',
        address: addressOf(this.env.APP_URL, account.slug),
      } satisfies AccessDenied);
    }
    const { companyId, role } = account;
    return { ...person, companyId, role, administrator: false };
  }

  /** For them the second step is not optional. */
  async identifyInPlatform(headers: IncomingHttpHeaders): Promise<PlatformUser> {
    const user = await this.session(headers);
    const access = await platformAccessOf(this.db, user.id);
    if (!access) throw new ForbiddenException();
    if (!user.twoFactorEnabled) throw new ForbiddenException(denied('SECOND_STEP_REQUIRED'));
    return { name: user.name, access };
  }

  private async session(headers: IncomingHttpHeaders) {
    const found = await this.auth.api.getSession({ headers: fromNodeHeaders(headers) });
    if (!found) throw new UnauthorizedException(denied('SIGN_IN_REQUIRED'));
    // Each manager may turn on the second step. From then on, a session that skipped it is worthless.
    if (found.user.twoFactorEnabled && !found.session.secondStep) {
      throw new UnauthorizedException(denied('SIGN_IN_REQUIRED'));
    }
    return found.user;
  }

  /**
   * Mails someone new the way to choose a password. The link before this one stops working.
   * Without an account, it is for the team of the platform.
   */
  async invite(
    person: { id: string; name: string; email: string },
    account?: { name: string; slug: string },
  ) {
    this.countInvitation(account?.slug ?? '');
    const address = account ? addressOf(this.env.APP_URL, account.slug) : this.env.APP_URL;
    const token = randomBytes(24).toString('base64url');
    await forgetLinks(this.db, person.id);
    const { internalAdapter } = await this.auth.$context;
    await internalAdapter.createVerificationValue({
      identifier: `reset-password:${token}`,
      value: person.id,
      expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
    });
    await this.mail.send({
      to: person.email,
      subject: account
        ? `${account.name} ya está en RadarEPP`
        : 'Ya sos parte del equipo de RadarEPP',
      text: `Hola, ${person.name}:

Ya podés entrar ${account ? `a ${account.name} en` : 'al portal de'} RadarEPP. Abrí este enlace para elegir tu contraseña. Sirve por ${INVITATION_DAYS} días y una sola vez:

${passwordAddress(address, token)}

Después entrás con este correo en ${address}

Si se te vence, abrí esa misma página y tocá «¿Olvidaste tu contraseña?».

RadarEPP
`,
    });
  }

  private countInvitation(slug: string): void {
    const now = Date.now();
    const before = this.invitations.get(slug);
    const today = before && before.until > now ? before : { count: 0, until: now + 86_400_000 };
    if (today.count >= MAX_INVITATIONS) {
      throw new ConflictException({ code: 'INVITATIONS_FULL' } satisfies Conflict);
    }
    this.invitations.set(slug, { ...today, count: today.count + 1 });
  }

  async describe({
    companyId,
    name,
    email,
    role,
    secondStep,
    administrator,
  }: Manager): Promise<Me> {
    const company = await this.database.withCompany(companyId, (tx) => this.company(tx));
    if (!company) throw new ForbiddenException(denied('COMPANY_REQUIRED'));
    return { name, email, company, role, secondStep, administrator };
  }

  /** The company of the current transaction. */
  async company(tx: Transaction): Promise<Me['company'] | undefined> {
    const [company] = await tx.select({ id: companies.id, name: companies.name }).from(companies);
    return company;
  }

  /** The company of the address. The entrance of the workers asks for it. */
  async companyAt(headers: IncomingHttpHeaders): Promise<string | undefined> {
    const slug = slugAt(headers);
    if (slug === undefined) return undefined;
    const [company] = await this.db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.slug, slug));
    return company?.id;
  }

  /** The secret of the link is checked later, by whoever it belongs to. */
  async opensHere(link: string, headers: IncomingHttpHeaders): Promise<boolean> {
    const read = readToken(link);
    return read !== undefined && read.companyId === (await this.companyAt(headers));
  }

  async addressOf(companyId: string): Promise<string> {
    const [company] = await this.db
      .select({ slug: companies.slug })
      .from(companies)
      .where(eq(companies.id, companyId));
    return company ? addressOf(this.env.APP_URL, company.slug) : this.env.APP_URL;
  }

  /** Where the notices of a company go: to who may do something about them. */
  async managerEmails(companyId: string): Promise<string[]> {
    const found = await this.db
      .select({ email: user.email })
      .from(managers)
      .innerJoin(user, eq(user.id, managers.userId))
      .where(and(eq(managers.companyId, companyId), eq(managers.role, 'safety')));
    return found.map(({ email }) => email);
  }

  /** Who runs the platform. */
  administrators(): Promise<{ name: string; email: string }[]> {
    return this.db
      .select({ name: user.name, email: user.email })
      .from(administrators)
      .innerJoin(user, eq(user.id, administrators.userId))
      .orderBy(user.name);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

const denied = (code: AccessDenied['code']): AccessDenied => ({ code });
