// Issue #10: criterios de aceptación del envío por código postal, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PRENDAS = `${ORIGEN}prendas.html`;
const panel = (page) => page.getByRole('dialog', { name: 'Tu carrito' });
const campoCp = (page) => panel(page).getByLabel('Código postal');
const calcular = (page) => panel(page).getByRole('button', { name: 'Calcular' });
const opciones = (page) => panel(page).getByRole('group', { name: 'Elegí cómo recibir tu pedido' });
const radios = (page) => opciones(page).getByRole('radio');

// Precios de prueba, no son los de SISA (SPEC §9, pregunta 2 al cliente).
const RETIRO = { id: 'retiro', precio: 0, domicilio: false };
function respuestaEnvio(cp) {
  if (!/^\d{4}$/.test(cp)) return { ok: false, error: 'cp_invalido' };
  const n = Number(cp);
  if (n >= 1000 && n <= 1499) return { ok: true, cp, opciones: [RETIRO, { id: 'moto', zona: 'CABA', precio: 0, a_convenir: true, domicilio: true }] };
  if (n >= 1600 && n <= 1699) return { ok: true, cp, opciones: [RETIRO, { id: 'moto', zona: 'GBA', precio: 0, a_convenir: true, domicilio: true }] };
  return {
    ok: true,
    cp,
    opciones: [RETIRO, { id: 'correo_domicilio', precio: 9000, domicilio: true }, { id: 'correo_sucursal', precio: 7000, domicilio: false }],
  };
}

async function preparar(page, { envio = respuestaEnvio, pedidos = [] } = {}) {
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') {
      pedidos.push(url.searchParams.get('cp'));
      return typeof envio === 'function' ? envio(url.searchParams.get('cp')) : envio;
    }
    return CATALOGO;
  });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify([
        { producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 },
        { producto_id: 'P2', variante_id: 'P2-L', cantidad: 1 },
      ]));
      sessionStorage.setItem('sembrado', '1');
    }
  });
  await page.goto(PRENDAS);
  await page.locator('#abrir-carrito').click();
  await expect(panel(page).locator('.linea')).toHaveCount(2);
}

async function calcularCp(page, cp) {
  await campoCp(page).fill(cp);
  await calcular(page).click();
}

test('antes de calcular, el envío dice "Elegí una opción" y no hay total', async ({ page }) => {
  await preparar(page);
  await expect(page.locator('#carrito-subtotal')).toHaveText('$ 66.000');
  await expect(page.locator('#carrito-envio')).toHaveText('Elegí una opción');
  await expect(page.locator('#carrito-total')).toHaveCount(0);
});

test('escenario 1: con cualquier CP ve el retiro sin cargo, listo en 24/48 h hábiles', async ({ page }) => {
  await preparar(page);
  for (const cp of ['1416', '5000']) {
    await calcularCp(page, cp);
    const retiro = opciones(page).locator('.opcion').first();
    await expect(retiro).toContainText('Retiro en Villa del Parque');
    await expect(retiro).toContainText('Sin cargo');
    await expect(retiro).toContainText('Listo en 24/48 h hábiles, de lunes a viernes.');
  }
  await radios(page).first().check();
  await expect(page.locator('#carrito-envio')).toHaveText('Sin cargo');
  await expect(page.locator('#carrito-total')).toHaveText('$ 66.000');
});

test('#30 escenarios 1 y 2: un CP de CABA ve la moto a convenir y el total no la suma', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, '1416');
  await expect(radios(page)).toHaveCount(2);
  const moto = opciones(page).locator('.opcion').filter({ hasText: 'Moto a domicilio' });
  await expect(moto.locator('.opcion__precio')).toHaveText('A convenir');
  await expect(moto).toContainText('CABA');
  await expect(moto).toContainText('24/48 h');
  await expect(moto).toContainText('A convenir por WhatsApp');
  await expect(moto).toContainText('se paga aparte');
  await expect(opciones(page)).not.toContainText('Correo');
  await expect(page.locator('#carrito-nota-envio')).toHaveCount(0);

  await moto.click();
  await expect(moto.getByRole('radio')).toBeChecked();
  await expect(page.locator('#carrito-envio')).toHaveText('A convenir');
  await expect(page.locator('#carrito-total')).toHaveText('$ 66.000');
  await expect(page.locator('#carrito-nota-envio')).toContainText('El envío en moto se paga aparte');

  // #30 escenario 6: el retiro sigue sin cargo y sin nota.
  await radios(page).first().check();
  await expect(page.locator('#carrito-envio')).toHaveText('Sin cargo');
  await expect(page.locator('#carrito-nota-envio')).toHaveCount(0);
});

test('escenario 3: un CP fuera de la tabla ve correo a domicilio y a sucursal, cada uno con precio', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, 'C5000ABC');
  await expect(campoCp(page)).toHaveValue('5000');
  await expect(radios(page)).toHaveCount(3);
  const domicilio = opciones(page).locator('.opcion').filter({ hasText: 'Correo Argentino a domicilio' });
  const sucursal = opciones(page).locator('.opcion').filter({ hasText: 'Correo Argentino a sucursal' });
  await expect(domicilio).toContainText('$ 9.000');
  await expect(sucursal).toContainText('$ 7.000');
  await sucursal.click();
  await expect(page.locator('#carrito-total')).toHaveText('$ 73.000');
});

