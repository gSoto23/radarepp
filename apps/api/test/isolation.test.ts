import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, test } from 'vitest';

/**
 * One company must never reach another one's rows, even when the code forgets a filter.
 * Everything here goes through the role the API uses, with plain SQL and no `where`.
 */
const A = 'aaaaaaaa-0000-4000-8000-000000000000';
const B = 'bbbbbbbb-0000-4000-8000-000000000000';

/** Rows for one company, in insertion order. A new table without an entry fails the suite. */
const rows: Record<string, (company: string) => Record<string, unknown>> = {
  companies: (company) => ({ id: company, name: `Empresa ${company[0] ?? ''}` }),
  managers: (company) => ({ company_id: company, user_id: sameId(company) }),
  positions: (company) => ({ company_id: company, id: sameId(company), name: 'Operario' }),
  equipment: (company) => ({
    company_id: company,
    id: sameId(company),
    name: 'Casco',
    picture: 'helmet',
    life_days: 365,
    do_tip: '',
    dont_tip: '',
  }),
  position_equipment: (company) => ({
    company_id: company,
    position_id: sameId(company),
    equipment_id: sameId(company),
  }),
  people: (company) => ({
    company_id: company,
    id: sameId(company),
    employee_number: '199990001',
    name: 'Persona Inventada',
    position_id: sameId(company),
    badge_code: company,
  }),
  deliveries: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    delivered_on: '2026-01-01',
    delivered_by: 'Persona Inventada',
    signature: 'x',
  }),
  delivery_items: (company) => ({
    company_id: company,
    delivery_id: sameId(company),
    equipment_id: sameId(company),
    name: 'Casco',
    expires_on: '2027-01-01',
  }),
  delivery_corrections: (company) => ({
    company_id: company,
    delivery_id: sameId(company),
    reason: 'Prueba',
    corrected_by: 'Persona Inventada',
  }),
  contractors: (company) => ({
    company_id: company,
    id: sameId(company),
    name: 'Taller Inventado',
    legal_id: '',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
  }),
  contractor_links: (company) => ({
    company_id: company,
    contractor_id: sameId(company),
    token_hash: company,
    expires_at: '2099-01-01',
  }),
  contractor_documents: (company) => ({
    company_id: company,
    id: sameId(company),
    contractor_id: sameId(company),
    kind: 'payroll',
    file_type: 'application/pdf',
    expires_on: '2099-01-01',
    status: 'approved',
  }),
  contractor_workers: (company) => ({
    company_id: company,
    id: sameId(company),
    contractor_id: sameId(company),
    name: 'Persona Inventada',
    job: 'Soldadura',
    person_id: sameId(company),
  }),
  payroll_people: (company) => ({
    company_id: company,
    document_id: sameId(company),
    person_id: sameId(company),
  }),
  courses: (company) => ({
    company_id: company,
    id: sameId(company),
    name: 'Montacargas',
    required: true,
  }),
  position_courses: (company) => ({
    company_id: company,
    position_id: sameId(company),
    course_id: sameId(company),
  }),
  person_courses: (company) => ({
    company_id: company,
    person_id: sameId(company),
    course_id: sameId(company),
  }),
  course_media: (company) => ({
    company_id: company,
    id: sameId(company),
    kind: 'video',
    type: 'video/mp4',
    size: 1,
  }),
  course_versions: (company) => ({
    company_id: company,
    id: sameId(company),
    audience: 'plant',
    number: 1,
    content: {},
    published_by: 'Persona Inventada',
  }),
  induction_attempts: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    version_id: sameId(company),
    answers: [0],
    correct: 1,
    taken_on: '2026-01-01',
  }),
  induction_corrections: (company) => ({
    company_id: company,
    attempt_id: sameId(company),
    reason: 'Prueba',
    corrected_by: 'Persona Inventada',
  }),
  induction_links: (company) => ({
    company_id: company,
    person_id: sameId(company),
    token_hash: company,
    expires_at: '2099-01-01',
  }),
  worker_pins: (company) => ({
    company_id: company,
    person_id: sameId(company),
    pin_hash: 'x',
  }),
  worker_phones: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    token_hash: company,
    expires_at: '2099-01-01',
  }),
  worker_terms: (company) => ({
    company_id: company,
    person_id: sameId(company),
    version: '1',
  }),
  face_permissions: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    version: '1',
  }),
  station_settings: (company) => ({
    company_id: company,
    face: false,
    checks: '{}',
  }),
  training_pictures: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    why: 'doubt',
    saw: '[]',
  }),
  training_refusals: (company) => ({ company_id: company, person_id: sameId(company) }),
  gate_phones: (company) => ({
    company_id: company,
    id: sameId(company),
    name: 'Portería inventada',
    token_hash: company,
    expires_at: '2099-01-01',
    created_by: 'Persona Inventada',
  }),
  gate_entries: (company) => ({
    company_id: company,
    id: sameId(company),
    phone_id: sameId(company),
    person_id: sameId(company),
    passed: true,
    reasons: '[]',
    scanned_at: '2026-01-01',
    list_made_at: '2026-01-01',
  }),
  gate_reviews: (company) => ({
    company_id: company,
    entry_id: sameId(company),
    reviewed_by: 'Persona Inventada',
    wore: true,
  }),
  gate_notices: (company) => ({
    company_id: company,
    day: '2026-01-01',
    subject_id: sameId(company),
  }),
  orders: (company) => ({
    company_id: company,
    id: sameId(company),
    ordered_by: 'Persona Inventada',
  }),
  order_items: (company) => ({
    company_id: company,
    order_id: sameId(company),
    equipment_id: sameId(company),
    size: 'M',
    name: 'Casco',
    quantity: 1,
  }),
  order_people: (company) => ({
    company_id: company,
    order_id: sameId(company),
    equipment_id: sameId(company),
    person_id: sameId(company),
  }),
  replacements: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    equipment_id: sameId(company),
    reason: 'broken',
  }),
  data_requests: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    name: 'Persona Inventada',
    kind: 'copy',
    detail: '',
    received_on: '2026-01-01',
  }),
  join_requests: (company) => ({
    company_id: company,
    id: sameId(company),
    person_id: sameId(company),
    name: 'Persona Inventada',
    id_number: '199990001',
    code: '0000',
    token_hash: company,
    state: 'approved',
  }),
  accidents: (company) => ({
    company_id: company,
    id: sameId(company),
    occurred_on: '2026-01-01',
    occurred_at: '08:00',
    shift: '',
    place: 'usual',
    where_exactly: 'Bodega',
    route: '',
    activity: 'Inventada',
    story: 'Inventada',
    equipment: 'yes',
    witnesses: '[]',
    person_id: sameId(company),
    form: 'fall',
    agent: 'other',
    trauma: 'hit',
    body_parts: '["hand"]',
    injury_detail: '',
    first_aid: '',
    fatal: false,
    registered_by: 'Persona Inventada',
  }),
  accident_settings: (company) => ({
    company_id: company,
    policy: '',
    workplace: '',
    email: '',
    phone: '',
    representative: '',
  }),
  company_brands: (company) => ({ company_id: company, color: '#1557d6' }),
  account_copies: (company) => ({
    company_id: company,
    id: sameId(company),
    taken_by: 'Persona Inventada',
  }),
};

