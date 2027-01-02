import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgSchema, text, unique } from 'drizzle-orm/pg-core';
import { id, time } from '../db/columns.js';

/**
 * How the platform itself is doing. Nothing here is of a company, so it lives in its own schema:
 * only the `radarepp_admin` role reaches it.
 */
export const systemSchema = pgSchema('system');

/** One row for each different failure. */
export const errors = systemSchema.table(
  'errors',
  {
    id: id(),
    /** Two failures with the same one are the same. */
    fingerprint: text().notNull(),
    source: text().notNull(),
    title: text().notNull(),
    detail: text().notNull(),
    times: integer().notNull(),
    /** The one that was running the last time. */
    version: text().notNull(),
    firstAt: time('first_at').notNull(),
    lastAt: time('last_at').notNull(),
    resolvedAt: time('resolved_at'),
  },
  (t) => [unique().on(t.fingerprint)],
);

/** One row: what the script of every night told. */
export const lastCopy = systemSchema.table(
  'last_copy',
  {
    id: boolean().primaryKey().default(true),
    outcome: text({ enum: ['done', 'failed', 'off'] }).notNull(),
    toldAt: time('told_at').notNull(),
    /** The last one that left whole. */
    doneAt: time('done_at'),
  },
  (t) => [check('only_one', sql`${t.id}`)],
);
