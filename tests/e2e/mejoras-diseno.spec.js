// Issue #78: mejoras de la demo de diseño pasadas al sitio, a 375 y 1280 px.
// Con CAPTURAS=<carpeta> guarda las capturas de la revisión.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PAGO = 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=prueba';
// Datos de prueba, no son de una clienta real.
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };
const CARRITO = [{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 2 }];

async function preparar(page, opciones = [{ id: 'retiro', precio: 0, domicilio: false }]) {
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return { ok: true, cp: '1416', opciones };
    if (accion === 'pedido') return { ok: true, url_pago: PAGO };
    if (accion === 'estado') return { ok: true, estado: 'pagado', metodo_envio: 'retiro' };
    return CATALOGO;
  });
  await page.route('https://sandbox.mercadopago.com.ar/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Pago</p>' }));
}

async function captura(page, nombre, info) {
  if (!process.env.CAPTURAS) return;
  const ancho = page.viewportSize().width;
  await page.screenshot({ path: `${process.env.CAPTURAS}/${nombre}-${ancho}.png`, fullPage: true, animations: 'disabled' });
  void info;
}

const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('filtros plegables en celular con la cantidad elegida; en escritorio, siempre a la vista', async ({ page }, info) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla > li')).toHaveCount(5);
  const alternar = page.getByRole('button', { name: 'Filtrar y ordenar' });
  if (info.project.name === 'escritorio') {
    await expect(alternar).toBeHidden();
    await expect(page.getByLabel('Categoría')).toBeVisible();
    return;
  }
  await expect(alternar).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('Categoría')).toBeHidden();
  await expect(page.locator('#resultados')).toHaveText('5 prendas');
  await captura(page, 'catalogo-filtros-plegados', info);

  await alternar.click();
  await expect(alternar).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('Categoría')).toBeFocused();
  await page.getByLabel('Categoría').selectOption({ label: 'Remeras' });
  await expect(page.locator('#resultados')).toHaveText('2 prendas');
  await expect(alternar).toContainText('(1)');
  await captura(page, 'catalogo-filtros-abiertos', info);

  // Al plegar, el filtro sigue aplicado y el botón lo cuenta.
  await alternar.click();
  await expect(page.getByLabel('Categoría')).toBeHidden();
  await expect(page.locator('#grilla > li')).toHaveCount(2);
  expect(await sinScrollHorizontal(page)).toBe(true);
});

test('sin resultados, "Limpiar filtros" despliega los filtros y deja el foco en Categoría', async ({ page }, info) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  if (info.project.name === 'celular') await page.getByRole('button', { name: 'Filtrar y ordenar' }).click();
  await page.getByLabel('Categoría').selectOption({ label: 'Camisas' });
  await page.getByLabel('Talle').selectOption('S');
  if (info.project.name === 'celular') await page.getByRole('button', { name: 'Filtrar y ordenar' }).click();
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page.getByLabel('Categoría')).toBeFocused();
  await expect(page.locator('#grilla > li')).toHaveCount(5);
});

test('la card muestra la segunda foto al pasar el mouse, decorativa', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  const card = page.locator('#grilla > li').first();
  const segunda = card.locator('.card__foto--2');
  await expect(segunda).toHaveAttribute('alt', '');
  await expect(segunda).toHaveCSS('opacity', '0');
  await card.hover();
  await expect(segunda).toHaveCSS('opacity', '1');
  // Una prenda con una sola foto no tiene segunda.
  await expect(page.locator('#grilla > li').nth(1).locator('.card__foto--2')).toHaveCount(0);
  // La foto aparece con fundido al cargar.
  await expect(card.locator('.card__foto').first()).toHaveClass(/foto--lista/);
});

test('ficha: bloque "Envío y cambios" con los textos de la SPEC y links a las páginas', async ({ page }, info) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  const bloque = page.getByRole('region', { name: 'Envío y cambios' });
  await expect(bloque).toBeVisible();
  await expect(bloque).toContainText('Retiro sin cargo en Villa del Parque, listo en 24/48 h hábiles');
  await expect(bloque).toContainText('a convenir por WhatsApp y se paga aparte');
  await expect(bloque).toContainText('5 días');
  // Nunca "envío a confirmar" ni montos escritos: el precio sale del carrito.
  await expect(bloque).not.toContainText('a confirmar');
  await expect(bloque).not.toContainText('$');
  await expect(bloque.getByRole('link', { name: 'Más sobre envíos' })).toHaveAttribute('href', 'envios.html');
  await expect(bloque.getByRole('link', { name: 'Cambios y devoluciones' })).toHaveAttribute('href', 'cambios.html');
  for (const link of await bloque.getByRole('link').all()) {
    expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await captura(page, 'ficha', info);
});

