// Issue #16: portada, páginas informativas, botón de arrepentimiento y pie.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../../web/js/catalogo-logica.js');
const C = require('../../web/js/contacto.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const PAGINAS = fs.readdirSync(WEB).filter((f) => f.endsWith('.html'));
const leer = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');

const prenda = (id, stock) => ({
  id, nombre: id, categoria: 'remeras', descripcion: '', precio: 1000, fotos: ['https://ejemplo.test/a.jpg'],
  colores: ['Negro'], talles: [{ id: `${id}-S`, color: 'Negro', talle: 'S', stock }],
});

test('destacadas: las primeras con stock, en el orden de la planilla, hasta la cantidad pedida', () => {
  const lista = [prenda('A', 0), prenda('B', 1), prenda('C', 2), prenda('D', 0), prenda('E', 1), prenda('F', 3), prenda('G', 1)];
  assert.deepEqual(L.destacadas(lista, 4).map((p) => p.id), ['B', 'C', 'E', 'F']);
  assert.deepEqual(L.destacadas(lista).map((p) => p.id), ['B', 'C', 'E', 'F']);
  assert.deepEqual(L.destacadas([prenda('A', 0)], 4), []);
  assert.deepEqual(L.destacadas(undefined, 4), []);
});

test('el link de WhatsApp sale del número de config, con texto opcional codificado', () => {
  assert.equal(C.enlaceWhatsapp('11 6424 4895'), 'https://wa.me/5491164244895');
  assert.equal(C.enlaceWhatsapp('11 6424 4895', 'Hola, mi pedido'), 'https://wa.me/5491164244895?text=Hola%2C%20mi%20pedido');
  assert.equal(C.enlaceInstagram('sisa.tienda'), 'https://www.instagram.com/sisa.tienda/');
});

test('escenario 4: el pie tiene medios de pago, envíos, cambios, arrepentimiento, contacto e Instagram', () => {
  const enlaces = C.PIE.flatMap((c) => c.enlaces).concat(C.lineasContacto());
  const hrefs = enlaces.map((e) => e.href);
  for (const h of ['envios.html', 'cambios.html', 'arrepentimiento.html', 'nosotras.html', 'prendas.html']) {
    assert.ok(hrefs.includes(h), h);
  }
  assert.ok(hrefs.includes(C.enlaceWhatsapp(C.WHATSAPP)));
  assert.ok(hrefs.includes(C.enlaceInstagram(C.INSTAGRAM)));
  assert.ok(enlaces.some((e) => e.texto === 'Botón de arrepentimiento'));
  assert.match(C.MEDIOS_DE_PAGO, /Mercado Pago/);
});

test('el sitio tiene las páginas de la SPEC §4', () => {
  for (const f of ['index.html', 'prendas.html', 'prenda.html', 'checkout.html', 'pedido.html', 'envios.html', 'cambios.html', 'arrepentimiento.html', 'nosotras.html']) {
    assert.ok(PAGINAS.includes(f), f);
  }
});

for (const f of PAGINAS) {
  // #101 [Maxi 13/12]: el Botón de arrepentimiento salió de la franja; queda en el pie
  // y en Cambios y devoluciones (link "Cambios" en el menú del header , salvo checkout y pedido).
  test(`${f}: sin arrepentimiento arriba, Cambios y devoluciones en el menú, pie y sus scripts`, () => {
    const html = leer(f);
    const header = html.indexOf('</header>');
    assert.equal(html.slice(0, header).indexOf('>Botón de arrepentimiento<'), -1, 'el link ya no va arriba');
    if (!['checkout.html', 'pedido.html'].includes(f)) {
      assert.match(html.slice(0, header), /<a href="cambios\.html"( aria-current="page")?>Cambios<\/a>/);
    }
    assert.match(html, /<footer id="pie" class="pie"><\/footer>/);
    assert.ok(html.indexOf('js/contacto.js') < html.indexOf('js/pie.js'));
  });

  test(`${f}: los links de WhatsApp usan el número de contacto.js`, () => {
    const links = leer(f).match(/https:\/\/wa\.me\/\d+/g) || [];
    for (const l of links) assert.equal(l, C.enlaceWhatsapp(C.WHATSAPP));
  });
}

// #71: la 404 se sirve desde la raíz para cualquier dirección; su <base> apunta a la raíz del sitio (#85: sin /pruebas/).
test('404.html: noindex, lang y <base> según la dirección', () => {
  const vm = require('node:vm');
  const html = leer('404.html');
  assert.match(html, /<html lang="es-AR">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(html.indexOf('<script>') < html.indexOf('css/sisa.css'), 'la <base> va antes de los estilos');
  const base = (hostname, pathname) => {
    const head = { hijos: [], appendChild(e) { this.hijos.push(e); } };
    vm.runInNewContext(script, { location: { hostname, pathname }, document: { head, createElement: () => ({}) } });
    return head.hijos[0].href;
  };
  assert.equal(base('malbeldas.github.io', '/sisa/blusas.html'), '/sisa/');
  assert.equal(base('malbeldas.github.io', '/sisa/a/b/c'), '/sisa/');
  assert.equal(base('malbeldas.github.io', '/sisa/pruebas/blusas.html'), '/sisa/');
  assert.equal(base('sisa.com.ar', '/blusas.html'), '/');
  assert.equal(base('sisa.com.ar', '/pruebas/x/y'), '/');
});
