// Issue #91: buscador de prendas en el header y resultados en prendas.html?q=.
const fs = require('node:fs');
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.CAPTURAS;
const conLupa = (page) => page.viewportSize().width < 1280;
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
async function axe(page) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async () => {
    // `region` desactivada como en ayuda.spec.js (#89): franja y WhatsApp fuera de landmark.
    const r = await window.axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
      rules: { region: { enabled: false } },
    });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
}
const nombres = (page) => page.locator('#grilla h2').allTextContents();

async function abrirBuscador(page) {
  if (conLupa(page)) {
    const lupa = page.getByRole('button', { name: 'Buscar prendas' });
    await lupa.click();
    await expect(lupa).toHaveAttribute('aria-expanded', 'true');
  }
  const caja = page.getByRole('combobox', { name: 'Buscar prendas' });
  await expect(caja).toBeVisible();
  if (!conLupa(page)) await caja.click();
  await expect(caja).toBeFocused();
  return caja;
}

test('buscar desde el header y llegar a la ficha con el teclado', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}nosotras.html`);
  const caja = await abrirBuscador(page);
  await expect(caja).toHaveAttribute('placeholder', '¿Qué estás buscando?');

  await caja.pressSequentially('r');
  await expect(page.locator('#buscador-sugerencias')).toBeHidden();
  await caja.pressSequentially('e');
  const lista = page.getByRole('listbox', { name: 'Prendas encontradas' });
  await expect(lista).toBeVisible();
  await expect(caja).toHaveAttribute('aria-expanded', 'true');
  const opciones = lista.getByRole('option');
  await expect(opciones).toHaveText([/Remera de lino\s*\$ 25\.000/, /Pantalón recto/, /Musculosa básica/, 'Ver todos los resultados (3)']);
  await expect(page.locator('#header-buscador [role="status"]')).toHaveText('3 prendas. Usá las flechas para recorrerlas.');

  await page.keyboard.press('ArrowDown');
  await expect(opciones.first()).toHaveAttribute('aria-selected', 'true');
  await expect(caja).toHaveAttribute('aria-activedescendant', 'buscador-op-0');
  await page.keyboard.press('ArrowUp');
  await expect(opciones.last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(opciones.nth(1)).toHaveAttribute('aria-selected', 'true');
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/sugerencias-${page.viewportSize().width}.png` });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${ORIGEN}prenda.html?id=P2`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pantalón recto');
});

test('con el dedo o el mouse: tocar una sugerencia abre la prenda', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('falda');
  await page.getByRole('option', { name: /Falda midi/ }).click();
  await expect(page).toHaveURL(`${ORIGEN}prenda.html?id=P5`);
});

test('Escape cierra la lista, después borra y, con la barra, vuelve a la lupa', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}como-comprar.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('remera');
  await expect(page.locator('#buscador-sugerencias')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#buscador-sugerencias')).toBeHidden();
  await expect(caja).toHaveAttribute('aria-expanded', 'false');
  await expect(caja).toHaveValue('remera');
  await page.keyboard.press('Escape');
  await expect(caja).toHaveValue('');
  if (conLupa(page)) {
    await page.keyboard.press('Escape');
    await expect(caja).toBeHidden();
    await expect(page.getByRole('button', { name: 'Buscar prendas' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Buscar prendas' })).toHaveAttribute('aria-expanded', 'false');
  }
});

test('Enter lleva a los resultados, con filtros y orden sobre lo encontrado y sin stock al final', async ({ page }, info) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('ca');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${ORIGEN}prendas.html?q=ca`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resultados para ‘ca’');
  await expect(page.locator('#buscador-texto')).toHaveValue('ca');
  await expect(page.locator('#resultados')).toHaveText('3 prendas');
  // Primero la que lo tiene en el nombre, después la de la descripción ("calce");
  // Camisa amplia no tiene stock: va al final y lo dice.
  expect(await nombres(page)).toEqual(['Musculosa básica', 'Remera de lino', 'Camisa amplia']);
  await expect(page.locator('#grilla > li').last()).toContainText('Sin stock');

  if (info.project.name === 'celular') await page.getByRole('button', { name: /Filtrar y ordenar/ }).click();
  await page.getByLabel('Ordenar por').selectOption({ label: 'Mayor precio' });
  expect(await nombres(page)).toEqual(['Remera de lino', 'Musculosa básica', 'Camisa amplia']);
  await page.getByLabel('Categoría').selectOption({ label: 'Remeras' });
  await expect(page.locator('#resultados')).toHaveText('2 prendas');
  await expect(page).toHaveURL(/prendas\.html\?q=ca&categoria=remeras$/);
  await page.getByRole('link', { name: 'Ver todas las prendas' }).click();
  await expect(page).toHaveURL(`${ORIGEN}prendas.html`);
  await expect(page.locator('#resultados')).toHaveText('5 prendas');
});

