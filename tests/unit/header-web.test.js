// Issue #90: header con franja de avisos, menú con categorías y menú del celular.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../web/js/catalogo-logica.js');
const Cache = require('../../web/js/catalogo-cache.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const leer = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
// Todas las páginas con header completo; checkout y pedido llevan solo el logo.
const COMPLETAS = fs.readdirSync(WEB).filter((f) => f.endsWith('.html') && !['checkout.html', 'pedido.html'].includes(f));
const bloque = (html) => html.slice(html.indexOf('<a class="saltar"'), html.indexOf('</header>')).replace(/ aria-current="page"/g, '');

test('el header y la franja son iguales en todas las páginas completas (salvo aria-current)', () => {
  assert.ok(COMPLETAS.length >= 12);
  const base = bloque(leer('index.html'));
  for (const f of COMPLETAS) assert.equal(bloque(leer(f)), base, `${f} tiene otro header`);
});

test('menú: Prendas, Nosotras, Cómo comprar, Cambios, Preguntas frecuentes y Contacto, a páginas que existen', () => {
  const nav = leer('index.html').match(/<nav class="header__nav"[\s\S]*?<\/nav>/)[0];
  const links = [...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(links.map((l) => l[1]), ['Prendas', 'Todas las prendas', 'Nosotras', 'Cómo comprar', 'Cambios', 'Preguntas frecuentes', 'Contacto']);
  for (const [href] of links) assert.ok(fs.existsSync(path.join(WEB, href)), href);
  assert.match(nav, /id="desplegar-categorias"[^>]*aria-expanded="false"[^>]*aria-controls="nav-categorias"/);
  assert.match(leer('index.html'), /id="header-buscador"/, 'lugar del buscador (#91)');
});

test('franja: 3 avisos, uno visible, flechas y sin avance automático', () => {
  const html = leer('index.html');
  const avisos = [...html.matchAll(/<li( hidden)?>([^<]+)<\/li>/g)].filter((m) => html.indexOf(m[0]) < html.indexOf('<header'));
  assert.deepEqual(avisos.map((m) => m[2]), ['Retiro sin cargo en Villa del Parque', 'Envíos a todo el país', 'Cambios en 5 días']);
  assert.deepEqual(avisos.map((m) => Boolean(m[1])), [false, true, true]);
  assert.match(html, /aria-label="Aviso anterior"/);
  assert.match(html, /aria-label="Aviso siguiente"/);
  // Los avisos no avanzan solos (WCAG 2.2.2): el único setTimeout es el del fundido (#101), después de tocar una flecha.
  const js = leer('js/header.js');
  assert.doesNotMatch(js, /setInterval/);
  assert.equal((js.match(/setTimeout\(/g) || []).length, 1, 'un solo setTimeout: el del fundido');
});

test('header.js va en las páginas completas, después del catálogo guardado', () => {
  for (const f of COMPLETAS) {
    const html = leer(f);
    assert.ok(html.indexOf('js/header.js') > html.indexOf('js/catalogo-cache.js'), f);
    assert.ok(html.indexOf('js/header.js') > html.indexOf('js/catalogo-logica.js'), f);
  }
  for (const f of ['checkout.html', 'pedido.html']) assert.doesNotMatch(leer(f), /js\/header\.js/);
});

test('?categoria= se lee sin importar mayúsculas, acentos ni espacios', () => {
  assert.equal(L.categoriaDeUrl('?categoria=remeras'), 'remeras');
  assert.equal(L.categoriaDeUrl('?x=1&categoria=Pantal%C3%B3nes'), 'pantalones');
  assert.equal(L.categoriaDeUrl('?categoria=ropa+de+playa'), 'ropa de playa');
  assert.equal(L.categoriaDeUrl('?categoria=%E0'), '');
  assert.equal(L.categoriaDeUrl(''), '');
  assert.equal(L.categoriaDeUrl('?talle=S'), '');
});

test('enlaceCategoria arma el link y vuelve a leerse igual', () => {
  assert.equal(L.enlaceCategoria(''), 'prendas.html');
  for (const c of L.categorias([{ categoria: 'Ropa de playa' }, { categoria: 'Remeras' }, { categoria: 'Camisas & blusas' }])) {
    const href = L.enlaceCategoria(c.valor);
    assert.equal(L.categoriaDeUrl(href.slice(href.indexOf('?'))), c.valor);
  }
});

test('catalogo-cache.guardado(): lo guardado o lo traído, sin pedir nada', async () => {
  const datos = new Map();
  let pedidos = 0;
  const prendas = [{ id: 'P1', categoria: 'remeras' }];
  const c = Cache.crear({
    storage: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) },
    clave: 'k', url: 'https://api.test/exec', ahora: () => 1000,
    pedir: () => { pedidos++; return { promesa: Promise.resolve({ ok: true, prendas }) }; },
  });
  assert.equal(c.guardado(), null);
  assert.equal(pedidos, 0);
  await c.obtener({ alDatos() {} });
  assert.deepEqual(c.guardado(), prendas);
  assert.equal(pedidos, 1);
  const otra = Cache.crear({ storage: { getItem: (k) => datos.get(k) ?? null, setItem() {} }, clave: 'k', url: '', ahora: () => 2000, pedir() { throw new Error('no'); } });
  assert.deepEqual(otra.guardado(), prendas);
});
