// Issue #11: criterios de aceptación del checkout, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CHECKOUT = `${ORIGEN}checkout.html`;
const PAGO = 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=prueba';
const pagar = (page) => page.locator('#pagar');

// Precios de prueba, no son los de SISA (SPEC §9, pregunta 2 al cliente).
const RETIRO = { id: 'retiro', precio: 0, domicilio: false };
function respuestaEnvio(cp) {
  if (!/^\d{4}$/.test(cp)) return { ok: false, error: 'cp_invalido' };
  const n = Number(cp);
  if (n >= 1000 && n <= 1499) return { ok: true, cp, opciones: [RETIRO, { id: 'moto', zona: 'CABA', precio: 0, a_convenir: true, domicilio: true }] };
  return {
    ok: true,
    cp,
    opciones: [RETIRO, { id: 'correo_domicilio', precio: 9000, domicilio: true }, { id: 'correo_sucursal', precio: 7000, domicilio: false }],
  };
}

// Datos de prueba, no son de una clienta real.
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };

const CARRITO = [
  { producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 },
  { producto_id: 'P2', variante_id: 'P2-L', cantidad: 1 },
];

async function preparar(page, { carrito = CARRITO, envio = { cp: '1416', opcion: 'retiro' }, pedido = { ok: true, url_pago: PAGO } } = {}) {
  const enviados = [];
  await prepararSitio(page, (url) => {
    const accion = url.searchParams.get('action');
    if (accion === 'envio') return respuestaEnvio(url.searchParams.get('cp'));
    if (accion === 'pedido') return pedido;
    return CATALOGO;
  });
  await page.route('https://sandbox.mercadopago.com.ar/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Mercado Pago de prueba</title><p>Pago</p>' }));
  page.on('request', (r) => {
    if (r.url().includes('action=pedido')) enviados.push({ metodo: r.method(), url: r.url(), cuerpo: r.postData() });
  });
  await page.addInitScript(({ carrito, envio }) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify(carrito));
      if (envio) sessionStorage.setItem('sisa-envio', JSON.stringify(envio));
      sessionStorage.setItem('sembrado', '1');
    }
  }, { carrito, envio });
  return enviados;
}

async function abrir(page) {
  await page.goto(CHECKOUT);
  await expect(page.locator('#checkout')).toBeVisible();
}

async function completarDatos(page, datos = CLIENTA) {
  await page.getByLabel('Nombre y apellido').fill(datos.nombre);
  await page.getByLabel('Email').fill(datos.email);
  await page.getByLabel('Teléfono').fill(datos.telefono);
  await page.getByLabel('DNI').fill(datos.dni);
}

async function verResumen(page) {
  const boton = page.locator('#resumen-alternar');
  if (await boton.isVisible()) await boton.click();
}

test('el carrito tiene "Iniciar compra", que lleva al checkout', async ({ page }) => {
  await preparar(page);
  await page.goto(`${ORIGEN}prendas.html`);
  await page.locator('#abrir-carrito').click();
  const dialogo = page.getByRole('dialog', { name: 'Tu carrito' });
  await expect(dialogo.locator('.linea')).toHaveCount(2);
  await dialogo.getByRole('link', { name: 'Iniciar compra' }).click();
  await expect(page).toHaveURL(CHECKOUT);
  await expect(page.getByRole('heading', { name: 'Finalizar compra' })).toBeVisible();
});

test('con una prenda sin stock en el carrito, el botón dice qué hacer', async ({ page }) => {
  await preparar(page, { carrito: [...CARRITO, { producto_id: 'P3', variante_id: 'P3-M', cantidad: 1 }] });
  await page.goto(`${ORIGEN}prendas.html`);
  await page.locator('#abrir-carrito').click();
  const dialogo = page.getByRole('dialog', { name: 'Tu carrito' });
  await expect(dialogo.getByRole('button', { name: 'Quitá las prendas sin stock para seguir' })).toBeDisabled();
  await expect(dialogo.getByRole('link', { name: 'Iniciar compra' })).toHaveCount(0);
});

test('"Modificar el carrito" abre el panel del carrito', async ({ page }) => {
  await preparar(page);
  await abrir(page);
  await verResumen(page);
  await page.getByRole('link', { name: 'Modificar el carrito' }).click();
  await expect(page.getByRole('dialog', { name: 'Tu carrito' })).toBeVisible();
});

