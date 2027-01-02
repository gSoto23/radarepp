import { z } from 'zod';

/** `safety` runs the account. `warehouse` only hands over equipment and orders it. */
export const roleSchema = z.enum(['safety', 'warehouse']);
export type Role = z.infer<typeof roleSchema>;

/**
 * Who helps to run the platform. `support` follows the accounts and the stations, and `billing`
 * writes invoices and payments. None of them sees what an account keeps.
 */
export const teamRoleSchema = z.enum(['support', 'billing']);
export type TeamRole = z.infer<typeof teamRoleSchema>;
export const platformAccessSchema = z.enum(['administrator', ...teamRoleSchema.options]);
export type PlatformAccess = z.infer<typeof platformAccessSchema>;

/** The signed-in manager. */
export const meSchema = z.object({
  name: z.string(),
  email: z.string(),
  company: z.object({ id: z.uuid(), name: z.string() }),
  role: roleSchema,
  /** Whether this person turned it on. */
  secondStep: z.boolean(),
  /** Runs the platform, and is looking inside this account. */
  administrator: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

/** Why the server refused a request, so the app knows which screen comes next. */
export const accessDeniedSchema = z.object({
  code: z.enum([
    'SIGN_IN_REQUIRED',
    'COMPANY_REQUIRED',
    /** Runs the platform, and has to turn on the second step first. */
    'SECOND_STEP_REQUIRED',
    /** Runs the platform, and has its own screens. */
    'ADMINISTRATOR',
    /** Signed in at the address of the platform, and works for a company with its own. */
    'OTHER_ADDRESS',
  ]),
  /** Where to go, with `OTHER_ADDRESS`. */
  address: z.url().optional(),
  /** What it may do there, with `ADMINISTRATOR`. */
  access: platformAccessSchema.optional(),
});
export type AccessDenied = z.infer<typeof accessDeniedSchema>;

/** Outside accounts this installation accepts. */
export const providersSchema = z.object({ google: z.boolean(), microsoft: z.boolean() });
export type Providers = z.infer<typeof providersSchema>;
