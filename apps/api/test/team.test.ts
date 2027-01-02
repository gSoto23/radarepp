import type { NestExpressApplication } from '@nestjs/platform-express';
import { type TeamRole, teamSchema } from '@radarepp/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import { createApp } from '../src/app.js';
import { createManager } from '../src/db/seed.js';
import { Browser, testEnv } from './browser.js';
import { readMail } from './mailbox.js';
import { newPlant } from './plant.js';

const at = '/api/administration/team';
const password = randomBytes(12).toString('hex');
const owner = new pg.Client({ connectionString: inject('ownerUrl') });
let app: NestExpressApplication;
let platform: Browser;

beforeAll(async () => {
  await owner.connect();
  app = await createApp(testEnv());
  await app.listen(0, '127.0.0.1');
  const email = `${randomUUID()}@radarepp.test`;
  const who = { name: 'Persona Inventada', email, password, administrator: true } as const;
  await createManager(drizzle(owner), who);
  platform = new Browser(await app.getUrl(), password);
  await platform.signIn(email);
  await platform.enroll();
});

afterAll(async () => {
  await app.close();
  await owner.end();
});

const team = async () => teamSchema.parse(await (await platform.send(at)).json());

/** Invited by the administrator, and with the password already chosen. */
async function invite(role: TeamRole) {
  const email = `${randomUUID()}@radarepp.test`;
  const answer = await platform.send(at, { name: 'Persona del Equipo', email, role });
  expect(answer.status).toBe(204);
  const [mail = ''] = await readMail(inject('mailUrl'), email);
  const token = /\/clave#(\S+)/.exec(mail)?.[1] ?? '';
  const browser = new Browser(await app.getUrl(), password);
  const chosen = { token, newPassword: password };
  expect((await browser.send('/api/auth/reset-password', chosen)).status).toBe(200);
  await browser.signIn(email);
  const id = (await team()).members.find((one) => one.email === email)?.id ?? '';
  return { browser, email, id, mail };
}

const none = randomUUID();
/** Each route of the platform besides those of an administrator, and who else may ask for it. */
const open: Record<string, TeamRole> = {
  'GET /api/administration/companies': 'support',
  'GET /api/administration/activity': 'support',
  'GET /api/administration/companies/:id/notes': 'support',
  'POST /api/administration/companies/:id/notes': 'support',
  'DELETE /api/administration/notes/:id': 'support',
  'POST /api/administration/managers/:id/invitation': 'support',
  'GET /api/administration/devices': 'support',
  'DELETE /api/administration/devices/:companyId/:id': 'support',
  'GET /api/administration/system': 'support',
  'GET /api/administration/system/errors': 'support',
  'GET /api/administration/system/accounts/:id/errors': 'support',
  'PUT /api/administration/system/errors/:id/resolved': 'support',
  'GET /api/administration/billing': 'billing',
  'PUT /api/administration/billing/charges/:id': 'billing',
  'POST /api/administration/billing/charges/:id/payments': 'billing',
  'DELETE /api/administration/billing/payments/:id': 'billing',
};

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** As Express has them, so a new one cannot be forgotten here. */
function routes(): string[] {
  const { router } = app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } };
  return router.stack.flatMap(({ route }) =>
    route?.path.startsWith('/api/administration')
      ? Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`)
      : [],
  );
}

test('each one of the team reaches only what is theirs', async () => {
  const all = routes();
  expect(all.length).toBeGreaterThan(30);
  expect(all).toEqual(expect.arrayContaining(Object.keys(open)));
  for (const role of ['support', 'billing'] as const) {
    const { browser } = await invite(role);
    await browser.enroll();
    for (const route of all) {
      const [method = '', path = ''] = route.split(' ');
      const body = ['POST', 'PUT'].includes(method) ? {} : undefined;
      const { status } = await browser.send(path.replace(/:\w+/g, none), body, method);
      if (open[route] === role) expect([200, 204, 400, 404], route).toContain(status);
      else expect(status, `${role} ${route}`).toBe(403);
    }
  }
});

test('nobody of the team enters an account', async () => {
  const plant = await newPlant(app, owner);
  const { browser, email } = await invite('support');
  await browser.enroll();
  expect(await browser.me()).toEqual({
    status: 403,
    body: { code: 'ADMINISTRATOR', access: 'support' },
  });
  // Neither with the session of the platform nor with a new one.
  browser.slug = plant.id;
  expect((await browser.me()).status).toBe(403);
  for (const path of ['/api/people', '/api/managers', '/api/entries', '/api/accidents']) {
    expect((await browser.send(path)).status).toBe(403);
  }
  const other = new Browser(await app.getUrl(), password, plant.id);
  expect((await other.signIn(email)).status).toBe(401);
});

test('the team needs the second step too', async () => {
  const { browser } = await invite('billing');
  expect(await browser.me()).toEqual({ status: 403, body: { code: 'SECOND_STEP_REQUIRED' } });
  expect((await browser.send('/api/administration/billing')).status).toBe(403);
  await browser.enroll();
  expect((await browser.send('/api/administration/billing')).status).toBe(200);
});

test('an administrator invites, changes and removes, and it counts at once', async () => {
  const { browser, email, id, mail } = await invite('support');
  expect(mail).toContain('al portal de RadarEPP');
  await browser.enroll();
  expect((await team()).members.find((one) => one.id === id)).toEqual({
    id,
    name: 'Persona del Equipo',
    email,
    role: 'support',
    entered: true,
  });
  const again = { name: 'Otra Persona', email, role: 'billing' };
  expect(await (await platform.send(at, again)).json()).toEqual({ code: 'EMAIL_TAKEN' });

  expect((await platform.send(`${at}/${id}`, { role: 'administrator' }, 'PUT')).status).toBe(400);
  expect((await platform.send(`${at}/${id}`, { role: 'billing' }, 'PUT')).status).toBe(204);
  expect((await browser.send('/api/administration/devices')).status).toBe(403);
  expect((await browser.send('/api/administration/billing')).status).toBe(200);

  expect((await platform.send(`${at}/${id}`, undefined, 'DELETE')).status).toBe(204);
  expect((await browser.send('/api/administration/billing')).status).toBe(401);
  expect((await platform.send(`${at}/${id}`, undefined, 'DELETE')).status).toBe(404);
});

test('only someone of the team is changed or removed from there', async () => {
  const plant = await newPlant(app, owner);
  const { rows } = await owner.query<{ id: string }>(
    `select user_id as id from managers where company_id = $1
     union all select user_id from auth.administrators`,
    [plant.id],
  );
  expect(rows.length).toBeGreaterThan(1);
  for (const { id } of rows) {
    expect((await platform.send(`${at}/${id}`, undefined, 'DELETE')).status).toBe(404);
    expect((await platform.send(`${at}/${id}`, { role: 'support' }, 'PUT')).status).toBe(404);
    expect((await platform.send(`${at}/${id}/invitation`, {})).status).toBe(404);
  }
});