test('escenario 1: con datos válidos y un envío elegido puede seguir al pago', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await expect(page.getByRole('radio', { name: /Retiro en Villa del Parque/ })).toBeChecked();
  await expect(pagar(page)).toHaveText('Completá tus datos');
  await completarDatos(page);
  await expect(pagar(page)).toHaveText('Pagar $ 66.000');
  await expect(pagar(page)).toHaveAttribute('aria-disabled', 'false');
  await pagar(page).click();
  await expect(page).toHaveURL(PAGO);

  expect(enviados).toHaveLength(1);
  expect(enviados[0].metodo).toBe('POST');
  const cuerpo = JSON.parse(enviados[0].cuerpo);
  expect(cuerpo).toEqual({
    items: [{ variante_id: 'P1-S', cantidad: 1 }, { variante_id: 'P2-L', cantidad: 1 }],
    envio: { cp: '1416', opcion: 'retiro' },
    clienta: CLIENTA,
    direccion: null,
  });
  // SPEC §7.1 y §7.4: ni precios en el cuerpo ni datos de la clienta en la URL.
  expect(enviados[0].cuerpo).not.toMatch(/precio|total/);
  for (const v of Object.values(CLIENTA)) expect(enviados[0].url).not.toContain(encodeURIComponent(v));
});

test('escenario 2: moto pide la dirección completa; retiro y sucursal no', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await expect(page.getByRole('group', { name: 'Dirección de entrega' })).toBeHidden();

  await page.getByRole('radio', { name: /Moto a domicilio/ }).check();
  await expect(page.getByRole('group', { name: 'Dirección de entrega' })).toBeVisible();
  await expect(page.locator('#direccion-cp')).toHaveText('1416');
  await completarDatos(page);
  await expect(pagar(page)).toHaveText('Completá dirección');

  await page.getByLabel('Calle').fill('Av. Siempreviva');
  await page.getByLabel('Altura').fill('742');
  await page.getByLabel('Piso y depto (opcional)').fill('3 B');
  await page.getByLabel('Localidad').fill('Villa del Parque');
  // #30: la moto no suma, se paga solo lo de las prendas.
  await expect(pagar(page)).toHaveText('Pagar $ 66.000');
  await pagar(page).click();
  await expect(page).toHaveURL(PAGO);
  expect(JSON.parse(enviados[0].cuerpo).direccion).toEqual({ calle: 'Av. Siempreviva', numero: '742', piso: '3 B', localidad: 'Villa del Parque' });
});

test('escenario 2: correo a sucursal no pide dirección; a domicilio sí', async ({ page }) => {
  await preparar(page, { envio: { cp: '5000', opcion: 'correo_sucursal' } });
  await abrir(page);
  await expect(page.getByRole('radio', { name: /Correo Argentino a sucursal/ })).toBeChecked();
  await expect(page.getByRole('group', { name: 'Dirección de entrega' })).toBeHidden();
  await page.getByRole('radio', { name: /Correo Argentino a domicilio/ }).check();
  await expect(page.getByRole('group', { name: 'Dirección de entrega' })).toBeVisible();
});

test('escenario 3: al intentar seguir con campos vacíos o mal escritos ve los errores y el botón dice qué falta', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await page.getByLabel('Email').fill('ana@');
  await page.getByLabel('DNI').fill('123');
  await expect(pagar(page)).toHaveText('Completá tus datos');
  // aria-disabled: se ve deshabilitado pero se puede tocar para ver qué falta.
  await pagar(page).click({ force: true });

  await expect(page.locator('#nombre-error')).toHaveText('Escribí tu nombre y apellido.');
  await expect(page.locator('#email-error')).toHaveText('Revisá el email: tiene que ser como nombre@ejemplo.com.');
  await expect(page.locator('#telefono-error')).toHaveText('Escribí tu teléfono.');
  await expect(page.locator('#dni-error')).toHaveText('El DNI tiene 7 u 8 números, por ejemplo 30123456.');
  await expect(page.getByLabel('Nombre y apellido')).toBeFocused();
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Revisá el email: tiene que ser como nombre@ejemplo.com.');
  expect(enviados).toHaveLength(0);

  // Al corregir, el error se va.
  await page.getByLabel('Email').fill('ana@ejemplo.com');
  await expect(page.locator('#email-error')).toBeHidden();
  await expect(pagar(page)).toHaveText('Completá nombre, teléfono y DNI');
});

