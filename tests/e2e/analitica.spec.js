// Issue #61: eventos de GA4 en producción, nada en pruebas, sin datos de la clienta.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const GA_ID = 'G-PRUEBA1234';
const PAGO = 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=prueba';
// Datos de prueba, no son de una clienta real.
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };

async function preparar(page, { ambiente = 'produccion', estado = 'pagado' } = {}) {
  const google = [];
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return { ok: true, cp: '1416', opciones: [{ id: 'retiro', precio: 0, domicilio: false }] };
    if (accion === 'pedido') return { ok: true, url_pago: PAGO };
    if (accion === 'estado') return { ok: true, estado, metodo_envio: 'retiro' };
    return CATALOGO;
  }, ambiente);
  await page.route(`${ORIGEN}js/config.js`, (route) => route.fulfill({ contentType: 'text/javascript',
    body: `window.SISA_CONFIG = { apiUrl: 'https://api.test/exec', ambiente: '${ambiente}', gaId: '${GA_ID}' };` }));
  await page.route('https://www.googletagmanager.com/**', (route) => { google.push(route.request().url()); return route.fulfill({ contentType: 'text/javascript', body: '' }); });
  await page.route('https://sandbox.mercadopago.com.ar/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Pago</p>' }));
  return google;
}

// Eventos de ecommerce que quedaron en dataLayer: [nombre, parámetros].
const eventos = (page) => page.evaluate(() => (window.dataLayer || [])
  .map((a) => Array.from(a)).filter((a) => a[0] === 'event').map((a) => [a[1], a[2]]));

test('#61 en producción manda view_item, add_to_cart, begin_checkout y purchase una sola vez, sin datos de la clienta', async ({ page }) => {
  const google = await preparar(page);

  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.locator('#ficha')).toBeVisible();
  expect(google[0]).toBe(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`);
  const config = await page.evaluate(() => Array.from(window.dataLayer.find((a) => a[0] === 'config')));
  expect(config[2]).toMatchObject({ page_location: `${ORIGEN}prenda.html?id=P1`, allow_google_signals: false, allow_ad_personalization_signals: false });
  await page.locator('#talles label').filter({ has: page.locator('input[value="M"]') }).click();
  await page.locator('#agregar').click();
  const enFicha = await eventos(page);
  expect(enFicha.map((e) => e[0])).toEqual(['view_item', 'add_to_cart']);
  expect(enFicha[1][1]).toEqual({ currency: 'ARS', value: 25000,
    items: [{ item_id: 'P1', item_name: 'Remera de lino', item_variant: 'Negro · Talle M', price: 25000, quantity: 1 }] });

  await page.addInitScript(() => sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' })));
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
  await expect.poll(async () => (await eventos(page)).map((e) => e[0])).toEqual(['begin_checkout']);
  await page.getByLabel('Nombre y apellido').fill(CLIENTA.nombre);
  await page.getByLabel('Email').fill(CLIENTA.email);
  await page.getByLabel('Teléfono').fill(CLIENTA.telefono);
  await page.getByLabel('DNI').fill(CLIENTA.dni);
  const checkout = await eventos(page);
  await page.locator('#pagar').click();
  await expect(page).toHaveURL(PAGO);

  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado&payment_id=1&status=approved`);
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'aprobado');
  const compra = await eventos(page);
  expect(compra).toEqual([['purchase', { currency: 'ARS', value: 25000, transaction_id: 'ABC234',
    items: [{ item_id: 'P1', item_name: 'Remera de lino', item_variant: 'Negro · Talle M', price: 25000, quantity: 1 }] }]]);
  const configPedido = await page.evaluate(() => Array.from(window.dataLayer.find((a) => a[0] === 'config')));
  expect(configPedido[2].page_location).toBe(`${ORIGEN}pedido.html`);

  // Recargar no la cuenta dos veces.
  await page.reload();
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'aprobado');
  expect(await eventos(page)).toEqual([]);

  const todo = JSON.stringify([enFicha, checkout, compra]);
  for (const dato of Object.values(CLIENTA)) expect(todo).not.toContain(dato);
});

test('#61 en pruebas no se carga nada de Google', async ({ page }) => {
  const google = await preparar(page, { ambiente: 'pruebas' });
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.locator('#ficha')).toBeVisible();
  await page.locator('#talles label').filter({ has: page.locator('input[value="M"]') }).click();
  await page.locator('#agregar').click();
  expect(google).toEqual([]);
  expect(await page.evaluate(() => window.dataLayer)).toBeUndefined();
});

test('#61 sin la compra guardada (otra pestaña u otro dispositivo) no manda purchase', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'aprobado');
  expect(await eventos(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('sisa-analitica-enviadas'))).toBeNull();
});
