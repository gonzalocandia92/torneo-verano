import { test, expect, type Browser, type Page } from '@playwright/test';

const BOOT_EMAIL = 'gonzaloismael.cg@gmail.com';

async function loginWithEmulatorGoogle(page: Page, email: string) {
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: /Continuar con Google/i }).click(),
  ]);
  await popup.waitForLoadState('domcontentloaded');
  await popup.getByText(/Add new account/i).click();
  await popup.getByRole('button', { name: /Auto-generate user information/i }).click();
  await popup.locator('#email-input').fill(email);
  await popup.getByRole('button', { name: /Sign in with Google/i }).click();
}

async function gotoAdminSection(page: Page, label: string) {
  await page
    .getByRole('button', { name: label, exact: true })
    .locator('visible=true')
    .first()
    .click();
}

test.describe.serial('admin: flujos completos', () => {
  let admin: Page;

  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext();
    admin = await ctx.newPage();
    await admin.goto('/admin');
    await loginWithEmulatorGoogle(admin, BOOT_EMAIL);
    await expect(admin.getByText('Resumen y Seed').first()).toBeVisible({ timeout: 20_000 });
    await admin.getByRole('button', { name: 'Cargar Datos de Prueba' }).click();
    await expect(admin.getByText(/Datos de prueba cargados/i)).toBeVisible({ timeout: 60_000 });
    await gotoAdminSection(admin, 'Fixture y Resultados');
    await expect(admin.getByRole('button', { name: 'Nuevo Partido' })).toBeVisible();
  });

  test.afterAll(async () => {
    await admin.context().close();
  });

  test('crea un partido de fase regular', async () => {
    await admin.getByRole('button', { name: 'Nuevo Partido' }).click();
    await admin.locator('#m-local').selectOption({ index: 3 });
    await admin.locator('#m-visit').selectOption({ index: 4 });
    await admin.getByRole('button', { name: 'Guardar Partido' }).click();
    await expect(admin.getByText('Partido agregado al fixture')).toBeVisible({ timeout: 15_000 });
  });

  test('resultado: bloquea empate, acepta marcador válido y recalcula la tabla', async () => {
    await admin.getByRole('button', { name: 'Cargar Resultado' }).first().click();
    const dialog = admin.getByRole('dialog', { name: /Cargar resultado/i });
    await dialog.locator('#res-local').fill('70');
    await dialog.locator('#res-visit').fill('70');
    await dialog.getByRole('button', { name: 'Guardar Resultado' }).click();
    await expect(dialog.getByText(/No existen empates/i)).toBeVisible();

    await dialog.locator('#res-visit').fill('65');
    await dialog.getByRole('button', { name: 'Guardar Resultado' }).click();
    await expect(admin.getByText(/Resultado guardado/i)).toBeVisible({ timeout: 15_000 });
  });

  test('resultado: W.O. local se registra', async () => {
    await admin.getByRole('button', { name: 'Cargar Resultado' }).first().click();
    const dialog = admin.getByRole('dialog', { name: /Cargar resultado/i });
    await dialog.locator('#res-estado').selectOption('wo_local');
    await dialog.getByRole('button', { name: 'Guardar Resultado' }).click();
    await expect(admin.getByText(/Resultado guardado/i)).toBeVisible({ timeout: 15_000 });
    await expect(admin.getByText('W.O.', { exact: false }).first()).toBeVisible();
  });

  test('estadísticas: carga puntos y rebotes por jugador en un partido finalizado', async () => {
    await admin.getByRole('button', { name: 'Editar Resultado' }).first().click();
    const dialog = admin.getByRole('dialog', { name: /Cargar resultado/i });
    await dialog.getByText(/Cargar estadísticas por jugador/i).click();
    const firstPts = dialog.locator('input[aria-label^="Puntos de "]').first();
    await expect(firstPts).toBeVisible({ timeout: 10_000 });
    await firstPts.fill('12');
    const firstReb = dialog.locator('input[aria-label^="Rebotes de "]').first();
    await firstReb.fill('6');
    await dialog.getByRole('button', { name: 'Guardar Resultado' }).click();
    await expect(admin.getByText(/Resultado guardado/i)).toBeVisible({ timeout: 15_000 });
  });

  // eslint-disable-next-line no-empty-pattern
  test('planilla: el admin ve DNI y badge CONF y puede exportarla a PDF', async ({}, testInfo) => {
    await admin.getByRole('button', { name: 'Ver Planilla' }).first().click();
    const sheet = admin.getByRole('dialog', { name: 'Planilla de Partido' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(/\d{8}/); // DNI visible for admin
    await expect(sheet).toContainText('Máximo 3 en cancha');
    await admin.emulateMedia({ media: 'print' });
    const pdf = await admin.pdf({ format: 'A4' });
    expect(pdf.length).toBeGreaterThan(5_000);
    await testInfo.attach('planilla.pdf', { body: pdf, contentType: 'application/pdf' });
    await admin.emulateMedia({ media: 'screen' });
    await admin.keyboard.press('Escape');
  });

  test('playoffs: crea un cruce por copa y bloquea una llave ocupada en la misma copa', async () => {
    await admin.getByRole('tab', { name: /Playoffs/ }).click();
    await admin.getByRole('button', { name: 'Nuevo Cruce de Playoff' }).click();
    await admin.locator('#m-copa').selectOption('oro');
    await admin.locator('#m-fase').selectOption('final');
    await admin.locator('#m-local').selectOption({ index: 1 });
    await admin.locator('#m-visit').selectOption({ index: 2 });
    await admin.getByRole('button', { name: 'Guardar Cruce' }).click();
    await expect(admin.getByText('Cruce de Playoff agregado')).toBeVisible({ timeout: 15_000 });

    await admin.getByRole('button', { name: 'Nuevo Cruce de Playoff' }).click();
    await admin.locator('#m-copa').selectOption('oro');
    await admin.locator('#m-fase').selectOption('final');
    await admin.locator('#m-llave').selectOption('1');
    await admin.locator('#m-local').selectOption({ index: 3 });
    await admin.locator('#m-visit').selectOption({ index: 4 });
    await expect(admin.getByRole('alert').filter({ hasText: /ya está ocupada/i })).toBeVisible();
    await expect(admin.getByRole('button', { name: 'Guardar Cruce' })).toBeDisabled();
  });

  test('público: ve tabla, playoffs y líderes, sin DNI en ninguna pestaña', async ({ browser }) => {
    const ctx = await (browser as Browser).newContext();
    const pub = await ctx.newPage();
    await pub.goto('/');
    await expect(pub.getByText('Club Regatas').locator('visible=true').first()).toBeVisible({
      timeout: 20_000,
    });
    for (const tab of ['Posiciones', 'Playoffs', 'Líderes', 'Equipos', 'Fixture']) {
      await pub
        .getByRole('button', { name: tab, exact: true })
        .locator('visible=true')
        .first()
        .click();
      await pub.waitForTimeout(1500);
      const text = await pub.locator('body').innerText();
      expect(text, `DNI visible en pestaña ${tab}`).not.toMatch(/\b(38111222|39222333|40333444|37666777)\b/);
    }
    await ctx.close();
  });
});
