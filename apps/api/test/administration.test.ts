import { companiesSchema } from '@radarepp/schema';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import { createApp } from '../src/app.js';
import { addAdministrator, createManager } from '../src/db/seed.js';
import { Browser, testEnv } from './browser.js';
import { readMail } from './mailbox.js';
import { newPlant } from './plant.js';

const password = randomBytes(12).toString('hex');
const owner = new pg.Client({ connectionString: inject('ownerUrl') });
let app: NestExpressApplication;

beforeAll(async () => {
  await owner.connect();
  app = await createApp(testEnv());
  await app.listen(0, '127.0.0.1');
});

afterAll(async () => {
  await app.close();
  await owner.end();
});

const at = '/api/administration';

/** Who runs the platform, with or without the second step. */
async function newAdministrator({ secondStep = true } = {}) {
  const email = `${randomUUID()}@radarepp.test`;
  await createManager(drizzle(owner), { name: 'Persona', email, password, administrator: true });
  const browser = new Browser(await app.getUrl(), password);
  await browser.signIn(email);
  if (secondStep) await browser.enroll();
  const company = async (id: string) =>
    companiesSchema
      .parse(await (await browser.send(`${at}/companies`)).json())
      .companies.find((one) => one.id === id);
  return { browser, email, company };
}

const invitation = async (email: string) => {
  // The charges of other tests are told to every administrator.
  const mails = (await readMail(inject('mailUrl'), email)).filter((one) => one.includes('/clave#'));
  return { count: mails.length, token: /\/clave#(\S+)/.exec(mails[0] ?? '')?.[1] ?? '' };
};

test('without the second step, nobody runs the platform', async () => {
  const { browser } = await newAdministrator({ secondStep: false });
  expect(await browser.me()).toEqual({ status: 403, body: { code: 'SECOND_STEP_REQUIRED' } });
  expect((await browser.send(`${at}/companies`)).status).toBe(403);
  await browser.enroll();
  expect(await browser.me()).toEqual({
    status: 403,
    body: { code: 'ADMINISTRATOR', access: 'administrator' },
  });
  expect((await browser.send(`${at}/companies`)).status).toBe(200);
});

test('a session with only the password is worthless after turning it on', async () => {
  const { email } = await newAdministrator();
  const other = new Browser(await app.getUrl(), password);
  await other.signIn(email);
  expect((await other.send(`${at}/companies`)).status).toBe(401);
});

test('managers and strangers stay out of the platform, and it stays out of the plants', async () => {
  const plant = await newPlant(app, owner);
  const { browser } = await newAdministrator();
  const stranger = new Browser(await app.getUrl(), password);
  const person = randomUUID();
  for (const [path, body, method] of [
    ['companies', undefined, 'GET'],
    ['companies', { name: 'Otra', slug: 'otra', active: true }, 'POST'],
    [`companies/${plant.id}`, { name: 'Otra', slug: 'otra', active: true }, 'PUT'],
    [
      `companies/${plant.id}/managers`,
      { name: 'Persona', email: 'a@b.test', role: 'safety' },
      'POST',
    ],
    [`managers/${person}/invitation`, {}, 'POST'],
    [`managers/${person}`, { role: 'safety' }, 'PUT'],
    [`managers/${person}`, undefined, 'DELETE'],
  ] as const) {
    expect((await plant.browser.send(`${at}/${path}`, body, method)).status).toBe(403);
    expect((await stranger.send(`${at}/${path}`, body, method)).status).toBe(401);
  }
  for (const path of ['people', 'entries', 'orders?days=0', 'reports/people']) {
    expect((await browser.send(`/api/${path}`)).status).toBe(403);
  }
});

test('a new company gets its manager, who chooses a password with the invitation', async () => {
  const { browser, company } = await newAdministrator();
  const slug = randomUUID();
  const input = { name: 'Planta Nueva', slug, active: true };
  const created = await browser.send(`${at}/companies`, input);
  const { id } = (await created.json()) as { id: string };
  const email = `${randomUUID()}@planta-ejemplo.test`;
  const added = await browser.send(`${at}/companies/${id}/managers`, {
    name: 'Marco Solano',
    email: email.toUpperCase(),
    role: 'warehouse',
  });
  expect(added.status).toBe(204);
  expect(await company(id)).toMatchObject({
    ...input,
    managers: [{ name: 'Marco Solano', email, role: 'warehouse', entered: false }],
  });

  const { token } = await invitation(email);
  const manager = new Browser(await app.getUrl(), password, slug);
  const choose = () => manager.send('/api/auth/reset-password', { newPassword: password, token });
  expect((await choose()).status).toBe(200);
  expect((await choose()).status).toBe(400);
  await manager.signIn(email);
  expect(await manager.me()).toMatchObject({
    status: 200,
    body: { name: 'Marco Solano', company: { name: 'Planta Nueva' }, role: 'warehouse' },
  });
  expect(await company(id)).toMatchObject({ managers: [{ entered: true }] });
});

test('only the last invitation works, and none is left once there is a password', async () => {
  const { browser, company } = await newAdministrator();
  const plant = await newPlant(app, owner);
  const email = `${randomUUID()}@planta-ejemplo.test`;
  const input = { name: 'Rosa Araya', email, role: 'safety' };
  await browser.send(`${at}/companies/${plant.id}/managers`, input);
  const id = (await company(plant.id))?.managers.find((one) => one.email === email)?.id ?? '';
  const first = (await invitation(email)).token;
  expect((await browser.send(`${at}/managers/${id}/invitation`, {})).status).toBe(204);
  const mails = await readMail(inject('mailUrl'), email);
  const tokens = mails.map((mail) => /\/clave#(\S+)/.exec(mail)?.[1] ?? '');
  const second = tokens.find((token) => token !== first) ?? '';
  const choose = async (token: string) =>
    (
      await new Browser(await app.getUrl(), password, plant.id).send('/api/auth/reset-password', {
        newPassword: password,
        token,
      })
    ).status;
  expect([await choose(first), await choose(second)]).toEqual([400, 200]);

  // One that was asked for before choosing it does not survive either.
  await browser.send('/api/auth/request-password-reset', { email });
  await expect.poll(async () => (await invitation(email)).count).toBe(3);
  const { rows } = await owner.query(
    `select 1 from auth.verification v join auth.user u on u.id::text = v.value where u.email = $1`,
    [email],
  );
  expect(rows).toHaveLength(1);
});

test('a company sends only so many invitations in a day', async () => {
  const { browser, company } = await newAdministrator();
  const plant = await newPlant(app, owner);
  const id = (await company(plant.id))?.managers[0]?.id ?? '';
  const invite = async () => {
    const response = await browser.send(`${at}/managers/${id}/invitation`, {});
    return response.status;
  };
  for (let i = 0; i < 50; i++) expect(await invite()).toBe(204);
  expect(await invite()).toBe(409);
});

test('an email enters one company only, and the invitation can be sent again', async () => {
  const plant = await newPlant(app, owner);
  const { browser, email, company } = await newAdministrator();
  for (const taken of [plant.email, email]) {
    const refused = await browser.send(`${at}/companies/${plant.id}/managers`, {
      name: 'Otra Persona',
      email: taken,
      role: 'safety',
    });
    expect([refused.status, await refused.json()]).toEqual([409, { code: 'EMAIL_TAKEN' }]);
  }
  const [person] = (await company(plant.id))?.managers ?? [];
  await browser.send(`${at}/managers/${person?.id ?? ''}/invitation`, {});
  expect((await invitation(plant.email)).count).toBe(1);
  expect((await browser.send(`${at}/managers/${randomUUID()}/invitation`, {})).status).toBe(404);
});

test('a company turned off lets no manager in, and loses nothing', async () => {
  const plant = await newPlant(app, owner);
  await plant.person('Ana Mora', 'M');
  const { browser } = await newAdministrator();
  const turn = (active: boolean) =>
    browser.send(`${at}/companies/${plant.id}`, { name: 'Planta', slug: plant.id, active }, 'PUT');
  await turn(false);
  expect(await plant.browser.me()).toEqual({ status: 403, body: { code: 'COMPANY_REQUIRED' } });
  expect((await plant.browser.send('/api/people')).status).toBe(403);
  await turn(true);
  const { people } = (await (await plant.browser.send('/api/people')).json()) as {
    people: unknown[];
  };
  expect(people).toHaveLength(1);
});

test('a manager who is removed goes out at once, and an administrator cannot be removed', async () => {
  const plant = await newPlant(app, owner);
  const { browser, email, company } = await newAdministrator();
  const [person] = (await company(plant.id))?.managers ?? [];
  const remove = (id = '') => browser.send(`${at}/managers/${id}`, undefined, 'DELETE');
  expect((await remove(person?.id)).status).toBe(204);
  expect((await plant.browser.me()).status).toBe(401);
  expect((await company(plant.id))?.managers).toEqual([]);

  const { rows } = await owner.query<{ id: string }>('select id from auth.user where email = $1', [
    email,
  ]);
  expect((await remove(rows[0]?.id)).status).toBe(404);
});

test('the first administrator is named from the server, and asks for a password', async () => {
  const email = `${randomUUID()}@radarepp.test`;
  await addAdministrator(inject('ownerUrl'), { name: 'Persona', email });
  const browser = new Browser(await app.getUrl(), password);
  expect((await browser.signIn(email)).status).toBe(401);
  await browser.send('/api/auth/request-password-reset', { email });
  await expect.poll(async () => (await invitation(email)).count).toBe(1);
  const { token } = await invitation(email);
  await browser.send('/api/auth/reset-password', { newPassword: password, token });
  await browser.signIn(email);
  expect(await browser.me()).toMatchObject({ body: { code: 'SECOND_STEP_REQUIRED' } });
});