const tables = Object.keys(rows);

/** Every row of a company uses the id of the company. */
const sameId = (company: string): string => company;

const owner = new pg.Client({ connectionString: inject('ownerUrl') });
const app = new pg.Client({ connectionString: inject('appUrl') });

const companyColumn = (table: string): string => (table === 'companies' ? 'id' : 'company_id');

async function insert(client: pg.Client, table: string, row: Record<string, unknown>) {
  const columns = Object.keys(row);
  const values = columns.map((_, i) => `$${i + 1}`);
  await client.query(
    `insert into ${table} (${columns.join(', ')}) values (${values.join(', ')})`,
    Object.values(row),
  );
}

/** Runs as company A and always rolls back. */
async function asCompanyA<T>(work: () => Promise<T>): Promise<T> {
  await app.query('begin');
  try {
    await app.query(`select set_config('app.company_id', $1, true)`, [A]);
    return await work();
  } finally {
    await app.query('rollback');
  }
}

beforeAll(async () => {
  await Promise.all([owner.connect(), app.connect()]);
  for (const company of [A, B]) {
    await owner.query(
      `insert into auth.user (id, name, email) values ($1, 'Persona Inventada', $2)`,
      [company, `${company}@example.test`],
    );
    for (const [table, row] of Object.entries(rows)) await insert(owner, table, row(company));
  }
});

