// Issue #71: una dirección que no existe muestra la página 404 de SISA, también
// en /pruebas/ y en subcarpetas, con links que llevan al ambiente correcto.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${page.viewportSize().width}.png`), fullPage: true });
}

test('una dirección que no existe muestra la página de SISA con links a Prendas y al inicio', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  const respuesta = await page.goto(`${ORIGEN}blusas.html`);
  expect(respuesta.status()).toBe(404);
  await expect(page).toHaveTitle('No encontramos esta página | SISA');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos esta página');
  const main = page.locator('main');
  await expect(main.getByRole('link', { name: 'Ver prendas' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Ir al inicio' })).toBeVisible();
  await expect(page.locator('.franja a')).toHaveText('Botón de arrepentimiento');
  await expect(page.locator('#pie a').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await capturar(page, 'no-encontrada');
  await main.getByRole('link', { name: 'Ver prendas' }).click();
  await expect(page).toHaveURL(`${ORIGEN}prendas.html`);
});

test('en una subcarpeta inexistente los links y estilos siguen apuntando a la raíz', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}a/b/c`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos esta página');
  // Si la hoja de estilos no cargó, el pie no tendría su fondo.
  const fondo = await page.locator('#pie').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(fondo).not.toBe('rgba(0, 0, 0, 0)');
  await expect(page.locator('main').getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', 'index.html');
  expect(await page.locator('main').getByRole('link', { name: 'Ir al inicio' }).evaluate((a) => a.href)).toBe(`${ORIGEN}index.html`);
});

test('en /pruebas/ la 404 queda en el ambiente de pruebas', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}pruebas/blusas.html`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos esta página');
  await expect(page.getByText('Ambiente de pruebas: los pagos no son reales')).toBeVisible();
  expect(await page.locator('main').getByRole('link', { name: 'Ver prendas' }).evaluate((a) => a.href)).toBe(`${ORIGEN}pruebas/prendas.html`);
  await capturar(page, 'no-encontrada-pruebas');
});

// Issue #80: la demo de diseño se borró; sus direcciones muestran la 404 de SISA.
test('la demo /newDesign/ ya no existe y muestra la 404, también en /pruebas/', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  for (const ruta of ['newDesign/', 'newDesign/prendas.html', 'pruebas/newDesign/']) {
    const respuesta = await page.goto(`${ORIGEN}${ruta}`);
    expect(respuesta.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos esta página');
  }
});
