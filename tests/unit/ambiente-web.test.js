// Issue #18: ambiente del sitio (js/ambiente.js) y armado de la carpeta que
// publica GitHub Pages (scripts/armar-sitio.js): producción en la raíz,
// pruebas en /pruebas/, nunca el mismo Web App en los dos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const A = require('../../web/js/ambiente.js');
const { revisarAmbientes, textoConfig, armarSitio, ROBOTS } = require('../../scripts/armar-sitio.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const URL_P = 'https://script.google.com/macros/s/AKfy-pruebas/exec';
const URL_R = 'https://script.google.com/macros/s/AKfy-real/exec';

test('solo "produccion" es producción: cualquier otra cosa se muestra como pruebas', () => {
  assert.equal(A.nombreAmbiente({ ambiente: 'produccion' }), 'produccion');
  for (const c of [{ ambiente: 'pruebas' }, {}, { ambiente: 'Produccion' }, null, undefined]) {
    assert.equal(A.nombreAmbiente(c), 'pruebas');
  }
});

test('el carrito y el envío se guardan con otra clave en pruebas', () => {
  assert.equal(A.claveDe('sisa-carrito', 'produccion'), 'sisa-carrito');
  assert.equal(A.claveDe('sisa-carrito', 'pruebas'), 'sisa-pruebas-carrito');
  assert.equal(A.claveDe('sisa-envio', 'pruebas'), 'sisa-pruebas-envio');
});

function cargarEnNavegador(config) {
  const nodos = [];
  const body = { firstChild: 'primero', insertBefore: (n, ref) => nodos.push({ n, ref }) };
  const ctx = vm.createContext({ SISA_CONFIG: config, document: { body, createElement: (t) => ({ tag: t }) } });
  ctx.window = ctx;
  for (const f of ['ambiente.js', 'carrito-logica.js', 'envio-logica.js']) {
    vm.runInContext(fs.readFileSync(path.join(WEB, 'js', f), 'utf8'), ctx, { filename: f });
  }
  return { ctx, nodos };
}

test('en pruebas: franja de aviso arriba de todo y claves de pruebas', () => {
  const { ctx, nodos } = cargarEnNavegador({ apiUrl: URL_P, ambiente: 'pruebas' });
  assert.equal(ctx.SisaCarrito.CLAVE, 'sisa-pruebas-carrito');
  assert.equal(ctx.SisaEnvio.CLAVE, 'sisa-pruebas-envio');
  assert.equal(nodos.length, 1);
  assert.equal(nodos[0].ref, 'primero');
  assert.equal(nodos[0].n.className, 'aviso-ambiente');
  assert.match(nodos[0].n.textContent, /pagos no son reales/);
});

test('en producción: sin franja y con las claves de siempre', () => {
  const { ctx, nodos } = cargarEnNavegador({ apiUrl: URL_R, ambiente: 'produccion' });
  assert.equal(ctx.SisaCarrito.CLAVE, 'sisa-carrito');
  assert.equal(ctx.SisaEnvio.CLAVE, 'sisa-envio');
  assert.equal(nodos.length, 0);
});

test('todas las páginas cargan ambiente.js después de config.js y antes de la lógica del carrito', () => {
  for (const f of fs.readdirSync(WEB).filter((n) => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(WEB, f), 'utf8');
    const i = (s) => html.indexOf(`<script src="js/${s}"></script>`);
    assert.ok(i('config.js') !== -1 && i('ambiente.js') > i('config.js'), f);
    for (const s of ['carrito-logica.js', 'envio-logica.js']) if (i(s) !== -1) assert.ok(i(s) > i('ambiente.js'), `${f}: ${s}`);
  }
});

test('ambientes.json del repo es válido', () => {
  const datos = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'ambientes.json'), 'utf8'));
  assert.deepEqual(revisarAmbientes(datos), []);
});

test('ambientes.json: URLs /exec, los dos ambientes y nunca el mismo Web App', () => {
  assert.deepEqual(revisarAmbientes({ pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R } }), []);
  assert.deepEqual(revisarAmbientes({ pruebas: { apiUrl: '' }, produccion: { apiUrl: '' } }), []);
  assert.match(revisarAmbientes({ pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_P } })[0], /mismo Web App/);
  assert.match(revisarAmbientes({ pruebas: { apiUrl: URL_P }, produccion: { apiUrl: 'https://otro.test/exec' } })[0], /produccion\.apiUrl/);
  assert.match(revisarAmbientes({ pruebas: { apiUrl: URL_P } })[0], /Falta produccion\.apiUrl/);
  assert.match(revisarAmbientes({ pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R }, demo: {} })[0], /desconocido/);
  assert.equal(revisarAmbientes([]).length, 1);
  assert.equal(revisarAmbientes(null).length, 1);
});

test('config.js generado: datos del ambiente y nada más', () => {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  vm.runInContext(textoConfig('produccion', URL_R), ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.SISA_CONFIG)), { apiUrl: URL_R, ambiente: 'produccion' });
});

test('armarSitio: producción en la raíz, pruebas en /pruebas/ y robots.txt', () => {
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), 'sisa-sitio-'));
  try {
    armarSitio(salida, { pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R } }, WEB);
    assert.ok(fs.existsSync(path.join(salida, 'index.html')));
    assert.ok(fs.existsSync(path.join(salida, 'pruebas', 'checkout.html')));
    const raiz = fs.readFileSync(path.join(salida, 'js', 'config.js'), 'utf8');
    const pruebas = fs.readFileSync(path.join(salida, 'pruebas', 'js', 'config.js'), 'utf8');
    assert.ok(raiz.includes(URL_R) && raiz.includes('"produccion"') && !raiz.includes(URL_P));
    assert.ok(pruebas.includes(URL_P) && pruebas.includes('"pruebas"') && !pruebas.includes(URL_R));
    assert.equal(fs.readFileSync(path.join(salida, 'robots.txt'), 'utf8'), ROBOTS);
    assert.ok(!fs.existsSync(path.join(salida, 'pruebas', 'pruebas')));
    // web/ queda como estaba.
    assert.match(fs.readFileSync(path.join(WEB, 'js', 'config.js'), 'utf8'), /apiUrl: ''/);
  } finally {
    fs.rmSync(salida, { recursive: true, force: true });
  }
});

test('armarSitio no publica nada si ambientes.json está mal', () => {
  const salida = path.join(os.tmpdir(), `sisa-sitio-mal-${process.pid}`);
  assert.throws(() => armarSitio(salida, { pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_P } }, WEB), /mismo Web App/);
  assert.ok(!fs.existsSync(salida));
});
