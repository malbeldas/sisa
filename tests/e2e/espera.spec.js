// Issue #48: botones "cargando" en Pagar, Calcular y Pedir el arrepentimiento,
// con respuestas demoradas del Apps Script, a 375 y 1280 px. El reloj de la
// página es el de Playwright (page.clock) para no esperar 30 s de verdad.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PAGO = 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=prueba';
const ESPRESSO = 'rgb(74, 52, 42)';
const LINO = 'rgb(245, 241, 234)';
// Datos de prueba, no son de una clienta real.
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };
const CARRITO = [
  { producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 },
  { producto_id: 'P2', variante_id: 'P2-L', cantidad: 1 },
];
const RETIRO = { id: 'retiro', precio: 0, domicilio: false };

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
// `foco`: el botón, que se lleva al centro de la pantalla.
async function capturar(page, foco, nombre) {
  if (!process.env.CAPTURAS) return;
  await foco.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await page.mouse.move(0, 0);
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${ancho}.png`) });
}

/**
 * Responde la acción `accion` recién cuando el test llama a soltar(datos).
 * Devuelve { pedidos, soltar }: pedidos cuenta las llamadas recibidas.
 */
async function demorar(page, accion) {
  const pendientes = [];
  const control = { pedidos: 0 };
  await page.route((url) => url.searchParams.get('action') === accion, (route) => {
    control.pedidos++;
    pendientes.push(route);
  });
  control.soltar = async (datos) => {
    for (const route of pendientes.splice(0)) {
      // Si el sitio ya abortó la llamada, fulfill falla: no importa.
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(datos) }).catch(() => {});
    }
  };
  return control;
}

async function prepararCheckout(page, { envio = { cp: '1416', opcion: 'retiro' } } = {}) {
  await page.clock.install();
  await prepararSitio(page, (url) => {
    if (url.searchParams.get('action') === 'envio') return { ok: true, cp: url.searchParams.get('cp'), opciones: [RETIRO] };
    return CATALOGO;
  });
  await page.route('https://sandbox.mercadopago.com.ar/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Mercado Pago de prueba</title><p>Pago</p>' }));
  await page.addInitScript(({ carrito, envio }) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify(carrito));
      if (envio) sessionStorage.setItem('sisa-envio', JSON.stringify(envio));
      sessionStorage.setItem('sembrado', '1');
    }
  }, { carrito: CARRITO, envio });
}

async function abrirCheckoutCompleto(page) {
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
  await page.getByLabel('Nombre y apellido').fill(CLIENTA.nombre);
  await page.getByLabel('Email').fill(CLIENTA.email);
  await page.getByLabel('Teléfono').fill(CLIENTA.telefono);
  await page.getByLabel('DNI').fill(CLIENTA.dni);
  await expect(page.locator('#pagar')).toHaveText('Pagar $ 66.000');
}

async function verCargando(boton, texto) {
  await expect(boton).toHaveText(texto);
  await expect(boton).toHaveAttribute('aria-busy', 'true');
  await expect(boton).toHaveAttribute('aria-disabled', 'true');
  await expect(boton).not.toHaveAttribute('disabled', /.*/);
  await expect(boton.locator('.boton__spinner')).toBeVisible();
}

test('Pagar: spinner y "Abriendo Mercado Pago…" con su color, y un segundo toque no manda otro pedido', async ({ page }) => {
  await prepararCheckout(page);
  const pedido = await demorar(page, 'pedido');
  await abrirCheckoutCompleto(page);
  const pagar = page.locator('#pagar');
  const ancho = (await pagar.boundingBox()).width;

  await pagar.click();
  await verCargando(pagar, 'Abriendo Mercado Pago…');
  // Color primario, no el aspecto de deshabilitado.
  await expect(pagar).toHaveCSS('background-color', ESPRESSO);
  await expect(pagar).toHaveCSS('color', LINO);
  expect((await pagar.boundingBox()).width).toBeGreaterThanOrEqual(ancho - 1);
  // El spinner gira: se mide su tamaño en CSS, no la caja rotada.
  await expect(pagar.locator('.boton__spinner')).toHaveCSS('width', '16px');
  await expect(pagar.locator('.boton__spinner')).toHaveCSS('height', '16px');
  await capturar(page, pagar, 'pagar-cargando');

  // aria-disabled: Playwright lo toma como deshabilitado, el toque se fuerza.
  await pagar.click({ force: true });
  await expect.poll(() => pedido.pedidos).toBe(1);

  await pedido.soltar({ ok: true, url_pago: PAGO });
  await expect(page).toHaveURL(PAGO);
  expect(pedido.pedidos).toBe(1);
});

test('Pagar: a los 8 s dice que sigue en curso y a los 30 s corta con error y deja reintentar', async ({ page }) => {
  await prepararCheckout(page);
  const pedido = await demorar(page, 'pedido');
  await abrirCheckoutCompleto(page);
  const pagar = page.locator('#pagar');
  const espera = page.locator('#pagar-espera');

  await pagar.click();
  await verCargando(pagar, 'Abriendo Mercado Pago…');
  await page.clock.runFor(7000);
  await expect(espera).toBeHidden();
  await page.clock.runFor(1500);
  await expect(espera).toHaveText('Seguimos preparando tu pago. No cierres esta página.');
  await capturar(page, pagar, 'pagar-8s');

  await page.clock.runFor(22000);
  await expect(page.getByRole('alert')).toContainText('No se te cobró nada');
  await expect(pagar).toHaveText('Pagar $ 66.000');
  await expect(pagar).not.toHaveAttribute('aria-busy', /.*/);
  await expect(pagar).toHaveAttribute('aria-disabled', 'false');
  await expect(pagar).toBeFocused();
  await expect(espera).toBeHidden();
  await capturar(page, pagar, 'pagar-30s');

  // Reintento: la respuesta tardía de la primera llamada no hace nada.
  await pedido.soltar({ ok: false, error: 'ocupado' });
  await pagar.click();
  await expect.poll(() => pedido.pedidos).toBe(2);
  await verCargando(pagar, 'Abriendo Mercado Pago…');
  await pedido.soltar({ ok: true, url_pago: PAGO });
  await expect(page).toHaveURL(PAGO);
});

test('Pagar: si la página vuelve de la caché con "atrás", el botón está usable', async ({ page }) => {
  await prepararCheckout(page);
  const pedido = await demorar(page, 'pedido');
  await abrirCheckoutCompleto(page);
  const pagar = page.locator('#pagar');
  await pagar.click();
  await verCargando(pagar, 'Abriendo Mercado Pago…');
  // Lo que pasa al restaurar desde la bfcache con el botón cargando.
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(pagar).toHaveText('Pagar $ 66.000');
  await expect(pagar).not.toHaveAttribute('aria-busy', /.*/);
  await expect(pagar).toHaveAttribute('aria-disabled', 'false');
  await pedido.soltar({ ok: true, url_pago: PAGO });
  await page.clock.runFor(1000);
  await expect(page).toHaveURL(`${ORIGEN}checkout.html`);
});

test('Pagar: volver desde Mercado Pago con "atrás" deja el botón usable', async ({ page }) => {
  await prepararCheckout(page);
  const pedido = await demorar(page, 'pedido');
  await abrirCheckoutCompleto(page);
  await page.locator('#pagar').click();
  await pedido.soltar({ ok: true, url_pago: PAGO });
  await expect(page).toHaveURL(PAGO);
  await page.goBack();
  await expect(page.locator('#checkout')).toBeVisible();
  await expect(page.locator('#pagar')).not.toHaveAttribute('aria-busy', /.*/);
  await expect(page.locator('#pagar')).not.toHaveText('Abriendo Mercado Pago…');
});

test('Calcular: "Calculando…" con spinner, a los 6 s sigue en curso y a los 30 s corta con error', async ({ page }) => {
  await prepararCheckout(page, { envio: null });
  const envio = await demorar(page, 'envio');
  await page.goto(`${ORIGEN}checkout.html`);
  await expect(page.locator('#checkout')).toBeVisible();
  const calcular = page.getByRole('button', { name: /Calcula/ });
  await page.getByLabel('Código postal').fill('1416');
  await calcular.click();
  await verCargando(calcular, 'Calculando…');
  await expect(calcular).toHaveCSS('border-top-color', ESPRESSO);
  await calcular.click({ force: true });
  await page.getByLabel('Código postal').press('Enter');
  await expect.poll(() => envio.pedidos).toBe(1);
  await capturar(page, calcular, 'calcular-cargando');

  await page.clock.runFor(6500);
  await expect(page.locator('.envio__estado')).toHaveText('Sigue calculando el envío, puede tardar unos segundos más.');
  await capturar(page, calcular, 'calcular-6s');

  await page.clock.runFor(24000);
  await expect(page.locator('#envio-cp-error')).toHaveText('El cálculo del envío tardó demasiado. Tocá Calcular para probar de nuevo.');
  await expect(calcular).toHaveText('Calcular');
  await expect(calcular).not.toHaveAttribute('aria-busy', /.*/);
  await expect(calcular).not.toHaveAttribute('aria-disabled', /.*/);

  await envio.soltar({ ok: true, cp: '1416', opciones: [RETIRO] });
  await calcular.click();
  await expect.poll(() => envio.pedidos).toBe(2);
  await envio.soltar({ ok: true, cp: '1416', opciones: [RETIRO] });
  await expect(page.getByRole('radio', { name: /Retiro en Villa del Parque/ })).toBeVisible();
  await expect(calcular).toHaveText('Calcular');
});

test('Pedir el arrepentimiento: spinner, aviso a los 8 s, corte a los 30 s y reintento', async ({ page }) => {
  await page.clock.install();
  await prepararSitio(page, { ok: true, prendas: [] });
  const arr = await demorar(page, 'arrepentimiento');
  await page.goto(`${ORIGEN}arrepentimiento.html`);
  await page.getByLabel('Número de pedido').fill('abc234');
  await page.getByLabel('Nombre y apellido').fill(CLIENTA.nombre);
  await page.getByLabel('Email').fill(CLIENTA.email);
  const boton = page.locator('#arrepentimiento-enviar');
  await boton.click();
  await verCargando(boton, 'Enviando…');
  await expect(boton).toHaveCSS('background-color', ESPRESSO);
  await boton.click({ force: true });
  await expect.poll(() => arr.pedidos).toBe(1);
  await capturar(page, boton, 'arrepentimiento-cargando');

  await page.clock.runFor(8500);
  await expect(page.locator('#arrepentimiento-espera')).toHaveText('Seguimos enviando tu solicitud. No cierres esta página.');
  await capturar(page, boton, 'arrepentimiento-8s');

  await page.clock.runFor(22000);
  await expect(page.locator('#arrepentimiento-aviso')).toContainText('tardó demasiado');
  await expect(boton).toHaveText('Pedir el arrepentimiento');
  await expect(boton).not.toHaveAttribute('aria-busy', /.*/);
  await expect(page.locator('#arrepentimiento-espera')).toBeHidden();

  await arr.soltar({ ok: true, codigo: 'ARR-AAAAAA', repetida: false });
  await boton.click();
  await expect.poll(() => arr.pedidos).toBe(2);
  await arr.soltar({ ok: true, codigo: 'ARR-K7M2QP', repetida: true });
  await expect(page.locator('#arrepentimiento-codigo')).toHaveText('ARR-K7M2QP');
});

test('con "reducir movimiento" el spinner no gira', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararCheckout(page);
  await demorar(page, 'pedido');
  await abrirCheckoutCompleto(page);
  await page.locator('#pagar').click();
  const spinner = page.locator('#pagar .boton__spinner');
  await expect(spinner).toBeVisible();
  await expect(spinner).toHaveCSS('animation-name', 'none');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(spinner).toHaveCSS('animation-name', 'boton-girar');
});