test('escenario 4: ninguna opción dice "a confirmar"; una opción sin precio no se muestra', async ({ page }) => {
  await preparar(page, {
    envio: { ok: true, cp: '5000', opciones: [RETIRO, { id: 'correo_domicilio', precio: null }, { id: 'correo_sucursal', precio: 7000 }] },
  });
  await calcularCp(page, '5000');
  await expect(radios(page)).toHaveCount(2);
  await expect(panel(page)).not.toContainText(/a confirmar/i);
  for (const texto of await opciones(page).locator('.opcion__precio').allTextContents()) {
    expect(texto).toMatch(/^(Sin cargo|\$ [\d.]+)$/);
  }
});

test('escenario 5: un CP mal formado muestra el error en texto debajo del campo y no consulta', async ({ page }) => {
  const pedidos = [];
  await preparar(page, { pedidos });
  await calcularCp(page, '14');
  const error = panel(page).locator('#envio-cp-error');
  await expect(error).toHaveText('Escribí un código postal de 4 números, por ejemplo 1416.');
  await expect(campoCp(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(campoCp(page)).toHaveAccessibleDescription('Escribí un código postal de 4 números, por ejemplo 1416.');
  await expect(campoCp(page)).toBeFocused();
  await expect(opciones(page)).toBeHidden();
  expect(pedidos).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem('sisa-envio'))).toBeNull();

  // Corregido, el error se va.
  await calcularCp(page, '1416');
  await expect(error).toBeHidden();
  await expect(campoCp(page)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(radios(page)).toHaveCount(2);
});

test('si el servidor dice cp_invalido, el error sale debajo del campo', async ({ page }) => {
  await preparar(page, { envio: { ok: false, error: 'cp_invalido' } });
  await calcularCp(page, '1416');
  await expect(panel(page).locator('#envio-cp-error')).toHaveText('Escribí un código postal de 4 números, por ejemplo 1416.');
});

test('si falla la consulta, avisa en texto y deja reintentar', async ({ page }) => {
  await preparar(page, { envio: 'falla' });
  await calcularCp(page, '1416');
  await expect(panel(page).locator('#envio-cp-error')).toHaveText('No pudimos calcular el envío. Probá de nuevo en un rato.');
  await expect(calcular(page)).toBeEnabled();
});

test('con Enter también calcula', async ({ page }) => {
  await preparar(page);
  await campoCp(page).fill('1650');
  await campoCp(page).press('Enter');
  await expect(opciones(page).locator('.opcion').filter({ hasText: 'Moto a domicilio' })).toContainText('Gran Buenos Aires');
});

test('cambiar la cantidad actualiza el total sin perder el envío', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, '1416');
  await opciones(page).locator('.opcion').filter({ hasText: 'Moto' }).click();
  await panel(page).getByRole('button', { name: 'Sumar una unidad de Remera de lino, Negro, talle S' }).click();
  await expect(page.locator('#carrito-total')).toHaveText('$ 91.000');
  await expect(radios(page).nth(1)).toBeChecked();
});

test('otro CP borra la opción elegida', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, '1416');
  await opciones(page).locator('.opcion').filter({ hasText: 'Moto' }).click();
  await calcularCp(page, '5000');
  await expect(page.locator('#carrito-envio')).toHaveText('Elegí una opción');
  await expect(page.locator('#carrito-total')).toHaveCount(0);
});

test('al volver a abrir, recalcula el CP guardado con los precios del servidor', async ({ page }) => {
  const pedidos = [];
  let precio = 9000;
  await preparar(page, {
    pedidos,
    envio: (cp) => ({ ok: true, cp, opciones: [RETIRO, { id: 'correo_domicilio', precio, domicilio: true }] }),
  });
  await calcularCp(page, '5000');
  await opciones(page).locator('.opcion').filter({ hasText: 'Correo' }).click();
  const guardado = await page.evaluate(() => sessionStorage.getItem('sisa-envio'));
  expect(JSON.parse(guardado)).toEqual({ cp: '5000', opcion: 'correo_domicilio' });

  precio = 9500;
  await page.reload();
  await page.locator('#abrir-carrito').click();
  await expect(campoCp(page)).toHaveValue('5000');
  await expect(radios(page).nth(1)).toBeChecked();
  await expect(page.locator('#carrito-envio')).toHaveText('$ 9.500');
  expect(pedidos).toEqual(['5000', '5000']);
});

test('el CP no aparece en la consola', async ({ page }) => {
  const mensajes = [];
  page.on('console', (m) => mensajes.push(m.text()));
  await preparar(page);
  await calcularCp(page, '1416');
  await expect(radios(page)).toHaveCount(2);
  expect(mensajes.filter((m) => m.includes('1416'))).toEqual([]);
});

test('sin scroll horizontal y con áreas táctiles de 44 px', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, '5000');
  await expect(radios(page)).toHaveCount(3);
  const ancho = await panel(page).evaluate((p) => [p.scrollWidth, p.clientWidth]);
  expect(ancho[0]).toBeLessThanOrEqual(ancho[1]);
  for (const caja of [await campoCp(page).boundingBox(), await calcular(page).boundingBox()]) {
    expect(caja.height).toBeGreaterThanOrEqual(44);
  }
  for (const op of await opciones(page).locator('.opcion').all()) {
    expect((await op.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});

test('un CP mal formado después de elegir borra la elección guardada', async ({ page }) => {
  await preparar(page);
  await calcularCp(page, '1416');
  await opciones(page).locator('.opcion').filter({ hasText: 'Moto' }).click();
  await calcularCp(page, '14');
  expect(await page.evaluate(() => sessionStorage.getItem('sisa-envio'))).toBeNull();
  await expect(page.locator('#carrito-envio')).toHaveText('Elegí una opción');
});