afterAll(async () => {
  await owner.query('delete from companies where id = any($1)', [[A, B]]);
  await owner.query('delete from auth.user where id = any($1)', [[A, B]]);
  await Promise.all([owner.end(), app.end()]);
});

test('the API role cannot skip row level security', async () => {
  const { rows: roles } = await app.query(
    `select rolsuper, rolbypassrls, rolcreaterole,
       (select count(*)::int from pg_class where relowner = r.oid) as owned,
       (select count(*)::int from pg_auth_members where member = r.oid) as memberships
     from pg_roles r where rolname = current_user`,
  );
  expect(roles).toEqual([
    { rolsuper: false, rolbypassrls: false, rolcreaterole: false, owned: 0, memberships: 0 },
  ]);
});

test('every table in the database is protected and covered here', async () => {
  const { rows: found } = await owner.query<{ name: string; protected: boolean }>(
    `select relname as name, relrowsecurity as protected from pg_class
     where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by 1`,
  );
  expect(found).toEqual([...tables].sort().map((name) => ({ name, protected: true })));
});

describe.each(tables)('%s', (table) => {
  const column = companyColumn(table);

  test('shows nothing without a company', async () => {
    expect((await app.query(`select * from ${table}`)).rowCount).toBe(0);
  });

  test('shows only the rows of the current company', async () => {
    const { rows: seen } = await asCompanyA(() =>
      app.query(`select ${column} as id from ${table}`),
    );
    expect(seen).toEqual([{ id: A }]);
  });

  test('cannot change or delete the rows of another company', async () => {
    for (const statement of [
      `update ${table} set ${column} = ${column} where ${column} = '${B}'`,
      `delete from ${table} where ${column} = '${B}'`,
    ]) {
      // Zero rows, or no right to run it at all: both keep the other company safe.
      const touched = await asCompanyA(() => app.query(statement)).then(
        (result) => result.rowCount,
        (error: unknown) => (error as pg.DatabaseError).code,
      );
      expect([0, '42501']).toContain(touched);
    }
  });

  test('cannot write rows for another company', async () => {
    const other = 'cccccccc-0000-4000-8000-000000000000';
    const row = rows[table]?.(other) ?? {};
    await expect(asCompanyA(() => insert(app, table, row))).rejects.toMatchObject({
      code: '42501',
    });
  });
});

test('a row cannot point to something of another company', async () => {
  // Foreign keys skip row level security, so they carry the company themselves.
  for (const [table, column] of [
    ['people', 'position_id'],
    ['position_equipment', 'equipment_id'],
    ['deliveries', 'person_id'],
    ['delivery_items', 'equipment_id'],
    ['contractor_documents', 'contractor_id'],
    ['contractor_workers', 'contractor_id'],
    ['contractor_workers', 'person_id'],
    ['payroll_people', 'document_id'],
    ['payroll_people', 'person_id'],
    ['induction_attempts', 'person_id'],
    ['induction_attempts', 'version_id'],
    ['gate_entries', 'phone_id'],
    ['gate_entries', 'person_id'],
    ['order_items', 'order_id'],
    ['order_items', 'equipment_id'],
    ['order_people', 'order_id'],
    ['order_people', 'equipment_id'],
    ['order_people', 'person_id'],
    ['position_courses', 'position_id'],
    ['position_courses', 'course_id'],
    ['person_courses', 'person_id'],
    ['person_courses', 'course_id'],
    ['replacements', 'equipment_id'],
    ['replacements', 'person_id'],
    ['data_requests', 'person_id'],
    ['join_requests', 'person_id'],
    ['accidents', 'person_id'],
  ] as const) {
    const fresh = randomUUID();
    const row = { ...rows[table]?.(A), [column]: B };
    if ('id' in row) row.id = fresh;
    if ('token_hash' in row) row.token_hash = fresh;

    if ('badge_code' in row) Object.assign(row, { badge_code: fresh, employee_number: fresh });
    await expect(asCompanyA(() => insert(app, table, row))).rejects.toMatchObject({
      code: '23503',
    });
  }
});