test('escenario 3: el error de un campo aparece al salir de él, no mientras escribe por primera vez', async ({ page }) => {
  await preparar(page);
  await abrir(page);
  await page.getByLabel('Email').fill('ana');
  await expect(page.locator('#email-error')).toBeHidden();
  await page.getByLabel('Email').blur();
  await expect(page.locator('#email-error')).toBeVisible();
});

test('escenario 3: sin envío elegido el botón lo pide y lleva al código postal', async ({ page }) => {
  await preparar(page, { envio: null });
  await abrir(page);
  await completarDatos(page);
  await expect(pagar(page)).toHaveText('Completá envío');
  await pagar(page).click({ force: true });
  await expect(page.getByLabel('Código postal')).toBeFocused();
  // #99: sin opciones calculadas, el error dice qué hacer.
  await expect(page.locator('#envio-cp-error')).toHaveText('Escribí tu código postal y tocá Calcular.');
});

test('Enter en un campo no paga', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await completarDatos(page);
  await page.getByLabel('DNI').press('Enter');
  await expect(page).toHaveURL(CHECKOUT);
  expect(enviados).toHaveLength(0);
});

test('escenario 4 y #30 escenario 2: el resumen muestra prendas, envío y total; la moto dice "A convenir" y no suma', async ({ page }) => {
  await preparar(page, { envio: { cp: '1416', opcion: 'moto' } });
  await abrir(page);
  await verResumen(page);
  const resumen = page.locator('.resumen-pedido');
  await expect(resumen.locator('.resumen-linea')).toHaveCount(2);
  await expect(resumen.locator('.resumen-linea').first()).toContainText('Remera de lino');
  await expect(resumen.locator('.resumen-linea').first()).toContainText('Talle S · 1 unidad');
  await expect(resumen.locator('.resumen-linea').first()).toContainText('$ 25.000');
  await expect(page.locator('#checkout-subtotal')).toHaveText('$ 66.000');
  await expect(page.locator('#checkout-envio')).toHaveText('A convenir');
  await expect(page.locator('#checkout-total')).toHaveText('$ 66.000');
  await expect(page.locator('#checkout-nota-envio')).toContainText('El envío en moto se paga aparte');
});

test('escenario 4: en celular el resumen es desplegable; en escritorio está a la vista', async ({ page }, info) => {
  await preparar(page);
  await abrir(page);
  const alternar = page.locator('#resumen-alternar');
  if (info.project.name === 'celular') {
    await expect(alternar).toHaveText('Ver resumen · $ 66.000');
    await expect(alternar).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#resumen-lineas')).toBeHidden();
    await alternar.click();
    await expect(alternar).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#resumen-lineas')).toBeVisible();
    // Arriba del formulario.
    const r = await page.locator('.resumen-pedido').boundingBox();
    const f = await page.getByLabel('Nombre y apellido').boundingBox();
    expect(r.y).toBeLessThan(f.y);
  } else {
    await expect(alternar).toBeHidden();
    await expect(page.locator('#resumen-lineas')).toBeVisible();
    // Columna derecha.
    const r = await page.locator('.resumen-pedido').boundingBox();
    const f = await page.getByLabel('Nombre y apellido').boundingBox();
    expect(r.x).toBeGreaterThan(f.x + f.width);
  }
});

test('cambiar el envío en el checkout actualiza el total', async ({ page }) => {
  await preparar(page);
  await abrir(page);
  await verResumen(page);
  await expect(page.locator('#checkout-total')).toHaveText('$ 66.000');
  await page.getByRole('radio', { name: /Moto a domicilio/ }).check();
  await expect(page.locator('#checkout-envio')).toHaveText('A convenir');
  await expect(page.locator('#checkout-total')).toHaveText('$ 66.000');
  await expect(page.locator('#checkout-nota-envio')).toBeVisible();
  await page.getByRole('radio', { name: /Retiro/ }).check();
  await expect(page.locator('#checkout-nota-envio')).toHaveCount(0);
});

