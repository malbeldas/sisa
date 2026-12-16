// Issue #91: buscador de prendas (lógica pura, HTML del header e ícono de pestaña).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../../web/js/buscador-logica.js');
const A = require('../../web/js/analitica.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const leer = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');
const PAGINAS = fs.readdirSync(WEB).filter((f) => f.endsWith('.html'));
const COMPLETAS = PAGINAS.filter((f) => !['checkout.html', 'pedido.html'].includes(f));

const prenda = (id, nombre, categoria, extra = {}) => ({
  id, nombre, categoria, descripcion: '', precio: 1000, fotos: [`https://img.test/${id}.png`], colores: ['Negro'],
  talles: [{ id: `${id}-M`, color: 'Negro', talle: 'M', stock: 1 }], ...extra,
});
const agotada = { talles: [{ id: 'x', color: 'Negro', talle: 'M', stock: 0 }] };

const PRENDAS = [
  prenda('P1', 'Remera de lino', 'remeras', { descripcion: 'Lino liviano, calce recto.' }),
  prenda('P2', 'Pantalón recto', 'pantalones'),
  prenda('P3', 'Camisa amplia', 'camisas', { ...agotada, descripcion: 'Va con el pantalón de lino.' }),
  prenda('P4', 'Musculosa básica', 'remeras', { colores: ['Blanco', 'Verde oliva'] }),
  prenda('P5', 'Remera rayada', 'remeras', agotada),
  prenda('P6', 'Falda midi', 'faldas', { descripcion: 'Combina con una remera.' }),
];
const ids = (lista) => lista.map((p) => p.id);

test('normaliza sin mayúsculas, acentos ni signos', () => {
  assert.equal(B.normalizar('  Pantalón RECTO!! '), 'pantalon recto');
  assert.equal(B.normalizar('Pañuelo'), 'panuelo');
  assert.equal(B.normalizar(null), '');
  assert.deepEqual(B.palabras('Remera  remera LINO'), ['remera', 'lino']);
  assert.equal(B.limpiar('  a   b  '), 'a b');
  assert.equal(B.limpiar('x'.repeat(80)).length, B.MAX_LETRAS);
});

test('desde 2 letras: con menos no busca', () => {
  assert.equal(B.alcanza('r'), false);
  assert.equal(B.alcanza(' ¿r? '), false);
  assert.equal(B.alcanza('re'), true);
  assert.deepEqual(B.buscar(PRENDAS, 'r'), []);
  assert.deepEqual(B.buscar(PRENDAS, ''), []);
});

test('busca en nombre, categoría, color y descripción, sin mayúsculas ni acentos', () => {
  assert.deepEqual(ids(B.buscar(PRENDAS, 'PANTALON')), ['P2', 'P3']); // nombre y descripción
  assert.deepEqual(ids(B.buscar(PRENDAS, 'camisas')), ['P3']); // categoría
  assert.deepEqual(ids(B.buscar(PRENDAS, 'oliva')), ['P4']); // color
  assert.deepEqual(ids(B.buscar(PRENDAS, 'liviano')), ['P1']); // descripción
  assert.deepEqual(ids(B.buscar(PRENDAS, 'rem')), ['P1', 'P4', 'P6', 'P5']); // parte de palabra
});

test('todas las palabras tienen que estar, en cualquier orden', () => {
  assert.deepEqual(ids(B.buscar(PRENDAS, 'lino remera')), ['P1']);
  assert.deepEqual(ids(B.buscar(PRENDAS, 'remera seda')), []);
});

test('el plural encuentra el singular', () => {
  assert.deepEqual(ids(B.buscar(PRENDAS, 'pantalones')), ['P2', 'P3']);
  assert.deepEqual(ids(B.buscar(PRENDAS, 'faldas midis')), ['P6']);
});

test('orden: primero en el nombre, después el resto, y las sin stock al final', () => {
  // P1 tiene "remera" en el nombre; P4 solo en la categoría; P6 en la descripción; P5 sin stock.
  assert.deepEqual(ids(B.buscar(PRENDAS, 'remera')), ['P1', 'P4', 'P6', 'P5']);
  assert.deepEqual(ids(B.buscar(PRENDAS, 'lino')), ['P1', 'P3']);
});

test('sin resultados: lista vacía y el texto con lo buscado', () => {
  assert.deepEqual(B.buscar(PRENDAS, 'zapatillas'), []);
  assert.deepEqual(B.buscar([], 'remera'), []);
  assert.deepEqual(B.buscar(null, 'remera'), []);
  assert.equal(B.textoSinResultados('  zapatillas '), 'No encontramos prendas con ‘zapatillas’');
});

test('sugerencias: hasta 5 y el total', () => {
  const muchas = Array.from({ length: 8 }, (_, i) => prenda(`R${i}`, `Remera ${i}`, 'remeras'));
  const r = B.sugerencias(muchas, 'remera');
  assert.equal(r.prendas.length, 5);
  assert.equal(r.total, 8);
  assert.deepEqual(B.sugerencias(PRENDAS, 'nada'), { prendas: [], total: 0 });
  assert.equal(B.textoVerTodos(8), 'Ver todos los resultados (8)');
  assert.equal(B.textoAnuncio(0), 'No hay prendas que coincidan.');
  assert.equal(B.textoAnuncio(1), '1 prenda. Usá las flechas para recorrerlas.');
});