test('a link or a correction cannot point to something of another company', async () => {
  // One for each person or exam, so it takes some of the other company that have none yet.
  const other = randomUUID();
  const row = (table: string) => ({ ...rows[table]?.(B), id: other });
  await insert(owner, 'people', { ...row('people'), badge_code: other, employee_number: '2' });
  await insert(owner, 'induction_attempts', row('induction_attempts'));
  for (const [table, change] of [
    ['induction_links', { person_id: other, token_hash: other }],
    ['induction_corrections', { attempt_id: other }],
    ['worker_pins', { person_id: other }],
    ['worker_phones', { id: other, person_id: other, token_hash: other }],
    ['worker_terms', { person_id: other }],
    ['face_permissions', { id: randomUUID(), person_id: other }],
  ] as const) {
    const attempt = asCompanyA(() => insert(app, table, { ...rows[table]?.(A), ...change }));
    await expect(attempt).rejects.toMatchObject({ code: '23503' });
  }
});

test('what was signed, taught, answered or scanned cannot be changed or deleted', async () => {
  for (const table of [
    'deliveries',
    'delivery_items',
    'delivery_corrections',
    'course_versions',
    'induction_attempts',
    'induction_corrections',
    'gate_entries',
    'gate_reviews',
    'account_copies',
    'gate_notices',
    'worker_terms',
    'order_items',
    'order_people',
  ]) {
    for (const statement of [
      `update ${table} set company_id = company_id`,
      `delete from ${table}`,
    ]) {
      await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
    }
  }
});

test('what was reviewed, authorized or connected cannot be deleted', async () => {
  for (const table of ['contractor_documents', 'contractor_workers']) {
    expect((await asCompanyA(() => app.query(`delete from ${table}`))).rowCount).toBe(0);
  }
  for (const table of ['contractors', 'payroll_people', 'gate_phones', 'courses']) {
    await expect(asCompanyA(() => app.query(`delete from ${table}`))).rejects.toMatchObject({
      code: '42501',
    });
  }
});

test('an order can only be cancelled', async () => {
  for (const statement of [
    `update orders set ordered_by = 'Otra Persona'`,
    `update orders set created_at = now()`,
    'delete from orders',
  ]) {
    await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
  }
  const cancelled = await asCompanyA(() => app.query('update orders set cancelled_at = now()'));
  expect(cancelled.rowCount).toBe(1);
});

test('a version is of one course, and of the same company', async () => {
  const version = { ...rows.course_versions?.(A), id: randomUUID(), number: 9 };
  for (const [change, code] of [
    [{ course_id: A }, '23514'],
    [{ audience: null }, '23514'],
    [{ audience: null, course_id: B }, '23503'],
  ] as const) {
    const attempt = asCompanyA(() => insert(app, 'course_versions', { ...version, ...change }));
    await expect(attempt).rejects.toMatchObject({ code });
  }
});

test('what a worker asked to replace can only be refused', async () => {
  for (const statement of [
    `update replacements set reason = 'lost'`,
    `update replacements set created_at = now()`,
    'delete from replacements',
  ]) {
    await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
  }
  const refused = await asCompanyA(() => app.query('update replacements set refused_at = now()'));
  expect(refused.rowCount).toBe(1);
});

test('what someone asked about their data can only be completed and answered', async () => {
  for (const statement of [
    `update data_requests set detail = 'Otra cosa'`,
    `update data_requests set received_on = '2026-02-01'`,
    'delete from data_requests',
  ]) {
    await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
  }
  const answered = await asCompanyA(() => app.query(`update data_requests set outcome = 'done'`));
  expect(answered.rowCount).toBe(1);
});

test('an accident is never deleted, and who wrote it stays', async () => {
  for (const statement of [
    `update accidents set registered_by = 'Otra'`,
    'delete from accidents',
    'delete from accident_settings',
    'delete from company_brands',
  ]) {
    await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
  }
});

