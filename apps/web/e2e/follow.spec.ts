import { expect, test } from '@playwright/test';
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
  await plant.device('Portería norte');

  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  const problems = watch(page);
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
  expect(problems).toEqual([]);
});
