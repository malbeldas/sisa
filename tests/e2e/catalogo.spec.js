// Issue #7: criterios de aceptación de la pantalla de catálogo, a 375 y 1280 px.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const URL_PRENDAS = `${ORIGEN}prendas.html`;
const cards = (page) => page.locator('#grilla > li');
const nombres = (page) => page.locator('#grilla h2').allTextContents();

test.describe('con prendas', () => {
  test.beforeEach(async ({ page }, info) => {
    await prepararSitio(page, CATALOGO);
    await page.goto(URL_PRENDAS);
    await expect(cards(page)).toHaveCount(5);
    // #78: en celular los filtros están plegados detrás de "Filtrar y ordenar".
    if (info.project.name === 'celular') await page.getByRole('button', { name: 'Filtrar y ordenar' }).click();
  });

  test('escenario 1: cada prenda con foto cuadrada, nombre, precio y talles', async ({ page }) => {
    const primera = cards(page).first();
    await expect(primera.getByRole('heading', { name: 'Remera de lino' })).toBeVisible();
    await expect(primera).toContainText('$ 25.000');
    await expect(primera).toContainText('Talles: S · M');
    const foto = primera.getByRole('img', { name: 'Remera de lino' });
    const caja = await foto.boundingBox();
    expect(Math.abs(caja.width - caja.height)).toBeLessThan(1);
    await expect(page.locator('#resultados')).toHaveText('5 prendas');
  });

  test('cada card lleva a la ficha de su prenda (issue #8)', async ({ page }) => {
    await expect(cards(page).first().getByRole('link', { name: 'Remera de lino' })).toHaveAttribute('href', 'prenda.html?id=P1');
  });

  test('escenario 1: 2 columnas en celular y 4 en escritorio, sin scroll horizontal', async ({ page }, info) => {
    const columnas = await page.locator('#grilla').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    expect(columnas).toBe(info.project.name === 'celular' ? 2 : 4);
    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(desborda).toBe(false);
  });

  test('escenario 2: filtra por categoría y talle, ordena por precio y cuenta resultados', async ({ page }) => {
    await page.getByLabel('Categoría').selectOption({ label: 'Remeras' });
    await expect(page.locator('#resultados')).toHaveText('2 prendas');
    expect(await nombres(page)).toEqual(['Remera de lino', 'Musculosa básica']);

    await page.getByLabel('Ordenar por').selectOption({ label: 'Menor precio' });
    expect(await nombres(page)).toEqual(['Musculosa básica', 'Remera de lino']);

    await page.getByLabel('Categoría').selectOption({ label: 'Todas' });
    await page.getByLabel('Talle').selectOption('L');
    await expect(page.locator('#resultados')).toHaveText('1 prenda');
    expect(await nombres(page)).toEqual(['Pantalón recto']);

    await page.getByLabel('Talle').selectOption('');
    await page.getByLabel('Ordenar por').selectOption({ label: 'Mayor precio' });
    expect(await nombres(page)).toEqual(['Pantalón recto', 'Camisa amplia', 'Falda midi', 'Remera de lino', 'Musculosa básica']);
  });

  test('escenario 3: una prenda sin stock lo dice con texto', async ({ page }) => {
    const camisa = cards(page).filter({ hasText: 'Camisa amplia' });
    await expect(camisa.getByText('Sin stock', { exact: true })).toBeVisible();
    await expect(camisa).not.toContainText('Talles:');
  });

  test('escenario 4: sin resultados ofrece limpiar los filtros', async ({ page }) => {
    await page.getByLabel('Categoría').selectOption({ label: 'Camisas' });
    await page.getByLabel('Talle').selectOption('S');
    await expect(cards(page)).toHaveCount(0);
    await expect(page.locator('#resultados')).toHaveText('0 prendas');
    await expect(page.getByText('No hay prendas con estos filtros.')).toBeVisible();

    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(cards(page)).toHaveCount(5);
    await expect(page.getByLabel('Categoría')).toHaveValue('');
    await expect(page.getByLabel('Talle')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toHaveCount(0);
  });

  test('accesibilidad: controles de 44 px y textos de 14 px o más', async ({ page }) => {
    for (const control of await page.locator('select, button, header a').all()) {
      if (!(await control.isVisible())) continue;
      const caja = await control.boundingBox();
      expect(caja.height, await control.evaluate((n) => n.outerHTML.slice(0, 60))).toBeGreaterThanOrEqual(44);
    }
    const chicos = await page.evaluate(() => [...document.querySelectorAll('body *')]
      .filter((n) => n.childNodes.length && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()))
      .filter((n) => n.offsetParent !== null && !n.classList.contains('visualmente-oculto'))
      .map((n) => ({ n, s: getComputedStyle(n) }))
      .filter(({ s }) => parseFloat(s.fontSize) < 14 && !(parseFloat(s.fontSize) >= 12 && s.textTransform === 'uppercase'))
      .map(({ n }) => n.textContent.trim()));
    expect(chicos).toEqual([]);
  });
});

test('si no hay prendas activas lo dice', async ({ page }) => {
  await prepararSitio(page, { ok: true, prendas: [] });
  await page.goto(URL_PRENDAS);
  await expect(page.getByText('Todavía no hay prendas cargadas.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toHaveCount(0);
});

test('si la API falla ofrece reintentar', async ({ page }) => {
  let intentos = 0;
  await prepararSitio(page, () => (++intentos === 1 ? 'falla' : CATALOGO));
  await page.goto(URL_PRENDAS);
  await expect(page.getByText('No pudimos cargar las prendas.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(cards(page)).toHaveCount(5);
  await expect(page.getByLabel('Categoría').locator('option')).toHaveCount(5);
});

test('si la API responde un error lo muestra igual que una falla', async ({ page }) => {
  await prepararSitio(page, { ok: false, error: 'planilla_invalida' });
  await page.goto(URL_PRENDAS);
  await expect(page.getByText('No pudimos cargar las prendas.', { exact: false })).toBeVisible();
});
