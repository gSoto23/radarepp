import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readMail } from '../../api/test/mailbox.js';
import { enrol, enterPassword, expectNoOverflow, newAdministrator } from './manager.js';

const name = `Planta ${randomUUID().slice(0, 8)}`;
const slug = name.toLowerCase().replace(' ', '-');
let administrator: Awaited<ReturnType<typeof newAdministrator>>;

test.beforeAll(async () => {
  administrator = await newAdministrator(name);
});

test.afterAll(() => administrator.remove());

test('el administrador activa una cuenta, invita a su administrador y la apaga', async ({
  page,
  browser,
}) => {
  const email = `${randomUUID()}@planta-ejemplo.test`;
  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await page.getByRole('link', { name: 'Cuentas', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cuentas' })).toBeVisible();
  await expectNoOverflow(page);

  await page.getByRole('link', { name: 'Agregar' }).click();
  await page.getByLabel('Nombre de la cuenta').fill(name);
  await expect(page.getByLabel('Dirección de la cuenta')).toHaveValue(slug);
  await page.getByRole('button', { name: 'Activar la cuenta' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: 'Invitar' }).click();
  await page.getByLabel('Nombre completo').fill('Marco Solano');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Salud ocupacional').check();
  await page.getByRole('button', { name: 'Mandar la invitación' }).click();
  await expect(page.getByText(`Le mandamos la invitación a ${email}.`)).toBeVisible();
  await expect(page.getByText('Todavía no aceptó la invitación')).toBeVisible();
  await expectNoOverflow(page);

  await page.getByRole('link', { name: 'Poner precio' }).click();
  await expect(page.getByRole('heading', { name: `Precio de ${name}` })).toBeVisible();
  for (const price of await page.getByLabel('Precio (₡)').all()) await price.fill('25000');
  await page.getByLabel('Portero con celular').check();
  await page.getByLabel(/^Revisión con portero/).fill('10000');
  await expect(page.locator('.bill .total')).toHaveText(/35[^\d]000/);
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'Guardar el precio' }).click();
  await expect(page.getByRole('link', { name: 'Cambiar el precio' })).toBeVisible();

  await administrator.charge(name);
  await page.getByRole('link', { name: 'Cobros', exact: true }).click();
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await page.getByLabel('Número de factura').fill('F-0001');
  await page.getByRole('button', { name: 'Guardar el número' }).click();
  await expect(page.getByText('Factura guardada.')).toBeVisible();
  await page.getByLabel(/^Monto/).fill('15000');
  await page.getByRole('button', { name: 'Anotar el pago' }).click();
  await expect(page.getByRole('button', { name: /^Quitar el pago/ })).toBeVisible();
  await expect(page.getByLabel(/^Monto/)).toHaveValue('20000');
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'Anotar el pago' }).click();
  await expect(page.locator('main').getByText('Pagado', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Configuración' }).click();
  // A phone shows the list, and then one topic.
  const topics = page.getByRole('navigation', { name: 'Configuración' });
  await topics.getByRole('link', { name: /Precios sugeridos/ }).click();
  await expect(page.getByRole('heading', { name: 'Precios sugeridos' })).toBeVisible();
  await expectNoOverflow(page);
  await page.goto('/configuracion/administradores');
  await expect(page.getByText(administrator.email)).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('link', { name: 'Cuentas', exact: true }).click();
  await page.getByRole('link', { name: new RegExp(name) }).click();

  const [mail = ''] = await readMail(`http://127.0.0.1:${process.env.MAIL_PORT ?? ''}`, email);
  const outside = await browser.newContext(test.info().project.use);
  const manager = await outside.newPage();
  await manager.goto(/http\S+\/clave#\S+/.exec(mail)?.[0] ?? '');
  expect(new URL(manager.url()).pathname).toBe(`/${slug}/clave`);
  await manager.getByLabel('Contraseña nueva').fill(administrator.password);
  await manager.getByRole('button', { name: 'Guardar la contraseña' }).click();
  await manager.getByRole('link', { name: 'Ir a la entrada' }).click();
  await enterPassword(manager, email, administrator.password);
  await expect(manager.getByRole('link', { name: 'Hoy' })).toBeVisible();

  await page.getByRole('button', { name: 'Apagarla' }).click();
  await page.getByRole('button', { name: 'Apagar la cuenta' }).click();
  await expect(page.getByText('Sus administradores no pueden entrar.')).toBeVisible();
  await manager.reload();
  await expect(manager.getByRole('link', { name: 'Hoy' })).toBeHidden();
  await expect(manager.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();

  // Who runs the platform still enters, and comes back.
  await page.getByRole('link', { name: 'Entrar a la cuenta' }).click();
  await expect(page).toHaveURL(`/${slug}/hoy`);
  await page.goto(`/${slug}/ajustes/cuenta`);
  await page.locator('main').getByRole('link', { name: 'Todas las cuentas' }).last().click();
  await expect(page.getByRole('heading', { name: 'Cuentas' })).toBeVisible();
  await outside.close();
});
