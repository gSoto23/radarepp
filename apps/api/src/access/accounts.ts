import type { PlatformAccess } from '@radarepp/schema';
import { and, eq, exists } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { inAccount } from '../system/error-log.js';
import { administrators, companies, managers, team, user } from './schema.js';

/** Only this server writes it. */
const ACCOUNT_HEADER = 'x-account';

/** `/planta-ejemplo/api/me` is `/api/me`, asked from the address of that account. */
export function readAccount(
  request: IncomingMessage & { originalUrl?: string },
  _response: unknown,
  next: () => void,
) {
  const { url = '' } = request;
  const [prefix, slug] = /^\/([^/?#]+)(?=\/api\/)/.exec(url) ?? [];
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- nobody else may choose it
  delete request.headers[ACCOUNT_HEADER];
  if (prefix && slug) {
    request.headers[ACCOUNT_HEADER] = slug.toLowerCase();
    request.url = url.slice(prefix.length);
    request.originalUrl = request.url;
  }
  inAccount(slugAt(request.headers), next);
}

/** The account of the address. Without one, it is the address of the platform. */
export function slugAt(headers: IncomingHttpHeaders | Headers | undefined): string | undefined {
  const slug = headers instanceof Headers ? headers.get(ACCOUNT_HEADER) : headers?.[ACCOUNT_HEADER];
  return typeof slug === 'string' ? slug : undefined;
}

export const addressOf = (appUrl: string, slug: string) => `${appUrl}/${slug}`;

/** Where someone works, and as what. Who runs the platform works for no company. */
export async function accountOf(db: NodePgDatabase, userId: string) {
  const [account] = await db
    .select({
      companyId: companies.id,
      slug: companies.slug,
      active: companies.active,
      role: managers.role,
    })
    .from(managers)
    .innerJoin(companies, eq(companies.id, managers.companyId))
    .where(eq(managers.userId, userId));
  return account;
}

/** Runs the platform, and enters every account. */
export const isAdministrator = async (db: NodePgDatabase, userId: string): Promise<boolean> =>
  (await db.$count(administrators, eq(administrators.userId, userId))) > 0;

/** What someone may do in the platform. Nothing for a manager of an account. */
export async function platformAccessOf(
  db: NodePgDatabase,
  userId: string,
): Promise<PlatformAccess | undefined> {
  if (await isAdministrator(db, userId)) return 'administrator';
  const [member] = await db.select({ role: team.role }).from(team).where(eq(team.userId, userId));
  return member?.role;
}

/** When a manager entered. With the second step turned on, the password alone is not entering. */
export async function noteEntry(
  db: NodePgDatabase,
  { userId, secondStep }: { userId: string; secondStep?: unknown },
): Promise<void> {
  const withoutCode = db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.twoFactorEnabled, false)));
  await db
    .update(managers)
    .set({ lastEntryAt: new Date() })
    .where(and(eq(managers.userId, userId), secondStep === true ? undefined : exists(withoutCode)));
}
