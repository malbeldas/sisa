// Issue #18: revisión del ambiente desde la planilla (SISA > Revisar ambiente).
// Producción usa su propio token real, su sitio en la raíz y su mail de avisos;
// pruebas y token de prueba; el sitio siempre en la raíz, sin /pruebas/ (#85, SPEC §6 y §7.3).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');

const WEBAPP = 'https://script.google.com/macros/s/AKfy-123/exec';
const CONFIG = [['clave', 'valor'], ['mail_avisos', 'avisos@ejemplo.test']];
const TOKEN_REAL = 'APP_USR-secreto-real';

function entorno(tags = []) {
  const llamadas = [];
  const gs = cargarAppsScript({
    UrlFetchApp: {
      fetch: (url, opciones) => {
        llamadas.push({ url, opciones });
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id: 1, tags }) };
      },
    },
  });
  return { gs, llamadas };
}

const props = (valores) => ({ getProperty: (k) => (k in valores ? valores[k] : null) });
const plano = (v) => JSON.parse(JSON.stringify(v));

test('producción con token real, sitio en la raíz y mail de avisos: sin errores', () => {
  const { gs, llamadas } = entorno([]);
  const r = gs.revisarAmbiente(props({ MP_ACCESS_TOKEN: TOKEN_REAL, AMBIENTE: 'produccion', SITIO_URL: 'https://sisa.com.ar/', WEBAPP_URL: WEBAPP }), CONFIG);
  assert.deepEqual(plano(r).errores, []);
  assert.equal(r.ambiente, 'produccion');
  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].url, /\/users\/me$/);
  assert.match(gs.describirRevisionAmbiente(r), /PRODUCCIÓN.*\n.*Todo en orden/);
});

test('pruebas con token TEST- y sitio en la raíz: sin errores y sin llamar a Mercado Pago', () => {
  const { gs, llamadas } = entorno();
  const r = gs.revisarAmbiente(props({ MP_ACCESS_TOKEN: 'TEST-123', AMBIENTE: 'pruebas', SITIO_URL: 'https://malbeldas.github.io/sisa/', WEBAPP_URL: WEBAPP }), CONFIG);
  assert.deepEqual(plano(r).errores, []);
  assert.equal(r.ambiente, 'pruebas');
  assert.equal(llamadas.length, 0);
});

test('producción con credencial de prueba o SITIO_URL en /pruebas/: lo marca sin mostrar el token', () => {
  const { gs } = entorno(['test_user']);
  const r = gs.revisarAmbiente(props({ MP_ACCESS_TOKEN: TOKEN_REAL, AMBIENTE: 'produccion', SITIO_URL: 'https://sisa.com.ar/pruebas/', WEBAPP_URL: WEBAPP }), CONFIG);
  assert.equal(r.errores.length, 2);
  assert.match(r.errores[0], /credencial de prueba/);
  assert.match(r.errores[1], /\/pruebas\/, que ya no existe/);
  const texto = gs.describirRevisionAmbiente(r);
  assert.ok(!texto.includes(TOKEN_REAL));
  assert.match(texto, /Propiedades del script/);
});

test('pruebas con token real o con la SITIO_URL vieja en /pruebas/: lo marca', () => {
  const { gs } = entorno([]);
  const r = gs.revisarAmbiente(props({ MP_ACCESS_TOKEN: TOKEN_REAL, AMBIENTE: 'pruebas', SITIO_URL: 'https://malbeldas.github.io/sisa/pruebas/', WEBAPP_URL: WEBAPP }), CONFIG);
  assert.equal(r.errores.length, 2);
  assert.match(r.errores[0], /no es una credencial de prueba/);
  assert.match(r.errores[1], /\/pruebas\/, que ya no existe/);
});

test('propiedades que faltan y config sin mail_avisos: errores sin llamar a Mercado Pago', () => {
  const { gs, llamadas } = entorno();
  const r = gs.revisarAmbiente(props({ AMBIENTE: 'produccion' }), [['clave', 'valor']]);
  assert.equal(r.ambiente, 'produccion');
  assert.equal(r.errores.length, 2);
  assert.match(r.errores[0], /MP_ACCESS_TOKEN/);
  assert.match(r.errores[1], /mail_avisos/);
  assert.equal(llamadas.length, 0);
  assert.equal(gs.revisarAmbiente(props({}), null).errores.length, 2);
  assert.match(gs.describirRevisionAmbiente(gs.revisarAmbiente(props({}), null)), /sin definir/);
});

test('si Mercado Pago no responde, lo informa como error en vez de cortar', () => {
  const gs = cargarAppsScript({ UrlFetchApp: { fetch: () => { throw new Error('Timeout'); } } });
  const r = gs.revisarAmbiente(props({ MP_ACCESS_TOKEN: TOKEN_REAL, AMBIENTE: 'produccion', SITIO_URL: 'https://sisa.com.ar/', WEBAPP_URL: WEBAPP }), CONFIG);
  assert.deepEqual(plano(r.errores), ['No se pudo conectar con Mercado Pago.']);
});
