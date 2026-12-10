// Issue #50: el carrito y el checkout se abren sin esperar el catálogo, a 375
// y 1280 px. El catálogo de la visita queda en sessionStorage y se refresca
// por detrás; sin él, se ven esqueletos.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PAGO = 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=prueba';
const item = (producto_id, variante_id, cantidad) => ({ producto_id, variante_id, cantidad });
const panel = (page) => page.getByRole('dialog', { name: 'Tu carrito' });

// Mismo catálogo con la remera de lino a otro precio (cambio en la planilla).
const CON_OTRO_PRECIO = {
  ...CATALOGO,
  prendas: CATALOGO.prendas.map((p) => (p.id === 'P1' ? { ...p, precio: 29000 } : p)),
};

async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  await page.mouse.move(0, 0);
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${ancho}.png`) });
}

/**
 * Sitio de prueba con el catálogo controlado: `retener()` deja las llamadas
 * pendientes hasta `soltar(datos)`. Devuelve también los pedidos enviados.
 */
async function preparar(page, { carrito, ambiente = 'produccion', clave = 'sisa-carrito' } = {}) {
  const api = { retenido: false, pendientes: [], catalogos: 0, pedidos: [], datos: CATALOGO };
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return { ok: true, cp: '1416', opciones: [{ id: 'retiro', precio: 0, domicilio: false }] };
    if (accion === 'pedido') return { ok: true, url_pago: PAGO };
    return CATALOGO;
  }, ambiente);
  await page.route((url) => url.searchParams.get('action') === 'catalogo', (route) => {
    api.catalogos++;
    if (api.retenido) return api.pendientes.push(route);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(api.datos) });
  });
  await page.route('https://sandbox.mercadopago.com.ar/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Mercado Pago de prueba</title>' }));
  page.on('request', (r) => { if (r.url().includes('action=pedido')) api.pedidos.push(r.postData()); });
  if (carrito) {
    await page.addInitScript(({ texto, clave }) => {
      if (!sessionStorage.getItem('sembrado')) {
        localStorage.setItem(clave, texto);
        sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' }));
        sessionStorage.setItem('sisa-pruebas-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' }));
        sessionStorage.setItem('sembrado', '1');
      }
    }, { texto: JSON.stringify(carrito), clave });
  }
  api.retener = () => { api.retenido = true; };
  api.soltar = async (datos) => {
    api.retenido = false;
    for (const route of api.pendientes.splice(0)) {
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(datos) }).catch(() => {});
    }
  };
  return api;
}

async function abrirCarrito(page) {
  await page.locator('#abrir-carrito').click();
  await expect(panel(page)).toBeVisible();
  await panel(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

test('con el catálogo de la visita, el carrito se abre al instante y se actualiza si cambia el precio', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  // Otra página de la misma visita: el servidor tarda.
  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  await expect(panel(page).locator('.linea--esqueleto')).toHaveCount(0);
  await expect(panel(page).locator('.linea').first()).toContainText('Remera de lino');
  await expect(page.locator('#carrito-subtotal')).toHaveText('$ 25.000');
  await capturar(page, 'carrito-al-instante');

  await api.soltar(CON_OTRO_PRECIO);
  await expect(page.locator('#carrito-subtotal')).toHaveText('$ 29.000');
  await expect(panel(page).locator('.linea__precio')).toHaveText('$ 29.000');
});

test('sin catálogo guardado, el carrito muestra de 1 a 3 líneas esqueleto', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1), item('P4', 'P4-S', 1), item('P5', 'P5-M', 1)] });
  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  const esqueletos = panel(page).locator('.linea--esqueleto');
  await expect(esqueletos).toHaveCount(3);
  await expect(panel(page).locator('.panel__cuerpo')).toHaveAttribute('aria-busy', 'true');
  await expect(panel(page).getByText('Cargando tu carrito…')).toHaveClass(/visualmente-oculto/);
  const estilo = await esqueletos.first().locator('.esqueleto--foto').evaluate((n) => {
    const c = getComputedStyle(n);
    return { animacion: c.animationName, imagen: c.backgroundImage, ancho: n.offsetWidth, alto: n.offsetHeight };
  });
  expect(estilo).toMatchObject({ animacion: 'none', imagen: 'none', ancho: 96, alto: 96 });
  await capturar(page, 'carrito-esqueleto');

  await api.soltar(CATALOGO);
  await expect(panel(page).locator('.linea')).toHaveCount(4);
  await expect(panel(page).locator('.linea--esqueleto')).toHaveCount(0);
  await expect(panel(page).locator('.panel__cuerpo')).not.toHaveAttribute('aria-busy', 'true');
});

test('una sola línea guardada: un solo esqueleto', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P2', 'P2-L', 2)] });
  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  await expect(panel(page).locator('.linea--esqueleto')).toHaveCount(1);
});

test('sin catálogo guardado, el checkout deja llenar el formulario mientras el resumen es un esqueleto', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)] });
  api.retener();
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
  await expect(page.locator('#estado')).toBeHidden();
  await page.getByLabel('Nombre y apellido').fill('Ana Pérez');
  await page.getByLabel('Email').fill('ana@ejemplo.com');
  await page.getByLabel('Teléfono').fill('11 2345 6789');
  await page.getByLabel('DNI').fill('30123456');
  // El envío guardado se recalcula en paralelo.
  await expect(page.getByRole('radio', { name: /Retiro/ })).toBeChecked();
  await expect(page.locator('#pagar')).toHaveText('Cargando tu compra…');
  await expect(page.locator('#pagar')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('#pagar').click({ force: true });
  expect(api.pedidos).toHaveLength(0);
  if (await page.locator('#resumen-alternar').isVisible()) await page.locator('#resumen-alternar').click();
  await expect(page.locator('#resumen-lineas .resumen-linea--esqueleto')).toHaveCount(2);
  await capturar(page, 'checkout-esqueleto');

  await api.soltar(CATALOGO);
  await expect(page.locator('#resumen-lineas .resumen-linea--esqueleto')).toHaveCount(0);
  await expect(page.locator('#checkout-total')).toHaveText('$ 66.000');
  await expect(page.locator('#pagar')).toHaveText('Pagar $ 66.000');
  await expect(page.getByLabel('Nombre y apellido')).toHaveValue('Ana Pérez');
});

test('con el catálogo de la visita, el checkout muestra el resumen al instante y el precio nuevo al refrescar; el pedido no manda precios', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  await page.goto(`${ORIGEN}checkout.html`);
  if (await page.locator('#resumen-alternar').isVisible()) await page.locator('#resumen-alternar').click();
  await expect(page.locator('#resumen-lineas .resumen-linea__precio')).toHaveText('$ 25.000');
  await expect(page.locator('#resumen-lineas .resumen-linea--esqueleto')).toHaveCount(0);

  await api.soltar(CON_OTRO_PRECIO);
  await expect(page.locator('#resumen-lineas .resumen-linea__precio')).toHaveText('$ 29.000');
  await expect(page.locator('#checkout-total')).toHaveText('$ 29.000');
  await capturar(page, 'checkout-precio-nuevo');

  await page.getByLabel('Nombre y apellido').fill('Ana Pérez');
  await page.getByLabel('Email').fill('ana@ejemplo.com');
  await page.getByLabel('Teléfono').fill('11 2345 6789');
  await page.getByLabel('DNI').fill('30123456');
  await expect(page.locator('#pagar')).toHaveText('Pagar $ 29.000');
  await page.locator('#pagar').click();
  await expect(page).toHaveURL(PAGO);
  expect(api.pedidos).toHaveLength(1);
  // El servidor recalcula el precio (SPEC §7.1): el pedido solo dice qué se eligió.
  expect(api.pedidos[0]).not.toContain('29000');
  expect(api.pedidos[0]).not.toContain('precio');
});

test('el refresco del catálogo deja de mostrar lo que se quedó sin stock en el checkout', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();
  api.retener();
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(2);
  const sinP2 = { ...CATALOGO, prendas: CATALOGO.prendas.map((p) => (p.id === 'P2' ? { ...p, talles: p.talles.map((t) => ({ ...t, stock: 0 })) } : p)) };
  await api.soltar(sinP2);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(1);
  await expect(page.locator('#avisos')).toContainText('Una prenda de tu carrito se quedó sin stock');
});

test('lo guardado vence: a los 10 minutos el carrito vuelve a esperar al servidor', async ({ page }) => {
  await page.clock.install();
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();
  await page.clock.fastForward('10:00');
  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  await expect(panel(page).locator('.linea--esqueleto')).toHaveCount(1);
});

test('en pruebas se guarda con otra clave y producción no lo lee (#18)', async ({ page }) => {
  await preparar(page, { carrito: [item('P1', 'P1-S', 1)], ambiente: 'pruebas', clave: 'sisa-pruebas-carrito' });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();
  const claves = await page.evaluate(() => Object.keys(sessionStorage));
  expect(claves).toContain('sisa-pruebas-catalogo');
  expect(claves).not.toContain('sisa-catalogo');
});

test('en la misma página, el carrito no vuelve a pedir el catálogo al abrirse otra vez', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();
  await abrirCarrito(page);
  await expect(page.locator('#carrito-subtotal')).toHaveText('$ 25.000');
  await page.keyboard.press('Escape');
  await abrirCarrito(page);
  await expect(page.locator('#carrito-subtotal')).toHaveText('$ 25.000');
  expect(api.catalogos).toBe(1);
});

// Catálogo con el stock de una variante cambiado.
const conStock = (variante, stock) => ({
  ...CATALOGO,
  prendas: CATALOGO.prendas.map((p) => ({ ...p, talles: p.talles.map((t) => (t.id === variante ? { ...t, stock } : t)) })),
});
const carritoGuardado = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sisa-carrito')));

test('un catálogo guardado viejo no recorta el carrito: la cantidad vuelve con el stock del servidor', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P2', 'P2-L', 3)] });
  api.datos = conStock('P2-L', 1);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  await expect(panel(page).locator('.cantidad__numero')).toHaveText('1');
  expect(await carritoGuardado(page)).toEqual([item('P2', 'P2-L', 3)]);

  await api.soltar(CATALOGO);
  await expect(panel(page).locator('.cantidad__numero')).toHaveText('3');
  expect(await carritoGuardado(page)).toEqual([item('P2', 'P2-L', 3)]);
});

test('un catálogo guardado viejo no saca prendas del carrito en el checkout', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)] });
  api.datos = conStock('P2-L', 0);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(1);
  expect(await carritoGuardado(page)).toHaveLength(2);

  await api.soltar(CATALOGO);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(2);
  await expect(page.locator('#avisos')).toBeEmpty();
  expect(await carritoGuardado(page)).toHaveLength(2);
});

test('con el catálogo del servidor, lo sin stock sí sale del carrito guardado', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)] });
  api.datos = conStock('P2-L', 0);
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(1);
  await expect.poll(() => carritoGuardado(page)).toEqual([item('P1', 'P1-S', 1)]);
});

test('en la ficha, el refresco con otro precio conserva el color y el talle elegidos', async ({ page }) => {
  const api = await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();
  api.retener();
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.locator('#precio')).toHaveText('$ 25.000');
  await page.locator('label.talle', { hasText: 'M' }).click();
  await page.locator('input[name="talle"][value="M"]').focus();
  await expect(page.locator('#agregar')).toBeEnabled();
  await api.soltar(CON_OTRO_PRECIO);
  await expect(page.locator('#precio')).toHaveText('$ 29.000');
  await expect(page.locator('input[name="talle"][value="M"]')).toBeChecked();
  await expect(page.locator('input[name="color"][value="Negro"]')).toBeChecked();
  await expect(page.locator('input[name="talle"][value="M"]')).toBeFocused();
  await expect(page.locator('#agregar')).toBeEnabled();
});

test('si el servidor confirma lo guardado, el ajuste sí se guarda en el carrito', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P2', 'P2-L', 3)] });
  api.datos = conStock('P2-L', 1);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  await page.goto(`${ORIGEN}nosotras.html`);
  await abrirCarrito(page);
  await expect(panel(page).locator('.cantidad__numero')).toHaveText('1');
  await api.soltar(conStock('P2-L', 1));
  await expect.poll(() => carritoGuardado(page)).toEqual([item('P2', 'P2-L', 1)]);
  await expect(page.locator('#abrir-carrito')).toHaveAccessibleName('Carrito, 1 prenda');
});

test('en el checkout, si el servidor confirma lo guardado, lo sin stock sale del carrito guardado', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1), item('P2', 'P2-L', 1)] });
  api.datos = conStock('P2-L', 0);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#resumen-lineas .resumen-linea')).toHaveCount(1);
  expect(await carritoGuardado(page)).toHaveLength(2);
  await api.soltar(conStock('P2-L', 0));
  await expect.poll(() => carritoGuardado(page)).toEqual([item('P1', 'P1-S', 1)]);
});

test('un refresco que llega mientras se crea el pedido se dibuja si el pedido falla', async ({ page }) => {
  const api = await preparar(page, { carrito: [item('P1', 'P1-S', 1)] });
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla .card').first()).toBeVisible();

  api.retener();
  const pedidos = [];
  await page.route((url) => url.searchParams.get('action') === 'pedido', (route) => { pedidos.push(route); });
  await page.goto(`${ORIGEN}checkout.html`);
  await page.getByLabel('Nombre y apellido').fill('Ana Pérez');
  await page.getByLabel('Email').fill('ana@ejemplo.com');
  await page.getByLabel('Teléfono').fill('11 2345 6789');
  await page.getByLabel('DNI').fill('30123456');
  await expect(page.locator('#pagar')).toHaveText('Pagar $ 25.000');
  await page.locator('#pagar').click();
  await expect(page.locator('#pagar')).toHaveText('Abriendo Mercado Pago…');
  await expect.poll(() => pedidos.length).toBe(1);

  await api.soltar(CON_OTRO_PRECIO);
  await expect(page.locator('#pagar')).toHaveText('Abriendo Mercado Pago…');
  await pedidos[0].fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'interno' }) });
  await expect(page.locator('#pagar-error [role="alert"]')).toBeVisible();
  await expect(page.locator('#pagar')).toHaveText('Pagar $ 29.000');
  await expect(page.locator('#pagar')).toBeFocused();
});
