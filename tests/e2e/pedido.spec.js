// Issue #12: página de resultado del pago (pedido.html), a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, prepararSitio } = require('./sitio');

const CARRITO = [{ producto_id: 'P1', variante_id: 'P1-S', cantidad: 1 }];

async function preparar(page, estado) {
  const consultas = [];
  await prepararSitio(page, (url) => {
    consultas.push(url.href);
    return estado;
  });
  await page.addInitScript((carrito) => {
    if (!sessionStorage.getItem('sembrado')) {
      localStorage.setItem('sisa-carrito', JSON.stringify(carrito));
      sessionStorage.setItem('sisa-envio', JSON.stringify({ cp: '1416', opcion: 'retiro' }));
      sessionStorage.setItem('sembrado', '1');
    }
  }, CARRITO);
  return consultas;
}

const carrito = (page) => page.evaluate(() => localStorage.getItem('sisa-carrito'));

test('escenario 2: pago aprobado muestra gracias, el número de pedido y qué sigue', async ({ page }) => {
  const consultas = await preparar(page, { ok: true, estado: 'pendiente_pago', metodo_envio: 'retiro' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado&collection_id=1&payment_id=1&status=approved&preference_id=p`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gracias por tu compra');
  await expect(page.locator('#resultado')).toContainText('Tu número de pedido es ABC234.');
  await expect(page.locator('#resultado')).toContainText('24/48 h hábiles');
  await expect(page.getByRole('link', { name: 'Seguir viendo prendas' })).toBeVisible();
  expect(consultas.some((u) => u.includes('action=estado') && u.includes('id=ABC234'))).toBe(true);
  // El carrito ya se compró.
  expect(await carrito(page)).toBeNull();
  // Los parámetros de Mercado Pago salen del historial.
  expect(page.url()).toBe(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
});

test('#30 escenario 4: pago aprobado con moto dice que le escriben por WhatsApp por el día y el costo', async ({ page }) => {
  await preparar(page, { ok: true, estado: 'pagado', metodo_envio: 'moto' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gracias por tu compra');
  await expect(page.locator('#resultado')).toContainText('Te escribimos por WhatsApp para coordinar el día, el horario y el costo de la moto');
  await expect(page.locator('#resultado')).toContainText('se paga aparte');
});

test('escenario 3: pago rechazado avisa en texto, deja reintentar y conserva el carrito', async ({ page }) => {
  await preparar(page, { ok: true, estado: 'pendiente_pago', metodo_envio: 'retiro' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=rechazado&status=rejected`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No se pudo hacer el pago');
  await expect(page.locator('#resultado')).toContainText('no se te cobró nada');
  await expect(page.getByRole('link', { name: 'Volver a intentar' })).toHaveAttribute('href', 'checkout.html');
  expect(await carrito(page)).not.toBeNull();
});

test('escenario 4: pago pendiente dice que está en proceso y que le van a avisar', async ({ page }) => {
  await preparar(page, { ok: true, estado: 'pendiente_pago', metodo_envio: 'moto' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=pendiente&status=in_process`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu pago está en proceso');
  await expect(page.locator('#resultado')).toContainText('te avisa por email');
  await expect(page.locator('#resultado')).toContainText('ABC234');
});

test('si la planilla dice rechazado, manda sobre la URL', async ({ page }) => {
  await preparar(page, { ok: true, estado: 'rechazado', metodo_envio: 'retiro' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No se pudo hacer el pago');
});

test('si no se puede consultar el estado, muestra lo que dijo Mercado Pago', async ({ page }) => {
  await preparar(page, 'falla');
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=aprobado`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gracias por tu compra');
});

test('sin número de pedido no consulta y dice que no lo encuentra', async ({ page }) => {
  const consultas = await preparar(page, { ok: true, estado: 'pagado' });
  await page.goto(`${ORIGEN}pedido.html`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos tu pedido');
  expect(consultas).toEqual([]);
  expect(await carrito(page)).not.toBeNull();
});

test('sin scroll horizontal y con áreas táctiles de 44 px', async ({ page }) => {
  await preparar(page, { ok: true, estado: 'pendiente_pago', metodo_envio: 'retiro' });
  await page.goto(`${ORIGEN}pedido.html?id=ABC234&r=rechazado`);
  await expect(page.getByRole('link', { name: 'Volver a intentar' })).toBeVisible();
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(ancho).toBe(0);
  const chicos = await page.evaluate(() =>
    [...document.querySelectorAll('#resultado a')].map((n) => n.getBoundingClientRect().height).filter((h) => h < 44));
  expect(chicos).toEqual([]);
});
