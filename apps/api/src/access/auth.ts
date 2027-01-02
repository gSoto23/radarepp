import { betterAuth } from 'better-auth';
import { APIError, BASE_ERROR_CODES } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Logger } from '@nestjs/common';
import { describeError } from '../db/errors.js';
import type { Env } from '../env.js';
import type { Mail, MailService } from '../mail.service.js';
import { accountOf, addressOf, isAdministrator, noteEntry, slugAt } from './accounts.js';
import * as schema from './schema.js';

const HOUR = 60 * 60;

/** Requests that prove a second step: a code, a backup code, or an outside account. */
const secondStepPaths = new Set([
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
  '/callback/:id',
]);

/** What a session that skipped the second step may still ask for: to enter, or to leave. */
const withoutSecondStep =
  /^\/(sign-(in|out)|get-session$|two-factor\/verify-|callback\/|(request-password-)?reset|error$|ok$)/;

/** Every link to choose a password that this person still has. */
export async function forgetLinks(db: NodePgDatabase, userId: string): Promise<void> {
  await db.delete(schema.verification).where(eq(schema.verification.value, userId));
}

export function createAuth(env: Env, db: NodePgDatabase, mail: MailService) {
  return betterAuth({
    appName: 'RadarEPP',
    baseURL: env.APP_URL,
    secret: env.AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    // Names are signed on deliveries and approvals, so nobody changes their own.
    disabledPaths: ['/update-user'],
    advanced: { database: { generateId: 'uuid' } },

    // Accounts are created for people, never by them.
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      resetPasswordTokenExpiresIn: HOUR,
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: ({ user }) => forgetLinks(db, user.id),
      // eslint-disable-next-line @typescript-eslint/require-await -- the type asks for a promise
      sendResetPassword: async ({ user, token }) => {
        // The link goes to the address of that person, wherever it was asked for.
        const send = async () => {
          const account = await accountOf(db, user.id);
          const address = account ? addressOf(env.APP_URL, account.slug) : env.APP_URL;
          await mail.send(resetMail(address, user, token));
        };
        // Nobody waits for it: a slower answer would tell that the account exists.
        send().catch((error: unknown) => {
          new Logger('Mail').error(describeError(error));
        });
      },
    },
    // By itself it writes the whole query that failed, with the data it carried.
    onAPIError: {
      onError: (error) => {
        if (isAPIError(error) && error.statusCode < 500) return;
        new Logger('Access').error('A request to enter failed', describeError(error));
      },
    },
    // The database keeps only the fingerprint of the link.
    verification: { storeIdentifier: 'hashed' },
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          disableSignUp: true,
        },
      }),
      ...(env.MICROSOFT_CLIENT_ID && {
        microsoft: {
          clientId: env.MICROSOFT_CLIENT_ID,
          clientSecret: env.MICROSOFT_CLIENT_SECRET,
          disableSignUp: true,
          disableProfilePhoto: true,
          disableDefaultScope: true,
          scope: ['openid', 'profile', 'email'],
        },
      }),
    },
    account: {
      encryptOAuthTokens: true,
      // Nobody is trusted by name: an outside account joins an existing user only when the
      // provider says the email is verified. Any Microsoft tenant can claim any email.
      accountLinking: { enabled: true, trustedProviders: [] },
    },

    session: {
      expiresIn: 12 * HOUR,
      updateAge: HOUR,
      additionalFields: {
        secondStep: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (withoutSecondStep.test(context.path)) return;
        const found = await getSessionFromCtx(context);
        if (found?.user.twoFactorEnabled && !found.session.secondStep) {
          throw APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.SESSION_EXPIRED);
        }
      }),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => {
            const here = slugAt(context?.headers);
            if (
              here !== undefined &&
              here !== (await accountOf(db, session.userId))?.slug &&
              !(await isAdministrator(db, session.userId))
            ) {
              // The same answer as a wrong password: it does not tell that the person exists.
              throw APIError.from('UNAUTHORIZED', BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
            }
            return { data: { ...session, secondStep: secondStepPaths.has(context?.path ?? '') } };
          },
          after: (session) => noteEntry(db, session),
        },
      },
    },
    plugins: [twoFactor()],

    rateLimit: {
      enabled: true,
      storage: 'database',
      // Per network address, which a whole office shares. Wrong codes also lock the account.
      customRules: {
        '/sign-in/email': { window: 300, max: 10 },
        '/request-password-reset': { window: 300, max: 5 },
        '/two-factor/*': { window: 60, max: 20 },
      },
    },
  });
}

/** The token goes after the `#`, so it stays out of the server's records. */
export const passwordAddress = (url: string, token: string) => `${url}/clave#${token}`;

const resetMail = (url: string, user: { email: string; name: string }, token: string): Mail => ({
  to: user.email,
  subject: 'Poné una contraseña nueva en RadarEPP',
  text: `Hola, ${user.name}:

Abrí este enlace para poner una contraseña nueva. Sirve por una hora y una sola vez:

${passwordAddress(url, token)}

Si no lo pediste, no hagás nada: tu contraseña sigue igual.

RadarEPP
`,
});

export type Auth = ReturnType<typeof createAuth>;
