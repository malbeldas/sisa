// Issue #72: desde 768 px la ficha va en dos columnas (fotos a la izquierda,
// datos a la derecha) y "Agregar al carrito" queda en su lugar, no fijo.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${page.viewportSize().width}.png`) });
}

const columnas = (page) => page.locator('#ficha').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
const fijo = (page) => page.locator('.ficha__accion').evaluate((el) => getComputedStyle(el).position === 'fixed');

test.beforeEach(async ({ page }) => { await prepararSitio(page, CATALOGO); });

for (const ancho of [768, 1023]) {
  test(`a ${ancho} px: nombre, precio, talles y botón en la primera pantalla, junto a la foto`, async ({ page }, info) => {
    test.skip(info.project.name !== 'celular', 'el ancho lo fija el test');
    await page.setViewportSize({ width: ancho, height: 1024 });
    await page.goto(`${ORIGEN}prenda.html?id=P1`);
    const nombre = page.getByRole('heading', { level: 1, name: 'Remera de lino' });
    await expect(nombre).toBeInViewport();
    await expect(page.locator('#precio')).toBeInViewport();
    await expect(page.locator('#talles')).toBeInViewport();
    await expect(page.locator('#agregar')).toBeInViewport();
    expect(await columnas(page)).toBe(2);
    expect(await fijo(page)).toBe(false);
    const foto = await page.locator('.fotos__img').first().boundingBox();
    const datos = await nombre.boundingBox();
    expect(datos.x).toBeGreaterThanOrEqual(foto.x + foto.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (ancho === 768) await capturar(page, 'ficha');
  });
}

test('en celular sigue en una columna con el botón fijo; en escritorio, igual que antes', async ({ page }, info) => {
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.getByRole('heading', { level: 1, name: 'Remera de lino' })).toBeVisible();
  const celular = info.project.name === 'celular';
  expect(await columnas(page)).toBe(celular ? 1 : 2);
  expect(await fijo(page)).toBe(celular);
  if (!celular) {
    const gap = await page.locator('#ficha').evaluate((el) => getComputedStyle(el).columnGap);
    expect(gap).toBe('48px');
  }
  await capturar(page, 'ficha');
});
