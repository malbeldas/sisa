// Issue #16: portada, páginas de políticas, botón de arrepentimiento y pie, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const PAGINAS = ['index.html', 'prendas.html', 'prenda.html?id=P1', 'checkout.html', 'pedido.html?id=ABC234&r=aprobado',
  'envios.html', 'cambios.html', 'arrepentimiento.html', 'nosotras.html', 'privacidad.html'];

const api = (url) => {
  const accion = url.searchParams.get('action');
  if (accion === 'estado') return { ok: true, estado: 'pagado', metodo_envio: 'retiro' };
  return CATALOGO;
};

const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('escenario 1: portada', () => {
  test('muestra la marca, prendas destacadas con stock y acceso al catálogo', async ({ page }) => {
    await prepararSitio(page, api);
    await page.goto(`${ORIGEN}index.html`);
    await expect(page.getByRole('link', { name: 'SISA, ir al inicio' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Prendas simples para todos tus días');
    const ver = page.getByRole('link', { name: 'Ver prendas', exact: true });
    await expect(ver).toBeVisible();
    await expect(ver).toHaveAttribute('href', 'prendas.html');
    expect(await ver.boundingBox().then((b) => b.y + b.height)).toBeLessThanOrEqual(page.viewportSize().height);

    const cards = page.locator('#destacadas-grilla > li');
    await expect(cards).toHaveCount(4);
    // La camisa (P3) no tiene stock: no se destaca.
    expect(await page.locator('#destacadas-grilla h3').allTextContents())
      .toEqual(['Remera de lino', 'Pantalón recto', 'Musculosa básica', 'Falda midi']);
    await expect(cards.first().getByRole('link', { name: 'Remera de lino' })).toHaveAttribute('href', 'prenda.html?id=P1');
    await expect(page.getByRole('link', { name: 'Ver todas las prendas' })).toHaveAttribute('href', 'prendas.html');
    expect(await sinScrollHorizontal(page)).toBe(true);
  });

  // #86: foto real en la portada, sin texto encima. En los tests no hay red, así
  // que la foto no carga y se ve el fondo khaki que reserva su lugar.
  test('la foto de la portada va al lado del texto en escritorio y debajo en celular', async ({ page }) => {
    await prepararSitio(page, api);
    await page.goto(`${ORIGEN}index.html`);
    const foto = page.locator('.portada__foto img');
    await expect(foto).toHaveAttribute('alt', /pared blanca/);
    await expect(foto).toHaveAttribute('src', /^https:\/\/images\.unsplash\.com\/photo-1577392975613-e946709754f7\?/);
    const cajaFoto = await foto.boundingBox();
    const cajaBoton = await page.getByRole('link', { name: 'Ver prendas', exact: true }).boundingBox();
    const ancho = page.viewportSize().width;
    if (ancho < 768) {
      expect(cajaFoto.y).toBeGreaterThan(cajaBoton.y + cajaBoton.height);
      expect(Math.round(cajaFoto.width / cajaFoto.height * 10) / 10).toBe(1.5);
    } else {
      expect(cajaFoto.x).toBeGreaterThan(cajaBoton.x + cajaBoton.width);
      expect(Math.round(cajaFoto.width / cajaFoto.height * 10) / 10).toBe(0.8);
    }
    expect(cajaFoto.height).toBeGreaterThan(100); // lugar reservado aunque la foto no cargue
    expect(await sinScrollHorizontal(page)).toBe(true);
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/portada-${ancho}.png`, fullPage: false });
  });

  test('si el catálogo no carga, la portada sigue llevando al catálogo', async ({ page }) => {
    await prepararSitio(page, 'falla');
    await page.goto(`${ORIGEN}index.html`);
    await expect(page.getByRole('link', { name: 'Ver prendas', exact: true })).toBeVisible();
    await expect(page.locator('#destacadas')).toBeHidden();
  });

  test('el carrito se abre desde la portada', async ({ page }) => {
    await prepararSitio(page, api);
    await page.goto(`${ORIGEN}index.html`);
    await page.getByRole('button', { name: /Carrito/ }).click();
    await expect(page.getByRole('dialog', { name: 'Tu carrito' })).toBeVisible();
  });
});

test.describe('escenario 2: políticas', () => {
  test.beforeEach(async ({ page }) => { await prepararSitio(page, api); });

  test('envíos: retiro 24/48 h, moto CABA y GBA, correo', async ({ page }) => {
    await page.goto(`${ORIGEN}envios.html`);
    const texto = page.locator('main');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Envíos');
    await expect(page.getByRole('heading', { name: 'Retiro en Villa del Parque' })).toBeVisible();
    await expect(texto).toContainText('24/48 h hábiles');
    await expect(page.getByRole('heading', { name: 'Moto en CABA y Gran Buenos Aires' })).toBeVisible();
    await expect(texto).toContainText('La moto se paga aparte');
    await expect(page.getByRole('heading', { name: 'Correo Argentino al resto del país' })).toBeVisible();
    await expect(texto).not.toContainText('a confirmar');
  });

  test('cambios: 5 días, con el texto del cliente', async ({ page }) => {
    await page.goto(`${ORIGEN}cambios.html`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cambios y devoluciones');
    await expect(page.locator('main')).toContainText('dentro de los 5 días de haberlas recibido');
    // #101: pasos como la política de Amelí y el Botón de arrepentimiento en la página.
    await expect(page.locator('main ol li')).toHaveCount(3);
    await expect(page.locator('main').getByRole('link', { name: 'Botón de arrepentimiento' })).toHaveAttribute('href', 'arrepentimiento.html');
    await expect(page.locator('main').getByRole('link', { name: 'WhatsApp al 11 6424 4895' })).toHaveAttribute('href', 'https://wa.me/5491164244895');
  });

  test('nosotras: el texto de la marca', async ({ page }) => {
    await page.goto(`${ORIGEN}nosotras.html`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nosotras');
    await expect(page.locator('main')).toContainText('SI, de Cintia. SA, de Sabrina.');
  });

  test('arrepentimiento: sin registro y con el contacto', async ({ page }) => {
    await page.goto(`${ORIGEN}arrepentimiento.html`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Botón de arrepentimiento');
    await expect(page.locator('main')).toContainText('No hace falta tener una cuenta ni registrarte');
    await expect(page.getByRole('link', { name: 'Pedir el arrepentimiento por WhatsApp' }))
      .toHaveAttribute('href', /^https:\/\/wa\.me\/5491164244895\?text=Hola/);
  });
});

for (const ruta of PAGINAS) {
  test(`escenarios 3 y 4 en ${ruta}: arrepentimiento en el pie (no arriba, #101) y pie completo`, async ({ page }) => {
    await prepararSitio(page, api);
    await page.goto(`${ORIGEN}${ruta}`);

    await expect(page.locator('body > .franja, header').getByRole('link', { name: 'Botón de arrepentimiento' })).toHaveCount(0);

    const pie = page.locator('footer#pie');
    await expect(pie.getByRole('heading', { name: 'Medios de pago' })).toBeVisible();
    await expect(pie).toContainText('Mercado Pago');
    await expect(pie.getByRole('link', { name: 'Envíos' })).toHaveAttribute('href', 'envios.html');
    await expect(pie.getByRole('link', { name: 'Cambios y devoluciones' })).toHaveAttribute('href', 'cambios.html');
    // #88: va en Ayuda y en la fila legal.
    await expect(pie.getByRole('link', { name: 'Botón de arrepentimiento' })).toHaveCount(2);
    for (const a of await pie.getByRole('link', { name: 'Botón de arrepentimiento' }).all()) await expect(a).toHaveAttribute('href', 'arrepentimiento.html');
    await expect(pie.getByRole('link', { name: 'WhatsApp 11 6424 4895' })).toHaveAttribute('href', 'https://wa.me/5491164244895');
    await expect(pie.getByRole('link', { name: 'Instagram @sisa.tienda' })).toHaveAttribute('href', 'https://www.instagram.com/sisa.tienda/');
    expect(await sinScrollHorizontal(page)).toBe(true);
  });
}

test('en la ficha, la barra fija no tapa el final del pie', async ({ page }) => {
  await prepararSitio(page, api);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  const ultimo = page.locator('footer#pie a').last();
  await expect(ultimo).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const link = await ultimo.boundingBox();
  const barra = await page.locator('.ficha__accion').boundingBox();
  const fija = await page.locator('.ficha__accion').evaluate((b) => getComputedStyle(b).position === 'fixed');
  if (fija) expect(link.y + link.height).toBeLessThanOrEqual(barra.y);
});
