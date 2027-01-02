import { randomBytes, randomInt } from 'node:crypto';
import { inject } from 'vitest';
import type { Env } from '../src/env.js';
import { totp } from './totp.js';

export const APP_URL = 'http://radarepp.test';
// Some tests replace the global one to play the part of Google.
const realFetch = globalThis.fetch;
// Test files share the database that counts attempts, so each one gets its own network.
const network = `10.${randomInt(256)}.${randomInt(256)}`;
let address = 0;

export const testEnv = (): Env => ({
  APP_URL,
  VERSION: 'inventada',
  APP_DATABASE_URL: inject('appUrl'),
  AUTH_DATABASE_URL: inject('authUrl'),
  ADMIN_DATABASE_URL: inject('adminUrl'),
  AUTH_SECRET: randomBytes(24).toString('hex'),
  ...inject('files'),
  FACES_KEY: '',
  FACES_SECRET: '',
  FACES_ENDPOINT: '',
  SPEECH_KEY: '',
  SPEECH_VOICE: '',
  SPEECH_MODEL: 'invented',
  SPEECH_ENDPOINT: 'http://127.0.0.1:1',
  SMTP_URL: inject('smtpUrl'),
  MAIL_FROM: 'RadarEPP <avisos@radarepp.test>',
  GOOGLE_CLIENT_ID: 'google-test',
  GOOGLE_CLIENT_SECRET: 'not-a-secret',
  MICROSOFT_CLIENT_ID: 'microsoft-test',
  MICROSOFT_CLIENT_SECRET: 'not-a-secret',
});

/** A browser: keeps its cookies and has its own network address, and stays at one web address. */
export class Browser {
  /** Sent with everything, like the link of a contractor. */
  headers: Record<string, string> = {};
  private readonly cookies = new Map<string, string>();

  constructor(
    private readonly origin: string,
    private readonly password: string,
    /** Of a company. Without it, the browser is at the address of the platform. */
    public slug = '',
    private readonly ip = `${network}.${++address}`,
  ) {}

  async send(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<Response> {
    const photo = Buffer.isBuffer(body);
    const response = await realFetch(this.origin + (this.slug && `/${this.slug}`) + path, {
      method,
      redirect: 'manual',
      headers: {
        ...this.headers,
        origin: APP_URL,
        'x-forwarded-for': this.ip,
        cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...(body ? { 'content-type': photo ? 'image/jpeg' : 'application/json' } : {}),
      },
      ...(body ? { body: photo ? new Uint8Array(body) : JSON.stringify(body) } : {}),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value && !/max-age=0/i.test(cookie)) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  signIn(email: string, withPassword = this.password): Promise<Response> {
    return this.send('/api/auth/sign-in/email', { email, password: withPassword });
  }

  async enroll(): Promise<{ totpURI: string; backupCodes: string[] }> {
    const response = await this.send('/api/auth/two-factor/enable', { password: this.password });
    const setup = (await response.json()) as { totpURI: string; backupCodes: string[] };
    await this.send('/api/auth/two-factor/verify-totp', { code: totp(setup.totpURI) });
    return setup;
  }

  async me(): Promise<{ status: number; body: unknown }> {
    const response = await this.send('/api/me');
    return { status: response.status, body: await response.json() };
  }
}
