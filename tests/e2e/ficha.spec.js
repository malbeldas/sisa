// Issue #8: criterios de aceptación de la ficha de prenda, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const ficha = (id) => `${ORIGEN}prenda.html?id=${id}`;
const boton = (page) => page.locator('#agregar');
const talle = (page, t) => page.locator('#talles label').filter({ has: page.locator(`input[value="${t}"]`) });
const carrito = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sisa-carrito') || '[]'));
const panel = (page) => page.getByRole('dialog', { name: 'Tu carrito' });
// #58: al agregar se abre el carrito; se cierra para seguir en la ficha.
async function cerrarCarrito(page) {
  await expect(panel(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await prepararSitio(page, CATALOGO);
});

test('se llega a la ficha desde la card del catálogo', async ({ page }) => {
  await page.goto(`${ORIGEN}prendas.html`);
  await page.getByRole('link', { name: 'Pantalón recto' }).click();
  await expect(page).toHaveURL(/prenda\.html\?id=P2$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pantalón recto' })).toBeVisible();
});

test('escenario 1: fotos verticales, nombre, precio, descripción, talles S, M y L y guía de medidas', async ({ page }) => {
  await page.goto(ficha('P1'));
  await expect(page.getByRole('heading', { level: 1, name: 'Remera de lino' })).toBeVisible();
  await expect(page).toHaveTitle('Remera de lino | SISA');
  await expect(page.locator('#precio')).toHaveText('$ 25.000');

  const fotos = page.locator('#fotos img');
  await expect(fotos).toHaveCount(2);
  await expect(fotos.first()).toHaveAttribute('alt', 'Remera de lino, foto 1 de 2');
  const caja = await fotos.first().boundingBox();
  expect(caja.height / caja.width).toBeCloseTo(1.25, 2);

  await expect(page.locator('#descripcion')).toContainText('S: busto 92 cm, largo 64 cm');
  await expect(page.locator('#talles .talle__chip')).toHaveText(['S', 'M', 'L']);
  await expect(page.getByRole('heading', { name: 'Guía de medidas' })).toBeVisible();
});

test('escenario 2: sin talle elegido el botón está deshabilitado y dice "Elegí un talle"', async ({ page }) => {
  await page.goto(ficha('P1'));
  await expect(boton(page)).toBeDisabled();
  await expect(boton(page)).toHaveText('Elegí un talle');
});

test('escenario 3: un talle sin stock aparece tachado con "Sin stock" y no se puede elegir', async ({ page }) => {
  await page.goto(ficha('P1'));
  const l = talle(page, 'L');
  await expect(l).toContainText('Sin stock');
  const tachado = await l.locator('.talle__chip').evaluate((n) => getComputedStyle(n).textDecorationLine);
  expect(tachado).toContain('line-through');
  await expect(l.locator('input')).toBeDisabled();
  await l.click({ force: true });
  await expect(l.locator('input')).not.toBeChecked();
  await expect(boton(page)).toBeDisabled();

  // Un talle que la prenda no tiene cargado también se muestra sin stock.
  await page.goto(ficha('P4'));
  await expect(talle(page, 'M')).toContainText('Sin stock');
  await expect(talle(page, 'L')).toContainText('Sin stock');
});

test('escenario 4: elegir un talle con stock y agregar deja la prenda en el carrito con confirmación', async ({ page }) => {
  await page.goto(ficha('P1'));
  await talle(page, 'M').click();
  await expect(page.locator('#talle-elegido')).toHaveText('Talle elegido: M');
  await expect(boton(page)).toBeEnabled();
  await expect(boton(page)).toHaveText('Agregar al carrito');

  await boton(page).click();
  await cerrarCarrito(page);
  await expect(page.getByRole('status').filter({ hasText: 'Agregaste Remera de lino, Negro, talle M, al carrito.' })).toBeVisible();
  expect(await carrito(page)).toEqual([{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 }]);

  // M tiene 1 unidad: un segundo toque no pasa el stock.
  await boton(page).click();
  await expect(page.locator('#confirmacion')).toContainText('todas las unidades disponibles');
  expect(await carrito(page)).toEqual([{ producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 }]);

  // El carrito sigue después de recargar.
  await page.reload();
  await talle(page, 'S').click();
  await boton(page).click();
  await expect(panel(page)).toBeVisible();
  expect(await carrito(page)).toEqual([
    { producto_id: 'P1', variante_id: 'P1-M', cantidad: 1 },
    { producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 },
  ]);
});

test('el talle se puede elegir con el teclado', async ({ page }) => {
  await page.goto(ficha('P1'));
  await talle(page, 'S').locator('input').focus();
  await page.keyboard.press('ArrowRight');
  await expect(talle(page, 'M').locator('input')).toBeChecked();
  await expect(boton(page)).toHaveText('Agregar al carrito');
});

test('una prenda sin stock en ningún talle no se puede agregar', async ({ page }) => {
  await page.goto(ficha('P3'));
  await expect(page.locator('#talles .talle--sin-stock')).toHaveCount(3);
  await expect(boton(page)).toBeDisabled();
  await expect(boton(page)).toHaveText('Sin stock');
});

test('el botón de agregar se ve sin scroll; en celular queda fijo abajo', async ({ page }, info) => {
  await page.goto(ficha('P1'));
  await expect(boton(page)).toBeInViewport();
  if (info.project.name !== 'celular') return;
  await page.mouse.wheel(0, 2000);
  await expect(boton(page)).toBeInViewport();
  // El botón fijo no tapa el final de la página.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const ultimo = await page.locator('.medidas + p').boundingBox();
  const barra = await page.locator('.ficha__accion').boundingBox();
  expect(ultimo.y + ultimo.height).toBeLessThanOrEqual(barra.y);
});

test('sin descripción no muestra la sección vacía', async ({ page }) => {
  await page.goto(ficha('P2'));
  await expect(page.getByRole('heading', { name: 'Descripción' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Guía de medidas' })).toBeVisible();
});

test('una prenda que no existe ofrece volver a las prendas', async ({ page }) => {
  await page.goto(ficha('NO-EXISTE'));
  await expect(page.getByText('No encontramos esta prenda.', { exact: false })).toBeVisible();
  await page.locator('#estado').getByRole('link', { name: 'Ver prendas' }).click();
  await expect(page).toHaveURL(/prendas\.html$/);
});

test('si la API falla ofrece reintentar', async ({ page }) => {
  let intentos = 0;
  await prepararSitio(page, () => (++intentos === 1 ? 'falla' : CATALOGO));
  await page.goto(ficha('P1'));
  await expect(page.getByText('No pudimos cargar la prenda.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Remera de lino' })).toBeVisible();
});

test('accesibilidad: sin scroll horizontal, controles de 44 px y textos de 14 px o más', async ({ page }) => {
  await page.goto(ficha('P1'));
  await expect(boton(page)).toBeVisible();
  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(desborda).toBe(false);
  for (const control of await page.locator('.talle__chip, button, header a, .migas a').all()) {
    if (!(await control.isVisible())) continue;
    const caja = await control.boundingBox();
    const html = await control.evaluate((n) => n.outerHTML.slice(0, 60));
    expect(caja.height, html).toBeGreaterThanOrEqual(44);
  }
  for (const chip of await page.locator('.talle__chip').all()) {
    expect((await chip.boundingBox()).width).toBeGreaterThanOrEqual(44);
  }
  const chicos = await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter((n) => n.childNodes.length && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
    .filter((n) => n.offsetParent !== null && !n.classList.contains('visualmente-oculto'))
    .map((n) => ({ n, s: getComputedStyle(n) }))
    .filter(({ s }) => parseFloat(s.fontSize) < 14 && !(parseFloat(s.fontSize) >= 12 && s.textTransform === 'uppercase'))
    .map(({ n }) => n.textContent.trim()));
  expect(chicos).toEqual([]);
});

/* --- Issue #58: al agregar se abre el carrito de costado --- */

test('#58 al agregar se abre el carrito con la prenda y el foco en "Tu carrito"; al cerrar vuelve a Agregar', async ({ page }, info) => {
  await page.goto(ficha('P1'));
  await talle(page, 'M').click();
  await boton(page).click();
  // Entra deslizándose: la animación se lee apenas abre, antes de que termine (250 ms).
  const animaciones = await panel(page).evaluate((el) => el.getAnimations().map((a) => a.animationName));
  expect(animaciones).toContain('panel-entrar');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: 'Tu carrito' })).toBeFocused();
  await expect(panel(page).locator('.linea')).toHaveCount(1);
  await expect(panel(page).locator('.linea')).toContainText('Remera de lino');
  await panel(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/carrito-abierto-${info.project.name === 'celular' ? 375 : 1280}.png` });
  await panel(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(boton(page)).toBeFocused();
});

test('#58 con "reducir movimiento" el carrito abre sin animación', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(ficha('P1'));
  await talle(page, 'M').click();
  await boton(page).click();
  await expect(panel(page)).toBeVisible();
  expect(await panel(page).evaluate((el) => el.getAnimations().length)).toBe(0);
});

test('#58 si no se pudo agregar, el carrito no se abre', async ({ page }) => {
  await page.goto(ficha('P1'));
  await talle(page, 'M').click();
  await boton(page).click();
  await cerrarCarrito(page);
  // M tiene 1 unidad: el segundo toque no agrega y no abre el panel.
  await boton(page).click();
  await expect(page.locator('#confirmacion')).toContainText('todas las unidades disponibles');
  await expect(panel(page)).toBeHidden();
});
