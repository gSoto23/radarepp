import { LINK_HEADER, managersSchema, peopleSchema, rosterSchema } from '@radarepp/schema';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';
import { createApp } from '../src/app.js';
import { createManager } from '../src/db/seed.js';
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

const at = async (slug = '') => new Browser(await app.getUrl(), password, slug);

/** Someone else of that plant, already inside. */
async function newManager(companyId: string, role: 'safety' | 'warehouse') {
  const email = `${randomUUID()}@planta-ejemplo.test`;
  await createManager(drizzle(owner), { name: 'Rosa Araya', email, password, companyId, role });
  const browser = await at(companyId);
  await browser.signIn(email);
  return { email, browser };
}

describe('the warehouse', () => {
  /** Every route the server has, from the server itself. */
  function routes() {
    const { router } = app.getHttpAdapter().getInstance() as unknown as {
      router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    };
    return router.stack.flatMap(({ route }) =>
      route ? Object.keys(route.methods).map((method) => [method.toUpperCase(), route.path]) : [],
    ) as [string, string][];
  }

  test('opens only what it needs: a new route is closed until someone opens it', async () => {
    const plant = await newPlant(app, owner);
    const { browser } = await newManager(plant.id, 'warehouse');
    const stranger = await at(plant.id);
    const open: string[] = [];
    for (const [method, path] of routes()) {
      const address = path.replaceAll(/:\w+/g, randomUUID());
      const body = method === 'GET' ? undefined : {};
      // The public ones have their own key, and their own tests.
      const { status } = await stranger.send(address, body, method);
      if (status !== 401 || /-access|-connect|\/profile|lesson-media/.test(path)) continue;
      if ((await browser.send(address, body, method)).status !== 403) {
        open.push(`${method} ${path}`);
      }
    }
    expect(open.sort()).toEqual([
      'GET /api/catalog',
      'GET /api/me',
      'GET /api/orders',
      'GET /api/orders/:id',
      'GET /api/people',
      'GET /api/people/:id',
      'GET /api/people/:id/photo',
      'GET /api/people/:id/photo/small',
      'POST /api/deliveries',
      'POST /api/orders',
      'POST /api/orders/:id/cancel',
      'POST /api/orders/replacements/:id/refuse',
      'POST /api/people/badge',
    ]);
  });

  test('sees what to hand over, and not what is private of each person', async () => {
    const plant = await newPlant(app, owner);
    const response = await plant.browser.send('/api/people', {
      idNumber: '1-9999-0077',
      name: 'Ana Mora',
      positionId: plant.position,
      sizes: {},
      emergency: { name: 'Luis Mora', phone: '88880000' },
    });
    const { id } = (await response.json()) as { id: string };
    await plant.deliver(id, [plant.helmet]);
    const { browser } = await newManager(plant.id, 'warehouse');
    for (const path of ['/api/people', `/api/people/${id}`]) {
      const seen = await (await browser.send(path)).text();
      expect(seen).toContain('Ana Mora');
      expect(seen).not.toContain('Luis Mora');
      expect(await (await plant.browser.send(path)).text()).toContain('Luis Mora');
    }
    const { people } = peopleSchema.parse(await (await browser.send('/api/people')).json());
    // With the code of the badge, anyone could print a copy.
    expect(people[0]).toMatchObject({ badgeCode: '', inductionExpiresOn: null, courses: [] });
    expect(await (await browser.send(`/api/people/${id}`)).json()).toMatchObject({
      deliveries: [],
      exams: [],
    });
  });

  test('cannot find out who has not taken a course by searching', async () => {
    const plant = await newPlant(app, owner);
    await plant.person('Ana Mora', 'M');
    const { browser } = await newManager(plant.id, 'warehouse');
    const ask = async (query: string) => (await browser.send(`/api/people?${query}`)).status;
    for (const state of ['induction', 'course', 'soon', 'photo']) {
      expect(await ask(`view=deliver&state=${state}`)).toBe(403);
    }
    expect(await ask('view=pending')).toBe(403);
    expect(await ask('view=deliver&state=missing')).toBe(200);
    const counts = async (one: Browser) =>
      rosterSchema.parse(await (await one.send('/api/people')).json()).counts.induction;
    expect([await counts(browser), await counts(plant.browser)]).toEqual([0, 1]);
  });
});

