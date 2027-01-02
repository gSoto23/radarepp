import { expect, test } from '@playwright/test';
import { systemErrorsSchema } from '@radarepp/schema';
import { randomUUID } from 'node:crypto';
import { enrol, enterPassword, expectNoOverflow, newAdministrator, watch } from './manager.js';

const name = `Planta ${randomUUID().slice(0, 8)}`;
let administrator: Awaited<ReturnType<typeof newAdministrator>>;

test.beforeAll(async () => {
  administrator = await newAdministrator(name);
});

test.afterAll(async () => {
  await administrator.remove();
});

test('el administrador de RadarEPP ve si todo funciona y resuelve un error', async ({ page }) => {
  await administrator.failure('A notice of a charge was not sent', 7);
  await administrator.failure('GET /api/people/:id', 1);
  // Other journeys may leave theirs.
  await page.route('**/api/administration/system/errors', async (route) => {
    const { errors } = systemErrorsSchema.parse(await (await route.fetch()).json());
    await route.fulfill({ json: { errors: errors.filter(({ source }) => source === name) } });
  });

  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  const problems = watch(page);
  await page
    .getByRole('region', { name: 'Por hacer' })
    .getByRole('link', { name: /Errores del sistema\s*2/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Estado del sistema' })).toBeVisible();

  const needs = page.getByRole('list', { name: 'Lo que necesita para trabajar' });
  for (const part of ['Base de datos', 'Archivos', 'Correo']) {
    const line = needs.getByRole('listitem').filter({ hasText: part });
    await expect(line.getByText('Responde', { exact: true })).toBeVisible();
  }
  await expect(needs.getByText(/% lleno/)).toBeVisible();
  await expect(needs.getByText(/Hay que encenderla antes del primer dato real/)).toBeVisible();

  const mail = page.getByRole('listitem').filter({ hasText: 'No salió el aviso de un cobro' });
  await expect(mail.getByText(/^7 veces, la última el/)).toBeVisible();
  await mail.getByText('Ver el detalle').click();
  await expect(mail.getByText(/The mail server did not answer/)).toBeVisible();
  await expectNoOverflow(page);
  await mail.getByRole('button', { name: /^Ya está resuelto/ }).click();
  await expect(mail).toHaveCount(0);
  await expect(page.getByText('Resuelto. Si vuelve a pasar, sale otra vez.')).toBeVisible();

  await page.goto('/configuracion');
  await expect(
    page.getByRole('navigation', { name: 'Configuración' }).getByText('1 error por resolver'),
  ).toBeVisible();
  await expectNoOverflow(page);
  expect(problems).toEqual([]);
});
