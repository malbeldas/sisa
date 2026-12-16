// Issue #90: franja de avisos, menú con categorías, menú del celular y header fijo.
const { test, expect } = require('@playwright/test');
const { ORIGEN, CATALOGO, prepararSitio } = require('./sitio');

const CAPTURAS = process.env.CAPTURAS;
const celular = (page) => page.viewportSize().width < 1024;
const sinScrollHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const PAGINAS = ['index.html', 'prendas.html', 'prenda.html?id=P1', 'nosotras.html', 'como-comprar.html', 'preguntas-frecuentes.html',
  'contacto.html', 'envios.html', 'cambios.html', 'arrepentimiento.html', 'privacidad.html', 'no-existe.html'];

test('franja: los avisos cambian con las flechas, en una sola fila', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const aviso = page.locator('.anuncios__lista li:visible');
  await expect(aviso).toHaveText('Retiro sin cargo en Villa del Parque');
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  await expect(aviso).toHaveText('Envíos a todo el país');
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  await expect(aviso).toHaveText('Cambios en 5 días');
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  await expect(aviso).toHaveText('Retiro sin cargo en Villa del Parque');
  await page.getByRole('button', { name: 'Aviso anterior' }).click();
  await expect(aviso).toHaveText('Cambios en 5 días');
  await expect(page.locator('.anuncios__lista li')).toHaveCount(3);
  await expect(page.locator('.anuncios__lista li:visible')).toHaveCount(1);
  // #101: el arrepentimiento ya no va en la franja (está en el pie y en Cambios y devoluciones).
  await expect(page.locator('.franja a')).toHaveCount(0);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/inicio-${page.viewportSize().width}.png` });
});

// #101: el cambio de aviso es un fundido suave; con "reducir movimiento", directo.
test('franja: el cambio de aviso es un fundido suave y se puede apurar', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  const items = page.locator('.anuncios__lista li');
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  // Primero se va el actual (sigue a la vista mientras se funde) y después entra el nuevo.
  await expect(items.nth(0)).toHaveClass(/anuncio--saliendo/);
  await expect(items.nth(1)).toHaveClass(/anuncio--entrando/);
  await expect(items.nth(0)).toBeHidden();
  await expect(items.nth(1)).not.toHaveClass(/anuncio--/);
  // Toques seguidos a mitad del fundido: termina en el aviso correcto, sin dos a la vista.
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  await page.getByRole('button', { name: 'Aviso siguiente' }).click();
  await expect(page.locator('.anuncios__lista li:visible')).toHaveText('Retiro sin cargo en Villa del Parque');
  await expect(page.locator('.anuncios__lista li:visible')).toHaveCount(1);
});

test('franja: con "reducir movimiento" el aviso cambia al instante', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  await page.getByRole('button', { name: 'Aviso anterior' }).click();
  const visibles = await page.evaluate(() => [...document.querySelectorAll('.anuncios__lista li')]
    .filter((li) => !li.hidden).map((li) => li.textContent + '|' + li.className));
  expect(visibles).toEqual(['Cambios en 5 días|']);
});

test('menú: Cambios en el header, con el Botón de arrepentimiento en la página', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  if (celular(page)) {
    await page.locator('#abrir-menu').click();
    await page.locator('#menu').getByRole('link', { name: 'Cambios', exact: true }).click();
  } else {
    await page.locator('.header__nav').getByRole('link', { name: 'Cambios', exact: true }).click();
  }
  await expect(page).toHaveURL(/cambios\.html$/);
  await expect(page.locator('main').getByRole('link', { name: 'Botón de arrepentimiento' })).toHaveAttribute('href', 'arrepentimiento.html');
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/cambios-${page.viewportSize().width}.png`, fullPage: true });
});

