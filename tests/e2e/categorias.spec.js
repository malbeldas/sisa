// Issue #92: categorías en la portada, a 375 y 1280 px. Un bloque por
// categoría con la foto de su primera prenda y el nombre debajo, que lleva al
// catálogo filtrado; el alto queda reservado mientras carga (como #49).
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function capturar(page, nombre) {
  if (!process.env.CAPTURAS) return;
  await page.mouse.move(0, 0);
  fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
  const ancho = page.viewportSize().width;
  await page.locator('#categorias').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(process.env.CAPTURAS, `${nombre}-${ancho}.png`) });
}

async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    // `region`: ver ayuda.spec.js (#89), la franja y el WhatsApp flotante están fuera de un landmark en todo el sitio.
    const r = await window.axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
      rules: { region: { enabled: false } },
    });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
}

test('muestra una categoría por bloque, en orden alfabético, con la foto de su primera prenda', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(ORIGEN + 'index.html');
  const seccion = page.getByRole('region', { name: 'Categorías' });
  await expect(seccion).toBeVisible();
  const links = seccion.getByRole('link');
  // La camisa (P3) no tiene stock pero está activa: su categoría aparece igual.
  await expect(links).toHaveText(['Camisas', 'Faldas', 'Pantalones', 'Remeras']);
  await expect(links.nth(3)).toHaveAttribute('href', 'prendas.html?categoria=remeras');
  // Remeras: P1 es la primera de la planilla (P4 también es remera).
  await expect(links.nth(3).locator('img')).toHaveAttribute('src', 'https://img.test/P1.png');
  await expect(links.nth(3).locator('img')).toHaveAttribute('alt', '');
  await expect(page.locator('#categorias-lista')).not.toHaveAttribute('aria-busy');

  // Sin texto sobre las fotos: el nombre va debajo.
  const foto = await links.first().locator('img').boundingBox();
  const nombre = await links.first().locator('.categoria__nombre').boundingBox();
  expect(nombre.y).toBeGreaterThanOrEqual(foto.y + foto.height);

  // Va entre la portada y las destacadas.
  const yCats = (await seccion.boundingBox()).y;
  expect(yCats).toBeGreaterThan((await page.locator('.portada').boundingBox()).y);
  expect(yCats).toBeLessThan((await page.locator('#destacadas').boundingBox()).y);

  expect(await sinScrollHorizontal(page)).toBe(true);
  expect(await axe(page)).toEqual([]);
  await capturar(page, 'categorias');
});

test('el bloque lleva al catálogo filtrado por esa categoría', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(ORIGEN + 'index.html');
  await page.getByRole('region', { name: 'Categorías' }).getByRole('link', { name: 'Pantalones' }).click();
  await expect(page).toHaveURL(/prendas\.html\?categoria=pantalones$/);
  await expect(page.locator('#grilla h2')).toHaveText(['Pantalón recto']);
});

test('con más categorías de las que entran, quedan en una fila que se desliza de costado', async ({ page }) => {
  const muchas = ['Abrigos', 'Accesorios', 'Calzado', 'Camisas', 'Faldas', 'Pantalones', 'Remeras', 'Vestidos']
    .map((c, i) => ({ ...CATALOGO.prendas[1], id: `X${i}`, categoria: c, fotos: [`https://img.test/X${i}.png`] }));
  await prepararSitio(page, { ok: true, prendas: muchas });
  await page.goto(ORIGEN + 'index.html');
  const items = page.locator('#categorias-lista > li');
  await expect(items).toHaveCount(8);
  const ys = await items.evaluateAll((li) => li.map((n) => Math.round(n.getBoundingClientRect().top)));
  expect(new Set(ys).size).toBe(1);
  expect(await page.locator('#categorias-lista').evaluate((ul) => ul.scrollWidth > ul.clientWidth)).toBe(true);
  expect(await sinScrollHorizontal(page)).toBe(true);
  // Con el teclado, el link enfocado entra a la vista.
  const ultimo = page.locator('#categorias-lista a').last();
  await ultimo.focus();
  await expect(ultimo).toBeInViewport();
});

test('mientras carga, los esqueletos reservan el alto y lo de abajo no se mueve', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  const pendientes = [];
  await page.route((url) => url.searchParams.get('action') === 'catalogo', (route) => { pendientes.push(route); });
  await page.goto(ORIGEN + 'index.html');
  await expect(page.locator('#categorias-lista .categoria--esqueleto')).toHaveCount(6);
  await expect(page.locator('#categorias-lista')).toHaveAttribute('aria-busy', 'true');
  // Posición en la página (no en la pantalla), así no depende del scroll de la captura.
  const destacadas = page.getByRole('heading', { name: 'Prendas destacadas' });
  const y = () => destacadas.evaluate((h) => h.getBoundingClientRect().top + window.scrollY);
  const antes = await y();
  await capturar(page, 'categorias-cargando');

  await expect.poll(() => pendientes.length).toBeGreaterThan(0);
  for (const r of pendientes.splice(0)) await r.fulfill({ contentType: 'application/json', body: JSON.stringify(CATALOGO) });
  await expect(page.locator('#categorias-lista .categoria:not(.categoria--esqueleto)')).toHaveCount(4);
  expect(await y()).toBe(antes);
});

test('si el catálogo falla, la sección de categorías se oculta', async ({ page }) => {
  await prepararSitio(page, 'falla');
  await page.goto(ORIGEN + 'index.html');
  await expect(page.locator('#categorias')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Ver prendas', exact: true })).toBeVisible();
});