test('sin resultados: lo dice y ofrece las categorías', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('zapatillas');
  await expect(page.locator('#buscador-sugerencias')).toContainText('No encontramos prendas con ‘zapatillas’');
  await expect(caja).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Enter');
  await expect(page.locator('#estado')).toContainText('No encontramos prendas con ‘zapatillas’.');
  const atajos = page.getByRole('navigation', { name: 'Categorías' });
  await expect(atajos.getByRole('link')).toHaveText(['Camisas', 'Faldas', 'Pantalones', 'Remeras', 'Ver todas las prendas']);
  await expect(page.locator('#filtros')).toBeHidden();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/sin-resultados-${page.viewportSize().width}.png`, fullPage: true });
  await atajos.getByRole('link', { name: 'Faldas' }).click();
  await expect(page).toHaveURL(`${ORIGEN}prendas.html?categoria=faldas`);
});

test('con una letra no busca: pide 2', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('r');
  await page.keyboard.press('Enter');
  await expect(page.locator('#buscador-sugerencias')).toContainText('Escribí al menos 2 letras.');
  await expect(page).toHaveURL(`${ORIGEN}index.html`);
});

test('lo buscado no va al Apps Script, a otro sitio ni a la consola', async ({ page }) => {
  const pedidos = [];
  const consola = [];
  page.on('request', (r) => pedidos.push(r.url()));
  page.on('console', (m) => consola.push(m.text()));
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('remera');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#resultados')).toHaveText('2 prendas');
  // La única dirección con lo buscado es la de la página de resultados.
  expect(pedidos.filter((u) => /remera/i.test(u))).toEqual([`${ORIGEN}prendas.html?q=remera`]);
  expect(consola.filter((t) => /remera/i.test(t))).toEqual([]);
});

test('la categoría del link no se pierde de la dirección mientras espera al servidor', async ({ page }) => {
  let soltar;
  const espera = new Promise((r) => { soltar = r; });
  await prepararSitio(page, CATALOGO);
  // Catálogo guardado sin la categoría "faldas": el link espera al del servidor (#90).
  await page.addInitScript((viejo) => {
    sessionStorage.setItem('sisa-catalogo', JSON.stringify({ t: Date.now(), prendas: viejo }));
  }, CATALOGO.prendas.filter((p) => p.categoria !== 'faldas'));
  await page.route('https://api.test/**', async (route) => { await espera; route.fulfill({ contentType: 'application/json', body: JSON.stringify(CATALOGO) }); });
  await page.goto(`${ORIGEN}prendas.html?categoria=faldas`);
  await expect(page.locator('#resultados')).toHaveText('4 prendas');
  await expect(page).toHaveURL(`${ORIGEN}prendas.html?categoria=faldas`);
  soltar();
  await expect(page.locator('#resultados')).toHaveText('1 prenda');
  await expect(page).toHaveURL(`${ORIGEN}prendas.html?categoria=faldas`);
});

test('con el header fijo, la barra y la lista quedan a la vista al scrollear, sin scroll horizontal', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}como-comprar.html`);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  const caja = await abrirBuscador(page);
  await caja.fill('re');
  const header = await page.locator('header.header').boundingBox();
  const lista = await page.locator('#buscador-sugerencias').boundingBox();
  expect(header.y).toBe(0);
  const entrada = await caja.boundingBox();
  expect(lista.y).toBeGreaterThanOrEqual(entrada.y + entrada.height);
  if (conLupa(page)) expect(entrada.y).toBeGreaterThanOrEqual(header.height);
  await expect(page.getByRole('option').last()).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/fijo-${page.viewportSize().width}.png` });
});

test('pasa axe con la lista abierta y en los resultados', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const caja = await abrirBuscador(page);
  await caja.fill('re');
  await page.keyboard.press('ArrowDown');
  expect(await axe(page)).toEqual([]);
  await page.goto(`${ORIGEN}prendas.html?q=re`);
  await expect(page.locator('#resultados')).toHaveText('3 prendas');
  expect(await axe(page)).toEqual([]);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/resultados-${page.viewportSize().width}.png`, fullPage: true });
});

test('QA-020: se puede reenviar una búsqueda larga recibida por enlace', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  const prefijo = 'a'.repeat(59);
  const url = ORIGEN + 'prendas.html?q=' + prefijo;
  await page.goto(url + encodeURIComponent('👗'));
  const caja = await abrirBuscador(page);
  await expect(caja).toHaveValue(prefijo);
  await caja.press('Enter');
  await expect(page).toHaveURL(url);
});
