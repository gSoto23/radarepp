import { expect, type Page, test } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { readMail } from '../../api/test/mailbox.js';
import {
  enrol,
  enterPassword,
  expectNoOverflow,
  newAdministrator,
  newCompany,
  newTeamMember,
  watch,
} from './manager.js';

const name = `Planta ${randomUUID().slice(0, 8)}`;
let administrator: Awaited<ReturnType<typeof newAdministrator>>;
let plant: Awaited<ReturnType<typeof newCompany>>;
let support: Awaited<ReturnType<typeof newTeamMember>>;
let billing: Awaited<ReturnType<typeof newTeamMember>>;

test.beforeAll(async () => {
  administrator = await newAdministrator(name);
  plant = await newCompany(name);
  support = await newTeamMember('support');
  billing = await newTeamMember('billing');
});

test.afterAll(async () => {
  await support.remove();
  await billing.remove();
  await plant.remove();
  await administrator.remove();
});

const menu = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).getByRole('link').filter({ hasText: /\S/ });

test('el súper administrador invita a alguien al equipo, que escoge su contraseña', async ({
  page,
  browser,
}) => {
  const email = `${randomUUID()}@radarepp.test`;
  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  const problems = watch(page);
  await page.goto('/configuracion/equipo');
  await page.getByRole('button', { name: 'Invitar' }).click();
  await page.getByLabel('Nombre completo').fill('Persona Invitada');
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('radio', { name: /Soporte/ }).check();
  await expectNoOverflow(page);
  await page.getByRole('button', { name: 'Mandar la invitación' }).click();
  await expect(page.getByText(`Le mandamos la invitación a ${email}.`)).toBeVisible();

  const [mail = ''] = await readMail(`http://127.0.0.1:${process.env.MAIL_PORT ?? ''}`, email);
  const outside = await browser.newContext(test.info().project.use);
  const invited = await outside.newPage();
  await invited.goto(/http\S+\/clave#\S+/.exec(mail)?.[0] ?? '');
  const password = randomBytes(12).toString('hex');
  await invited.getByLabel('Contraseña nueva').fill(password);
  await invited.getByRole('button', { name: 'Guardar la contraseña' }).click();
  await invited.getByRole('link', { name: 'Ir a la entrada' }).click();
  await enterPassword(invited, email, password);
  await enrol(invited, password);
  await expect(invited.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await outside.close();

  await page.reload();
  const line = page.getByRole('listitem').filter({ hasText: email });
  await line.getByRole('button', { name: 'Cambiar el acceso de Persona Invitada' }).click();
  await line.getByRole('button', { name: 'Pasar a Cobros' }).click();
  await expect(page.getByText('Persona Invitada ahora es de Cobros.')).toBeVisible();
  await line.getByRole('button', { name: 'Cambiar el acceso de Persona Invitada' }).click();
  await line.getByRole('button', { name: 'Quitar' }).click();
  await line.getByRole('button', { name: 'Quitar el acceso' }).click();
  await expect(page.getByText('Persona Invitada ya no puede entrar.')).toBeVisible();
  await expect(line).toHaveCount(0);
  await expectNoOverflow(page);
  expect(problems).toEqual([]);
});

test('soporte sigue las cuentas, sin cobros ni entrar a ninguna', async ({ page }) => {
  await plant.device('Portería norte', { silent: 40 });
  await page.goto('/');
  await enterPassword(page, support.email, support.password);
  await enrol(page, support.password);
  // A request that the server refuses would be a problem here.
  const problems = watch(page);
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await expect(menu(page)).toHaveText([/Inicio/, /Cuentas/, /Estaciones/, /Configuración/]);
  await expect(page.getByText('Revisiones en 7 días')).toBeVisible();
  await expect(page.getByText('Por cobrar')).toHaveCount(0);
  await expectNoOverflow(page);

  await page.goto('/cuentas');
  await expect(page.getByRole('link', { name: 'Agregar' })).toHaveCount(0);
  await expectNoOverflow(page);
  await page.getByPlaceholder('Nombre o dirección').fill(name);
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name: 'Administradores' })).toBeVisible();
  await expect(page.getByText('Portería norte')).toBeVisible();
  for (const text of ['Entrar a la cuenta', 'Apagarla', 'Invitar', 'Cobros', 'Datos']) {
    await expect(page.locator('main').getByText(text, { exact: true })).toHaveCount(0);
  }
  await page.getByLabel('Nota nueva').fill('Llamar el martes');
  await page.getByRole('button', { name: 'Guardar la nota' }).click();
  await expect(page.getByText('Nota guardada.')).toBeVisible();
  await expectNoOverflow(page);

  await page.goto('/cobros');
  await expect(page).toHaveURL(/\/inicio$/);
  await page.goto('/configuracion/equipo');
  await expect(page).toHaveURL(/\/configuracion$/);
  await expect(page.getByText('Precios sugeridos')).toHaveCount(0);
  await expectNoOverflow(page);
  expect(problems).toEqual([]);
});

test('cobros anota un pago, y no ve cuentas ni estaciones', async ({ page }) => {
  await administrator.charge(name);
  await page.goto('/');
  await enterPassword(page, billing.email, billing.password);
  await enrol(page, billing.password);
  const problems = watch(page);
  await expect(page.getByRole('heading', { name: 'Cobros' })).toBeVisible();
  await expect(menu(page)).toHaveText([/Cobros/, /Configuración/]);
  await expect(page.getByText('Cuentas sin precio')).toHaveCount(0);
  await expectNoOverflow(page);
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expect(page.getByRole('button', { name: 'Anular este cobro' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Anotar el pago' }).click();
  await expect(page.locator('main').getByText('Pagado', { exact: true })).toBeVisible();
  await expectNoOverflow(page);
  await page.goto('/cuentas');
  await expect(page).toHaveURL(/\/cobros$/);
  await page.goto('/configuracion');
  await expect(page.getByText('Estado del sistema')).toHaveCount(0);
  await expectNoOverflow(page);
  expect(problems).toEqual([]);
});