test('nobody signs with the name of someone else', async () => {
  const plant = await newPlant(app, owner);
  const { browser } = await newManager(plant.id, 'warehouse');
  await browser.send('/api/auth/update-user', { name: 'Karla Méndez' });
  expect((await browser.me()).body).toMatchObject({ name: 'Rosa Araya' });
});

describe('who enters a company', () => {
  const list = async (browser: Browser) =>
    managersSchema.parse(await (await browser.send('/api/managers')).json()).managers;

  test('its managers of safety decide it, and it counts at once', async () => {
    const plant = await newPlant(app, owner);
    const email = `${randomUUID()}@planta-ejemplo.test`;
    const added = await plant.browser.send('/api/managers', {
      name: 'Rosa Araya',
      email,
      role: 'warehouse',
    });
    expect(added.status).toBe(204);
    const [mail = ''] = await readMail(inject('mailUrl'), email);
    expect(mail).toContain(`http://radarepp.test/${plant.id}/clave#`);
    expect(await list(plant.browser)).toMatchObject([
      { name: 'Karla Méndez', role: 'safety', entered: true },
      { name: 'Rosa Araya', role: 'warehouse', entered: false },
    ]);

    const other = await newManager(plant.id, 'warehouse');
    const id = (await list(plant.browser)).find((one) => one.email === other.email)?.id ?? '';
    expect((await other.browser.send('/api/entries')).status).toBe(403);
    const change = await plant.browser.send(`/api/managers/${id}`, { role: 'safety' }, 'PUT');
    expect(change.status).toBe(204);
    expect((await other.browser.send('/api/managers')).status).toBe(200);
    expect((await plant.browser.send(`/api/managers/${id}`, undefined, 'DELETE')).status).toBe(204);
    expect((await other.browser.me()).status).toBe(401);
  });

  test('nobody changes or removes their own access, so someone always stays', async () => {
    const plant = await newPlant(app, owner);
    const [me] = await list(plant.browser);
    const path = `/api/managers/${me?.id ?? ''}`;
    expect((await plant.browser.send(path, { role: 'warehouse' }, 'PUT')).status).toBe(403);
    expect((await plant.browser.send(path, undefined, 'DELETE')).status).toBe(403);
    expect(await list(plant.browser)).toEqual([me]);
  });

  test('a company never reaches the managers of another one', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    const [theirs] = await list(two.browser);
    const path = `/api/managers/${theirs?.id ?? ''}`;
    expect((await one.browser.send(path, { role: 'warehouse' }, 'PUT')).status).toBe(404);
    expect((await one.browser.send(`${path}/invitation`, {})).status).toBe(404);
    expect((await one.browser.send(path, undefined, 'DELETE')).status).toBe(404);
    expect(await list(two.browser)).toEqual([theirs]);
  });
});

