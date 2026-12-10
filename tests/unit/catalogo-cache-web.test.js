// Issue #50: catálogo guardado en la visita (web/js/catalogo-cache.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../../web/js/catalogo-cache.js');
const A = require('../../web/js/ambiente.js');

// Datos de prueba, no son prendas reales.
const VIEJO = [{ id: 'P1', precio: 25000, talles: [{ id: 'P1-S', stock: 2 }] }];
const NUEVO = [{ id: 'P1', precio: 27000, talles: [{ id: 'P1-S', stock: 1 }] }];
const AHORA = 1_800_000_000_000;

function almacen(inicial = {}) {
  const datos = { ...inicial };
  return { datos, getItem: (k) => (k in datos ? datos[k] : null), setItem: (k, v) => { datos[k] = String(v); } };
}

// Doble de SisaEspera.pedir: cada llamada queda pendiente hasta resolverla a mano.
function entorno({ storage = almacen(), url = 'https://api.test/exec', reloj = { t: AHORA } } = {}) {
  const llamadas = [];
  const pedir = (u, opciones, ajustes) => {
    let resolver;
    let rechazar;
    const promesa = new Promise((res, rej) => { resolver = res; rechazar = rej; });
    llamadas.push({ url: u, ajustes, resolver, rechazar });
    return { promesa, cancelar() {} };
  };
  const cache = K.crear({ storage, clave: 'sisa-catalogo', url, pedir, ahora: () => reloj.t });
  return { cache, llamadas, storage, reloj };
}

function registro() {
  const veces = [];
  return {
    veces,
    errores: [],
    alDatos(prendas, info) { veces.push({ prendas, guardado: info.guardado }); },
    alError(e) { this.errores.push(e); },
    confirmados: 0,
    alConfirmado() { this.confirmados++; },
  };
}

test('la clave es por ambiente (#18): pruebas no lee el catálogo de producción', () => {
  assert.equal(K.CLAVE_BASE, 'sisa-catalogo');
  assert.equal(A.claveDe(K.CLAVE_BASE, 'produccion'), 'sisa-catalogo');
  assert.equal(A.claveDe(K.CLAVE_BASE, 'pruebas'), 'sisa-pruebas-catalogo');
});

test('lo guardado vence a los 10 minutos', () => {
  const texto = K.serializar(VIEJO, AHORA);
  assert.deepEqual(K.leer(texto, AHORA).prendas, VIEJO);
  assert.deepEqual(K.leer(texto, AHORA + K.VENCE_MS - 1).prendas, VIEJO);
  assert.equal(K.leer(texto, AHORA + K.VENCE_MS), null);
  assert.equal(K.VENCE_MS, 10 * 60 * 1000);
});

test('lo guardado roto, sin hora, sin prendas o del futuro no se usa', () => {
  assert.equal(K.leer(null, AHORA), null);
  assert.equal(K.leer('{roto', AHORA), null);
  assert.equal(K.leer(JSON.stringify({ prendas: VIEJO }), AHORA), null);
  assert.equal(K.leer(JSON.stringify({ t: AHORA, prendas: 'x' }), AHORA), null);
  assert.equal(K.leer(K.serializar(VIEJO, AHORA + 1000), AHORA), null);
});

test('sin nada guardado: pide el catálogo, dibuja una vez y lo guarda', async () => {
  const e = entorno();
  const r = registro();
  const listo = e.cache.obtener(r);
  assert.equal(r.veces.length, 0);
  assert.equal(e.llamadas.length, 1);
  assert.equal(e.llamadas[0].url, 'https://api.test/exec?action=catalogo');
  e.llamadas[0].resolver({ ok: true, prendas: VIEJO });
  await listo;
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: false }]);
  assert.deepEqual(JSON.parse(e.storage.datos['sisa-catalogo']), { t: AHORA, prendas: VIEJO });
});

test('con catálogo guardado: dibuja al instante y no redibuja si el refresco trae lo mismo', async () => {
  const e = entorno({ storage: almacen({ 'sisa-catalogo': K.serializar(VIEJO, AHORA - 60000) }) });
  const r = registro();
  const listo = e.cache.obtener(r);
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: true }], 'se dibuja antes de que responda el servidor');
  assert.equal(e.llamadas.length, 1, 'igual refresca por detrás');
  e.llamadas[0].resolver({ ok: true, prendas: VIEJO });
  await listo;
  assert.equal(r.veces.length, 1);
  assert.equal(JSON.parse(e.storage.datos['sisa-catalogo']).t, AHORA, 'guarda la hora nueva');
  assert.equal(r.confirmados, 1, 'avisa que el servidor confirmó lo guardado');
});

