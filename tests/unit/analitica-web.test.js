// Issue #61: GA4 solo en producción, sin datos de clientas, y sitemap/robots.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = require('../../web/js/analitica.js');
const { revisarAmbientes, textoConfig, textoRobots, textoSitemap, armarSitio } = require('../../scripts/armar-sitio.js');

const URL_P = 'https://script.google.com/macros/s/PRUEBAS/exec';
const URL_R = 'https://script.google.com/macros/s/PRODUCCION/exec';
const WEB = path.join(__dirname, '..', '..', 'web');

test('#61 GA4 solo se activa en producción y con un ID de medición válido', () => {
  assert.equal(A.idMedicion({ ambiente: 'produccion', gaId: 'G-ABC123XYZ' }), 'G-ABC123XYZ');
  for (const config of [{ ambiente: 'pruebas', gaId: 'G-ABC123XYZ' }, { ambiente: 'produccion', gaId: '' },
    { ambiente: 'produccion' }, { ambiente: 'produccion', gaId: 'UA-123-1' }, { ambiente: 'produccion', gaId: 'G-x"><script>' }, null]) {
    assert.equal(A.idMedicion(config), null, JSON.stringify(config));
  }
});

test('#61 los eventos llevan solo prendas, montos y número de pedido: nunca datos de la clienta', () => {
  const lineas = [{ producto_id: 'P1', nombre: 'Remera de lino', color: 'Negro', talle: 'M', precio: 25000, cantidad: 2,
    email: 'ana@ejemplo.com', nombre_clienta: 'Ana', dni: '30123456', telefono: '1123456789', direccion: 'Calle 1', cp: '1416' }];
  const p = A.parametrosGa({ value: 50000, transaction_id: 'ABC234', lineas, email: 'ana@ejemplo.com' });
  assert.deepEqual(p, {
    currency: 'ARS', value: 50000, transaction_id: 'ABC234',
    items: [{ item_id: 'P1', item_name: 'Remera de lino', item_variant: 'Negro · Talle M', price: 25000, quantity: 2 }],
  });
  // Ítems guardados para la compra: también se limpian.
  const q = A.parametrosGa({ items: [{ item_id: 'P1', item_name: 'R', price: 1, quantity: 1, email: 'x@y.com' }] });
  assert.deepEqual(q.items, [{ item_id: 'P1', item_name: 'R', price: 1, quantity: 1 }]);
  assert.doesNotMatch(JSON.stringify([p, q]), /ana@|30123456|1123456789|Calle 1|1416|x@y/);
});

test('#61 la URL que ve GA4 no lleva parámetros, salvo el id de la prenda', () => {
  assert.equal(A.urlParaGa('https://sisa.test/pedido.html?pedido=ABC234&payment_id=1&status=approved'), 'https://sisa.test/pedido.html');
  assert.equal(A.urlParaGa('https://sisa.test/prenda.html?id=P1&utm=x'), 'https://sisa.test/prenda.html?id=P1');
  assert.equal(A.urlParaGa('https://sisa.test/checkout.html?email=a@b.com'), 'https://sisa.test/checkout.html');
});

test('#61 sin GA4 activo los eventos no hacen nada', () => {
  assert.doesNotThrow(() => A.evento('purchase', { value: 1 }));
  assert.doesNotThrow(() => A.compraPagada('ABC234'));
});

test('#61 ambientes.json: gaId y sitioUrl de producción se validan; pruebas no mide', () => {
  const base = { pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R } };
  assert.deepEqual(revisarAmbientes({ ...base, produccion: { apiUrl: URL_R, gaId: 'G-ABC1234', sitioUrl: 'https://malbeldas.github.io/sisa/' } }), []);
  assert.deepEqual(revisarAmbientes({ ...base, produccion: { apiUrl: URL_R, gaId: '', sitioUrl: '' } }), []);
  assert.equal(revisarAmbientes({ ...base, produccion: { apiUrl: URL_R, gaId: 'UA-1' } }).length, 1);
  assert.equal(revisarAmbientes({ ...base, produccion: { apiUrl: URL_R, sitioUrl: 'http://sisa.com.ar' } }).length, 1);
  assert.equal(revisarAmbientes({ pruebas: { apiUrl: URL_P, gaId: 'G-ABC1234' }, produccion: { apiUrl: URL_R } }).length, 1);
  assert.ok(textoConfig('produccion', URL_R, 'G-ABC1234').includes('"gaId": "G-ABC1234"'));
  assert.ok(!textoConfig('pruebas', URL_P, 'G-ABC1234').includes('gaId'));
  assert.ok(!textoConfig('produccion', URL_R, '').includes('gaId'));
});

test('#61 sitemap.xml con las páginas públicas y robots.txt que lo nombra', () => {
  const sitemap = textoSitemap('https://sisa.com.ar/');
  assert.match(sitemap, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  for (const p of ['https://sisa.com.ar/</loc>', 'prendas.html', 'envios.html', 'cambios.html', 'arrepentimiento.html', 'nosotras.html']) assert.ok(sitemap.includes(p), p);
  for (const p of ['checkout.html', 'pedido.html', 'pruebas']) assert.ok(!sitemap.includes(p), p);
  assert.equal(textoRobots('https://sisa.com.ar/'),
    'User-agent: *\nDisallow: /pruebas/\nDisallow: /checkout.html\nDisallow: /pedido.html\nSitemap: https://sisa.com.ar/sitemap.xml\n');

  const salida = fs.mkdtempSync(path.join(os.tmpdir(), 'sisa-sitio-'));
  try {
    armarSitio(salida, { pruebas: { apiUrl: URL_P }, produccion: { apiUrl: URL_R, gaId: 'G-ABC1234', sitioUrl: 'https://sisa.com.ar/' } }, WEB);
    assert.equal(fs.readFileSync(path.join(salida, 'sitemap.xml'), 'utf8'), sitemap);
    assert.ok(fs.readFileSync(path.join(salida, 'robots.txt'), 'utf8').includes('Sitemap: https://sisa.com.ar/sitemap.xml'));
    assert.ok(fs.readFileSync(path.join(salida, 'js', 'config.js'), 'utf8').includes('G-ABC1234'));
    assert.ok(!fs.readFileSync(path.join(salida, 'pruebas', 'js', 'config.js'), 'utf8').includes('G-ABC1234'));
  } finally {
    fs.rmSync(salida, { recursive: true, force: true });
  }
});

test('#61 todas las páginas cargan analitica.js después de config.js', () => {
  for (const f of fs.readdirSync(WEB).filter((n) => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(WEB, f), 'utf8');
    const config = html.indexOf('js/config.js');
    const analitica = html.indexOf('js/analitica.js');
    assert.ok(config !== -1 && analitica > config, f);
  }
});

test('#61 el pie avisa que se usa Google Analytics y lleva a Privacidad', () => {
  const C = require('../../web/js/contacto.js');
  assert.equal(C.AVISO_ANALITICA, 'Usamos Google Analytics para medir visitas.');
  assert.ok(C.PIE.flatMap((c) => c.enlaces).some((e) => e.href === 'privacidad.html' && e.texto === 'Privacidad'));
  const html = fs.readFileSync(path.join(WEB, 'privacidad.html'), 'utf8');
  for (const t of ['Google Analytics', 'cookies', 'No le mandamos tu nombre, email, teléfono, DNI ni dirección', 'Ley N° 25.326', 'gaoptout']) {
    assert.ok(html.includes(t), t);
  }
});