test('con correo el total suma el envío', async ({ page }) => {
  await preparar(page, { envio: { cp: '5000', opcion: 'correo_domicilio' } });
  await abrir(page);
  await verResumen(page);
  await expect(page.locator('#checkout-envio')).toHaveText('$ 9.000');
  await expect(page.locator('#checkout-total')).toHaveText('$ 75.000');
});

test('una prenda que se quedó sin stock sale de la compra con aviso', async ({ page }) => {
  await preparar(page, { carrito: [...CARRITO, { producto_id: 'P3', variante_id: 'P3-M', cantidad: 1 }] });
  await abrir(page);
  await expect(page.locator('#avisos')).toContainText('Una prenda de tu carrito se quedó sin stock y la sacamos.');
  await verResumen(page);
  await expect(page.locator('.resumen-linea')).toHaveCount(2);
  const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem('sisa-carrito')));
  expect(guardado.map((i) => i.variante_id)).toEqual(['P1-S', 'P2-L']);
});

test('con el carrito vacío ofrece ver prendas', async ({ page }) => {
  await preparar(page, { carrito: [] });
  await page.goto(CHECKOUT);
  await expect(page.locator('#estado')).toContainText('Tu carrito está vacío');
  await expect(page.getByRole('link', { name: 'Ver prendas' })).toBeVisible();
  await expect(page.locator('#checkout')).toBeHidden();
});

test('si falla crear el pedido, avisa en texto y deja reintentar', async ({ page }) => {
  await preparar(page, { pedido: { ok: false, error: 'error_interno' } });
  await abrir(page);
  await completarDatos(page);
  await pagar(page).click();
  await expect(page.getByRole('alert')).toContainText('No pudimos abrir Mercado Pago');
  await expect(pagar(page)).toHaveText('Pagar $ 66.000');
  await expect(page).toHaveURL(CHECKOUT);
});

test('si una prenda se quedó sin stock al pagar, lo dice en texto', async ({ page }) => {
  await preparar(page, { pedido: { ok: false, error: 'sin_stock' } });
  await abrir(page);
  await completarDatos(page);
  await pagar(page).click();
  await expect(page.getByRole('alert')).toContainText('se quedó sin stock mientras comprabas');
  await expect(page).toHaveURL(CHECKOUT);
});

test('un link de pago que no es de Mercado Pago no se abre', async ({ page }) => {
  await preparar(page, { pedido: { ok: true, url_pago: 'https://otro.test/pagar' } });
  await abrir(page);
  await completarDatos(page);
  await pagar(page).click();
  await expect(page.getByRole('alert')).toContainText('No pudimos abrir Mercado Pago');
  await expect(page).toHaveURL(CHECKOUT);
});

test('los datos de la clienta no aparecen en la URL, la consola ni el almacenamiento (SPEC §7.4)', async ({ page }) => {
  const consola = [];
  page.on('console', (m) => consola.push(m.text()));
  await preparar(page, { pedido: { ok: false, error: 'error_interno' } });
  await abrir(page);
  await completarDatos(page);
  await page.getByRole('radio', { name: /Moto a domicilio/ }).check();
  await page.getByLabel('Calle').fill('Av. Siempreviva');
  await page.getByLabel('Altura').fill('742');
  await page.getByLabel('Localidad').fill('Villa del Parque');
  await pagar(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  const almacenado = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  for (const v of [...Object.values(CLIENTA), 'Siempreviva']) {
    expect(page.url()).not.toContain(v);
    expect(consola.join('\n')).not.toContain(v);
    expect(almacenado).not.toContain(v);
  }
});

test('sin scroll horizontal y con áreas táctiles de 44 px', async ({ page }) => {
  await preparar(page, { envio: { cp: '1416', opcion: 'moto' } });
  await abrir(page);
  await verResumen(page);
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(ancho).toBe(0);
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll('#checkout input:not([type="radio"]), #checkout button, #checkout a')]
      .filter((n) => n.offsetParent !== null)
      .map((n) => ({ id: n.id || n.textContent.trim(), alto: n.getBoundingClientRect().height }))
      .filter((n) => n.alto < 44));
  expect(chicos).toEqual([]);
  await expect(page.locator('#checkout label').first()).toBeVisible();
});

/* --- Issue #57: sugerir la corrección de un email mal tipeado --- */

