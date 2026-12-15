// Issue #9: criterios de aceptación del carrito, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PRENDAS = `${ORIGEN}prendas.html`;
const item = (producto_id, variante_id, cantidad) => ({ producto_id, variante_id, cantidad });
const guardado = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sisa-carrito') || '[]'));
const botonCarrito = (page) => page.locator('#abrir-carrito');
const panel = (page) => page.getByRole('dialog', { name: 'Tu carrito' });
const lineas = (page) => panel(page).locator('.linea');
const linea = (page, nombre, talle) => lineas(page).filter({ hasText: nombre }).filter({ hasText: `Talle ${talle}` });
const subtotal = (page) => page.locator('#carrito-subtotal');

// Carga el carrito en el navegador antes de abrir la página.
async function conCarrito(page, items) {
  await page.addInitScript((texto) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', texto);
      sessionStorage.setItem('sembrado', '1');
    }
  }, JSON.stringify(items));
}

async function abrir(page) {
  await botonCarrito(page).click();
  await expect(panel(page)).toBeVisible();
  // #58: el panel entra deslizándose; las medidas se toman cuando terminó.
  await panel(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

test.beforeEach(async ({ page }) => {
  await prepararSitio(page, CATALOGO);
});

test('escenario 1: ve cada prenda con foto, nombre, talle, precio y cantidad, y el subtotal', async ({ page }) => {
  await conCarrito(page, [item('P1', 'P1-S', 2), item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 3 prendas');
  await abrir(page);

  await expect(lineas(page)).toHaveCount(2);
  const remera = linea(page, 'Remera de lino', 'S');
  await expect(remera.locator('img')).toHaveAttribute('alt', 'Remera de lino');
  await expect(remera.locator('img')).toHaveAttribute('src', 'https://img.test/P1.png');
  await expect(remera.getByRole('link', { name: 'Remera de lino' })).toHaveAttribute('href', 'prenda.html?id=P1');
  await expect(remera.locator('.linea__precio')).toHaveText('$ 25.000');
  await expect(remera.locator('.cantidad__numero')).toHaveText('2');
  await expect(linea(page, 'Pantalón recto', 'L').locator('.linea__precio')).toHaveText('$ 41.000');
  await expect(subtotal(page)).toHaveText('$ 91.000');
});

test('escenario 2: la cantidad no pasa el stock ni baja de 1', async ({ page }) => {
  await conCarrito(page, [item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  const l = linea(page, 'Pantalón recto', 'L');
  const restar = l.getByRole('button', { name: 'Restar una unidad de Pantalón recto, Negro, talle L' });
  const sumar = l.getByRole('button', { name: 'Sumar una unidad de Pantalón recto, Negro, talle L' });

  await expect(restar).toBeDisabled();
  await sumar.click();
  await sumar.click();
  await expect(l.locator('.cantidad__numero')).toHaveText('3');
  await expect(sumar).toBeDisabled();
  await expect(l).toContainText('No hay más unidades en este color y talle.');
  await expect(subtotal(page)).toHaveText('$ 123.000');
  expect(await guardado(page)).toEqual([item('P2', 'P2-L', 3)]);

  await restar.click();
  await restar.click();
  await expect(l.locator('.cantidad__numero')).toHaveText('1');
  await expect(restar).toBeDisabled();
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 1 prenda');
});

test('escenario 2: el foco queda en el control de cantidad para seguir con el teclado', async ({ page }) => {
  await conCarrito(page, [item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  await page.getByRole('button', { name: /^Sumar una unidad/ }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  // Al llegar al tope "Sumar" se deshabilita y el foco pasa a "Restar".
  await expect(page.getByRole('button', { name: /^Restar una unidad/ })).toBeFocused();
  await expect(panel(page).locator('.cantidad__numero')).toHaveText('3');
});

test('una cantidad guardada mayor al stock se baja y se avisa', async ({ page }) => {
  await conCarrito(page, [item('P1', 'P1-M', 4)]);
  await page.goto(PRENDAS);
  await abrir(page);
  const l = linea(page, 'Remera de lino', 'M');
  await expect(l.locator('.cantidad__numero')).toHaveText('1');
  await expect(l).toContainText('Bajamos la cantidad a 1');
  expect(await guardado(page)).toEqual([item('P1', 'P1-M', 1)]);
});

test('escenario 3: "Quitar" saca la prenda y el subtotal se actualiza', async ({ page }) => {
  await conCarrito(page, [item('P1', 'P1-S', 2), item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  await expect(subtotal(page)).toHaveText('$ 91.000');

  await page.getByRole('button', { name: 'Quitar Remera de lino, Negro, talle S' }).click();
  await expect(lineas(page)).toHaveCount(1);
  // El anuncio accesible conserva el nombre quitado. Comprobarlo aparte de las líneas.
  await expect(lineas(page)).not.toContainText('Remera de lino');
  await expect(lineas(page)).toContainText('Pantalón recto');
  await expect(panel(page).getByRole('status').filter({ hasText: 'Quitaste' }))
    .toHaveText('Quitaste Remera de lino, Negro, talle S del carrito.');
  await expect(subtotal(page)).toHaveText('$ 41.000');
  await expect(page.getByRole('heading', { name: 'Tu carrito' })).toBeFocused();
  expect(await guardado(page)).toEqual([item('P2', 'P2-L', 1)]);

  await page.getByRole('button', { name: 'Quitar Pantalón recto, Negro, talle L' }).click();
  await expect(panel(page)).toContainText('Tu carrito está vacío');
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 0 prendas');
});

test('una prenda que ya no tiene stock se muestra sin precio, fuera del subtotal y se puede quitar', async ({ page }) => {
  await conCarrito(page, [item('P1', 'P1-L', 1), item('P9', 'P9-M', 1), item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  const sinStock = linea(page, 'Remera de lino', 'L');
  await expect(sinStock).toContainText('Sin stock: quitala del carrito.');
  await expect(sinStock.locator('.cantidad')).toHaveCount(0);
  await expect(lineas(page).filter({ hasText: 'Prenda que ya no está a la venta' })).toHaveCount(1);
  await expect(subtotal(page)).toHaveText('$ 41.000');

  await page.getByRole('button', { name: 'Quitar la prenda que ya no está a la venta' }).click();
  await expect(lineas(page)).toHaveCount(2);
});

test('escenario 4: el carrito se mantiene al navegar a otra página y al recargar', async ({ page }) => {
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 0 prendas');
  await page.locator('#talles label').filter({ has: page.locator('input[value="S"]') }).click();
  await page.locator('#agregar').click();
  // #58: al agregar se abre el carrito; se cierra para seguir navegando.
  await panel(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 1 prenda');

  await page.getByRole('link', { name: 'Prendas', exact: true }).first().click();
  await expect(page).toHaveURL(/prendas\.html$/);
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 1 prenda');
  await abrir(page);
  await expect(linea(page, 'Remera de lino', 'S')).toBeVisible();
  await linea(page, 'Remera de lino', 'S').getByRole('button', { name: /^Sumar/ }).click();

  await page.reload();
  await expect(botonCarrito(page)).toHaveAccessibleName('Carrito, 2 prendas');
  await abrir(page);
  await expect(linea(page, 'Remera de lino', 'S').locator('.cantidad__numero')).toHaveText('2');
  await expect(subtotal(page)).toHaveText('$ 50.000');
});

test('escenario 5: sin prendas ve "Tu carrito está vacío" y un botón para ver prendas', async ({ page }) => {
  let pedidos = 0;
  await prepararSitio(page, () => { pedidos++; return CATALOGO; });
  await page.goto(`${ORIGEN}prenda.html?id=P2`);
  pedidos = 0;
  await abrir(page);
  await expect(panel(page)).toContainText('Tu carrito está vacío');
  await expect(panel(page).locator('#carrito-subtotal')).toHaveCount(0);
  expect(pedidos).toBe(0);
  await panel(page).getByRole('link', { name: 'Ver prendas' }).click();
  await expect(page).toHaveURL(/prendas\.html$/);
});

test('el precio y el nombre salen del catálogo, no de lo guardado en el navegador', async ({ page }) => {
  await conCarrito(page, [{ producto_id: 'P2', variante_id: 'P2-L', cantidad: 1, precio: 1, nombre: 'Trucho' }]);
  await page.goto(PRENDAS);
  await abrir(page);
  await expect(subtotal(page)).toHaveText('$ 41.000');
  await expect(panel(page)).not.toContainText('Trucho');
});

test('se cierra con "Cerrar", con Escape y con "Seguir comprando", y el foco vuelve al botón', async ({ page }) => {
  await conCarrito(page, [item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  await panel(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(botonCarrito(page)).toBeFocused();

  await abrir(page);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();

  await abrir(page);
  await panel(page).getByRole('button', { name: 'Seguir comprando' }).click();
  await expect(panel(page)).toBeHidden();
});

test('panel lateral en escritorio y pantalla completa en celular', async ({ page }, info) => {
  await conCarrito(page, [item('P2', 'P2-L', 1)]);
  await page.goto(PRENDAS);
  await abrir(page);
  const caja = await panel(page).boundingBox();
  const vista = page.viewportSize();
  if (info.project.name === 'celular') {
    expect(caja).toEqual({ x: 0, y: 0, width: vista.width, height: vista.height });
  } else {
    expect(caja.width).toBe(440);
    expect(caja.x + caja.width).toBe(vista.width);
    expect(caja.height).toBe(vista.height);
    // Un toque fuera del panel lo cierra.
    await page.mouse.click(100, 400);
    await expect(panel(page)).toBeHidden();
  }
});

test('si la API falla ofrece reintentar', async ({ page }) => {
  // #50: en una página sin catálogo y sin catálogo guardado en la visita.
  let intentos = 0;
  await prepararSitio(page, () => (++intentos === 1 ? 'falla' : CATALOGO));
  await conCarrito(page, [item('P2', 'P2-L', 1)]);
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrir(page);
  await expect(panel(page)).toContainText('No pudimos cargar tu carrito.');
  await panel(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(subtotal(page)).toHaveText('$ 41.000');
});

test('accesibilidad: sin scroll horizontal, controles de 44 px y textos de 14 px o más', async ({ page }) => {
  await conCarrito(page, [item('P1', 'P1-S', 2), item('P1', 'P1-L', 1), item('P2', 'P2-L', 3)]);
  await page.goto(PRENDAS);
  await expect(botonCarrito(page)).toBeVisible();
  const cajaBoton = await botonCarrito(page).boundingBox();
  expect(cajaBoton.height).toBeGreaterThanOrEqual(44);
  await abrir(page);
  await expect(lineas(page)).toHaveCount(3);

  const desborda = await panel(page).evaluate((n) => n.scrollWidth > n.clientWidth || document.documentElement.scrollWidth > window.innerWidth);
  expect(desborda).toBe(false);
  for (const control of await panel(page).locator('button, a').all()) {
    if (!(await control.isVisible())) continue;
    const caja = await control.boundingBox();
    const html = await control.evaluate((n) => n.outerHTML.slice(0, 80));
    expect(caja.height, html).toBeGreaterThanOrEqual(44);
    if (await control.evaluate((n) => n.classList.contains('cantidad__boton'))) expect(caja.width).toBeGreaterThanOrEqual(44);
  }
  const chicos = await panel(page).evaluate((raiz) => [...raiz.querySelectorAll('*')]
    .filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
    .filter((n) => n.getClientRects().length && !n.classList.contains('visualmente-oculto'))
    // 12 px solo en rótulos en mayúsculas (guía de accesibilidad).
    .filter((n) => {
      const estilo = getComputedStyle(n);
      const tam = parseFloat(estilo.fontSize);
      return tam < 14 && !(tam >= 12 && estilo.textTransform === 'uppercase');
    })
    .map((n) => n.textContent.trim()));
  expect(chicos).toEqual([]);
});