describe('the address of each company', () => {
  test('of another company, the right password looks like a wrong one', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    const { email } = await newManager(one.id, 'safety');
    const answer = async (slug: string, attempt?: string) => {
      const response = await (await at(slug)).signIn(email, attempt);
      return [response.status, await response.json()];
    };
    const wrong = await answer(one.id, 'wrong-password');
    expect(wrong[0]).toBe(401);
    expect(await answer(two.id)).toEqual(wrong);
    expect(await answer('no-existe')).toEqual(wrong);
    expect((await answer(one.id))[0]).toBe(200);
  });

  test('a session does not work at the address of another company', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    one.browser.slug = two.id;
    expect(await one.browser.me()).toEqual({ status: 401, body: { code: 'SIGN_IN_REQUIRED' } });
    expect((await one.browser.send('/api/people')).status).toBe(401);
    one.browser.slug = one.id;
    expect((await one.browser.me()).status).toBe(200);
  });

  test('at the address of the platform, a manager only learns where to go', async () => {
    const plant = await newPlant(app, owner);
    const browser = await at();
    const { email } = await newManager(plant.id, 'safety');
    await browser.signIn(email);
    expect(await browser.me()).toEqual({
      status: 403,
      body: { code: 'OTHER_ADDRESS', address: `http://radarepp.test/${plant.id}` },
    });
    expect((await browser.send('/api/people')).status).toBe(403);
  });

  test('who runs the platform enters every account, also one that is off', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    await one.person('Ana Mora', 'M');
    const email = `${randomUUID()}@radarepp.test`;
    await createManager(drizzle(owner), { name: 'Persona', email, password, administrator: true });
    const browser = await at(one.id);
    expect((await browser.signIn(email)).status).toBe(200);
    expect(await browser.me()).toEqual({ status: 403, body: { code: 'SECOND_STEP_REQUIRED' } });
    expect((await browser.send('/api/people')).status).toBe(403);
    await browser.enroll();
    expect(await browser.me()).toMatchObject({
      status: 200,
      body: { company: { id: one.id }, role: 'safety', administrator: true },
    });
    const people = async () => (await browser.send('/api/people')).text();
    expect(await people()).toContain('Ana Mora');
    browser.slug = two.id;
    expect(await people()).not.toContain('Ana Mora');
    await owner.query('update companies set active = false where id = $1', [one.id]);
    browser.slug = one.id;
    expect(await people()).toContain('Ana Mora');
    expect((await browser.send('/api/administration/companies')).status).toBe(200);
    for (const slug of ['', 'no-existe']) {
      browser.slug = slug;
      expect(await browser.me()).toEqual({
        status: 403,
        body: { code: 'ADMINISTRATOR', access: 'administrator' },
      });
      expect((await browser.send('/api/people')).status).toBe(403);
    }
  });

  test('nobody chooses the account with a header', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    const { browser } = await newManager(one.id, 'safety');
    browser.headers = { 'x-account': two.id };
    expect(await browser.me()).toMatchObject({ status: 200, body: { company: { id: one.id } } });
    browser.slug = '';
    browser.headers = { 'x-account': one.id };
    expect((await browser.send('/api/people')).status).toBe(403);
  });

  test('a link opens only at the address of its company', async () => {
    const [one, two] = [await newPlant(app, owner), await newPlant(app, owner)];
    const read = async (response: Response) => ((await response.json()) as { token: string }).token;
    const person = await one.person('Ana Mora', 'M');
    const contractor = await one.browser.send('/api/contractors', {
      name: 'Taller Inventado',
      legalId: '',
      contactName: '',
      contactEmail: '',
      contactPhone: '',
      requirements: [],
    });
    const { id } = (await contractor.json()) as { id: string };
    const links = {
      '/api/worker-access': await read(
        await one.browser.send(`/api/people/${person}/induction-link`, {}),
      ),
      '/api/contractor-access': await read(
        await one.browser.send(`/api/contractors/${id}/link`, {}),
      ),
    };
    const gate = await read(await one.browser.send('/api/gate-phones', { name: 'Portería' }));
    for (const [slug, status] of [
      [two.id, 401],
      ['', 401],
      [one.id, 200],
    ] as const) {
      const guest = await at(slug);
      for (const [path, token] of Object.entries(links)) {
        guest.headers = { [LINK_HEADER]: token };
        expect((await guest.send(path)).status).toBe(status);
      }
      guest.headers = { [LINK_HEADER]: gate };
      expect((await guest.send('/api/gate-connect', {})).status).toBe(status);
    }
  });

  test('an address belongs to one company, and some words to none', async () => {
    const plant = await newPlant(app, owner);
    const email = `${randomUUID()}@radarepp.test`;
    await createManager(drizzle(owner), { name: 'Persona', email, password, administrator: true });
    const browser = await at();
    await browser.signIn(email);
    await browser.enroll();
    const add = async (slug: string) => {
      const input = { name: 'Otra Planta', slug, active: true };
      return (await browser.send('/api/administration/companies', input)).status;
    };
    expect(await add(plant.id)).toBe(409);
    for (const slug of [
      'www',
      'admin',
      'personal',
      'terminos',
      'con espacio',
      '-planta',
      'a.b',
      '',
    ]) {
      expect(await add(slug)).toBe(400);
    }
    expect(await add(`nueva-${randomUUID().slice(0, 8)}`)).toBe(201);
  });
});
