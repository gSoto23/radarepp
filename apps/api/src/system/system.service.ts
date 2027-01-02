import { Inject, Injectable, NotFoundException, type OnApplicationShutdown } from '@nestjs/common';
import type { AccountErrors, System, SystemCheck, SystemErrors } from '@radarepp/schema';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { statfs } from 'node:fs/promises';
import type pg from 'pg';
import { companies } from '../access/schema.js';
import { Database, type Transaction } from '../db/database.js';
import { openPool } from '../db/pool.js';
import { ENV, type Env } from '../env.js';
import { FilesService } from '../files/files.service.js';
import { MailService } from '../mail.service.js';
import { ErrorLog, type Failure } from './error-log.js';
import { accountErrors, errors, lastCopy } from './schema.js';

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;
const SAVE_EVERY = 10 * SECOND;
/** Someone is looking at the screen. */
const PATIENCE = 5 * SECOND;
/** It leaves every night, and may take a while. */
const COPY_EVERY = 26 * HOUR;
const KEPT_DAYS = 90;
const MOST = 100;
/** The first one also sends an email, from `infra/server/watch.sh`. */
const ALMOST_FULL = 85;
const FULL = 95;

/** For who runs the platform: what failed, and whether everything it needs answers. */
@Injectable()
export class SystemService implements OnApplicationShutdown {
  private readonly pool: pg.Pool;
  private readonly db: NodePgDatabase;
  private readonly startedAt = new Date();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(ErrorLog) private readonly log: ErrorLog,
    @Inject(Database) private readonly database: Database,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(MailService) private readonly mail: MailService,
  ) {
    this.pool = openPool(env.ADMIN_DATABASE_URL, 1);
    this.db = drizzle(this.pool);
  }

  async status(): Promise<System> {
    const checks = await Promise.all([
      answers('database', () => this.database.ping()),
      answers('files', () => this.files.ping()),
      answers('mail', () => this.mail.ping()),
      disk(),
      this.copy(),
    ]);
    return { version: this.env.VERSION, startedAt: this.startedAt.toISOString(), checks };
  }

  /** What nobody has solved, the most recent first. */
  async errors(): Promise<SystemErrors> {
    await this.save();
    const rows = await this.db
      .select()
      .from(errors)
      .where(isNull(errors.resolvedAt))
      .orderBy(desc(errors.lastAt))
      .limit(MOST);
    return {
      errors: rows.map(({ id, source, title, detail, times, version, firstAt, lastAt }) => ({
        ...{ id, source, title, detail, times, version },
        firstAt: firstAt.toISOString(),
        lastAt: lastAt.toISOString(),
      })),
    };
  }

  /** Everything that failed to one account, also what was solved. */
  async accountErrors(companyId: string): Promise<AccountErrors> {
    await this.save();
    const rows = await this.db
      .select({
        ...{ id: errors.id, source: errors.source, title: errors.title, detail: errors.detail },
        ...{ version: errors.version, times: accountErrors.times },
        ...{ firstAt: accountErrors.firstAt, lastAt: accountErrors.lastAt },
        // It may have come back after it was solved, but to another account.
        resolved: sql<boolean>`${errors.resolvedAt} is not null or ${accountErrors.lastAt} < ${errors.firstAt}`,
      })
      .from(accountErrors)
      .innerJoin(errors, eq(errors.id, accountErrors.errorId))
      .where(eq(accountErrors.companyId, companyId))
      .orderBy(desc(accountErrors.lastAt))
      .limit(MOST);
    return {
      errors: rows.map(({ firstAt, lastAt, ...row }) => ({
        ...row,
        firstAt: firstAt.toISOString(),
        lastAt: lastAt.toISOString(),
      })),
    };
  }

  /** If it happens again, it comes back. */
  async resolve(id: string): Promise<void> {
    const { rowCount } = await this.db
      .update(errors)
      .set({ resolvedAt: new Date() })
      .where(and(eq(errors.id, id), isNull(errors.resolvedAt)));
    if (!rowCount) throw new NotFoundException();
  }

  /** Saved in groups: a failure that repeats a thousand times does not write a thousand times. */
  async save(): Promise<void> {
    const failures = this.log.take();
    if (failures.size === 0) return;
    try {
      await this.db.transaction((tx) => this.write(tx, failures));
    } catch {
      // Telling it here would be another failure to save. The records of the server have them all.
      this.log.giveBack(failures);
    }
  }

  private async write(tx: Transaction, failures: Map<string, Failure>): Promise<void> {
    const saved = await tx
      .insert(errors)
      .values(
        [...failures].map(([fingerprint, { source, title, detail, times, firstAt, lastAt }]) => ({
          ...{ fingerprint, source, title, detail, times, firstAt, lastAt },
          version: this.env.VERSION,
        })),
      )
      .onConflictDoUpdate({
        target: errors.fingerprint,
        set: {
          // After it was solved, it counts from the start.
          times: sql`excluded.times + case when ${errors.resolvedAt} is null then ${errors.times} else 0 end`,
          firstAt: sql`case when ${errors.resolvedAt} is null then ${errors.firstAt} else excluded.first_at end`,
          lastAt: sql`excluded.last_at`,
          detail: sql`excluded.detail`,
          version: sql`excluded.version`,
          resolvedAt: null,
        },
      })
      .returning({ id: errors.id, fingerprint: errors.fingerprint });

    const slugs = new Set([...failures.values()].flatMap(({ accounts }) => [...accounts.keys()]));
    // An address that does not exist finds nobody.
    const known = slugs.size
      ? await tx
          .select({ id: companies.id, slug: companies.slug })
          .from(companies)
          .where(inArray(companies.slug, [...slugs]))
      : [];
    const theirs = saved.flatMap(({ id: errorId, fingerprint }) =>
      known.flatMap(({ id: companyId, slug }) => {
        const times = failures.get(fingerprint)?.accounts.get(slug);
        return times ? [{ companyId, errorId, ...times }] : [];
      }),
    );
    if (theirs.length > 0) {
      await tx
        .insert(accountErrors)
        .values(theirs)
        .onConflictDoUpdate({
          target: [accountErrors.companyId, accountErrors.errorId],
          set: {
            times: sql`${accountErrors.times} + excluded.times`,
            lastAt: sql`excluded.last_at`,
          },
        });
    }

    const old = sql`now() - ${KEPT_DAYS} * interval '1 day'`;
    await tx.delete(errors).where(lt(errors.lastAt, old));
    await tx.delete(accountErrors).where(lt(accountErrors.lastAt, old));
  }

  start(): void {
    this.timer = setInterval(() => void this.save(), SAVE_EVERY);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.save();
    await this.pool.end();
  }

  private async copy(): Promise<SystemCheck> {
    const [last] = await this.db.select().from(lastCopy);
    const state =
      !last || last.outcome === 'off'
        ? 'off'
        : last.outcome === 'done' && Date.now() - last.toldAt.getTime() < COPY_EVERY
          ? 'working'
          : 'failing';
    return { name: 'copy', state, percent: null, at: last?.doneAt?.toISOString() ?? null };
  }
}

async function answers(
  name: SystemCheck['name'],
  ask: () => Promise<unknown>,
): Promise<SystemCheck> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('It did not answer'));
    }, PATIENCE);
  });
  const state = await Promise.race([ask(), late]).then(
    () => 'working' as const,
    () => 'failing' as const,
  );
  clearTimeout(timer);
  return { name, state, percent: null, at: null };
}

/** A container shares the disk of its server. Counted like `df` does. */
async function disk(): Promise<SystemCheck> {
  const { blocks, bfree, bavail } = await statfs('/');
  const used = blocks - bfree;
  const percent = Math.ceil((100 * used) / (used + bavail));
  const state = percent >= FULL ? 'failing' : percent > ALMOST_FULL ? 'warning' : 'working';
  return { name: 'disk', state, percent, at: null };
}
