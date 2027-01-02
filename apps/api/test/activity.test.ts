import type { NestExpressApplication } from '@nestjs/platform-express';
import { type AccountActivity, companyActivitySchema, notesSchema } from '@radarepp/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import { createApp } from '../src/app.js';
import { createManager } from '../src/db/seed.js';
import { Browser, testEnv } from './browser.js';
import { newPlant } from './plant.js';

const at = '/api/administration';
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

async function activityOf(companyId: string): Promise<AccountActivity | undefined> {
  const { accounts } = companyActivitySchema.parse(
    await (await platform.send(`${at}/activity`)).json(),
  );
  return accounts.find((one) => one.companyId === companyId);
}

const notesOf = async (companyId: string) =>
  notesSchema.parse(await (await platform.send(`${at}/companies/${companyId}/notes`)).json()).notes;

test('an account without anything has every step ahead', async () => {
  const id = randomUUID();
  await owner.query('insert into companies (id, slug, name) values ($1, $2, $3)', [
    id,
    id,
    'Nueva',
  ]);
  expect(await activityOf(id)).toEqual({
    companyId: id,
    lastEntryAt: null,
    lastScanAt: null,
    scans: 0,
    pending: ['entered', 'equipment', 'people', 'induction', 'delivery', 'device'],
  });
});

test('each step is done once, and the scans of the week are counted', async () => {
  const plant = await newPlant(app, owner);
  // The plant of the tests starts with its manager inside and a position that needs equipment.
  const start = await activityOf(plant.id);
  expect(start?.pending).toEqual(['people', 'induction', 'delivery', 'device']);
  expect(Date.now() - Date.parse(start?.lastEntryAt ?? '')).toBeLessThan(60_000);

  const person = await plant.person('Persona Inventada', 'M');
  await plant.deliver(person, [plant.helmet]);
  const [version, phone] = [randomUUID(), randomUUID()];
  await owner.query(
    `insert into course_versions (company_id, id, audience, number, content, published_by)
     values ($1, $2, 'plant', 1, '{}', 'Persona Inventada')`,
    [plant.id, version],
  );
  await owner.query(
    `insert into gate_phones (company_id, id, name, token_hash, expires_at, connected_at, created_by)
     values ($1, $2::uuid, 'Portería', $2::text, now(), now(), 'Persona Inventada')`,
    [plant.id, phone],
  );
  for (const days of [1, 6, 8]) {
    await owner.query(
      `insert into gate_entries
         (id, company_id, phone_id, person_id, passed, reasons, scanned_at, list_made_at)
       values ($1, $2, $3, $4, true, '[]', now() - $5 * interval '1 day', now())`,
      [randomUUID(), plant.id, phone, person, days],
    );
  }
  const now = await activityOf(plant.id);
  expect(now).toMatchObject({ pending: [], scans: 2 });
  expect(Math.round((Date.now() - Date.parse(now?.lastScanAt ?? '')) / 86_400_000)).toBe(1);

  await owner.query('update gate_phones set disconnected_at = now() where id = $1', [phone]);
  expect((await activityOf(plant.id))?.pending).toEqual(['device']);
});

test('with the second step turned on, only the code counts as entering', async () => {
  const plant = await newPlant(app, owner);
  await plant.browser.enroll();
  const forget = () =>
    owner.query('update managers set last_entry_at = null where company_id = $1', [plant.id]);
  await forget();
  const other = new Browser(await app.getUrl(), plant.browser.password, plant.id);
  await other.signIn(plant.email);
  expect((await activityOf(plant.id))?.lastEntryAt).toBeNull();
});

test('the team writes notes about an account, and the account never sees them', async () => {
  const [plant, neighbour] = [await newPlant(app, owner), await newPlant(app, owner)];
  const path = `${at}/companies/${plant.id}/notes`;
  for (const text of ['Llamar el martes', '  Ya cargaron la lista ']) {
    expect((await platform.send(path, { text })).status).toBe(204);
  }
  const notes = await notesOf(plant.id);
  expect(notes).toMatchObject([
    { text: 'Ya cargaron la lista', writtenBy: 'Persona Inventada' },
    { text: 'Llamar el martes' },
  ]);
  expect(await notesOf(neighbour.id)).toEqual([]);

  for (const text of ['', ' ', 'x'.repeat(1001)]) {
    expect((await platform.send(path, { text })).status).toBe(400);
  }
  const unknown = `${at}/companies/${randomUUID()}/notes`;
  expect((await platform.send(unknown, { text: 'Nadie' })).status).toBe(404);

  const one = `${at}/notes/${notes[0]?.id ?? ''}`;
  const stranger = new Browser(await app.getUrl(), '');
  for (const [who, status] of [
    [plant.browser, 403],
    [stranger, 401],
  ] as const) {
    for (const route of [path, `${at}/activity`]) {
      expect((await who.send(route)).status).toBe(status);
    }
    expect((await who.send(path, { text: 'Hola' })).status).toBe(status);
    expect((await who.send(one, undefined, 'DELETE')).status).toBe(status);
  }
  expect((await platform.send(one, undefined, 'DELETE')).status).toBe(204);
  expect((await platform.send(one, undefined, 'DELETE')).status).toBe(404);
  expect(await notesOf(plant.id)).toMatchObject([{ text: 'Llamar el martes' }]);
});
