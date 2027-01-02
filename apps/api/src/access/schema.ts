import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  integer,
  pgSchema,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, time } from '../db/columns.js';

const updatedAt = () => time('updated_at').notNull().defaultNow();

/** Client companies. Every other table in `public` points here through `company_id`. */
export const companies = pgTable('companies', {
  id: id(),
  name: text().notNull(),
  /** The first part of its address. The default is only for who inserts without choosing one. */
  slug: text()
    .notNull()
    .unique()
    .default(sql`'cuenta-' || left(gen_random_uuid()::text, 8)`),
  /** Replaced by the agreements of billing. It stays so the previous version still runs. */
  plan: text().notNull().default(''),
  /** Turned off, its managers cannot enter. Nothing is deleted, and the gate keeps working. */
  active: boolean().notNull().default(true),
  createdAt: createdAt(),
}).enableRLS();

/** Filled by the database with the company of the current transaction. */
export const companyId = () =>
  uuid('company_id')
    .notNull()
    .default(sql`current_company_id()`)
    .references(() => companies.id, { onDelete: 'cascade' });

/**
 * The tables Better Auth needs. They live in their own schema because signing in happens before
 * the company is known: only the `radarepp_auth` role reads them, and `radarepp_app` has no access.
 */
export const authSchema = pgSchema('auth');

export const user = authSchema.table('user', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text(),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = authSchema.table('session', {
  id: id(),
  userId: userId(),
  token: text().notNull().unique(),
  secondStep: boolean('second_step').notNull().default(false),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  expiresAt: time('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const account = authSchema.table('account', {
  id: id(),
  userId: userId(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  password: text(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: time('access_token_expires_at'),
  refreshTokenExpiresAt: time('refresh_token_expires_at'),
  scope: text(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const verification = authSchema.table('verification', {
  id: id(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: time('expires_at').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const twoFactor = authSchema.table('two_factor', {
  id: id(),
  userId: userId().unique(),
  secret: text().notNull(),
  backupCodes: text('backup_codes').notNull(),
  verified: boolean().notNull().default(true),
  failedVerificationCount: integer('failed_verification_count').notNull().default(0),
  lockedUntil: time('locked_until'),
});

export const rateLimit = authSchema.table('rate_limit', {
  id: id(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

/** Who runs the platform. Only the owner of the database adds them: no route can. */
export const administrators = authSchema.table('administrators', { userId: userId().primaryKey() });

/** Who helps to run it, without entering any account. An administrator invites them. */
export const team = authSchema.table(
  'team',
  {
    userId: userId().primaryKey(),
    role: text({ enum: ['support', 'billing'] }).notNull(),
  },
  // So no mistake turns someone of the team into an administrator.
  (t) => [check('team_role_is_known', sql`${t.role} in ('support', 'billing')`)],
);

/** Which company each manager works for. One company per person until a client needs more. */
export const managers = pgTable('managers', {
  userId: userId().primaryKey(),
  companyId: uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' }),
  /** What it may do. Those from before there were two kinds do everything. */
  role: text({ enum: ['safety', 'warehouse'] })
    .notNull()
    .default('safety'),
  /** The last time they signed in. The platform follows with it which accounts are used. */
  lastEntryAt: time('last_entry_at'),
}).enableRLS();
