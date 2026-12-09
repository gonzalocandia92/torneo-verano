import { test, expect, type Page } from '@playwright/test';

const BOOT_EMAIL = 'gonzaloismael.cg@gmail.com';

/** Logs in through the Firebase Auth emulator's fake Google popup. */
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

test('espectador anónimo: portal público carga sin errores de consola', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
  await page.waitForTimeout(4000);
  expect(errors.filter((e) => !/favicon/i.test(e))).toEqual([]);
});

test('intruso: /admin sin sesión muestra login, no el panel', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('button', { name: /Continuar con Google/i })).toBeVisible();
  await expect(page.getByText('Resumen y Seed')).toHaveCount(0);
});

test('admin: el email bootstrap entra al panel y una cuenta ajena no', async ({ page, browser }) => {
  await page.goto('/admin');
  await loginWithEmulatorGoogle(page, BOOT_EMAIL);
  await expect(page.getByText('Resumen y Seed').first()).toBeVisible({ timeout: 20_000 });

  const ctx = await browser.newContext();
  const intruder = await ctx.newPage();
  await intruder.goto('/admin');
  await loginWithEmulatorGoogle(intruder, 'intruso@example.com');
  await intruder.waitForTimeout(3000);
  await expect(intruder.getByText('Resumen y Seed')).toHaveCount(0);
  await ctx.close();
});