test('sinStockAlFinal no cambia el orden de las demás', () => {
  const lista = [PRENDAS[2], PRENDAS[1], PRENDAS[4], PRENDAS[0]];
  assert.deepEqual(ids(B.sinStockAlFinal(lista)), ['P2', 'P1', 'P3', 'P5']);
});

test('?q= se lee y se arma igual', () => {
  assert.equal(B.textoDeUrl('?q=remera+de+lino'), 'remera de lino');
  assert.equal(B.textoDeUrl('?categoria=remeras&q=Pantal%C3%B3n'), 'Pantalón');
  assert.equal(B.textoDeUrl('?q=%E0'), '');
  assert.equal(B.textoDeUrl('?categoria=x'), '');
  assert.equal(B.enlaceBusqueda('  falda & top '), 'prendas.html?q=falda%20%26%20top');
  assert.equal(B.textoDeUrl(B.enlaceBusqueda('falda & top').slice('prendas.html'.length)), 'falda & top');
  assert.equal(B.enlaceBusqueda('   '), 'prendas.html');
});

test('el buscador no escribe en la consola, no guarda nada y no llama al servidor', () => {
  for (const f of ['js/buscador-logica.js', 'js/buscador.js']) {
    const js = leer(f);
    assert.doesNotMatch(js, /console\./, f);
    assert.doesNotMatch(js, /localStorage|sessionStorage|fetch\(|XMLHttpRequest|SisaEspera/, f);
  }
});

test('GA4 recibe la página anterior sin parámetros (lo buscado no va a Google)', () => {
  assert.equal(A.refererParaGa('https://sisa.test/prendas.html?q=vestido+rojo'), 'https://sisa.test/prendas.html');
  assert.equal(A.refererParaGa('https://sisa.test/prenda.html?id=P1'), 'https://sisa.test/prenda.html?id=P1');
  assert.equal(A.refererParaGa(''), '');
  assert.equal(A.refererParaGa('no es url'), '');
});

test('header: caja de búsqueda con label, lupa y scripts en orden en las páginas completas', () => {
  const html = leer('index.html');
  assert.match(html, /<form id="buscador" class="buscador" role="search"[^>]*action="prendas\.html" method="get">/);
  assert.match(html, /<label class="visualmente-oculto" for="buscador-texto">Buscar prendas<\/label>/);
  assert.match(html, /<input id="buscador-texto"[^>]*type="search" name="q" placeholder="¿Qué estás buscando\?"[^>]*maxlength="60"/);
  assert.match(html, /id="abrir-buscador"[^>]*aria-expanded="false" aria-controls="buscador" aria-label="Buscar prendas"/);
  for (const f of COMPLETAS) {
    const h = leer(f);
    const logica = h.indexOf('js/buscador-logica.js');
    assert.ok(logica > h.indexOf('js/catalogo-logica.js'), f);
    assert.ok(h.indexOf('js/buscador.js') > logica, f);
    assert.ok(h.indexOf('js/buscador.js') > h.indexOf('js/catalogo-cache.js'), f);
  }
  assert.ok(leer('prendas.html').indexOf('js/buscador-logica.js') < leer('prendas.html').indexOf('js/catalogo.js'));
  for (const f of ['checkout.html', 'pedido.html']) assert.doesNotMatch(leer(f), /buscador/);
});

test('ícono de pestaña con la S de SISA en todas las páginas', () => {
  for (const f of ['img/favicon.svg', 'img/favicon-32.png', 'img/apple-touch-icon.png']) assert.ok(fs.existsSync(path.join(WEB, f)), f);
  assert.match(leer('img/favicon.svg'), /<title>SISA<\/title>/);
  for (const f of PAGINAS) {
    const h = leer(f);
    assert.match(h, /<link rel="icon" href="img\/favicon\.svg" type="image\/svg\+xml">/, f);
    assert.match(h, /<link rel="apple-touch-icon" href="img\/apple-touch-icon\.png">/, f);
  }
});
test('QA-019: compacta espacios antes del corte y conserva el acento al volver de la URL', () => {
  const texto = 'a'.repeat(58) + '    éextra';
  const url = B.enlaceBusqueda(texto);
  assert.equal(B.textoDeUrl(url.slice(url.indexOf('?'))), 'a'.repeat(58) + ' é');
});

test('QA-020: conserva un emoji completo y omite el que cruza el límite', () => {
  const justo = 'a'.repeat(58) + '👗';
  const largo = 'a'.repeat(59) + '👗';
  assert.equal(B.textoDeUrl('?q=' + encodeURIComponent(justo)), justo);
  assert.equal(B.enlaceBusqueda(largo), 'prendas.html?q=' + 'a'.repeat(59));
  assert.equal(B.textoDeUrl('?q=' + encodeURIComponent(largo)), 'a'.repeat(59));
});
