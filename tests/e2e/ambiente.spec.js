// Issue #18 y #85: el sitio publica un solo ambiente en la raíz. En pruebas
// (UAT preproductiva) se ve como la versión final, sin franja de aviso, pero
// guarda el carrito con su propia clave para no cruzarse con producción. 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.SISA_CAPTURAS;

async function agregarRemera(page) {
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await page.locator('#talles label').filter({ has: page.locator('input[value="S"]') }).click();
  await page.locator('#agregar').click();
}

test('#85 pruebas: sin franja de aviso, igual que la tienda final, y carrito con clave propia', async ({ page }) => {
  await prepararSitio(page, CATALOGO, 'pruebas');
  await page.goto(`${ORIGEN}index.html`);
  await expect(page.locator('.franja .anuncios')).toBeVisible();
  await expect(page.getByText('Ambiente de pruebas')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.firstElementChild.className)).not.toBe('aviso-ambiente');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/pruebas-${page.viewportSize().width}.png` });

  await agregarRemera(page);
  const guardado = await page.evaluate(() => [localStorage.getItem('sisa-pruebas-carrito'), localStorage.getItem('sisa-carrito')]);
  expect(JSON.parse(guardado[0])).toEqual([{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]);
  expect(guardado[1]).toBeNull();
});

test('producción: sin aviso y carrito con la clave de siempre', async ({ page }) => {
  await prepararSitio(page, CATALOGO, 'produccion');
  await page.goto(`${ORIGEN}index.html`);
  await expect(page.locator('.franja .anuncios')).toBeVisible();
  await expect(page.getByText('Ambiente de pruebas')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/produccion-${page.viewportSize().width}.png` });
  await agregarRemera(page);
  expect(await page.evaluate(() => localStorage.getItem('sisa-pruebas-carrito'))).toBeNull();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('sisa-carrito')))).toHaveLength(1);
});
