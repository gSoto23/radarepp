import { z } from 'zod';
import { noteCopy } from '../system/last-copy.js';

// Command line entry: `node dist/operations/note-copy.js <done|failed|off>`. The portal shows it.
const { ADMIN_DATABASE_URL } = z.object({ ADMIN_DATABASE_URL: z.url() }).parse(process.env);
await noteCopy(ADMIN_DATABASE_URL, z.enum(['done', 'failed', 'off']).parse(process.argv[2]));
