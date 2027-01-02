import { z } from 'zod';
import { roleSchema, teamRoleSchema } from './access.js';
import { daySchema } from './equipment.js';

/** Words that the platform uses in its own addresses, or that would pass for it. */
const reserved = [
  'admin',
  'ajustes',
  'api',
  'app',
  'assets',
  'ayuda',
  'clave',
  'cobros',
  'configuracion',
  'contratistas',
  'correo',
  'cuentas',
  'empresa',
  'entregar',
  'estacion',
  'estaciones',
  'fotos',
  'hoy',
  'induccion',
  'inicio',
  'inducciones',
  'ingresos',
  'mail',
  'panel',
  'pedidos',
  'perfil',
  'personal',
  'plataforma',
  'porteria',
  'privacidad',
  'radarepp',
  'reportes',
  'soporte',
  'stage',
  'terminos',
  'www',
];

/** What identifies an account in its address: `planta-ejemplo` in radarepp.com/planta-ejemplo. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/)
  .refine((slug) => !reserved.includes(slug));

export const companyInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
  active: z.boolean(),
});
export type CompanyInput = z.infer<typeof companyInputSchema>;

export const managerInputSchema = z.object({
  name: z.string().trim().min(3).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  role: roleSchema,
});
export type ManagerInput = z.infer<typeof managerInputSchema>;

export const managerRoleSchema = managerInputSchema.pick({ role: true });

export const teamInputSchema = managerInputSchema.extend({ role: teamRoleSchema });
export type TeamInput = z.infer<typeof teamInputSchema>;
export const teamRoleInputSchema = teamInputSchema.pick({ role: true });

const managerListSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    role: roleSchema,
    /** Already has a password, or an outside account. */
    entered: z.boolean(),
  }),
);
export type ManagerList = z.infer<typeof managerListSchema>;

/** Who enters one company, for the managers of that company. */
export const managersSchema = z.object({ managers: managerListSchema });
export type Managers = z.infer<typeof managersSchema>;

/** What the administrator of the platform sees: companies and who enters, and nothing inside. */
export const companiesSchema = z.object({
  companies: z.array(
    companyInputSchema.extend({
      id: z.uuid(),
      createdOn: daySchema,
      managers: managerListSchema,
    }),
  ),
});
export type Companies = z.infer<typeof companiesSchema>;
export type Company = Companies['companies'][number];

/** What an account does before it works on its own. */
export const setupSteps = [
  'entered',
  'equipment',
  'people',
  'induction',
  'delivery',
  'device',
] as const;
export type SetupStep = (typeof setupSteps)[number];

/** How much each account is used. It counts, and says nothing about the people. */
export const companyActivitySchema = z.object({
  accounts: z.array(
    z.object({
      companyId: z.uuid(),
      /** The last time one of its managers signed in. Null for who entered before it was noted. */
      lastEntryAt: z.iso.datetime().nullable(),
      lastScanAt: z.iso.datetime().nullable(),
      /** Of the last seven days. */
      scans: z.int().min(0),
      pending: z.array(z.enum(setupSteps)),
    }),
  ),
});
export type CompanyActivity = z.infer<typeof companyActivitySchema>;
export type AccountActivity = CompanyActivity['accounts'][number];

export const noteInputSchema = z.object({ text: z.string().trim().min(1).max(1000) });
export type NoteInput = z.infer<typeof noteInputSchema>;

/** What the team of the platform writes about an account. The account never sees them. */
export const notesSchema = z.object({
  notes: z.array(
    z.object({
      id: z.uuid(),
      text: z.string(),
      writtenBy: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
export type Notes = z.infer<typeof notesSchema>;

/** Who runs the platform. The administrators are named only from the server. */
export const teamSchema = z.object({
  administrators: z.array(z.object({ name: z.string(), email: z.string() })),
  members: z.array(managerListSchema.element.extend({ role: teamRoleSchema })),
});
export type Team = z.infer<typeof teamSchema>;
