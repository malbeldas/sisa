// Issue #17: formulario del Botón de arrepentimiento, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, prepararSitio } = require('./sitio');

const PAGINA = `${ORIGEN}arrepentimiento.html`;
// Datos de prueba, no son de una clienta real.
const DATOS = { pedido: 'abc234', nombre: 'Ana Pérez', email: 'ana@ejemplo.com' };

async function preparar(page, respuesta) {
  const enviados = [];
  const consola = [];
  await prepararSitio(page, (url) => (url.searchParams.get('action') === 'arrepentimiento' ? respuesta : { ok: true, prendas: [] }));
  page.on('request', (r) => {
    if (r.url().includes('action=arrepentimiento')) enviados.push({ metodo: r.method(), url: r.url(), cuerpo: r.postData() });
  });
  page.on('console', (m) => consola.push(m.text()));
  await page.goto(PAGINA);
  return { enviados, consola };
}

async function completar(page, datos = DATOS) {
  await page.getByLabel('Número de pedido').fill(datos.pedido);
  await page.getByLabel('Nombre y apellido').fill(datos.nombre);
  await page.getByLabel('Email').fill(datos.email);
}

const enviar = (page) => page.getByRole('button', { name: 'Pedir el arrepentimiento' }).click();

test('escenarios 1 y 2: sin cuenta, registra la solicitud y muestra el código en la pantalla', async ({ page }) => {
  const { enviados, consola } = await preparar(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: false });
  await completar(page);
  await enviar(page);

  const resultado = page.locator('#arrepentimiento-resultado');
  await expect(resultado).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registramos tu solicitud' })).toBeFocused();
  await expect(page.locator('#arrepentimiento-codigo')).toHaveText('ARR-K7M2QP');
  await expect(page.locator('#arrepentimiento-repetida')).toBeHidden();
  await expect(page.locator('#form-arrepentimiento')).toBeHidden();

  expect(enviados).toHaveLength(1);
  expect(enviados[0].metodo).toBe('POST');
  expect(JSON.parse(enviados[0].cuerpo)).toEqual({ pedido: 'ABC234', nombre: 'Ana Pérez', email: 'ana@ejemplo.com' });
  // Los datos de la clienta nunca en la URL, la consola ni el navegador (SPEC §7.4).
  for (const v of ['Ana', 'ana%40', 'ana@']) {
    expect(enviados[0].url).not.toContain(v);
    expect(page.url()).not.toContain(v);
  }
  expect(consola.join('\n')).not.toContain('Ana');
  const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(guardado).not.toContain('Ana');
});

test('una solicitud repetida muestra el mismo código y lo dice', async ({ page }) => {
  await preparar(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: true });
  await completar(page);
  await enviar(page);
  await expect(page.locator('#arrepentimiento-codigo')).toHaveText('ARR-K7M2QP');
  await expect(page.locator('#arrepentimiento-resultado')).toContainText('Ya teníamos una solicitud para este pedido');
});

test('campos vacíos o mal escritos: errores en texto, foco en el primero y no se manda nada', async ({ page }) => {
  const { enviados } = await preparar(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: false });
  await page.getByLabel('Nombre y apellido').fill('Ana');
  await enviar(page);
  await expect(page.getByLabel('Número de pedido')).toBeFocused();
  await expect(page.locator('#arr-pedido-error')).toHaveText('Escribí el número de pedido.');
  await expect(page.locator('#arr-nombre-error')).toHaveText('Escribí también tu apellido.');
  await expect(page.locator('#arr-email-error')).toHaveText('Escribí tu email.');
  await expect(page.getByLabel('Número de pedido')).toHaveAttribute('aria-invalid', 'true');
  expect(enviados).toHaveLength(0);
});

test('el error de un campo aparece al salir de él si ya escribió algo', async ({ page }) => {
  await preparar(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: false });
  await page.getByLabel('Número de pedido').fill('ABC0O1');
  await page.keyboard.press('Tab');
  await expect(page.locator('#arr-pedido-error')).toHaveText('El número de pedido tiene 6 letras y números, por ejemplo ABC234.');
  await expect(page.getByLabel('Número de pedido')).toHaveAttribute('aria-describedby', 'arr-pedido-ayuda arr-pedido-error');
  await expect(page.locator('#arr-nombre-error')).toBeHidden();
});

test('pedido que no existe: lo explica y deja corregir', async ({ page }) => {
  await preparar(page, { ok: false, error: 'pedido_no_encontrado' });
  await completar(page);
  await enviar(page);
  const aviso = page.locator('#arrepentimiento-aviso');
  await expect(aviso).toContainText('No encontramos ese número de pedido');
  await expect(aviso).toBeFocused();
  await expect(page.locator('#form-arrepentimiento')).toBeVisible();
  await expect(page.getByLabel('Número de pedido')).toHaveValue('abc234');
});

test('si el servidor falla, ofrece WhatsApp y el link sigue ahí', async ({ page }) => {
  await preparar(page, 'falla');
  await completar(page);
  await enviar(page);
  await expect(page.locator('#arrepentimiento-aviso')).toContainText('pedila por WhatsApp');
  await expect(page.getByRole('link', { name: 'Pedir el arrepentimiento por WhatsApp' }))
    .toHaveAttribute('href', /^https:\/\/wa\.me\/5491164244895\?text=Hola/);
});

test('sin scroll horizontal y con áreas táctiles de 44 px', async ({ page }) => {
  await preparar(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: false });
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(ancho).toBeLessThanOrEqual(0);
  for (const nombre of ['Número de pedido', 'Nombre y apellido', 'Email']) {
    const caja = await page.getByLabel(nombre).boundingBox();
    expect(caja.height).toBeGreaterThanOrEqual(44);
  }
  const boton = await page.getByRole('button', { name: 'Pedir el arrepentimiento' }).boundingBox();
  expect(boton.height).toBeGreaterThanOrEqual(44);
});

test('#59 desde el mail de confirmación, el número de pedido llega cargado y sale de la URL', async ({ page }) => {
  await prepararSitio(page, { ok: true, codigo: 'ARR-K7M2QP', repetida: false });
  await page.goto(`${ORIGEN}arrepentimiento.html?pedido=abc234`);
  await expect(page.getByLabel('Número de pedido')).toHaveValue('ABC234');
  expect(page.url()).toBe(`${ORIGEN}arrepentimiento.html`);
});
