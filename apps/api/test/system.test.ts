import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  accountErrorsSchema,
  type SystemCheck,
  systemErrorsSchema,
  systemSchema,
} from '@radarepp/schema';
import { DrizzleQueryError } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, expect, inject, test, vi } from 'vitest';
import { AccessService } from '../src/access/access.service.js';
import { createApp } from '../src/app.js';
import { describeError } from '../src/db/errors.js';
import { createManager } from '../src/db/seed.js';
import { PeopleService } from '../src/people/people.service.js';
import { ErrorLog, inAccount, withoutData } from '../src/system/error-log.js';
import { noteCopy } from '../src/system/last-copy.js';
import { SystemService } from '../src/system/system.service.js';
import { Browser, testEnv } from './browser.js';
import { newPlant } from './plant.js';

const at = '/api/administration/system';
const password = randomBytes(12).toString('hex');
const email = `${randomUUID()}@radarepp.test`;
const owner = new pg.Client({ connectionString: inject('ownerUrl') });
let app: NestExpressApplication;
let platform: Browser;

beforeAll(async () => {
  await owner.connect();
  app = await createApp(testEnv());
  await app.listen(0, '127.0.0.1');
  await createManager(drizzle(owner), { name: 'Persona', email, password, administrator: true });
  platform = new Browser(await app.getUrl(), password);
  await platform.signIn(email);
  await platform.enroll();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
  await owner.end();
});

const status = async () => systemSchema.parse(await (await platform.send(at)).json());
const check = async (name: SystemCheck['name']) =>
  (await status()).checks.find((one) => one.name === name);
const shown = async (source: string) =>
  systemErrorsSchema
    .parse(await (await platform.send(`${at}/errors`)).json())
    .errors.filter((one) => one.source === source);

test('the same failure is one line, and comes back if it happens after it was solved', async () => {
  const source = `Parte ${randomUUID()}`;
  const fail = () => {
    new Logger(source).error('The charges were not reviewed', 'Error: one reason\n    at here');
  };
  fail();
  fail();
  const [first, ...more] = await shown(source);
  expect(more).toEqual([]);
  expect(first).toMatchObject({
    title: 'The charges were not reviewed',
    times: 2,
    version: 'inventada',
  });
  expect(first?.detail).toContain('one reason');

  fail();
  expect((await shown(source))[0]).toMatchObject({ id: first?.id, times: 3 });

  const solve = () => platform.send(`${at}/errors/${first?.id ?? ''}/resolved`, undefined, 'PUT');
  expect((await solve()).status).toBe(204);
  expect(await shown(source)).toEqual([]);
  expect((await solve()).status).toBe(404);

  fail();
  expect((await shown(source))[0]).toMatchObject({ id: first?.id, times: 1 });
});

test('a request that fails says which one it was, and never about whom', async () => {
  const plant = await newPlant(app, owner);
  const person = randomUUID();
  vi.spyOn(app.get(PeopleService), 'detail').mockRejectedValue(
    new DrizzleQueryError('select * from people where id = $1', [person, 'Ana Inventada']),
  );
  expect((await plant.browser.send(`/api/people/${person}`)).status).toBe(500);
  const [failure] = (await shown('Errors')).filter(({ title }) => title.includes('/people/'));
  expect(failure?.title).toBe('GET /api/people/:id');
  expect(failure?.detail).toContain('select * from people');
  expect(JSON.stringify(failure)).not.toMatch(new RegExp(`${person}|Ana Inventada`));
});

const logs = async (companyId: string) =>
  accountErrorsSchema.parse(
    await (await platform.send(`${at}/accounts/${companyId}/errors`)).json(),
  ).errors;

test('each account has its own failures, and knows which ones were solved', async () => {
  const [a, b] = [await newPlant(app, owner), await newPlant(app, owner)];
  const fail = vi.spyOn(app.get(PeopleService), 'save').mockRejectedValue(new Error('One'));
  const add = (plant: typeof a) =>
    plant.browser.send('/api/people', {
      idNumber: '199990001',
      name: 'Ana Inventada',
      positionId: plant.position,
      sizes: {},
      emergency: null,
    });
  // The server reads a body before it works, and has to remember whose it is.
  for (const plant of [a, a, b]) expect((await add(plant)).status).toBe(500);
  expect(fail).toHaveBeenCalledTimes(3);

  const title = 'POST /api/people';
  const [first, ...more] = await logs(a.id);
  expect(more).toEqual([]);
  expect(first).toMatchObject({ source: 'Errors', title, times: 2, resolved: false });
  expect(await logs(b.id)).toMatchObject([{ id: first?.id, times: 1, resolved: false }]);

  await platform.send(`${at}/errors/${first?.id ?? ''}/resolved`, undefined, 'PUT');
  expect(await logs(a.id)).toMatchObject([{ times: 2, resolved: true }]);
  // It comes back, but only to one of them.
  await add(b);
  expect(await logs(b.id)).toMatchObject([{ times: 2, resolved: false }]);
  expect(await logs(a.id)).toMatchObject([{ times: 2, resolved: true }]);

  await owner.query('delete from companies where id = $1', [a.id]);
  expect(await logs(a.id)).toEqual([]);
});

test('what fails after the answer, or while someone enters, is of that account too', async () => {
  const plant = await newPlant(app, owner);
  const { internalAdapter } = await app.get(AccessService).auth.$context;
  vi.spyOn(internalAdapter, 'findUserByEmail').mockRejectedValue(new Error('One'));
  expect((await plant.browser.signIn(plant.email)).status).toBe(500);
  expect(await logs(plant.id)).toMatchObject([{ source: 'Access', times: 1 }]);

  await inAccount(plant.id, async () => {
    await new Promise((done) => setTimeout(done, 5));
    new Logger('Mail').error('Later');
  });
  new Logger('Mail').error('Of the platform');
  const titles = (await logs(plant.id)).map(({ title }) => title);
  expect(titles).toContain('Later');
  expect(titles).not.toContain('Of the platform');
});