test('what someone wrote to join is only approved or refused', async () => {
  for (const change of [`name = 'Otra'`, `id_number = '199990002'`, `code = '1111'`]) {
    await expect(
      asCompanyA(() => app.query(`update join_requests set ${change}`)),
    ).rejects.toMatchObject({ code: '42501' });
  }
});

test('someone of the plant always has a number, and a delivery always a signature', async () => {
  for (const [table, column] of [
    ['people', 'employee_number'],
    ['deliveries', 'signature'],
  ] as const) {
    const row = { ...rows[table]?.(A), id: randomUUID(), [column]: null };
    await expect(asCompanyA(() => insert(app, table, row))).rejects.toMatchObject({
      code: '23514',
    });
  }
});

test('company data and access data stay apart', async () => {
  const denied = { code: '42501' };
  await expect(app.query('select * from auth.user')).rejects.toMatchObject(denied);

  const auth = new pg.Client({ connectionString: inject('authUrl') });
  await auth.connect();
  await expect(auth.query('select * from companies')).rejects.toMatchObject(denied);
  await expect(auth.query('delete from managers')).rejects.toMatchObject(denied);
  await expect(auth.query('select name from companies')).rejects.toMatchObject(denied);
  await expect(
    auth.query('insert into auth.administrators select id from auth.user limit 1'),
  ).rejects.toMatchObject(denied);
  await expect(auth.query(`update auth.team set role = 'support'`)).rejects.toMatchObject(denied);
  await auth.end();
});

test('the role of the platform reads nothing that a company keeps, and no password', async () => {
  const admin = new pg.Client({ connectionString: inject('adminUrl') });
  await admin.connect();
  const denied = { code: '42501' };
  for (const table of tables.filter((name) => !['companies', 'managers'].includes(name))) {
    await expect(admin.query(`select * from ${table}`)).rejects.toMatchObject(denied);
  }
  for (const statement of [
    'select password from auth.account',
    'select token from auth.session',
    'select secret from auth.two_factor',
    'select * from auth.administrators',
    'insert into auth.administrators select id from auth.user limit 1',
    'delete from companies',
    'delete from billing.charges',
    'update billing.payments set amount = 1',
    `update auth.user set email = 'otro@example.test'`,
    `update administration.notes set text = 'Otra cosa'`,
  ]) {
    await expect(admin.query(statement)).rejects.toMatchObject(denied);
  }
  // It names the team, and not even there an administrator.
  await expect(
    admin.query(`insert into auth.team select id, 'administrator' from auth.user limit 1`),
  ).rejects.toMatchObject({ code: '23514' });
  await admin.end();
});

test('only the platform reaches what the accounts pay and how it is doing, and it only counts people', async () => {
  const [auth, admin] = ['authUrl', 'adminUrl'].map(
    (url) => new pg.Client({ connectionString: inject(url as 'authUrl') }),
  ) as [pg.Client, pg.Client];
  await Promise.all([auth.connect(), admin.connect()]);
  const statements = [
    ...['settings', 'agreements', 'charges', 'payments'].map((name) => `table billing.${name}`),
    'table system.errors',
    'table system.account_errors',
    'table system.last_copy',
    'table administration.notes',
    'select * from administration.account_activity()',
    `select * from billing.active_users('2026-12-01')`,
  ];
  for (const statement of statements) {
    await expect(auth.query(statement)).rejects.toMatchObject({ code: '42501' });
    await expect(asCompanyA(() => app.query(statement))).rejects.toMatchObject({ code: '42501' });
  }
  const answers = async (statement: string) =>
    (await admin.query(statement)).fields.map(({ name }) => name);
  expect(await answers(statements.at(-1) ?? '')).toEqual(['company_id', 'plant', 'contractors']);
  expect(await answers(statements.at(-2) ?? '')).toEqual([
    'company_id',
    'scans',
    'last_scan_at',
    'done',
  ]);
  // Signing in writes when, and nothing else of a manager.
  await expect(auth.query(`update managers set role = 'safety'`)).rejects.toMatchObject({
    code: '42501',
  });
  await Promise.all([auth.end(), admin.end()]);
});

test('the company does not leak to the next query of the same connection', async () => {
  await asCompanyA(() => app.query('select 1'));
  expect((await app.query('select * from companies')).rowCount).toBe(0);
});
