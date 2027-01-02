import { LINK_HEADER, type Requirement, type TeamRole, TERMS_VERSION } from '@radarepp/schema';
import { chromium, expect, type Page } from '@playwright/test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { encode } from 'uqr';
import { createManager } from '../../api/src/db/seed.js';
import { exampleCourse } from '../../api/src/db/seed-course.js';
import { newToken } from '../../api/src/link-token.js';
import { totp } from '../../api/test/totp.js';

const connect = async () => {
  const { DB_PORT = '', DB_OWNER_PASSWORD = '' } = process.env;
  const owner = new pg.Client({
    connectionString: `postgres://radarepp_owner:${DB_OWNER_PASSWORD}@127.0.0.1:${DB_PORT}/radarepp`,
  });
  await owner.connect();
  // Repeated runs share one network address, and would add up to the sign-in limit.
  await owner.query('delete from auth.rate_limit');
  return owner;
};

/** Invented: no real cédula has 9999 there. */
let lastNumber = 199_990_000;
export const idNumber = () => String(++lastNumber);

/** Who runs the platform. Removing it takes the companies with that name too. */
/** Someone of the team of the platform, without the second step yet. */
export async function newTeamMember(role: TeamRole) {
  const owner = await connect();
  const email = `${randomUUID()}@radarepp.test`;
  const password = randomBytes(12).toString('hex');
  await createManager(drizzle(owner), { name: 'Persona del Equipo', email, password });
  await owner.query('insert into auth.team select id, $2 from auth.user where email = $1', [
    email,
    role,
  ]);
  return {
    email,
    password,
    async remove() {
      await owner.query('delete from auth.user where email = $1', [email]);
      await owner.end();
    },
  };
}

export async function newAdministrator(company: string) {
  const owner = await connect();
  const email = `${randomUUID()}@radarepp.test`;
  const password = randomBytes(12).toString('hex');
  await createManager(drizzle(owner), { name: 'Persona', email, password, administrator: true });
  return {
    email,
    password,
    /** Last month of that company, as the server makes it on the first day of this one. */
    async charge(name: string, dueOn = 'current_date + 15') {
      await owner.query(
        `insert into billing.charges
           (company_id, month, every, plant, contractors, currency, lines, total, due_on)
         select id, to_char(current_date - interval '1 month', 'YYYY-MM'), 'month', 34, 6, 'CRC',
           '[{"concept":"users","quantity":40,"amount":2500000},
             {"concept":"guard","quantity":1,"amount":1000000}]', 3500000, ${dueOn}
         from companies where name = $1`,
        [name],
      );
    },
    /** As the server saves it. */
    async failure(title: string, times: number, companyId?: string) {
      const { rows } = await owner.query<{ id: string }>(
        `insert into system.errors
           (fingerprint, source, title, detail, times, version, first_at, last_at)
         values ($1, $2, $3, $4, $5, 'abcdef123456', now() - interval '3 hours', now())
         returning id`,
        [
          randomUUID(),
          company,
          title,
          `Error: The mail server did not answer\n    at invented (file:///repo/apps/api/dist/mail.service.js:31:15)`,
          times,
        ],
      );
      if (companyId) {
        await owner.query(
          `insert into system.account_errors (company_id, error_id, times, first_at, last_at)
           values ($1, $2, 1, now() - interval '1 hour', now())`,
          [companyId, rows[0]?.id],
        );
      }
    },
    async remove() {
      await owner.query('delete from system.errors where source = $1', [company]);
      await owner.query(
        `delete from auth.user where email = $1 or id in (
           select user_id from managers m join companies c on c.id = m.company_id where c.name = $2
         )`,
        [email, company],
      );
      await owner.query('delete from companies where name = $1', [company]);
      await owner.end();
    },
  };
}

