import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { lastCopy } from './schema.js';

/** Writes how the copy of tonight went. The time of the last good one stays. */
export async function noteCopy(
  adminUrl: string,
  outcome: (typeof lastCopy.$inferInsert)['outcome'],
): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    const toldAt = new Date();
    const told = { outcome, toldAt, ...(outcome === 'done' && { doneAt: toldAt }) };
    await drizzle(client)
      .insert(lastCopy)
      .values(told)
      .onConflictDoUpdate({ target: lastCopy.id, set: told });
  } finally {
    await client.end();
  }
}
