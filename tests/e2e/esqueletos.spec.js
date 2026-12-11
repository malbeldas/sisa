// Issue #49: esqueletos de carga en el catálogo, la ficha y la portada, con la
// respuesta del Apps Script demorada, a 375 y 1280 px. El reloj de la página
// es el de Playwright (page.clock) para no esperar 8 o 30 s de verdad.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const DEMORA = 'Está tardando más de lo normal…';

// Con CAPTURAS=<carpeta> guarda las capturas del issue (no corre en CI).
async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  await page.mouse.move(0, 0);
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${ancho}.png`) });
}

/** Retiene el catálogo hasta que el test llama a soltar(datos). */
async function demorarCatalogo(page) {
  await page.clock.install();
  await prepararSitio(page, CATALOGO);
  const pendientes = [];
  await page.route((url) => url.searchParams.get('action') === 'catalogo', (route) => { pendientes.push(route); });
  return {
    soltar: async (datos) => {
      for (const route of pendientes.splice(0)) {
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(datos) }).catch(() => {});
      }
    },
  };
}

test('catálogo: tarjetas esqueleto, filtros deshabilitados y "Cargando" para lector de pantalla', async ({ page }, info) => {
  const api = await demorarCatalogo(page);
  await page.goto(ORIGEN + 'prendas.html');
  // #78: en celular los filtros están plegados detrás de "Filtrar y ordenar".
  if (info.project.name === 'celular') await page.getByRole('button', { name: 'Filtrar y ordenar' }).click();

  const esqueletos = page.locator('#grilla .card--esqueleto');
  await expect(esqueletos).toHaveCount(6);
  await expect(page.locator('#grilla')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#filtros')).toBeVisible();
  for (const nombre of ['Categoría', 'Talle', 'Ordenar por']) {
    await expect(page.getByLabel(nombre)).toBeDisabled();
  }
  const estado = page.locator('#resultados');
  await expect(estado).toHaveText('Cargando prendas…');
  await expect(estado).toHaveAttribute('role', 'status');
  await expect(estado).toHaveClass(/visualmente-oculto/);
  // Rectángulos quietos: sin animación ni gradiente.
  const estilo = await esqueletos.first().locator('.esqueleto--foto').evaluate((n) => {
    const c = getComputedStyle(n);
    return { animacion: c.animationName, imagen: c.backgroundImage, alto: n.offsetHeight, ancho: n.offsetWidth };
  });
  expect(estilo).toMatchObject({ animacion: 'none', imagen: 'none' });
  expect(estilo.alto).toBe(estilo.ancho);
  await capturar(page, 'catalogo-cargando');

  await page.clock.fastForward(8000);
  await expect(estado).toHaveText(DEMORA);
  await expect(estado).toBeVisible();
  await expect(estado).not.toHaveClass(/visualmente-oculto/);
  await capturar(page, 'catalogo-8s');

  await api.soltar(CATALOGO);
  await expect(page.locator('#grilla .card')).toHaveCount(5);
  await expect(esqueletos).toHaveCount(0);
  await expect(page.locator('#grilla')).not.toHaveAttribute('aria-busy');
  await expect(page.getByLabel('Categoría')).toBeEnabled();
  await expect(estado).toHaveText('5 prendas');
});

test('catálogo: a los 30 s sin respuesta queda el error con Reintentar', async ({ page }) => {
  const api = await demorarCatalogo(page);
  await page.goto(ORIGEN + 'prendas.html');
  await expect(page.locator('#grilla .card--esqueleto')).toHaveCount(6);
  await page.clock.fastForward(30000);
  await expect(page.locator('#estado')).toContainText('No pudimos cargar las prendas');
  await expect(page.locator('#grilla .card--esqueleto')).toHaveCount(0);
  await expect(page.locator('#filtros')).toBeHidden();

  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('#grilla .card--esqueleto')).toHaveCount(6);
  await api.soltar(CATALOGO);
  await expect(page.locator('#grilla .card')).toHaveCount(5);
});

test('ficha: esqueleto de foto, nombre, precio y chips mientras carga', async ({ page }) => {
  const api = await demorarCatalogo(page);
  await page.goto(ORIGEN + 'prenda.html?id=P1');

  const esqueleto = page.locator('#esqueleto');
  await expect(esqueleto).toBeVisible();
  await expect(esqueleto).toHaveAttribute('aria-hidden', 'true');
  await expect(esqueleto.locator('.esqueleto--chip')).toHaveCount(8);
  await expect(page.locator('#ficha')).toBeHidden();
  const estado = page.locator('#cargando');
  await expect(estado).toHaveText('Cargando prenda…');
  await expect(estado).toHaveClass(/visualmente-oculto/);
  await capturar(page, 'ficha-cargando');

  await page.clock.fastForward(8000);
  await expect(estado).toHaveText(DEMORA);
  await expect(estado).toBeVisible();
  await capturar(page, 'ficha-8s');

  await api.soltar(CATALOGO);
  await expect(page.getByRole('heading', { level: 1, name: 'Remera de lino' })).toBeVisible();
  await expect(esqueleto).toBeHidden();
  await expect(estado).toBeEmpty();
});

test('ficha: si la prenda no existe, el esqueleto se va y ofrece volver', async ({ page }) => {
  const api = await demorarCatalogo(page);
  await page.goto(ORIGEN + 'prenda.html?id=NO');
  await expect(page.locator('#esqueleto')).toBeVisible();
  await api.soltar(CATALOGO);
  await expect(page.locator('#estado')).toContainText('No encontramos esta prenda');
  await expect(page.locator('#esqueleto')).toBeHidden();
});

test('portada: las destacadas reservan su alto y lo de abajo no se mueve', async ({ page }) => {
  const api = await demorarCatalogo(page);
  await page.goto(ORIGEN + 'index.html');

  await expect(page.locator('#destacadas-grilla .card--esqueleto')).toHaveCount(4);
  const comoComprar = page.getByRole('heading', { name: 'Cómo comprar' });
  const antes = (await comoComprar.boundingBox()).y;
  await comoComprar.evaluate(() => window.scrollTo(0, 0));
  await capturar(page, 'portada-cargando');

  await api.soltar(CATALOGO);
  await expect(page.locator('#destacadas-grilla .card:not(.card--esqueleto)')).toHaveCount(4);
  await expect(page.locator('#destacadas-grilla')).not.toHaveAttribute('aria-busy');
  expect((await comoComprar.boundingBox()).y).toBe(antes);
  await capturar(page, 'portada-lista');
});

test('portada: si el catálogo falla, la sección de destacadas se oculta', async ({ page }) => {
  await prepararSitio(page, 'falla');
  await page.goto(ORIGEN + 'index.html');
  await expect(page.locator('#destacadas')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Ver prendas', exact: true })).toBeVisible();
});
