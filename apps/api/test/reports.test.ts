import { MAX_REPORT_ROWS, reportPeopleSchema } from '@radarepp/schema';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { strFromU8, unzipSync } from 'fflate';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, inject, test } from 'vitest';
import { createApp } from '../src/app.js';
import { exampleCourse } from '../src/db/seed-course.js';
import { addDays, today } from '../src/today.js';
import { testEnv } from './browser.js';
import { readPdf } from './pdf.js';
import { newPlant, type Plant } from './plant.js';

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

async function add(table: string, row: Record<string, unknown>) {
  const columns = Object.keys(row);
  await owner.query(
    `insert into ${table} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(row),
  );
}

/** What someone can read in the PDF, and how many drawings it has. */
async function pdf(plant: Plant, path: string, query = '') {
  const response = await plant.browser.send(`/api/reports/${path}/pdf${query}`);
  expect(response.status).toBe(200);
  return readPdf(response);
}

/** The sheets of the file by name, each one as its XML. */
async function excel(plant: Plant, path: string, query = ''): Promise<Record<string, string>> {
  const response = await plant.browser.send(`/api/reports/${path}/xlsx${query}`);
  expect(response.status).toBe(200);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const text = (name: string) => strFromU8(files[name] ?? new Uint8Array());
  return Object.fromEntries(
    [...text('xl/workbook.xml').matchAll(/<sheet name="(.*?)" sheetId="(\d+)"/g)].map(
      ([, name = '', number = '']) => [name, text(`xl/worksheets/sheet${number}.xml`)],
    ),
  );
}

/** Someone with an exam, a corrected one, a signed delivery and two scans. */
async function withHistory() {
  const plant = await newPlant(app, owner);
  const person = await plant.person('Ana Mora', 'M');
  const own = { company_id: plant.id };
  const [version, phone, wrong] = [randomUUID(), randomUUID(), randomUUID()];
  await add('course_versions', {
    ...own,
    id: version,
    audience: 'plant',
    number: 3,
    content: exampleCourse,
    published_by: 'Karla Méndez',
  });
  const exam = { ...own, person_id: person, version_id: version, answers: [0], taken_on: today() };
  await add('induction_attempts', {
    ...exam,
    id: randomUUID(),
    correct: 4,
    expires_on: addDays(today(), 365),
  });
  await add('induction_attempts', { ...exam, id: wrong, correct: 2 });
  await add('induction_corrections', {
    ...own,
    attempt_id: wrong,
    reason: 'Lo hizo otra persona',
    corrected_by: 'Karla Méndez',
  });
  await plant.deliver(person, [plant.helmet]);
  await add('gate_phones', {
    ...own,
    id: phone,
    name: 'Portón norte',
    token_hash: phone,
    expires_at: '2099-01-01',
    created_by: 'Karla Méndez',
  });
  const scan = (personId: string | null, passed: boolean, at = new Date().toISOString()) =>
    add('gate_entries', {
      ...own,
      id: randomUUID(),
      phone_id: phone,
      person_id: personId,
      passed,
      reasons: JSON.stringify(passed ? [] : [{ code: 'equipment_missing', name: 'Guantes' }]),
      scanned_at: at,
      list_made_at: at,
    });
  await scan(person, false);
  await scan(person, true);
  return { plant, person, scan };
}

test('the history of a person says everything, with the signature', async () => {
  const { plant, person } = await withHistory();
  const { text, images, name } = await pdf(plant, `people/${person}`);
  expect(name).toBe('historial-ana-mora.pdf');
  for (const said of [
    'Planta Inventada',
    'por Karla Méndez',
    'Ana Mora',
    'Empleado de planta',
    'Bodega',
    'No pasa. Le falta: guantes.',
    'Sin entregar',
    'Aprobó 4 de 4 3',
    'No cuenta: Lo hizo otra persona',
    'Portón norte',
    'Pasó',
    'No pasó',
    'Página 1 de 1',
  ]) {
    expect(text).toContain(said);
  }
  expect(images).toBe(1);

  const sheets = await excel(plant, `people/${person}`);
  expect(Object.keys(sheets)).toEqual([
    'Datos',
    'Equipo de su puesto',
    'Inducciones y cursos',
    'Entregas',
    'Ingresos',
  ]);
  expect(sheets.Entregas).toContain('Firmada');
  // A real date, so the column sorts.
  const serial = Date.parse(today()) / 86_400_000 + 25_569;
  expect(sheets.Ingresos).toContain(`<c s="2"><v>${serial}</v></c>`);
});

test('who left keeps the history, and appears to be chosen', async () => {
  const { plant, person } = await withHistory();
  await plant.browser.send(`/api/people/${person}/leave`, {});
  const { people } = reportPeopleSchema.parse(
    await (await plant.browser.send('/api/reports/people?search=MORA')).json(),
  );
  expect(people).toMatchObject([{ id: person, name: 'Ana Mora', active: false }]);
  expect((await pdf(plant, `people/${person}`)).text).toContain('Ya no viene a la planta');
});

test('the history of a contractor has its papers, its people and only their entries', async () => {
  const { plant, scan } = await withHistory();
  const send = async (path: string, body: unknown, method = 'POST') => {
    const response = await plant.browser.send(path, body, method);
    expect(response.ok).toBe(true);
    return response.status === 204 ? '' : ((await response.json()) as { id: string }).id;
  };
  const contractor = await send('/api/contractors', {
    name: 'Taller Inventado',
    legalId: '',
    contactName: 'Persona Inventada',
    contactEmail: '',
    contactPhone: '',
    requirements: ['liability'],
  });
  const worker = await send(`/api/contractors/${contractor}/workers`, {
    idNumber: '199990100',
    name: 'Esteban Vargas',
    job: 'Soldadura',
  });
  await send(
    `/api/contractor-workers/${worker}/permit`,
    {
      startsOn: today(),
      endsOn: addDays(today(), 30),
      areas: 'Taller',
      positionId: plant.position,
      idNumber: '199990100',
    },
    'PUT',
  );
  await add('contractor_documents', {
    company_id: plant.id,
    id: randomUUID(),
    contractor_id: contractor,
    kind: 'liability',
    file_type: 'application/pdf',
    expires_on: addDays(today(), 90),
    status: 'returned',
    reason: 'Está borrosa',
    reviewed_by: 'Karla Méndez',
  });
  const { rows } = await owner.query<{ person_id: string }>(
    // The clock of the database may be a little ahead of the one that scans.
    `update contractor_workers set created_at = created_at - interval '1 minute'
     where id = $1 returning person_id`,
    [worker],
  );
  const person = rows[0]?.person_id ?? '';
  await scan(person, true);
  await scan(person, true, '2026-01-01T12:00:00Z'); // Before coming with this company.

  const { text, name } = await pdf(plant, `contractors/${contractor}`);
  expect(name).toBe('historial-de-contratista-taller-inventado.pdf');
  for (const said of [
    'Taller Inventado',
    'Póliza de responsabilidad civil',
    'Devuelto',
    'Está borrosa',
    'Esteban Vargas',
    'Soldadura',
  ]) {
    expect(text).toContain(said);
  }
  expect(text).not.toContain('Ana Mora');
  const sheets = await excel(plant, `contractors/${contractor}`);
  expect(sheets['Ingresos de su gente']?.match(/Esteban Vargas/g)).toHaveLength(1);

  // The person keeps both the company and the entries after going out of its list.
  await send(`/api/contractor-workers/${worker}`, undefined, 'DELETE');
  const own = await excel(plant, `people/${person}`);
  expect(own.Autorizaciones).toContain('Taller Inventado');
  expect(own.Ingresos?.match(/Pasó/g)).toHaveLength(2);
  expect((await excel(plant, `contractors/${contractor}`)).Personas).toContain('Esteban Vargas');
});

test('between two days, both count, in the time of Costa Rica', async () => {
  const { plant, person, scan } = await withHistory();
  await scan(person, true, '2026-03-02T05:59:00Z'); // 1 mar, 11:59 p. m.
  await scan(null, false, '2026-03-02T06:00:00Z'); // 2 mar, 12:00 a. m.
  const rows = async (from: string, to: string) =>
    ((await excel(plant, `between/entries`, `?from=${from}&to=${to}`)).Ingresos ?? '').split(
      '<row>',
    ).length - 2;
  expect(await rows('2026-03-01', '2026-03-01')).toBe(1);
  expect(await rows('2026-03-01', '2026-03-02')).toBe(2);
  expect(await rows('2026-03-03', '2026-03-04')).toBe(0);

  const range = `?from=${today()}&to=${today()}`;
  const deliveries = await pdf(plant, 'between/deliveries', range);
  expect(deliveries.text).toContain('Ana Mora');
  expect(deliveries.images).toBe(1);
  expect((await pdf(plant, 'between/inductions', range)).text).toContain('Ana Mora No aprobó');
  for (const wrong of ['?from=2026-03-02&to=2026-03-01', '?from=ayer&to=hoy', '']) {
    expect((await plant.browser.send(`/api/reports/between/entries/pdf${wrong}`)).status).toBe(400);
  }
});

test('what someone wrote stays as text, in both formats', async () => {
  const plant = await newPlant(app, owner);
  const person = await plant.person('=1+1 <b>&"Ana" 😀 Ñandú', 'M');
  const { text } = await pdf(plant, `people/${person}`);
  expect(text).toContain('=1+1 <b>&"Ana" ? Ñandú');
  const { Datos = '' } = await excel(plant, `people/${person}`);
  expect(Datos).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt;&amp;"Ana" 😀');
  expect(Datos).not.toContain('<f>');
});

test('a lost signature is said, and the rest of the history still comes out', async () => {
  const { plant, person } = await withHistory();
  await owner.query(`update deliveries set signature = 'perdida' where company_id = $1`, [
    plant.id,
  ]);
  const { text, images } = await pdf(plant, `people/${person}`);
  expect(images).toBe(0);
  expect(text).toContain('No se pudo leer la firma');
  expect(text).toContain('Aprobó');
});

test('the biggest one comes out in many pages, and one more row asks for fewer days', async () => {
  const { plant, person } = await withHistory();
  const fill = (count: number) =>
    owner.query(
      `insert into gate_entries (id, company_id, phone_id, person_id, passed, reasons, scanned_at, list_made_at)
       select gen_random_uuid(), $1, p.id, $2, true, '[]', '2026-02-01T12:00:00Z', '2026-02-01T12:00:00Z'
       from gate_phones p, generate_series(1, $3::int) where p.company_id = $1`,
      [plant.id, person, count],
    );
  const range = '?from=2026-02-01&to=2026-02-01';
  await fill(MAX_REPORT_ROWS);
  const started = Date.now();
  const { text } = await pdf(plant, 'between/entries', range);
  expect(text).toMatch(/Página 1 de \d{3}/);
  console.log('biggest PDF', Date.now() - started, 'ms');
  await fill(1);
  const refused = await plant.browser.send(`/api/reports/between/entries/pdf${range}`);
  expect([refused.status, await refused.json()]).toEqual([409, { code: 'TOO_MANY_ROWS' }]);
});

test('another company has nothing to take out', async () => {
  const { plant, person } = await withHistory();
  const other = await newPlant(app, owner);
  expect((await other.browser.send(`/api/reports/people/${person}/pdf`)).status).toBe(404);
  expect((await other.browser.send(`/api/reports/contractors/${plant.id}/pdf`)).status).toBe(404);
  const range = `?from=${today()}&to=${today()}`;
  expect((await pdf(other, 'between/entries', range)).text).toContain('No hay nada registrado.');
  expect((await plant.browser.send(`/api/reports/people/${person}/docx`)).status).toBe(400);
});

test('the poster takes the workers to the profile of their own company', async () => {
  const [one, other] = [await newPlant(app, owner), await newPlant(app, owner)];
  for (const plant of [one, other]) {
    const response = await plant.browser.send('/api/reports/poster');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('afiche-radarepp.pdf');
    const file = Buffer.from(await response.arrayBuffer()).toString('latin1');
    expect(file).toContain(`/${plant.id}/perfil)`);
  }
});