/** An invented company of its own for each journey, deleted at the end. */
export async function newCompany(name: string) {
  const owner = await connect();
  const companyId = randomUUID();
  const email = `${companyId}@planta-ejemplo.test`;
  const password = randomBytes(12).toString('hex');
  await owner.query('insert into companies (id, slug, name) values ($1, $2, $3)', [
    companyId,
    companyId,
    name,
  ]);
  await createManager(drizzle(owner), { name: 'Karla Méndez', email, password, companyId });

  const origin = `http://localhost:${process.env.WEB_PORT ?? ''}/${companyId}`;
  return {
    email,
    password,
    id: companyId,
    /** A screen, at the address of this company. */
    at: (path: string) => origin + path,
    /** Someone else who enters, and only hands over equipment. */
    async warehouse() {
      const other = `bodega-${companyId}@planta-ejemplo.test`;
      const role = 'warehouse';
      const person = { name: 'Rosa Araya', email: other, password, companyId, role } as const;
      await createManager(drizzle(owner), person);
      return other;
    },
    /** Time goes by for a document that was already approved. */
    async expire(kind: Requirement) {
      await owner.query(
        `update contractor_documents set expires_on = current_date - 5
         where company_id = $1 and kind = $2 and status = 'approved'`,
        [companyId, kind],
      );
    },
    /** Someone with induction and helmet until those days, or without them. */
    async person(
      name: string,
      { induction, helmet, cedula }: { induction?: string; helmet?: string; cedula?: string },
    ) {
      const [id, badge] = [randomUUID(), randomBytes(16).toString('base64url')];
      const add = async (table: string, row: Record<string, unknown>) => {
        const { rows } = await owner.query<{ id: string }>(
          `insert into ${table} (${['company_id', ...Object.keys(row)].join(', ')})
           values ($1, ${Object.keys(row)
             .map((_, i) => `$${i + 2}`)
             .join(', ')}) on conflict do nothing returning *`,
          [companyId, ...Object.values(row)],
        );
        return rows[0]?.id;
      };
      // The things of the plant use the id of the company, so they are created once.
      const own = companyId;
      const tips = { do_tip: '', dont_tip: '' };
      await add('equipment', {
        id: own,
        name: 'Casco',
        picture: 'helmet',
        life_days: 365,
        ...tips,
      });
      await add('positions', { id: own, name: 'Bodega' });
      await add('position_equipment', { position_id: own, equipment_id: own });
      await add('course_versions', {
        id: own,
        audience: 'plant',
        number: 1,
        content: exampleCourse,
        published_by: 'Karla Méndez',
      });
      await add('people', {
        id,
        employee_number: cedula ?? idNumber(),
        name,
        position_id: own,
        sizes: { clothes: 'M', gloves: 'M', shoes: '40' },
        badge_code: badge,
      });
      if (induction) {
        await add('induction_attempts', {
          id: randomUUID(),
          person_id: id,
          version_id: own,
          answers: [0],
          correct: 1,
          taken_on: '2026-01-01',
          expires_on: induction,
        });
      }
      if (helmet) {
        const delivery = {
          person_id: id,
          delivered_on: '2026-01-01',
          delivered_by: 'Karla Méndez',
        };
        const deliveryId = await add('deliveries', {
          id: randomUUID(),
          ...delivery,
          signature: 'x',
        });
        await add('delivery_items', {
          delivery_id: deliveryId,
          equipment_id: own,
          name: 'Casco',
          expires_on: helmet,
        });
      }
      return { id, badge };
    },
    /** What a station kept of someone, long ago, sent the way a station does. */
    async trainingPicture(personId: string, picture: Buffer) {
      const id = randomUUID();
      const { token, tokenHash } = newToken(companyId);
      await owner.query(
        `insert into station_settings (company_id, face, checks, training)
         values ($1, false, '{"helmet":"warn"}', true) on conflict do nothing`,
        [companyId],
      );
      await owner.query(
        `insert into worker_terms (company_id, person_id, version) values ($1, $2, $3)
         on conflict do nothing`,
        [companyId, personId, TERMS_VERSION],
      );
      await owner.query(
        `insert into gate_phones
           (company_id, id, name, token_hash, expires_at, connected_at, created_by)
         values ($1, $2, 'Estación', $3, now(), now(), 'Karla Méndez')`,
        [companyId, randomUUID(), tokenHash],
      );
      const answer = await fetch(
        `${origin}/api/gate-access/people/${personId}/training?id=${id}&why=doubt&saw=vest`,
        {
          method: 'POST',
          headers: { [LINK_HEADER]: token, 'content-type': 'image/jpeg' },
          body: new Uint8Array(picture),
        },
      );
      expect(answer.status).toBe(204);
      await owner.query(
        "update training_pictures set created_at = now() - interval '100 days' where id = $1",
        [id],
      );
      return id;
    },
    /** A phone or a station that connected, and what it said the last time. */
    async device(
      name: string,
      { kind = 'station', camera = true, model = 'modelo-inventado', waiting = 0, silent = 0 } = {},
    ) {
      const id = randomUUID();
      await owner.query(
        `insert into gate_phones
           (company_id, id, name, token_hash, expires_at, connected_at, created_by, kind, version,
            camera, model, waiting, last_seen_at)
         values ($1, $2::uuid, $3, $2::text, now(), now(), 'Karla Méndez', $4, 'otra', $5, $6, $7,
           now() - $8 * interval '1 minute')`,
        [
          companyId,
          id,
          name,
          kind,
          kind === 'station' ? camera : null,
          kind === 'station' ? model : null,
          waiting,
          silent,
        ],
      );
      // Someone scanned there yesterday at this hour.
      await owner.query(
        `insert into gate_entries
           (id, company_id, phone_id, passed, reasons, scanned_at, list_made_at)
         values (gen_random_uuid(), $1, $2, true, '[]', now() - interval '1 day', now())`,
        [companyId, id],
      );
    },
    async lastDevice() {
      const { rows } = await owner.query<Record<string, unknown>>(
        `select name, kind, model, waiting from gate_phones
         where company_id = $1 order by created_at desc limit 1`,
        [companyId],
      );
      return rows[0];
    },
    /** What the server saved from the gate. */
    async entries() {
      const { rows } = await owner.query<{ id: string }>(
        'select id from gate_entries where company_id = $1',
        [companyId],
      );
      return rows;
    },
    async remove() {
      // Those that the journey invited too.
      await owner.query(
        'delete from auth.user where id in (select user_id from managers where company_id = $1)',
        [companyId],
      );
      await owner.query('delete from companies where id = $1', [companyId]);
      await owner.end();
    },
  };
}