test('an address that does not exist is of nobody, and does not stop the rest', async () => {
  const source = `Parte ${randomUUID()}`;
  for (const slug of ['no-existe', 'x'.repeat(5000)]) {
    inAccount(slug, () => {
      new Logger(source).error('One failure');
    });
  }
  expect(await shown(source)).toMatchObject([{ times: 2 }]);
  const { rows } = await owner.query(
    `select 1 from system.account_errors a join system.errors e on e.id = a.error_id
     where e.source = $1`,
    [source],
  );
  expect(rows).toEqual([]);
});

test('a failure while someone enters is told too, without the email', async () => {
  const { internalAdapter } = await app.get(AccessService).auth.$context;
  vi.spyOn(internalAdapter, 'findUserByEmail').mockRejectedValue(
    new DrizzleQueryError('select * from auth.user where email = $1', [email]),
  );
  const [out, records] = [vi.spyOn(process.stdout, 'write'), vi.spyOn(process.stderr, 'write')];
  const guest = new Browser(await app.getUrl(), password);
  const answer = await guest.send('/api/auth/sign-in/email', { email, password });
  expect(answer.status).toBe(500);
  const failures = (await shown('Access')).filter(({ detail }) => detail.includes('auth.user'));
  expect(failures).toMatchObject([{ times: 1 }]);
  const written = JSON.stringify([failures, out.mock.calls, records.mock.calls]);
  expect(written).toContain('select * from auth.user');
  expect(written).not.toContain(email);
});

test('what a library writes loses what looks like data, and keeps what helps', () => {
  const clean = withoutData(
    `No recipient: ana.inventada@planta.test for ${randomUUID()}, 8888 8888, 1-9999-0001. ` +
      `"Ana Inventada" is not valid. insert into "people" ("name") at file.js:120:15 ` +
      '(file:///repo/node_modules/@aws-sdk/core/dist/index.js:1407:27)',
  );
  expect(clean).not.toMatch(/ana\.inventada|8888|9999|Ana Inventada/);
  expect(clean).toContain('insert into "people" ("name") at file.js:120:15');
  expect(clean).toContain('node_modules/@aws-sdk/core/dist/index.js:1407:27');
});

test('what could not be saved waits for the next time', () => {
  const log = new ErrorLog();
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const fail = () => {
    inAccount('planta', () => {
      log.error('One failure', 'Parte');
    });
  };
  fail();
  const taken = log.take();
  fail();
  log.giveBack(taken);
  const [failure, ...more] = log.take().values();
  expect(more).toEqual([]);
  expect(failure).toMatchObject({ title: 'One failure', times: 2 });
  expect(failure?.accounts.get('planta')).toMatchObject({ times: 2 });
});

test('an old failure is erased by itself', async () => {
  const source = `Parte ${randomUUID()}`;
  new Logger(source).error('Once');
  expect(await shown(source)).toHaveLength(1);
  await owner.query(
    `update system.errors set last_at = now() - interval '91 days' where source = $1`,
    [source],
  );
  new Logger('Otra').error(describeError(new Error(randomUUID())));
  expect(await shown(source)).toEqual([]);
});

test('it says whether everything it needs answers', async () => {
  const { version, checks } = await status();
  expect(version).toBe('inventada');
  expect(checks.map(({ name }) => name)).toEqual(['database', 'files', 'mail', 'disk', 'copy']);
  for (const name of ['database', 'files', 'mail'] as const) {
    expect(await check(name)).toMatchObject({ state: 'working' });
  }
  expect((await check('disk'))?.percent).toBeGreaterThan(0);

  // Another server that reaches neither the files nor the mail.
  const alone = await createApp({
    ...testEnv(),
    FILES_ENDPOINT: 'http://127.0.0.1:1',
    SMTP_URL: 'smtp://127.0.0.1:1',
  });
  const found = await alone.get(SystemService).status();
  await alone.close();
  // The last server that started takes the records of this process.
  Logger.overrideLogger(app.get(ErrorLog));
  const states = Object.fromEntries(found.checks.map(({ name, state }) => [name, state]));
  expect(states).toMatchObject({ database: 'working', files: 'failing', mail: 'failing' });
});

test('the copy of every night tells how it went', async () => {
  expect(await check('copy')).toMatchObject({ state: 'off', at: null });
  await noteCopy(inject('adminUrl'), 'off');
  expect(await check('copy')).toMatchObject({ state: 'off', at: null });
  await noteCopy(inject('adminUrl'), 'done');
  const done = await check('copy');
  expect(done).toMatchObject({ state: 'working' });
  await noteCopy(inject('adminUrl'), 'failed');
  // The last good one is still known.
  expect(await check('copy')).toEqual({ ...done, state: 'failing' });
  // One that stops telling is not a good one.
  await owner.query(
    `update system.last_copy set outcome = 'done', told_at = now() - interval '27 hours'`,
  );
  expect(await check('copy')).toMatchObject({ state: 'failing' });
});

test('no account can see it', async () => {
  const plant = await newPlant(app, owner);
  for (const path of [at, `${at}/errors`, `${at}/accounts/${plant.id}/errors`]) {
    expect((await plant.browser.send(path)).status).toBe(403);
    expect((await new Browser(await app.getUrl(), '').send(path)).status).toBe(401);
  }
});
