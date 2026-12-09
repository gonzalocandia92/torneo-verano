import { test, expect, type Browser, type Page } from '@playwright/test';

const BOOT_EMAIL = 'gonzaloismael.cg@gmail.com';
const DELEGATE_EMAIL = 'delegado.regatas@example.com';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-torneo/databases/(default)/documents';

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

async function openAs(browser: Browser, path: string, email: string): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(path);
  await loginWithEmulatorGoogle(page, email);
  return page;
}

/** Admin seeds data and authorizes the delegate for Club Regatas. */
test.beforeAll(async ({ browser }) => {
  const admin = await openAs(browser, '/admin', BOOT_EMAIL);
  await expect(admin.getByText('Resumen y Seed').first()).toBeVisible({ timeout: 20_000 });

  await admin.getByRole('button', { name: 'Cargar Datos de Prueba' }).click();
  await expect(admin.getByText(/Datos de prueba cargados/i)).toBeVisible({ timeout: 60_000 });

  await admin
    .getByRole('button', { name: 'Delegados', exact: true })
    .locator('visible=true')
    .first()
    .click();
  await admin.locator('#del-email').fill(DELEGATE_EMAIL);
  await admin.locator('#del-equipo').selectOption('eq_regatas');
  await admin.getByRole('button', { name: 'Autorizar' }).click();
  await expect(admin.getByText(DELEGATE_EMAIL).first()).toBeVisible({ timeout: 15_000 });
  await admin.context().close();
});

test('delegado sin invitación no accede al portal', async ({ browser }) => {
  const page = await openAs(browser, '/delegado', 'sin.invitacion@example.com');
  await page.waitForTimeout(3000);
  await expect(page.getByText('Lista de Buena Fe', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Acceso restringido')).toBeVisible();
  await page.context().close();
});

test('delegado invitado: onboarding, solo ve su plantel y gestiona jugadores', async ({ browser }) => {
  const page = await openAs(browser, '/delegado', DELEGATE_EMAIL);
  await expect(page.getByText('Club Regatas').first()).toBeVisible({ timeout: 20_000 });

  // Sees its own roster and quota counter, never the rival's.
  await expect(page.getByText('Fernández').first()).toBeVisible();
  await expect(page.getByText('Díaz')).toHaveCount(0);
  await expect(page.getByText('Lista de Buena Fe abierta')).toBeVisible();
  await expect(page.getByText(/Jugadores inscriptos:/i)).toBeVisible();

  // Add a brand-new player.
  await page.locator('#del-pl-dni').fill('45000111');
  await page.locator('#del-pl-nombre').fill('Test');
  await page.locator('#del-pl-apellido').fill('Delegado');
  await page.locator('#del-pl-dorsal').fill('21');
  await page.locator('#del-pl-fnac').fill('2000-05-05');
  await page.getByRole('button', { name: 'Agregar a mi Lista' }).click();
  await expect(page.getByText('Jugador agregado correctamente')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Delegado, Test').or(page.getByText('Test Delegado')).first()).toBeVisible();

  // DNI already enrolled with another team in the same category -> clear conflict.
  await page.locator('#del-pl-dni').fill('37666777');
  await page.locator('#del-pl-nombre').fill('Otro');
  await page.locator('#del-pl-apellido').fill('Jugador');
  await page.locator('#del-pl-dorsal').fill('22');
  await page.locator('#del-pl-fnac').fill('1999-01-01');
  await page.getByRole('button', { name: 'Agregar a mi Lista' }).click();
  await expect(page.getByRole('alert')).toContainText(/Conflicto de DNI/i, { timeout: 15_000 });
  await expect(page.getByRole('alert')).toContainText(/Hind/i);

  // Edit dorsal and CONF of an existing player.
  await page.getByRole('button', { name: /Editar a .*Test/i }).first().click();
  await page.locator('#del-pl-dorsal').fill('33');
  await page.getByText('Es Confederado').click();
  await page.getByRole('button', { name: 'Guardar Cambios' }).click();
  await expect(page.getByText('Datos del jugador actualizados')).toBeVisible({ timeout: 15_000 });

  // Edit team profile in "Mi equipo" tab.
  await page.getByRole('button', { name: /Mi equipo/i }).click();
  await page.locator('#del-eq-descripcion').fill('Club histórico del verano actualizado por delegado.');
  await page.getByRole('button', { name: 'Guardar Perfil del Equipo' }).click();
  await expect(page.getByText(/Perfil de tu equipo actualizado/i)).toBeVisible({ timeout: 15_000 });

  await page.context().close();
});

test('delegado: planilla propia muestra su DNI y el del rival figura como Privado', async ({ browser }) => {
  const page = await openAs(browser, '/delegado', DELEGATE_EMAIL);
  await expect(page.getByText('Club Regatas').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Partidos y Planillas/i }).click();
  await page.getByRole('button', { name: 'Ver Planilla' }).first().click();
  const body = page.locator('body');
  await expect(body).toContainText('Privado');
  await expect(body).not.toContainText('37666777'); // rival DNI never exposed
  await page.context().close();
});

test('delegado: tras la fecha límite pasa a solo lectura', async ({ browser, request }) => {
  const auth = { Authorization: 'Bearer owner' };
  const list = await request.get(`${FS}/torneos`, { headers: auth });
  const torneoName = (await list.json()).documents[0].name as string;
  const torneoId = torneoName.split('/').pop() as string;
  await request.patch(`${torneoName.replace(/^.*\/documents/, FS)}?updateMask.fieldPaths=fecha_limite_lista`, {
    headers: auth,
    data: { fields: { fecha_limite_lista: { timestampValue: '2020-01-01T00:00:00Z' } } },
  });
  await request.patch(`${FS}/public_snapshots/${torneoId}?updateMask.fieldPaths=torneo.fecha_limite_lista`, {
    headers: auth,
    data: {
      fields: {
        torneo: {
          mapValue: {
            fields: {
              fecha_limite_lista: { stringValue: '2020-01-01T00:00:00.000Z' },
            },
          },
        },
      },
    },
  });

  const page = await openAs(browser, '/delegado', DELEGATE_EMAIL);
  await expect(page.getByText(/Solo lectura/i).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Agregar jugador por DNI')).toHaveCount(0);
  await page.context().close();
});
