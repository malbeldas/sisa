// Issue #51: pedido.html vuelve a consultar `estado` si el pago sigue en
// proceso (cada 5 s, hasta 3 veces), a 375 y 1280 px. El reloj es el de
// Playwright (page.clock) para no esperar de verdad.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, prepararSitio } = require('./sitio');

const REVISANDO = 'Seguimos revisando el estado de tu pago…';

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${ancho}.png`) });
}

/** Responde `estado` con la lista de estados, uno por consulta (el último se repite). */
async function preparar(page, estados) {
  await page.clock.install();
  const consultas = [];
  await prepararSitio(page, (url) => {
    if (url.searchParams.get('action') !== 'estado') return 'falla';
    consultas.push(url.href);
    const estado = estados[Math.min(consultas.length, estados.length) - 1];
    return estado === 'falla' ? 'falla' : { ok: true, estado, metodo_envio: 'retiro' };
  });
  return consultas;
}

const titulo = (page) => page.getByRole('heading', { level: 1 });

/**
 * Adelanta el reloj de a 1 s hasta que haya `n` consultas. La página programa
 * la próxima recién cuando procesa la respuesta anterior, que puede llegar
 * después de que el test ve la consulta: un salto de 5 s de una vez podía pasar
 * antes de que existiera el timer, y la consulta no salía nunca (CI en rojo).
 * De a 1 s no se pasa de largo: entre consultas hay 5 s.
 */
async function esperarConsultas(page, consultas, n) {
  await expect.poll(async () => {
    if (consultas.length < n) await page.clock.fastForward(1000);
    return consultas.length;
  }, { timeout: 15000, intervals: [50] }).toBe(n);
}

test('"Buscando tu pedido…" lleva el spinner chico del botón cargando', async ({ page }) => {
  await page.clock.install();
  await prepararSitio(page, { ok: true, estado: 'pagado', metodo_envio: 'retiro' });
  await page.route((url) => url.searchParams.get('action') === 'estado', () => { /* no responde */ });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=pendiente`);
  const buscando = page.locator('#resultado .resultado__buscando');
  await expect(buscando).toHaveText('Buscando tu pedido…');
  const spinner = buscando.locator('.boton__spinner');
  await expect(spinner).toBeVisible();
  await expect(spinner).toHaveAttribute('aria-hidden', 'true');
  expect(await spinner.evaluate((n) => n.offsetWidth)).toBe(16);
  await capturar(page, 'buscando');
});

test('escenario 1: en proceso y a los 10 s la planilla dice pagado → pasa a aprobado sin recargar', async ({ page }) => {
  const consultas = await preparar(page, ['pendiente_pago', 'pendiente_pago', 'pagado']);
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=pendiente&status=in_process`);
  await expect(titulo(page)).toHaveText('Tu pago está en proceso');
  await expect(page.locator('#resultado')).toContainText(REVISANDO);
  await capturar(page, 'en-proceso-revisando');

  await esperarConsultas(page, consultas, 2);
  await expect(titulo(page)).toHaveText('Tu pago está en proceso');

  await esperarConsultas(page, consultas, 3);
  await expect(titulo(page)).toHaveText('Gracias por tu compra');
  await expect(page.locator('#resultado')).toContainText('Tu número de pedido es ABC234.');
  await expect(page.locator('#resultado')).not.toContainText(REVISANDO);
  await expect(titulo(page)).toBeFocused();
  expect(consultas).toHaveLength(3);
  expect(consultas.every((u) => u.endsWith('?action=estado&id=ABC234'))).toBe(true);
  await capturar(page, 'aprobado-sin-recargar');

  // Ya aprobado, no consulta más.
  await page.clock.fastForward(20000);
  expect(consultas).toHaveLength(3);
});

test('escenario 2: después de 3 reconsultas sigue en proceso, deja el texto y no consulta más', async ({ page }) => {
  // Una reconsulta que falla también cuenta y no cambia lo que se ve.
  const consultas = await preparar(page, ['pendiente_pago', 'falla', 'pendiente_pago', 'pendiente_pago']);
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=pendiente`);
  await expect(page.locator('#resultado')).toContainText(REVISANDO);
  for (let i = 2; i <= 4; i++) await esperarConsultas(page, consultas, i);
  await expect(page.locator('#resultado')).not.toContainText(REVISANDO);
  await expect(titulo(page)).toHaveText('Tu pago está en proceso');
  await expect(page.locator('#resultado')).toContainText('te avisa por email');
  await capturar(page, 'en-proceso-final');
  await page.clock.fastForward(30000);
  expect(consultas).toHaveLength(4);
});

test('con el pago aprobado o rechazado no reconsulta', async ({ page }) => {
  const consultas = await preparar(page, ['pendiente_pago']);
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(titulo(page)).toHaveText('Gracias por tu compra');
  await expect(page.locator('#resultado')).not.toContainText(REVISANDO);
  await page.clock.fastForward(20000);
  expect(consultas).toHaveLength(1);
});
