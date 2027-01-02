import { z } from 'zod';

export const ENV = Symbol('ENV');

const envSchema = z.object({
  APP_URL: z.url(),
  /** The one that was published. On a computer, none. */
  VERSION: z.string().default(''),
  APP_DATABASE_URL: z.url(),
  AUTH_DATABASE_URL: z.url(),
  ADMIN_DATABASE_URL: z.url(),
  AUTH_SECRET: z.string().min(32),
  FILES_BUCKET: z.string().min(1),
  FILES_REGION: z.string().default('us-east-1'),
  FILES_ENDPOINT: z.string().default(''),
  FILES_KEY: z.string().default(''),
  FILES_SECRET: z.string().default(''),
  /** Only to compare faces with Amazon. Without a key, nobody can. */
  FACES_KEY: z.string().default(''),
  FACES_SECRET: z.string().default(''),
  FACES_ENDPOINT: z.string().default(''),
  /** Only to turn the text of a lesson into voice, with ElevenLabs. Without a key, nobody can. */
  SPEECH_KEY: z.string().default(''),
  SPEECH_VOICE: z.string().default(''),
  SPEECH_MODEL: z.string().default('eleven_v4'),
  SPEECH_ENDPOINT: z.string().default('https://api.elevenlabs.io'),
  SMTP_URL: z.url(),
  MAIL_FROM: z.string().min(1),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  MICROSOFT_CLIENT_ID: z.string().default(''),
  MICROSOFT_CLIENT_SECRET: z.string().default(''),
});

export type Env = z.infer<typeof envSchema>;

export function readEnv(source: NodeJS.ProcessEnv): Env {
  return envSchema.parse(source);
}
