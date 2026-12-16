// Issue #88: pie completo y WhatsApp flotante, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.CAPTURAS;
const api = (url) => (url.searchParams.get('action') === 'estado' ? { ok: true, estado: 'pagado', metodo_envio: 'retiro' } : CATALOGO);
const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const celular = (page) => page.viewportSize().width < 768;

test('el pie tiene beneficios, columnas, logos con alt y fila legal', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}index.html`);
  const pie = page.locator('footer#pie');

  await expect(pie.locator('.beneficio__titulo')).toHaveText(['Envíos', 'Pagás con Mercado Pago', 'Cambios en 5 días']);
  for (const t of ['Comprá', 'Ayuda', 'SISA', 'Contacto']) await expect(pie.getByRole('heading', { name: t, exact: true })).toBeVisible();
  await expect(pie.getByRole('navigation', { name: 'Ayuda' }).getByRole('link')).toHaveText(
    ['Cómo comprar', 'Preguntas frecuentes', 'Envíos', 'Cambios y devoluciones', 'Botón de arrepentimiento', 'Privacidad']);
  await expect(pie).toContainText('Villa del Parque, CABA');

  const logos = pie.getByRole('list', { name: 'Aceptamos' }).getByRole('img');
  await expect(logos).toHaveCount(5);
  for (const alt of ['Mercado Pago', 'Visa', 'Mastercard', 'American Express', 'Correo Argentino']) {
    const img = pie.getByRole('img', { name: alt });
    await img.scrollIntoViewIfNeeded();
    await expect(img).toBeVisible();
    expect(await img.evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true);
  }

  const reclamos = pie.getByRole('link', { name: 'Defensa de las y los consumidores. Para reclamos ingresá acá' });
  await expect(reclamos).toHaveAttribute('href', /^https:\/\/www\.argentina\.gob\.ar\//);
  await expect(pie).toContainText(`© ${new Date().getFullYear()} SISA`);
  await expect(pie).toContainText('Usamos Google Analytics para medir visitas.');
  // Sin datos inventados.
  await expect(pie).not.toContainText('CUIT');
  await expect(pie.locator('a[href^="mailto:"]')).toHaveCount(0);

  // A 375 las columnas se apilan; a 1280 van en fila.
  const tops = await pie.locator('.pie__interior > *').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  if (celular(page)) {
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1]);
  } else {
    expect(new Set(tops).size).toBe(1);
  }
  expect(await sinScrollHorizontal(page)).toBe(true);

  if (CAPTURAS) {
    await pie.scrollIntoViewIfNeeded();
    await pie.screenshot({ path: `${CAPTURAS}/pie-${page.viewportSize().width}.png` });
  }
});

test('WhatsApp flotante: nombre, 44 px, foco visible y link con mensaje', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}prendas.html`);
  const wa = page.getByRole('contentinfo').getByRole('link', { name: 'Escribinos por WhatsApp' });
  await expect(wa).toBeVisible();
  await expect(wa).toHaveAttribute('href', 'https://wa.me/5491164244895?text=Hola%2C%20tengo%20una%20consulta.');
  const caja = await wa.boundingBox();
  expect(caja.width).toBeGreaterThanOrEqual(44);
  expect(caja.height).toBeGreaterThanOrEqual(44);
  await wa.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(wa).toBeFocused();
  expect(await wa.evaluate((a) => getComputedStyle(a).outlineStyle)).not.toBe('none');

  // Al final de la página no tapa la fila legal.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const ultimo = await page.locator('.pie__legal-lista > li').last().boundingBox();
  const boton = await wa.boundingBox();
  expect(ultimo.y + ultimo.height <= boton.y || ultimo.x + ultimo.width <= boton.x).toBe(true);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/flotante-${page.viewportSize().width}.png` });
});

test('el checkout no tiene WhatsApp flotante', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('footer#pie .pie__lista').first()).toBeVisible();
  await expect(page.locator('.whatsapp-flotante')).toHaveCount(0);
});

test('en la ficha no tapa el botón de agregar', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  const wa = await page.getByRole('link', { name: 'Escribinos por WhatsApp' }).boundingBox();
  const accion = await page.locator('.ficha__accion').boundingBox();
  const solapa = !(wa.x + wa.width <= accion.x || accion.x + accion.width <= wa.x
    || wa.y + wa.height <= accion.y || accion.y + accion.height <= wa.y);
  expect(solapa).toBe(false);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/ficha-${page.viewportSize().width}.png` });
});

test('con el carrito abierto, el WhatsApp flotante no queda encima', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}prendas.html#carrito`);
  await expect(page.locator('#carrito')).toBeVisible();
  const wa = await page.locator('.whatsapp-flotante').boundingBox();
  const arriba = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('.whatsapp-flotante') !== null,
    { x: wa.x + wa.width / 2, y: wa.y + wa.height / 2 });
  expect(arriba).toBe(false);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/carrito-${page.viewportSize().width}.png` });
});