test('ficha en celular: indicador de fotos y nombre y precio sin scroll en 375×667', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'el indicador es solo para celular');
  await page.setViewportSize({ width: 375, height: 667 });
  await preparar(page);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.locator('#galeria-texto')).toHaveText('Foto 1 de 2');
  await expect(page.locator('.galeria__punto')).toHaveCount(2);
  await expect(page.locator('.galeria__punto').first()).toHaveClass(/galeria__punto--activo/);

  // Nombre y precio entran en la primera pantalla, arriba de la barra fija de "Agregar".
  const barra = await page.locator('.ficha__accion').boundingBox();
  const precio = await page.locator('#precio').boundingBox();
  expect(precio.y + precio.height).toBeLessThanOrEqual(barra.y);
  await captura(page, 'ficha-primera-pantalla', info);

  await page.locator('#fotos').evaluate((n) => { n.scrollLeft = n.clientWidth; });
  await expect(page.locator('#galeria-texto')).toHaveText('Foto 2 de 2');
  await expect(page.locator('.galeria__punto').nth(1)).toHaveClass(/galeria__punto--activo/);
  expect(await sinScrollHorizontal(page)).toBe(true);
});

test('ficha con una sola foto: sin indicador', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prenda.html?id=P2`);
  await expect(page.locator('#ficha')).toBeVisible();
  await expect(page.locator('#galeria-indicador')).toBeHidden();
});

test('carrito: el número late al agregar y el panel sale con animación antes de cerrarse', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  const cantidad = page.locator('.carrito-boton__cantidad');
  await expect(cantidad).not.toHaveClass(/carrito-boton__cantidad--cambio/);
  await page.locator('#talles label').filter({ has: page.locator('input[value="S"]') }).click();
  await page.locator('#agregar').click();
  await expect(cantidad).toHaveClass(/carrito-boton__cantidad--cambio/);

  const panel = page.locator('#carrito');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel).toHaveClass(/panel--saliendo/);
  await expect(panel).toBeHidden();
  await expect(panel).not.toHaveClass(/panel--saliendo/);
  // El <dialog> devuelve el foco a "Agregar al carrito".
  await expect(page.locator('#agregar')).toBeFocused();

  // Escape también cierra.
  await page.getByRole('button', { name: /^Carrito/ }).click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('con "reducir movimiento" no hay animaciones ni transiciones, y el carrito cierra en el acto', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  await expect(page.locator('#grilla > li')).toHaveCount(5);
  const duraciones = await page.evaluate(() => {
    const valores = [];
    for (const n of document.querySelectorAll('.boton, .card__foto, a, .carrito-boton__cantidad')) {
      const s = getComputedStyle(n);
      valores.push(parseFloat(s.transitionDuration) * (s.transitionDuration.endsWith('ms') ? 1 : 1000));
      valores.push(parseFloat(s.animationDuration) * (s.animationDuration.endsWith('ms') ? 1 : 1000));
    }
    return Math.max(...valores);
  });
  expect(duraciones).toBeLessThan(1);
  // Sin fundido entre páginas: la regla @view-transition solo vale sin "reducir movimiento".
  const vt = await page.evaluate(() => matchMedia('(prefers-reduced-motion: no-preference)').matches);
  expect(vt).toBe(false);

  await page.getByRole('button', { name: /^Carrito/ }).click();
  const panel = page.locator('#carrito');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  expect(await panel.evaluate((d) => d.open)).toBe(false);
});

test('pedido aprobado: check y resumen de lo que se compró, guardado al tocar Pagar sin datos de la clienta', async ({ page }, info) => {
  await preparar(page, [{ id: 'correo_sucursal', precio: 8300, domicilio: false }]);
  await page.addInitScript((carrito) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify(carrito));
      sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'correo_sucursal' }));
      sessionStorage.setItem('sembrado', '1');
    }
  }, CARRITO);
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
  await page.getByLabel('Nombre y apellido').fill(CLIENTA.nombre);
  await page.getByLabel('Email').fill(CLIENTA.email);
  await page.getByLabel('Teléfono').fill(CLIENTA.telefono);
  await page.getByLabel('DNI').fill(CLIENTA.dni);
  await page.locator('#pagar').click();
  await expect(page).toHaveURL(PAGO);

  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado&payment_id=1&status=approved`);
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'aprobado');
  await expect(page.locator('.aprobado__icono')).toHaveCount(1);
  const resumen = page.getByRole('region', { name: 'Tu compra' });
  await expect(resumen).toContainText('Remera de lino · Negro · Talle S × 2');
  await expect(resumen).toContainText('$ 50.000');
  await expect(resumen).toContainText('Envío: Correo Argentino a sucursal');
  await expect(resumen).toContainText('$ 8.300');
  await expect(resumen.locator('.compra-resumen__fila--total')).toContainText('$ 58.300');
  expect(await sinScrollHorizontal(page)).toBe(true);
  await captura(page, 'pedido-aprobado', info);

  const guardado = await page.evaluate(() => JSON.stringify(sessionStorage));
  for (const dato of Object.values(CLIENTA)) expect(guardado).not.toContain(dato);
});

test('pedido aprobado sin resumen guardado (otra pestaña): solo el texto de siempre', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'aprobado');
  await expect(page.locator('.aprobado__icono')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Tu compra' })).toHaveCount(0);
});

test('pago rechazado: sin check ni resumen', async ({ page }) => {
  await prepararSitio(page, () => ({ ok: true, estado: 'rechazado', metodo_envio: 'retiro' }));
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=rechazado`);
  await expect(page.locator('#resultado')).toHaveAttribute('data-vista', 'rechazado');
  await expect(page.locator('.aprobado__icono')).toHaveCount(0);
});