test('el header queda fijo al scrollear y el carrito se abre desde ahí', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}como-comprar.html`);
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  const header = page.locator('header.header');
  expect((await header.boundingBox()).y).toBe(0);
  await expect(page.locator('.franja')).not.toBeInViewport();
  await page.locator('#abrir-carrito').click();
  await expect(page.locator('dialog#carrito')).toBeVisible();
  if (CAPTURAS) {
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog#carrito')).toBeHidden();
    await page.screenshot({ path: `${CAPTURAS}/fijo-${page.viewportSize().width}.png` });
  }
});

test('ficha en celular: el header fijo no tapa la barra de agregar ni el WhatsApp', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}prenda.html?id=P1`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  const header = await page.locator('header.header').boundingBox();
  const whatsapp = await page.locator('.whatsapp-flotante').boundingBox();
  expect(header.y).toBe(0);
  expect(whatsapp.y).toBeGreaterThan(header.y + header.height);
  if (celular(page) && page.viewportSize().width < 768) {
    const barra = await page.locator('.ficha__accion').boundingBox();
    expect(barra.y).toBeGreaterThan(header.y + header.height);
    expect(whatsapp.y + whatsapp.height).toBeLessThanOrEqual(barra.y);
  }
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/ficha-fija-${page.viewportSize().width}.png` });
});

test('escritorio: desplegable de categorías con teclado y aria-expanded', async ({ page }) => {
  test.skip(celular(page), 'el desplegable es de escritorio');
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}nosotras.html`);
  await expect(page.locator('#abrir-menu')).toBeHidden();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Nosotras' })).toHaveAttribute('aria-current', 'page');
  const desplegar = page.getByRole('button', { name: 'Tipos de prendas' });
  await expect(desplegar).toHaveAttribute('aria-expanded', 'false');

  await nav.getByRole('link', { name: 'Prendas', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(desplegar).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(desplegar).toHaveAttribute('aria-expanded', 'true');
  const lista = page.locator('#nav-categorias');
  // Sin catálogo guardado, las categorías se piden al abrir.
  await expect(lista.getByRole('link')).toHaveText(['Todas las prendas', 'Camisas', 'Faldas', 'Pantalones', 'Remeras']);
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/desplegable-${page.viewportSize().width}.png` });

  await page.keyboard.press('Escape');
  await expect(desplegar).toHaveAttribute('aria-expanded', 'false');
  await expect(lista).toBeHidden();
  await expect(desplegar).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(desplegar).toHaveAttribute('aria-expanded', 'true');
  await expect(lista.getByRole('link', { name: 'Todas las prendas' })).toBeFocused();
  // Salir con Tab del último link lo cierra.
  await lista.getByRole('link', { name: 'Remeras' }).focus();
  await page.keyboard.press('Tab');
  await expect(lista).toBeHidden();
  await expect(nav.getByRole('link', { name: 'Nosotras' })).toBeFocused();

  // Tocar afuera lo cierra.
  await desplegar.click();
  await expect(lista).toBeVisible();
  await page.locator('main').click({ position: { x: 5, y: 5 } });
  await expect(lista).toBeHidden();

  await desplegar.click();
  await lista.getByRole('link', { name: 'Remeras' }).click();
  await expect(page).toHaveURL(/prendas\.html\?categoria=remeras$/);
  await expect(page.locator('#filtro-categoria')).toHaveValue('remeras');
  await expect(page.locator('#grilla .card')).toHaveCount(2);
  // Ya hay catálogo en la visita: las categorías están sin abrir.
  await expect(page.locator('#nav-categorias a[aria-current="page"]')).toHaveText('Remeras');
});

test('celular: el menú abre un panel con foco atrapado, Escape y foco devuelto', async ({ page }) => {
  test.skip(!celular(page), 'el panel es del celular');
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}index.html`);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeHidden();
  const boton = page.getByRole('button', { name: 'Menú' });
  await boton.click();
  const panel = page.getByRole('dialog', { name: 'Menú' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Menú' })).toBeFocused();
  await expect(panel.getByRole('list', { name: 'Prendas' }).getByRole('link'))
    .toHaveText(['Todas las prendas', 'Camisas', 'Faldas', 'Pantalones', 'Remeras']);
  for (const t of ['Nosotras', 'Cómo comprar', 'Preguntas frecuentes', 'Contacto']) await expect(panel.getByRole('link', { name: t })).toBeVisible();
  if (CAPTURAS) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${CAPTURAS}/menu-${page.viewportSize().width}.png` });
  }

  // El foco no sale del panel.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement.closest('dialog#menu') !== null)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(boton).toBeFocused();

  await boton.click();
  await panel.getByRole('button', { name: 'Cerrar' }).click();
  await expect(panel).toBeHidden();
  await expect(boton).toBeFocused();

  await boton.click();
  await panel.getByRole('link', { name: 'Pantalones' }).click();
  await expect(page).toHaveURL(/prendas\.html\?categoria=pantalones$/);
  await expect(page.locator('#filtro-categoria')).toHaveValue('pantalones');
  await expect(page.locator('#filtros-activos')).toHaveText('(1)');
});

test('el catálogo respeta ?categoria= al entrar y la dirección sigue al filtro', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  await page.goto(`${ORIGEN}prendas.html?categoria=Faldas`);
  await expect(page.locator('#filtro-categoria')).toHaveValue('faldas');
  await expect(page.locator('#grilla .card')).toHaveCount(1);
  if (celular(page)) await page.getByRole('button', { name: /Filtrar y ordenar/ }).click();
  await page.locator('#filtro-categoria').selectOption('');
  await expect(page).toHaveURL(/prendas\.html$/);
  await page.locator('#filtro-categoria').selectOption('camisas');
  await expect(page).toHaveURL(/prendas\.html\?categoria=camisas$/);
  // Una categoría que no existe muestra todo.
  await page.goto(`${ORIGEN}prendas.html?categoria=zapatos`);
  await expect(page.locator('#filtro-categoria')).toHaveValue('');
  await expect(page).toHaveURL(/prendas\.html$/);
});

test('sin scroll horizontal y el header igual en todas las páginas', async ({ page }) => {
  await prepararSitio(page, CATALOGO);
  for (const p of PAGINAS) {
    await page.goto(`${ORIGEN}${p}`);
    await expect(page.locator('header.header .logo')).toBeVisible();
    await expect(page.locator(celular(page) ? '#abrir-menu' : '.header__nav')).toBeVisible();
    expect(await sinScrollHorizontal(page), p).toBe(true);
  }
});

// Revisión de #90: si la categoría del link no está en el catálogo guardado (viejo, #50), espera al del servidor.
test('?categoria= que solo trae el catálogo nuevo del servidor', async ({ page }) => {
  const viejo = { ...CATALOGO, prendas: CATALOGO.prendas.filter((p) => p.categoria !== 'faldas') };
  await prepararSitio(page, CATALOGO);
  await page.addInitScript((texto) => {
    sessionStorage.setItem('sisa-catalogo', texto);
  }, JSON.stringify({ t: Date.now(), prendas: viejo.prendas }));
  await page.goto(`${ORIGEN}prendas.html?categoria=faldas`);
  await expect(page.locator('#filtro-categoria')).toHaveValue('faldas');
  await expect(page.locator('#grilla .card')).toHaveCount(1);
  await expect(page).toHaveURL(/prendas\.html\?categoria=faldas$/);
});

// #101: con "Cambios" en el menú, a 1024 px (el corte de escritorio) nada desborda y
// cada link va en un renglón, también con la fuente de respaldo (si Jost no carga, la
// fila del menú pasa abajo en vez de desbordar).
for (const conFuentes of [true, false]) {
  test(`menú a 1024 px ${conFuentes ? 'con Jost' : 'con la fuente de respaldo'}: sin desborde y links en un renglón`, async ({ page }) => {
    test.skip(celular(page), 'solo escritorio');
    await page.setViewportSize({ width: 1024, height: 768 });
    if (!conFuentes) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await prepararSitio(page, CATALOGO);
    await page.goto(`${ORIGEN}index.html`);
    await expect(page.locator('.header__nav')).toBeVisible();
    expect(await sinScrollHorizontal(page)).toBe(true);
    for (const a of await page.locator('.header__nav .nav > li > a').all()) {
      expect((await a.boundingBox()).height).toBeLessThanOrEqual(44);
    }
  });
}

test('a 320 px se puede recorrer la franja y llegar a una categoría con teclado', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular', 'ancho fijo de celular');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararSitio(page, CATALOGO);
  await page.goto(ORIGEN + 'index.html');
  const siguiente = page.getByRole('button', { name: 'Aviso siguiente' });
  await siguiente.focus();
  for (const texto of ['Envíos a todo el país', 'Cambios en 5 días', 'Retiro sin cargo en Villa del Parque']) {
    await page.keyboard.press('Enter');
    await expect(page.locator('.anuncios__lista li:visible')).toHaveText(texto);
    expect(await sinScrollHorizontal(page)).toBe(true);
    await expect(siguiente).toBeInViewport({ ratio: 1 });
    await expect(siguiente).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Menú' })).toBeFocused();
  await page.keyboard.press('Enter');
  const destino = page.getByRole('dialog', { name: 'Menú' }).getByRole('link', { name: 'Remeras' });
  await expect(destino).toBeVisible();
  for (let i = 0; i < 12 && !(await destino.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(destino).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(ORIGEN + 'prendas.html?categoria=remeras');
  expect(await sinScrollHorizontal(page)).toBe(true);
});