test('#57 al salir del email con "gmail.cm" sugiere "gmail.com" y lo corrige de un toque', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await page.getByLabel('Email').fill('ana@gmail.cm');
  const sugerencia = page.locator('#email-sugerencia');
  await expect(sugerencia).toBeEmpty();
  await page.getByLabel('Email').blur();
  await expect(sugerencia).toContainText('¿Quisiste decir ana@gmail.com?');
  await expect(sugerencia).toHaveAttribute('aria-live', 'polite');
  const corregir = sugerencia.getByRole('button', { name: 'Sí, corregir' });
  const caja = await corregir.boundingBox();
  expect(caja.height).toBeGreaterThanOrEqual(44);
  if (process.env.CAPTURAS) await page.locator('.campo', { has: page.getByLabel('Email') }).screenshot({ path: `${process.env.CAPTURAS}/sugerencia-${page.viewportSize().width}.png` });
  await corregir.click();
  await expect(page.getByLabel('Email')).toHaveValue('ana@gmail.com');
  await expect(page.getByLabel('Email')).toBeFocused();
  await expect(sugerencia).toBeEmpty();
  expect(enviados).toHaveLength(0);
});

test('#57 un email correcto o de otro dominio no muestra sugerencia', async ({ page }) => {
  await preparar(page);
  await abrir(page);
  for (const email of ['ana@gmail.com', 'ana@estudio.com.ar']) {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Email').blur();
    await expect(page.locator('#email-sugerencia')).toBeEmpty();
  }
});

test('#57 si ignora la sugerencia puede pagar igual con el email como lo escribió', async ({ page }) => {
  const enviados = await preparar(page);
  await abrir(page);
  await completarDatos(page, { ...CLIENTA, email: 'ana@gmail.cm' });
  await page.getByLabel('Email').focus();
  await page.getByLabel('Teléfono').focus();
  await expect(page.locator('#email-sugerencia')).toContainText('ana@gmail.com');
  // Al volver a escribir, la sugerencia se va hasta que salga del campo.
  await page.getByLabel('Email').fill('ana@gmail.cmm');
  await expect(page.locator('#email-sugerencia')).toBeEmpty();
  await page.getByLabel('Email').fill('ana@gmail.cm');
  await pagar(page).click();
  await expect(page).toHaveURL(PAGO);
  expect(enviados).toHaveLength(1);
  expect(JSON.parse(enviados[0].cuerpo).clienta.email).toBe('ana@gmail.cm');
});

// Revisión de #90: con el header fijo, el resumen fijo de escritorio queda debajo, sin taparse.
test('escritorio: al bajar, el header fijo no tapa el resumen', async ({ page }) => {
  test.skip(page.viewportSize().width < 1024, 'el resumen fijo es de escritorio');
  await preparar(page);
  await abrir(page);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  const header = await page.locator('header.header').boundingBox();
  const titulo = await page.locator('.resumen-pedido').boundingBox();
  expect(header.y).toBe(0);
  expect(titulo.y).toBeGreaterThanOrEqual(header.y + header.height);
});

test('reintentar tras un error conserva carrito y envío a sucursal sin duplicar solicitudes', async ({ page }) => {
  const pedido = { ok: false, error: 'error_interno' };
  const enviados = await preparar(page, { pedido, envio: { cp: '5000', opcion: 'correo_sucursal' } });
  await abrir(page);
  await completarDatos(page);
  await expect(pagar(page)).toHaveText('Pagar $ 73.000');
  await pagar(page).click();
  await expect(page.getByRole('alert')).toContainText('No pudimos abrir Mercado Pago');
  expect(enviados).toHaveLength(1);
  Object.assign(pedido, { ok: true, error: undefined, url_pago: PAGO });
  await expect(pagar(page)).toHaveText('Pagar $ 73.000');
  await pagar(page).click();
  await expect(page).toHaveURL(PAGO);
  expect(enviados).toHaveLength(2);
  const segundo = JSON.parse(enviados[1].cuerpo);
  expect(segundo).toEqual(JSON.parse(enviados[0].cuerpo));
  expect(segundo.envio).toEqual({ cp: '5000', opcion: 'correo_sucursal' });
  expect(segundo.items).toHaveLength(2);
});
