import { expect, type Page, test } from '@playwright/test';
import { type TrainingQueue, trainingQueueSchema } from '@radarepp/schema';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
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
let company: Awaited<ReturnType<typeof newCompany>>;

test.beforeAll(async () => {
  administrator = await newAdministrator(name);
  company = await newCompany(name);
});

test.afterAll(async () => {
  await company.remove();
  await administrator.remove();
});

/** Someone invented, with helmet and vest. */
const worker = (color: string) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1200">
      <rect width="600" height="1200" fill="#c9d2d1"/>
      <path d="M200 210a100 100 0 0 1 200 0z" fill="${color}"/>
      <circle cx="300" cy="260" r="75" fill="#c98f63"/>
      <rect x="190" y="350" width="220" height="360" rx="40" fill="#d3f91d"/>
      <path d="M190 710h95v380h-95zM315 710h95v380h-95z" fill="#2e5a78"/>
      <path d="M170 1090h115v50H170zM315 1090h115v50H315z" fill="#84532a"/>
    </svg>`),
  )
    .jpeg()
    .toBuffer();

/** From one corner to the other, as parts of the picture. */
async function draw(page: Page, from: [number, number], to: [number, number]) {
  const picture = page.getByAltText('Foto de la estación por marcar');
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(600);
  const box = await picture.boundingBox();
  if (!box) throw new Error('There is no picture');
  const at = ([x, y]: [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 5 });
  await page.mouse.up();
}

test('el administrador de RadarEPP marca una foto, descarta otra y las descarga', async ({
  page,
}) => {
  const { id: person } = await company.person('Persona Inventada', {});
  await company.trainingPicture(person, await worker('#ffc21a'));
  await company.trainingPicture(person, await worker('#e5301f'));
  // Other journeys and the example plant keep pictures too.
  await page.route('**/api/administration/training', async (route) => {
    const answer = await route.fetch();
    const all = trainingQueueSchema.parse(await answer.json());
    const pictures = all.pictures.filter(({ companyId }) => companyId === company.id);
    const own: TrainingQueue = { ...all, waiting: pictures.length, pictures };
    await route.fulfill({ json: own });
  });

  await page.goto('/');
  await enterPassword(page, administrator.email, administrator.password);
  await enrol(page, administrator.password);
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  const problems = watch(page);
  const opened = page.waitForResponse(/administration\/training\/.+\/.+/);
  await page.getByRole('link', { name: 'Fotos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fotos', exact: true })).toBeVisible();
  expect((await opened).headers()['cache-control']).toContain('no-store');
  await expect(page.getByText('2 por marcar')).toBeVisible();
  await expect(page.getByText('El modelo dudó')).toBeVisible();
  await expect(page.getByText(/^Vio: chaleco/)).toBeVisible();
  await expect(page.getByText('Persona Inventada')).toHaveCount(0);

  const save = page.getByRole('button', { name: 'Guardar y seguir' });
  await expect(save).toBeDisabled();
  await draw(page, [0.3, 0.08], [0.7, 0.2]);
  await page.getByRole('button', { name: 'Chaleco', exact: true }).click();
  await draw(page, [0.72, 0.6], [0.3, 0.28]);
  await page.getByRole('button', { name: 'Sin guantes' }).click();
  await draw(page, [0.1, 0.5], [0.25, 0.6]);
  const marks = page.getByRole('list', { name: 'Marcas de esta foto' });
  await expect(marks.getByRole('listitem')).toHaveCount(3);
  // A touch does not draw anything.
  await draw(page, [0.5, 0.5], [0.5, 0.5]);
  await expect(marks.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Quitar: Sin guantes' }).click();
  await expect(marks.getByRole('listitem')).toHaveCount(2);
  await expectNoOverflow(page);

  const saved = page.waitForRequest((request) => request.method() === 'PUT');
  await save.click();
  const sent = ((await saved).postDataJSON() as { marks: { item: string; box: number[] }[] }).marks;
  expect(sent.map(({ item }) => item)).toEqual(['helmet', 'vest']);
  [0.3, 0.28, 0.42, 0.32].forEach((part, i) => {
    expect(sent[1]?.box[i]).toBeCloseTo(part, 1);
  });
  await expect(page.getByText('Guardada.')).toBeVisible();
  await expect(page.getByText('1 por marcar')).toBeVisible();

  await page.getByRole('button', { name: 'Anterior' }).click();
  await expect(marks.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Dejar para después' }).click();
  await page.getByRole('button', { name: 'Descartar', exact: true }).click();
  await expect(page.getByText(/no se puede recuperar/)).toBeVisible();
  await page.getByRole('button', { name: 'Descartar la foto' }).click();
  await expect(page.getByText('Foto descartada y borrada.')).toBeVisible();
  await expect(page.getByText(/No hay fotos por marcar/)).toBeVisible();
  await expectNoOverflow(page);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Descargar para entrenar' }).click();
  expect((await download).suggestedFilename()).toMatch(/^radarepp-fotos-[\d-]+\.zip$/);
  expect(problems).toEqual([]);
});

test('el administrador de una planta no tiene esa pantalla', async ({ page }) => {
  await page.goto(company.at('/'));
  await enterPassword(page, company.email, company.password);
  await expect(page.getByRole('link', { name: 'Hoy' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fotos', exact: true })).toHaveCount(0);
  const status = (path: string) =>
    page.evaluate(async (address) => (await fetch(address)).status, company.at(path));
  expect(await status('/api/administration/training')).toBe(403);
  expect(await status('/api/administration/training/file')).toBe(403);
});
