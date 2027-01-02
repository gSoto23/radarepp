import { z } from 'zod';

/** What the platform needs to work. `off` is something nobody turned on yet. */
export const systemSchema = z.object({
  /** Empty on a computer that did not publish it. */
  version: z.string(),
  startedAt: z.iso.datetime(),
  checks: z.array(
    z.object({
      name: z.enum(['database', 'files', 'mail', 'disk', 'copy']),
      state: z.enum(['working', 'warning', 'failing', 'off']),
      /** How full the disk is. */
      percent: z.int().nullable(),
      /** When the last good copy left. */
      at: z.iso.datetime().nullable(),
    }),
  ),
});
export type System = z.infer<typeof systemSchema>;
export type SystemCheck = System['checks'][number];

/** The same failure many times is one line. Without anything about the people. */
export const systemErrorsSchema = z.object({
  errors: z.array(
    z.object({
      id: z.uuid(),
      /** The part of the server that told it. */
      source: z.string(),
      title: z.string(),
      detail: z.string(),
      times: z.int(),
      version: z.string(),
      firstAt: z.iso.datetime(),
      lastAt: z.iso.datetime(),
    }),
  ),
});
export type SystemErrors = z.infer<typeof systemErrorsSchema>;
export type SystemError = SystemErrors['errors'][number];
