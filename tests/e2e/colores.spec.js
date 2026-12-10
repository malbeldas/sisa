// Issue #28: la clienta elige color y talle en la misma ficha, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, CON_COLORES, prepararSitio } = require('./sitio');

const CATALOGO_COLORES = { ok: true, prendas: [...CATALOGO.prendas, CON_COLORES] };
const ficha = (id) => `${ORIGEN}prenda.html?id=${id}`;
const boton = (page) => page.locator('#agregar');
const chip = (page, grupo, valor) => page.locator(`#${grupo} label`).filter({ has: page.locator(`input[value="${valor}"]`) });
const carrito = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sisa-carrito') || '[]'));

test.beforeEach(async ({ page }) => {
  await prepararSitio(page, (url) => {
    if (url.searchParams.get('action') === 'envio') {
      return { ok: true, cp: url.searchParams.get('cp'), opciones: [{ id: 'retiro', precio: 0, domicilio: false }] };
    }
    return CATALOGO_COLORES;
  });
});

// Escenario 2: la prenda sale una sola vez en el catálogo.
test('una prenda con varios colores aparece una sola vez en el catálogo', async ({ page }) => {
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('.card').filter({ hasText: 'Remera rayada' })).toHaveCount(1);
  await expect(page.locator('.card').filter({ hasText: 'Remera rayada' })).toContainText('Talles: S · M · L');
});

// Escenarios 3 y 4.
test('primero el color: el talle muestra el stock de ese color y el botón dice qué falta', async ({ page }) => {
  await page.goto(ficha('P6'));
  await expect(page.locator('#colores .talle__chip')).toHaveText(['Negro', 'Blanco', 'Rojo']);
  await expect(boton(page)).toBeDisabled();
  await expect(boton(page)).toHaveText('Elegí un color y un talle');

  // Escenario 4: el rojo no tiene stock en ningún talle.
  const rojo = chip(page, 'colores', 'Rojo');
  await expect(rojo).toContainText('Sin stock');
  await expect(rojo.locator('input')).toBeDisabled();
  const tachado = await rojo.locator('.talle__chip').evaluate((n) => getComputedStyle(n).textDecorationLine);
  expect(tachado).toBe('line-through');

  // Se puede elegir el talle antes que el color.
  await chip(page, 'talles', 'S').click();
  await expect(boton(page)).toHaveText('Elegí un color');

  // El blanco no tiene S: el talle queda sin elegir y tachado.
  await chip(page, 'colores', 'Blanco').click();
  await expect(page.locator('#color-elegido')).toHaveText('Color elegido: Blanco');
  await expect(chip(page, 'talles', 'S')).toContainText('Sin stock');
  await expect(chip(page, 'talles', 'S').locator('input')).not.toBeChecked();
  await expect(boton(page)).toHaveText('Elegí un talle');

  await chip(page, 'talles', 'M').click();
  await expect(boton(page)).toHaveText('Agregar al carrito');
  await boton(page).click();
  // #58: al agregar se abre el carrito; se cierra para seguir en la ficha.
  await page.getByRole('dialog', { name: 'Tu carrito' }).getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.locator('#confirmacion')).toHaveText('Agregaste Remera rayada, Blanco, talle M, al carrito.');
  expect(await carrito(page)).toEqual([{ producto_id: 'P6', variante_id: 'P6-Blanco-M', cantidad: 1 }]);

  // En negro, M no tiene stock y S sí.
  await chip(page, 'colores', 'Negro').click();
  await expect(chip(page, 'talles', 'M')).toContainText('Sin stock');
  await expect(chip(page, 'talles', 'M').locator('input')).not.toBeChecked();
  await chip(page, 'talles', 'S').click();
  await boton(page).click();
  expect(await carrito(page)).toEqual([
    { producto_id: 'P6', variante_id: 'P6-Blanco-M', cantidad: 1 },
    { producto_id: 'P6', variante_id: 'P6-Negro-S', cantidad: 1 },
  ]);
});

test('el color se puede elegir con el teclado', async ({ page }) => {
  await page.goto(ficha('P6'));
  await chip(page, 'colores', 'Negro').locator('input').focus();
  await page.keyboard.press('ArrowRight');
  await expect(chip(page, 'colores', 'Blanco').locator('input')).toBeChecked();
  await expect(chip(page, 'talles', 'L').locator('input')).toBeEnabled();
});

// Escenario 6: con un solo color, ya viene elegido.
test('una prenda de un solo color lo muestra elegido y solo pide el talle', async ({ page }) => {
  await page.goto(ficha('P1'));
  await expect(page.locator('#colores .talle__chip')).toHaveText(['Negro']);
  await expect(chip(page, 'colores', 'Negro').locator('input')).toBeChecked();
  await expect(page.locator('#color-elegido')).toHaveText('Color elegido: Negro');
  await expect(boton(page)).toHaveText('Elegí un talle');
});

// Escenario 5: carrito y checkout dicen color y talle.
test('el carrito y el checkout dicen el color y el talle de cada línea', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sembrado')) return;
    localStorage.setItem('sisa-carrito', JSON.stringify([
      { producto_id: 'P6', variante_id: 'P6-Blanco-M', cantidad: 1 },
      { producto_id: 'P6', variante_id: 'P6-Negro-S', cantidad: 2 },
    ]));
    sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' }));
    sessionStorage.setItem('sembrado', '1');
  });
  await page.goto(`${ORIGEN}prendas.html#carrito`);
  const lineas = page.locator('#carrito .linea');
  await expect(lineas).toHaveCount(2);
  await expect(lineas.nth(0).locator('.linea__talle')).toHaveText('Blanco · Talle M');
  await expect(lineas.nth(1).locator('.linea__talle')).toHaveText('Negro · Talle S');
  await expect(page.getByRole('button', { name: 'Quitar Remera rayada, Negro, talle S' })).toBeVisible();

  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('.resumen-linea__detalle')).toHaveText(['Blanco · Talle M · 1 unidad', 'Negro · Talle S · 2 unidades']);
});

test('accesibilidad: los chips de color miden 44 px o más y no hay scroll horizontal', async ({ page }) => {
  await page.goto(ficha('P6'));
  await expect(boton(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  for (const c of await page.locator('#colores .talle__chip').all()) {
    const caja = await c.boundingBox();
    expect(caja.height).toBeGreaterThanOrEqual(44);
    expect(caja.width).toBeGreaterThanOrEqual(44);
  }
});
