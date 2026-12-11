// Issue #73: en un celular bajo (iPhone SE, 375×667), al calcular el envío en
// el carrito las opciones quedan a la vista, sin scroll a mano, y no tapadas
// por el pie fijo del panel. Solo cambia la vista: precios y envío, igual.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${page.viewportSize().width}.png`) });
}

const panel = (page) => page.getByRole('dialog', { name: 'Tu carrito' });
const opciones = (page) => panel(page).getByRole('group', { name: 'Elegí cómo recibir tu pedido' });

// Precios de prueba, no son los de SISA.
const ENVIO = {
  ok: true, cp: '5000',
  opciones: [
    { id: 'retiro', precio: 0, domicilio: false },
    { id: 'correo_domicilio', precio: 9000, domicilio: true },
    { id: 'correo_sucursal', precio: 7000, domicilio: false },
  ],
};

async function abrirConUnaPrenda(page, ancho, alto) {
  await page.setViewportSize({ width: ancho, height: alto });
  await prepararSitio(page, (url) => (url.searchParams.get('action') === 'envio' ? ENVIO : CATALOGO));
  await page.addInitScript(() => {
    localStorage.setItem('sisa-carrito', JSON.stringify([{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }]));
  });
  await page.goto(`${ORIGEN}prendas.html`);
  await page.locator('#abrir-carrito').click();
  await expect(panel(page).locator('.linea')).toHaveCount(1);
}

/** La primera opción está entera dentro del cuerpo del panel, arriba del pie. */
async function primeraVisible(page) {
  return page.evaluate(() => {
    const op = document.querySelector('.envio__opciones .opcion').getBoundingClientRect();
    const cuerpo = document.querySelector('.panel__cuerpo').getBoundingClientRect();
    const pie = document.querySelector('.panel__pie').getBoundingClientRect();
    return op.top >= cuerpo.top && op.bottom <= cuerpo.bottom && op.bottom <= pie.top;
  });
}

async function calcular(page) {
  await panel(page).getByLabel('Código postal').fill('5000');
  await panel(page).getByRole('button', { name: 'Calcular' }).click();
  await expect(panel(page).getByText('Hay 3 opciones de envío para 5000.')).toBeVisible();
}

test('en 375×667, al calcular, la primera opción de envío queda a la vista', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'el tamaño lo fija el test');
  await abrirConUnaPrenda(page, 375, 667);
  const scrollPagina = await page.evaluate(() => window.scrollY);
  await calcular(page);
  await expect.poll(() => primeraVisible(page)).toBe(true);
  // Se mueve el cuerpo del panel, no la página de atrás.
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollPagina);
  await expect(opciones(page).getByRole('radio')).toHaveCount(3);
  await capturar(page, 'carrito-envio');
});

test('con "reducir movimiento", el salto es instantáneo', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'el tamaño lo fija el test');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrirConUnaPrenda(page, 375, 667);
  await calcular(page);
  // Sin esperar: con salto instantáneo, ya está en su lugar.
  expect(await primeraVisible(page)).toBe(true);
});

test('en escritorio, al calcular, se ven todas las opciones', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'pantalla de escritorio');
  await abrirConUnaPrenda(page, 1280, 900);
  await calcular(page);
  await expect.poll(() => primeraVisible(page)).toBe(true);
  await expect(opciones(page).getByRole('radio').last()).toBeInViewport({ ratio: 1 });
  await capturar(page, 'carrito-envio');
});

test('si las opciones ya se ven, el panel no se mueve', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'pantalla alta');
  await abrirConUnaPrenda(page, 1280, 1300);
  await calcular(page);
  await page.waitForTimeout(400); // lo que duraría un desplazamiento suave
  expect(await primeraVisible(page)).toBe(true);
  expect(await page.locator('.panel__cuerpo').evaluate((c) => c.scrollTop)).toBe(0);
});

test('en otra página, el carrito con el CP guardado no se desplaza solo', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'el tamaño lo fija el test');
  await abrirConUnaPrenda(page, 375, 667);
  await calcular(page);
  // El CP queda en sessionStorage: en otra página el carrito lo recalcula solo, sin mover el panel.
  await page.goto(`${ORIGEN}index.html`);
  const recalculo = page.waitForResponse((r) => r.url().includes('action=envio'));
  await page.locator('#abrir-carrito').click();
  await recalculo;
  await expect(panel(page).getByText('Hay 3 opciones de envío para 5000.')).toBeVisible();
  await page.waitForTimeout(400); // lo que duraría un desplazamiento suave
  expect(await page.locator('.panel__cuerpo').evaluate((c) => c.scrollTop)).toBe(0);
});