export async function enterPassword(page: Page, email: string, password: string) {
  // Every connection starts the sign-in limit over.
  await (await connect()).end();
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Turns on the second step from the settings, and returns the address of the codes. */
export async function setUpSecondStep(page: Page, password: string): Promise<string> {
  await page.getByRole('link', { name: 'Encenderlo' }).click();
  return enrol(page, password);
}

export async function enrol(page: Page, password: string): Promise<string> {
  await expect(page.getByRole('heading', { name: 'Protegé tu cuenta' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoScroll(page);
  await page.getByLabel('Confirmá tu contraseña').fill(password);
  await page.getByRole('button', { name: 'Empezar' }).click();
  // A computer starts with the code to scan, and a phone with its own application.
  const scan = page.getByAltText('Código QR para tu aplicación de códigos');
  const own = page.getByRole('button', { name: 'No puedo escanearlo' });
  const qr = page.getByRole('button', { name: 'Ver el código QR' });
  await expect(own.or(qr)).toBeVisible();
  if (await qr.isVisible()) await qr.click();
  await expect(scan).toBeInViewport({ ratio: 1 });
  await expectNoOverflow(page);
  await expectNoScroll(page);
  await own.click();
  await expectNoOverflow(page);
  await expectNoScroll(page);
  const uri = await page.getByRole('link', { name: 'Abrir mi aplicación' }).getAttribute('href');
  // The last number sends it.
  await page.getByLabel('Código de 6 números').fill(totp(uri ?? ''));
  await expect(page.getByRole('heading', { name: 'Guardá estos códigos' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoScroll(page);
  await page.getByRole('button', { name: 'Ya los guardé' }).click();
  return uri ?? '';
}

/** What is filled before entering is seen whole, also under the bars of a browser. */
export async function expectNoScroll(page: Page) {
  const normal = page.viewportSize();
  if (!normal) throw new Error('No window');
  // A phone with its bars, and the window of a small laptop.
  await page.setViewportSize({ width: normal.width, height: 660 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  await page.setViewportSize(normal);
}

/** Nothing may push the page sideways on a phone. */
export async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

/** Collects what the browser complains about. */
export function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (
      // Before signing in, the server refuses on purpose.
      message.type() === 'error' &&
      !/40[13]/.test(message.text())
    )
      problems.push(message.text());
  });
  return problems;
}

export async function sign(page: Page) {
  const space = page.getByLabel('Espacio para firmar');
  await space.scrollIntoViewIfNeeded();
  const box = await space.boundingBox();
  if (!box) throw new Error('There is nowhere to sign');
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.15, 0.7));
  await page.mouse.down();
  for (const [x, y] of [
    [0.3, 0.2],
    [0.4, 0.8],
    [0.6, 0.3],
    [0.85, 0.6],
  ] as const) {
    await page.mouse.move(...at(x, y), { steps: 5 });
  }
  await page.mouse.up();
}

/** A video of a badge, for a browser that has no camera. */
export function video(path: string, code: string) {
  const [width, height, scale] = [640, 480, 8];
  const { data } = encode(code, { border: 4 });
  const left = (width - data.length * scale) / 2;
  const top = (height - data.length * scale) / 2;
  const light = Buffer.alloc(width * height, 235);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = data[Math.floor((y - top) / scale)]?.[Math.floor((x - left) / scale)];
      if (dark) light[y * width + x] = 16;
    }
  }
  const frame = [Buffer.from('FRAME\n'), light, Buffer.alloc((width * height) / 2, 128)];
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`),
      ...Array.from({ length: 10 }, () => frame).flat(),
    ]),
  );
}

/** A browser that shows that video as its camera. */
export const seeing = (path: string) =>
  chromium.launch({
    channel: 'chromium',
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${path}`,
    ],
  });
