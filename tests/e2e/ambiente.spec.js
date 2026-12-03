// Issue #18: el sitio de pruebas avisa que los pagos no son reales y guarda el
// carrito aparte del de producción; producción no muestra el aviso. 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.SISA_CAPTURAS;

async function agregarRemera(page) {
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await page.locator('#talles label').filter({ has: page.locator('input[value="S"]') }).click();
  await page.locator('#agregar').click();
}

test('pruebas: franja de aviso arriba de todo y carrito con clave propia', async ({ page }, info) => {
  await prepararSitio(page, CATALOGO, 'pruebas');
  await page.goto(`${ORIGEN}index.html`);
  const aviso = page.locator('body > .aviso-ambiente');
  await expect(aviso).toHaveText('Ambiente de pruebas: los pagos no son reales y los pedidos no se envían.');
  expect(await page.evaluate(() => document.body.firstElementChild.className)).toBe('aviso-ambiente');
  // El botón de arrepentimiento sigue a la vista en la primera pantalla.
  const arrep = page.locator('.franja a');
  const caja = await arrep.boundingBox();
  expect(caja.y + caja.height).toBeLessThanOrEqual(page.viewportSize().height);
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
  await expect(page.locator('.franja a')).toBeVisible();
  await expect(page.locator('.aviso-ambiente')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/produccion-${page.viewportSize().width}.png` });
  await agregarRemera(page);
  expect(await page.evaluate(() => localStorage.getItem('sisa-pruebas-carrito'))).toBeNull();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('sisa-carrito')))).toHaveLength(1);
});
