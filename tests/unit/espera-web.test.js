// Issue #48: esperas al Apps Script con aviso y corte (web/js/espera.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../../web/js/espera.js');
const K = require('../../web/js/checkout-logica.js');
const A = require('../../web/js/arrepentimiento-logica.js');

// fetch falso: devuelve una promesa que se resuelve a mano y registra la señal.
function fetchFalso() {
  const llamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = (url, opciones) => new Promise((resolver, rechazar) => {
    llamadas.push({ url, opciones, resolver, rechazar });
    if (opciones && opciones.signal) {
      opciones.signal.addEventListener('abort', () => rechazar(new Error('abortado')));
    }
  });
  return { llamadas, restaurar: () => { globalThis.fetch = original; } };
}

const respuesta = (datos) => ({ json: () => Promise.resolve(datos) });
const esperarMicro = () => new Promise((r) => setImmediate(r));

test('por defecto avisa a los 8 s y corta a los 30 s', () => {
  assert.equal(W.AVISO_MS, 8000);
  assert.equal(W.CORTE_MS, 30000);
});

test('una respuesta a tiempo devuelve el JSON y no avisa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fetchFalso();
  t.after(f.restaurar);
  let avisos = 0;
  const l = W.pedir('https://api.test/exec?action=envio', { method: 'GET' }, { alDemorar: () => avisos++ });
  await esperarMicro();
  assert.equal(f.llamadas.length, 1);
  assert.equal(f.llamadas[0].opciones.method, 'GET');
  assert.ok(f.llamadas[0].opciones.signal, 'manda una señal para poder abortar');
  f.llamadas[0].resolver(respuesta({ ok: true }));
  assert.deepEqual(await l.promesa, { ok: true });
  t.mock.timers.tick(30000);
  assert.equal(avisos, 0);
});

test('a los N segundos avisa que sigue en curso, una sola vez', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fetchFalso();
  t.after(f.restaurar);
  let avisos = 0;
  const l = W.pedir('u', {}, { aviso: 6000, alDemorar: () => avisos++ });
  await esperarMicro();
  t.mock.timers.tick(5999);
  assert.equal(avisos, 0);
  t.mock.timers.tick(1);
  assert.equal(avisos, 1);
  t.mock.timers.tick(10000);
  assert.equal(avisos, 1);
  f.llamadas[0].resolver(respuesta({ ok: true }));
  await l.promesa;
});

test('a los 30 s aborta el fetch y rechaza con corte', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fetchFalso();
  t.after(f.restaurar);
  const l = W.pedir('u', {}, {});
  await esperarMicro();
  t.mock.timers.tick(29999);
  assert.equal(f.llamadas[0].opciones.signal.aborted, false);
  t.mock.timers.tick(1);
  await assert.rejects(l.promesa, (e) => e.corte === true);
  assert.equal(f.llamadas[0].opciones.signal.aborted, true);
});

test('un error de red rechaza sin corte', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fetchFalso();
  t.after(f.restaurar);
  const l = W.pedir('u', {}, {});
  await esperarMicro();
  f.llamadas[0].rechazar(new TypeError('Failed to fetch'));
  await assert.rejects(l.promesa, (e) => !e.corte);
});

test('cancelar aborta y ya no avisa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fetchFalso();
  t.after(f.restaurar);
  let avisos = 0;
  const l = W.pedir('u', {}, { alDemorar: () => avisos++ });
  l.promesa.catch(() => {});
  await esperarMicro();
  l.cancelar();
  t.mock.timers.tick(30000);
  assert.equal(avisos, 0);
  assert.equal(f.llamadas[0].opciones.signal.aborted, true);
});

test('el corte de Pagar dice que no se cobró nada y cómo reintentar', () => {
  const m = K.mensajeErrorPedido('demora');
  assert.match(m, /no se te cobró nada/i);
  assert.match(m, /tocá Pagar para probar de nuevo/);
});

test('el corte del arrepentimiento deja reintentar sin duplicar', () => {
  const m = A.mensajeError('demora');
  assert.match(m, /probar de nuevo/);
  assert.match(m, /mismo código/);
});
