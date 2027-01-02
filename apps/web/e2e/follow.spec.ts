import { expect, test } from '@playwright/test';
import { companiesSchema } from '@radarepp/schema';
import { randomUUID } from 'node:crypto';
import {
  enrol,
  enterPassword,
  expectNoOverflow,
  newAdministrator,
  newCompany,
  watch,
} from './manager.js';

const name = `Planta ${randomUUID().slice(0, 8)}`;
let administrator: Awaited<ReturnType<typeof newAdministrator>>;
let plant: Awaited<ReturnType<typeof newCompany>>;

test.beforeAll(async () => {
  administrator = await newAdministrator(name);
  plant = await newCompany(name);
});

test.afterAll(async () => {
  await plant.remove();
  await administrator.remove();
});

test('el administrador de RadarEPP sigue una cuenta y anota lo que habló con ella', async ({
  page,
}) => {
  await plant.person('Persona Inventada', {});
  await plant.device('Portería norte', { silent: 40 });
  // Other journeys have their own accounts.
  await page.route('**/api/administration/companies', async (route) => {
    const { companies } = companiesSchema.parse(await (await route.fetch()).json());
    await route.fulfill({ json: { companies: companies.filter(({ id }) => id === plant.id) } });
  });

  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  const problems = watch(page);
  const pending = page.getByRole('list', { name: 'Cuentas por atender' }).getByRole('listitem');
  await expect(pending).toHaveCount(1);
  await expect(
    pending.getByText('Una estación no responde. Sin precio. Falta 1 paso'),
  ).toBeVisible();
  await expect(page.getByText('Cuentas activas')).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('link', { name: 'Ver todas las cuentas' }).click();
  await expect(page.getByRole('heading', { name: 'Cuentas' })).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('link', { name }).click();

  const steps = page.getByRole('list', { name: 'Puesta en marcha' }).getByRole('listitem');
  await expect(steps).toHaveCount(6);
  await expect(
    steps.filter({ hasText: 'Cargar la lista del personal' }).getByRole('img', { name: 'Listo' }),
  ).toBeVisible();
  const scans = page.locator('.totals div').filter({ hasText: 'Revisiones en 7 días' });
  await expect(scans.getByRole('definition')).toHaveText('1');
  await expectNoOverflow(page);

  await page.getByLabel('Nota nueva').fill('Llamar el martes por la lista del personal');
  await page.getByRole('button', { name: 'Guardar la nota' }).click();
  await expect(page.getByText('Nota guardada.')).toBeVisible();
  await expect(page.getByLabel('Nota nueva')).toHaveValue('');
  const notes = page.getByRole('list', { name: 'Notas' }).getByRole('listitem');
  await expect(notes).toHaveCount(1);
  await expectNoOverflow(page);
  await notes.getByRole('button', { name: /^Borrar la nota del/ }).click();
  await page.getByRole('button', { name: 'Borrar la nota', exact: true }).click();
  await expect(page.getByText('Nota borrada.')).toBeVisible();
  await expect(notes).toHaveCount(0);

  await page.getByRole('link', { name: 'Logs' }).click();
  await expect(page.getByText('No hay errores registrados de esta cuenta.')).toBeVisible();
  await expect(page.getByText(name)).toBeVisible();
  await administrator.failure('A copy did not finish', 7, plant.id);
  await administrator.failure('POST /api/people', 1, plant.id);
  await administrator.failure('The charges were not reviewed', 2);
  await page.reload();
  const errors = page.getByRole('list', { name: 'Errores' }).getByRole('listitem');
  await expect(errors).toHaveCount(2);
  await expect(errors.filter({ hasText: 'Algo no se guardó' }).getByText('Usuarios')).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('searchbox', { name: 'Buscar' }).fill('copia');
  await expect(errors).toHaveCount(1);
  await expect(errors.getByRole('img', { name: 'Por resolver' })).toBeVisible();
  await errors.getByText('Una copia no terminó').click();
  await expect(errors.getByText(/The mail server did not answer/)).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'Resueltos 0' }).click();
  await expect(page.getByText('No hay ninguno así.')).toBeVisible();
  await page.getByRole('button', { name: 'Por resolver 2' }).click();
  await expect(errors).toHaveCount(1);
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  expect(problems).toEqual([]);
});
