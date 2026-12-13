// Issue #18: ambiente del sitio (js/ambiente.js) y armado de la carpeta que
// publica GitHub Pages (scripts/armar-sitio.js). #85: un solo ambiente en la
// raíz (el de `publicar`), sin /pruebas/, y nunca el mismo Web App en los dos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const A = require('../../web/js/ambiente.js');
const { revisarAmbientes, textoConfig, textoRobots, armarSitio } = require('../../scripts/armar-sitio.js');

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

test('#85 en pruebas: sin franja de aviso y con claves de pruebas', () => {
  const { ctx, nodos } = cargarEnNavegador({ apiUrl: URL_P, ambiente: 'pruebas' });
  assert.equal(ctx.SisaCarrito.CLAVE, 'sisa-pruebas-carrito');
  assert.equal(ctx.SisaEnvio.CLAVE, 'sisa-pruebas-envio');
  assert.equal(nodos.length, 0);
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

test('ambientes.json: publicar, URLs /exec, los dos ambientes y nunca el mismo Web App', () => {
  const pub = (publicar, p, r, extra = {}) => ({ publicar, pruebas: { apiUrl: p }, produccion: { apiUrl: r }, ...extra });
  assert.deepEqual(revisarAmbientes(pub('pruebas', URL_P, URL_R)), []);
  assert.deepEqual(revisarAmbientes(pub('produccion', URL_P, URL_R)), []);
  assert.deepEqual(revisarAmbientes(pub('pruebas', URL_P, '')), []);
  assert.match(revisarAmbientes(pub('pruebas', URL_P, URL_P))[0], /mismo Web App/);
  assert.match(revisarAmbientes(pub('pruebas', URL_P, 'https://otro.test/exec'))[0], /produccion\.apiUrl/);
  assert.match(revisarAmbientes({ publicar: 'pruebas', pruebas: { apiUrl: URL_P } })[0], /Falta produccion\.apiUrl/);
  assert.match(revisarAmbientes(pub('pruebas', URL_P, URL_R, { demo: {} }))[0], /desconocido/);
  // #85: publicar es obligatorio y el ambiente publicado necesita su apiUrl.
  assert.match(revisarAmbientes({ pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R } })[0], /publicar/);
  assert.match(revisarAmbientes(pub('uat', URL_P, URL_R))[0], /publicar/);
  assert.match(revisarAmbientes(pub('produccion', URL_P, ''))[0], /produccion\.apiUrl está vacío/);
  assert.match(revisarAmbientes(pub('pruebas', '', URL_R))[0], /pruebas\.apiUrl está vacío/);
  assert.equal(revisarAmbientes([]).length, 1);
  assert.equal(revisarAmbientes(null).length, 1);
});

test('config.js generado: datos del ambiente y nada más', () => {
  const ctx = vm.createContext({});
  ctx.window = ctx;
  vm.runInContext(textoConfig('produccion', URL_R), ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.SISA_CONFIG)), { apiUrl: URL_R, ambiente: 'produccion' });
});

test('#85 armarSitio publicando pruebas: UAT en la raíz, sin /pruebas/, sin indexar ni sitemap', () => {
  const salida = fs.mkdtempSync(path.join(os.tmpdir(), 'sisa-sitio-'));
  try {
    armarSitio(salida, { publicar: 'pruebas', pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R, gaId: 'G-ABC1234', sitioUrl: 'https://sisa.com.ar/' } }, WEB);
    assert.ok(fs.existsSync(path.join(salida, 'index.html')));
    assert.ok(fs.existsSync(path.join(salida, 'checkout.html')));
    assert.ok(!fs.existsSync(path.join(salida, 'pruebas')));
    const raiz = fs.readFileSync(path.join(salida, 'js', 'config.js'), 'utf8');
    assert.ok(raiz.includes(URL_P) && raiz.includes('"pruebas"') && !raiz.includes(URL_R) && !raiz.includes('G-ABC1234'));
    assert.equal(fs.readFileSync(path.join(salida, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
    assert.equal(fs.readFileSync(path.join(salida, 'robots.txt'), 'utf8'), textoRobots('pruebas', 'https://sisa.com.ar/'));
    assert.ok(!fs.existsSync(path.join(salida, 'sitemap.xml')));
    // web/ queda como estaba.
    assert.match(fs.readFileSync(path.join(WEB, 'js', 'config.js'), 'utf8'), /apiUrl: ''/);
  } finally {
    fs.rmSync(salida, { recursive: true, force: true });
  }
});

test('armarSitio no publica nada si ambientes.json está mal', () => {
  const salida = path.join(os.tmpdir(), `sisa-sitio-mal-${process.pid}`);
  assert.throws(() => armarSitio(salida, { publicar: 'pruebas', pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_P } }, WEB), /mismo Web App/);
  assert.throws(() => armarSitio(salida, { publicar: 'produccion', pruebas: { apiUrl: URL_P }, produccion: { apiUrl: '' } }, WEB), /está vacío/);
  assert.ok(!fs.existsSync(salida));
});