test('si el refresco trae otro precio o stock, se vuelve a dibujar con lo del servidor', async () => {
  const e = entorno({ storage: almacen({ 'sisa-catalogo': K.serializar(VIEJO, AHORA) }) });
  const r = registro();
  const listo = e.cache.obtener(r);
  e.llamadas[0].resolver({ ok: true, prendas: NUEVO });
  await listo;
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: true }, { prendas: NUEVO, guardado: false }]);
  assert.deepEqual(JSON.parse(e.storage.datos['sisa-catalogo']).prendas, NUEVO);
});

test('lo guardado vencido no se dibuja: se espera al servidor', async () => {
  const e = entorno({ storage: almacen({ 'sisa-catalogo': K.serializar(VIEJO, AHORA - K.VENCE_MS) }) });
  const r = registro();
  const listo = e.cache.obtener(r);
  assert.equal(r.veces.length, 0);
  e.llamadas[0].resolver({ ok: true, prendas: NUEVO });
  await listo;
  assert.deepEqual(r.veces, [{ prendas: NUEVO, guardado: false }]);
});

test('si el refresco falla con algo guardado, sigue con eso y no muestra error', async () => {
  const e = entorno({ storage: almacen({ 'sisa-catalogo': K.serializar(VIEJO, AHORA) }) });
  const r = registro();
  const listo = e.cache.obtener(r);
  e.llamadas[0].rechazar(new Error('red'));
  await listo;
  assert.equal(r.veces.length, 1);
  assert.equal(r.errores.length, 0);
});

test('sin nada guardado, un error o una respuesta sin ok llama a alError y el próximo intento vuelve a pedir', async () => {
  const e = entorno();
  const r = registro();
  let listo = e.cache.obtener(r);
  e.llamadas[0].resolver({ ok: false, error: 'interno' });
  await listo;
  assert.equal(r.errores.length, 1);
  assert.equal(r.veces.length, 0);
  assert.equal(e.storage.datos['sisa-catalogo'], undefined, 'no guarda una respuesta con error');

  listo = e.cache.obtener(r);
  assert.equal(e.llamadas.length, 2, 'Reintentar hace otra llamada');
  e.llamadas[1].resolver({ ok: true, prendas: VIEJO });
  await listo;
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: false }]);
});

test('en la misma página, dos pedidos juntos comparten la llamada y el aviso de demora', async () => {
  const e = entorno();
  const a = registro();
  const b = registro();
  let demoras = 0;
  a.alDemorar = () => demoras++;
  b.alDemorar = () => demoras++;
  const la = e.cache.obtener(a);
  const lb = e.cache.obtener(b);
  assert.equal(e.llamadas.length, 1);
  e.llamadas[0].ajustes.alDemorar();
  assert.equal(demoras, 2);
  e.llamadas[0].resolver({ ok: true, prendas: VIEJO });
  await Promise.all([la, lb]);
  assert.equal(a.veces.length, 1);
  assert.equal(b.veces.length, 1);
});

test('una llamada terminada hace menos de 1 minuto se reusa; después se vuelve a pedir', async () => {
  const e = entorno();
  let listo = e.cache.obtener(registro());
  e.llamadas[0].resolver({ ok: true, prendas: VIEJO });
  await listo;

  e.reloj.t = AHORA + K.FRESCO_MS - 1;
  const r = registro();
  await e.cache.obtener(r);
  assert.equal(e.llamadas.length, 1, 'no pide otra vez');
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: false }], 'es la respuesta del servidor de esta página');

  e.reloj.t = AHORA + K.FRESCO_MS;
  listo = e.cache.obtener(registro());
  assert.equal(e.llamadas.length, 2);
  e.llamadas[1].resolver({ ok: true, prendas: VIEJO });
  await listo;
});

test('sin almacenamiento (modo privado) funciona igual, sin guardar', async () => {
  const storage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); } };
  const e = entorno({ storage });
  const r = registro();
  const listo = e.cache.obtener(r);
  e.llamadas[0].resolver({ ok: true, prendas: VIEJO });
  await listo;
  assert.deepEqual(r.veces, [{ prendas: VIEJO, guardado: false }]);
});

test('sin apiUrl: con algo guardado lo dibuja; sin nada, alError y no pide', async () => {
  const sinNada = entorno({ url: '' });
  const r1 = registro();
  await sinNada.cache.obtener(r1);
  assert.equal(r1.errores.length, 1);
  assert.equal(sinNada.llamadas.length, 0);

  const conAlgo = entorno({ url: '', storage: almacen({ 'sisa-catalogo': K.serializar(VIEJO, AHORA) }) });
  const r2 = registro();
  await conAlgo.cache.obtener(r2);
  assert.equal(r2.veces.length, 1);
  assert.equal(r2.errores.length, 0);
});
