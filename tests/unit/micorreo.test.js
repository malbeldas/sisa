// Issue #19: cotización en línea de Correo Argentino con la API de MiCorreo.
// Escenario 1: un CP del interior ve el precio de MiCorreo a domicilio y a sucursal.
// Escenario 2: si Correo Argentino no responde, ve el precio fijo de respaldo,
// nunca "a confirmar" (SPEC §4, acción `envio`).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

const plano = (v) => JSON.parse(JSON.stringify(v));

const ZONAS = [['cp_desde', 'cp_hasta', 'zona', 'metodo'], [1000, 1499, 'CABA', 'moto']];
const PAQUETE = [
  ['correo_cp_origen', '1417'],
  ['paquete_peso_g', 500],
  ['paquete_alto_cm', '5'],
  ['paquete_ancho_cm', 25],
  ['paquete_largo_cm', 30],
];
const CONFIG_FIJO = [['clave', 'valor'], ['envio_correo_domicilio', 12000], ['envio_correo_sucursal', 8300]];
const CONFIG = [...CONFIG_FIJO, ...PAQUETE];

const USUARIO = 'usuario-api-secreto';
const CLAVE = 'clave-api-secreta';
const JWT = 'jwt-secreto-123';
const PROPS = { MICORREO_USUARIO: USUARIO, MICORREO_CLAVE: CLAVE, MICORREO_CUSTOMER_ID: '0090000025', MICORREO_AMBIENTE: 'pruebas' };

const RATES = {
  customerId: '0090000025',
  validTo: '2099-01-01T00:00:00.000-03:00',
  rates: [
    { deliveredType: 'D', productType: 'CP', productName: 'Paq.ar Clásico', price: 11873.4 },
    { deliveredType: 'D', productType: 'EP', productName: 'Paq.ar Express', price: 15990 },
    { deliveredType: 'S', productType: 'CP', productName: 'Paq.ar Clásico', price: 8120 },
  ],
};

const respuesta = (codigo, cuerpo) => ({ getResponseCode: () => codigo, getContentText: () => (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) });

/** Caché en memoria con el mismo contrato que CacheService (get, put, remove). */
function cacheFalsa() {
  const datos = new Map();
  return {
    datos,
    get: (k) => (datos.has(k) ? datos.get(k).valor : null),
    put: (k, valor, segundos) => datos.set(k, { valor, segundos }),
    remove: (k) => datos.delete(k),
  };
}

/** Servicios dobles para cotizarMiCorreo. `rates` es una función o una respuesta fija. */
function servicios({ props = PROPS, token = () => respuesta(200, { token: JWT, expires: '2099-01-01 00:00:00' }), rates = () => respuesta(200, RATES), cache = cacheFalsa() } = {}) {
  const llamadas = [];
  const logs = [];
  return {
    llamadas,
    logs,
    cache,
    propiedades: { getProperty: (k) => (k in props ? props[k] : null) },
    fetch: (url, opciones) => {
      llamadas.push({ url, opciones, cuerpo: opciones.payload ? JSON.parse(opciones.payload) : null });
      if (url.endsWith('/token')) return token();
      if (url.endsWith('/rates')) return rates(llamadas.length);
      throw new Error('URL inesperada');
    },
    base64: (t) => Buffer.from(t, 'utf8').toString('base64'),
    ahora: () => Date.parse('2026-12-03T12:00:00-03:00'),
    log: (m) => logs.push(m),
  };
}

const gs = cargarAppsScript();
const cotizar = (s, cp = '5000', config = CONFIG) => plano(gs.cotizarMiCorreo(cp, config, s));

/** Ningún log ni clave de caché lleva el CP, el usuario, la clave o el token (SPEC §7.3, §7.4). */
function sinSecretosEnLogs(s, cp = '5000') {
  for (const m of s.logs) {
    for (const prohibido of [cp, USUARIO, CLAVE, JWT]) assert.ok(!m.includes(prohibido), `log con dato sensible: ${m}`);
  }
}

/* --- Escenario 1: cotización --- */

test('escenario 1: pide el token con Basic, cotiza con Bearer y devuelve el más barato de cada tipo, redondeado hacia arriba', () => {
  const s = servicios();
  assert.deepEqual(cotizar(s), { correo_domicilio: 11874, correo_sucursal: 8120 });
  assert.equal(s.llamadas.length, 2);

  const [tok, rat] = s.llamadas;
  assert.equal(tok.url, 'https://apitest.correoargentino.com.ar/micorreo/v1/token');
  assert.equal(tok.opciones.method, 'post');
  assert.equal(tok.opciones.headers.Authorization, 'Basic ' + Buffer.from(`${USUARIO}:${CLAVE}`).toString('base64'));
  assert.equal(tok.opciones.muteHttpExceptions, true);

  assert.equal(rat.url, 'https://apitest.correoargentino.com.ar/micorreo/v1/rates');
  assert.equal(rat.opciones.headers.Authorization, `Bearer ${JWT}`);
  assert.equal(rat.opciones.contentType, 'application/json');
  assert.deepEqual(rat.cuerpo, {
    customerId: '0090000025',
    postalCodeOrigin: '1417',
    postalCodeDestination: '5000',
    dimensions: { weight: 500, height: 5, width: 25, length: 30 },
  });
  // Sin datos de la clienta: solo el CP, que no está en la lista de §7.4.
  assert.deepEqual(Object.keys(rat.cuerpo).sort(), ['customerId', 'dimensions', 'postalCodeDestination', 'postalCodeOrigin']);
  sinSecretosEnLogs(s);
});

test('revisor: con AMBIENTE produccion y MiCorreo de prueba, no cotiza (precio fijo) ni llama', () => {
  const s = servicios({ props: { ...PROPS, AMBIENTE: 'produccion' } });
  assert.equal(cotizar(s), null);
  assert.equal(s.llamadas.length, 0);
  const ok = servicios({ props: { ...PROPS, AMBIENTE: 'produccion', MICORREO_AMBIENTE: 'produccion' } });
  assert.notEqual(cotizar(ok), null);
});

test('en producción usa la API de producción', () => {
  const s = servicios({ props: { ...PROPS, MICORREO_AMBIENTE: 'produccion' } });
  cotizar(s);
  assert.match(s.llamadas[0].url, /^https:\/\/api\.correoargentino\.com\.ar\/micorreo\/v1\/token$/);
});

test('guarda token y cotización: el carrito, el checkout y el pedido ven el mismo precio sin volver a llamar', () => {
  const s = servicios();
  const primera = cotizar(s);
  assert.deepEqual(cotizar(s), primera);
  assert.equal(s.llamadas.length, 2);
  // Otro CP: reusa el token, pide solo la cotización.
  cotizar(s, '8400');
  assert.equal(s.llamadas.length, 3);
  assert.ok(s.llamadas[2].url.endsWith('/rates'));
  // El token se guarda como mucho 50 minutos y la cotización, 6 horas.
  assert.equal(s.cache.datos.get('micorreo_token').segundos, 3000);
  const cot = [...s.cache.datos.entries()].find(([k]) => k.startsWith('micorreo_cot'));
  assert.equal(cot[1].segundos, 21600);
});

test('la cotización se guarda solo hasta validTo y el token hasta un minuto antes de vencer', () => {
  const ahora = Date.parse('2026-12-03T12:00:00-03:00');
  assert.equal(gs.segundosCotizacion('2026-12-03T12:10:00-03:00', ahora), 600);
  assert.equal(gs.segundosCotizacion('2020-01-01T00:00:00Z', ahora), 0);
  assert.equal(gs.segundosCotizacion('no es fecha', ahora), 21600);
  assert.equal(gs.segundosToken('2026-12-03T12:10:00-03:00', ahora), 540);
  assert.equal(gs.segundosToken(undefined, ahora), 600);
});

test('si cambia el paquete típico, no usa la cotización guardada', () => {
  const s = servicios();
  cotizar(s);
  const otro = CONFIG.map((f) => (f[0] === 'paquete_peso_g' ? ['paquete_peso_g', 1500] : f));
  cotizar(s, '5000', otro);
  assert.equal(s.llamadas.filter((l) => l.url.endsWith('/rates')).length, 2);
  assert.equal(s.llamadas[2].cuerpo.dimensions.weight, 1500);
});

test('si el token guardado ya no sirve (401), pide uno nuevo una sola vez', () => {
  const cache = cacheFalsa();
  cache.put('micorreo_token', 'viejo', 3000);
  let veces = 0;
  const s = servicios({ cache, rates: () => (++veces === 1 ? respuesta(401, { message: 'token vencido' }) : respuesta(200, RATES)) });
  assert.deepEqual(cotizar(s), { correo_domicilio: 11874, correo_sucursal: 8120 });
  assert.deepEqual(s.llamadas.map((l) => l.url.split('/').pop()), ['rates', 'token', 'rates']);
  assert.equal(s.llamadas[0].opciones.headers.Authorization, 'Bearer viejo');
  assert.equal(s.llamadas[2].opciones.headers.Authorization, `Bearer ${JWT}`);
});

test('preciosDeCotizacion: ignora tipos desconocidos y precios inválidos; si solo vino uno, el otro queda null', () => {
  const p = (rates) => plano(gs.preciosDeCotizacion({ rates }));
  assert.deepEqual(p([{ deliveredType: 'S', price: '7999.01' }]), { correo_domicilio: null, correo_sucursal: 8000 });
  assert.equal(p([{ deliveredType: 'X', price: 100 }, { deliveredType: 'D', price: 0 }, { deliveredType: 'D', price: -5 },
    { deliveredType: 'D', price: 'abc' }, { deliveredType: 'D', price: null }, { deliveredType: 'S', price: 2000000 }, null]), null);
  assert.equal(gs.preciosDeCotizacion(null), null);
  assert.equal(gs.preciosDeCotizacion({ rates: 'no' }), null);
});

/* --- Escenario 2: Correo no responde → precio fijo --- */

test('escenario 2: sin conexión, devuelve null, lo dice en el log sin datos y no vuelve a llamar por 5 minutos', () => {
  const s = servicios({ token: () => { throw new Error(`DNS error con ${USUARIO}`); } });
  assert.equal(cotizar(s), null);
  assert.equal(s.logs.length, 1);
  assert.match(s.logs[0], /precio fijo/);
  sinSecretosEnLogs(s);
  assert.equal(s.cache.datos.get('micorreo_caido').segundos, 300);
  assert.equal(cotizar(s, '8400'), null);
  assert.equal(s.llamadas.length, 1);
});

test('escenario 2: error 500, respuesta que no es JSON o sin precios válidos: null', () => {
  for (const rates of [() => respuesta(500, 'caído'), () => respuesta(200, '<html>'), () => respuesta(200, { rates: [] })]) {
    const s = servicios({ rates });
    assert.equal(cotizar(s), null);
    sinSecretosEnLogs(s);
  }
});

test('credenciales rechazadas (401 en el token): null y no insiste', () => {
  const s = servicios({ token: () => respuesta(401, { message: 'Unauthorized' }) });
  assert.equal(cotizar(s), null);
  assert.ok(s.cache.get('micorreo_caido'));
  sinSecretosEnLogs(s);
});

test('un CP que MiCorreo no cotiza (400) usa el precio fijo pero no corta la cotización de los demás', () => {
  const s = servicios({ rates: () => respuesta(400, { message: 'Código postal inválido' }) });
  assert.equal(cotizar(s), null);
  assert.equal(s.cache.get('micorreo_caido'), null);
});

test('sin propiedades de MiCorreo o sin paquete típico completo, no llama a nadie', () => {
  const sinProps = servicios({ props: { MICORREO_USUARIO: USUARIO } });
  assert.equal(cotizar(sinProps), null);
  const ambienteMal = servicios({ props: { ...PROPS, MICORREO_AMBIENTE: 'test' } });
  assert.equal(cotizar(ambienteMal), null);
  const sinPaquete = servicios();
  assert.equal(cotizar(sinPaquete, '5000', CONFIG_FIJO), null);
  const fueraDeRango = servicios();
  assert.equal(cotizar(fueraDeRango, '5000', CONFIG.map((f) => (f[0] === 'paquete_peso_g' ? [f[0], 30000] : f))), null);
  for (const s of [sinProps, ambienteMal, sinPaquete, fueraDeRango]) {
    assert.equal(s.llamadas.length, 0);
    assert.equal(s.logs.length, 0);
  }
});

test('si la caché de Google falla, igual responde (precio fijo) sin tirar error', () => {
  const s = servicios({ cache: { get: () => { throw new Error('cache'); }, put: () => { throw new Error('cache'); }, remove: () => {} } });
  assert.equal(cotizar(s), null);
});

/* --- opcionesEnvio con la cotización --- */

test('escenario 1: opcionesEnvio usa el precio cotizado de cada opción', () => {
  const r = plano(gs.opcionesEnvio('5000', ZONAS, CONFIG, { correo_domicilio: 11874, correo_sucursal: 8120 }));
  assert.deepEqual(r.opciones, [
    { id: 'retiro', precio: 0, domicilio: false },
    { id: 'correo_domicilio', precio: 11874, domicilio: true },
    { id: 'correo_sucursal', precio: 8120, domicilio: false },
  ]);
});

test('escenario 2: la opción sin cotización (o con un valor raro) sale con el precio fijo, nunca sin precio', () => {
  const r = plano(gs.opcionesEnvio('5000', ZONAS, CONFIG, { correo_domicilio: null, correo_sucursal: 8120 }));
  assert.deepEqual(r.opciones.map((o) => [o.id, o.precio]), [['retiro', 0], ['correo_domicilio', 12000], ['correo_sucursal', 8120]]);
  for (const raro of [0, -1, 10.5, '9000', NaN]) {
    const o = plano(gs.opcionesEnvio('5000', ZONAS, CONFIG, { correo_domicilio: raro, correo_sucursal: raro })).opciones;
    assert.deepEqual(o.map((x) => x.precio), [0, 12000, 8300], String(raro));
  }
  assert.deepEqual(plano(gs.opcionesEnvio('5000', ZONAS, CONFIG, null)).opciones.map((x) => x.precio), [0, 12000, 8300]);
});

test('un CP con moto ignora la cotización y cotizacionCorreo ni siquiera llama', () => {
  const r = plano(gs.opcionesEnvio('1416', ZONAS, CONFIG, { correo_domicilio: 1, correo_sucursal: 1 }));
  assert.deepEqual(r.opciones.map((o) => o.id), ['retiro', 'moto']);
  let llamadas = 0;
  const contar = () => { llamadas++; return { correo_domicilio: 1, correo_sucursal: 1 }; };
  assert.equal(gs.cotizacionCorreo('1416', ZONAS, CONFIG, contar), null);
  assert.equal(gs.cotizacionCorreo('abc', ZONAS, CONFIG, contar), null);
  assert.equal(llamadas, 0);
  assert.deepEqual(plano(gs.cotizacionCorreo('C5000ABC', ZONAS, CONFIG, (cp) => { llamadas++; return { cp }; })), { cp: '5000' });
  assert.equal(llamadas, 1);
});

/* --- Acción `envio` completa, con dobles de Google --- */

function webApp({ props = PROPS, fetch, config = CONFIG } = {}) {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  cargar('zonas_envio', ZONAS);
  cargar('config', config);
  const logs = [];
  const llamadas = [];
  const registrar = (m) => logs.push(String(m));
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null) }) },
    CacheService: { getScriptCache: () => cacheFalsa() },
    Utilities: { base64Encode: (t) => Buffer.from(t, 'utf8').toString('base64'), Charset: { UTF_8: 'UTF-8' } },
    UrlFetchApp: {
      fetch: (url, opciones) => {
        llamadas.push(url);
        return fetch(url, opciones);
      },
    },
    console: { error: registrar, log: registrar, warn: registrar, info: registrar },
  });
  return { ctx, logs, llamadas };
}

test('escenario 1: GET ?action=envio de un CP del interior muestra los precios de MiCorreo', () => {
  const { ctx } = webApp({ fetch: (url) => (url.endsWith('/token') ? respuesta(200, { token: JWT }) : respuesta(200, RATES)) });
  const r = plano(ctx.resolverGet({ action: 'envio', cp: '5000' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.opciones.map((o) => [o.id, o.precio]), [['retiro', 0], ['correo_domicilio', 11874], ['correo_sucursal', 8120]]);
});

test('escenario 2: GET ?action=envio con Correo caído muestra el precio fijo, sin el CP en el log', () => {
  const { ctx, logs } = webApp({ fetch: () => { throw new Error('Timeout'); } });
  const r = plano(ctx.resolverGet({ action: 'envio', cp: '5000' }));
  assert.deepEqual(r.opciones.map((o) => [o.id, o.precio]), [['retiro', 0], ['correo_domicilio', 12000], ['correo_sucursal', 8300]]);
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('5000'));
});

test('GET ?action=envio sin CacheService ni propiedades: precio fijo igual', () => {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  cargar('zonas_envio', ZONAS);
  cargar('config', CONFIG);
  const ctx = cargarAppsScript({ SpreadsheetApp: spreadsheetAppFalso(libro), console: { warn: () => {}, error: () => {}, log: () => {} } });
  const r = plano(ctx.resolverGet({ action: 'envio', cp: '5000' }));
  assert.deepEqual(r.opciones.map((o) => o.precio), [0, 12000, 8300]);
});

test('GET ?action=envio de un CP con moto no llama a MiCorreo', () => {
  const { ctx, llamadas } = webApp({ fetch: () => { throw new Error('no debería llamar'); } });
  assert.deepEqual(plano(ctx.resolverGet({ action: 'envio', cp: '1416' })).opciones.map((o) => o.id), ['retiro', 'moto']);
  assert.equal(llamadas.length, 0);
});

/* --- Revisar planilla y Revisar ambiente --- */

test('Revisar planilla: el paquete vacío no es error; a medio cargar o fuera de rango, sí', () => {
  const errores = (config) => plano(gs.validarConfig(config));
  assert.deepEqual(errores(CONFIG_FIJO), []);
  assert.deepEqual(errores(CONFIG), []);
  assert.deepEqual(errores([...CONFIG_FIJO, ...PAQUETE.map(([k]) => [k, ''])]), []);

  const aMedias = errores([...CONFIG_FIJO, ['paquete_peso_g', 500]]);
  assert.equal(aMedias.length, 4);
  assert.ok(aMedias.every((e) => /precio fijo/.test(e.mensaje)));

  const mal = errores(CONFIG.map((f) => (f[0] === 'correo_cp_origen' ? [f[0], 'C1417'] : f[0] === 'paquete_alto_cm' ? [f[0], 200] : f)));
  assert.deepEqual(mal.map((e) => e.mensaje.split(' ')[0]), ['correo_cp_origen', 'paquete_alto_cm']);
});

test('Revisar ambiente: dice si el correo se cotiza en línea o con precio fijo, sin mostrar la clave', () => {
  const props = (v) => ({ getProperty: (k) => (k in v ? v[k] : null) });
  const base = { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/pruebas/', WEBAPP_URL: 'https://script.google.com/macros/s/AK/exec' };
  const config = [...CONFIG, ['mail_avisos', 'avisos@ejemplo.test']];

  let r = gs.revisarAmbiente(props(base), config);
  assert.deepEqual(plano(r.errores), []);
  assert.match(r.correo, /precio fijo.*no está configurada/);

  r = gs.revisarAmbiente(props({ ...base, ...PROPS }), config);
  assert.deepEqual(plano(r.errores), []);
  assert.match(r.correo, /en línea con MiCorreo \(pruebas\)/);
  const texto = gs.describirRevisionAmbiente(r);
  assert.match(texto, /MiCorreo/);
  assert.ok(!texto.includes(CLAVE) && !texto.includes(USUARIO));

  r = gs.revisarAmbiente(props({ ...base, ...PROPS }), [...CONFIG_FIJO, ['mail_avisos', 'avisos@ejemplo.test']]);
  assert.match(r.correo, /falta el paquete/);

  r = gs.revisarAmbiente(props({ ...base, MICORREO_USUARIO: USUARIO }), config);
  assert.equal(r.errores.length, 1);
  assert.match(r.errores[0], /MICORREO_CLAVE, MICORREO_CUSTOMER_ID, MICORREO_AMBIENTE/);
  assert.ok(!r.errores[0].includes(USUARIO));
});

test('Revisar ambiente: en producción, MiCorreo tiene que apuntar a la API de producción', () => {
  const props = (v) => ({ getProperty: (k) => (k in v ? v[k] : null) });
  const ctx = cargarAppsScript({ UrlFetchApp: { fetch: () => respuesta(200, { id: 1, tags: [] }) } });
  const base = { MP_ACCESS_TOKEN: 'APP_USR-1', AMBIENTE: 'produccion', SITIO_URL: 'https://sisa.com.ar/', WEBAPP_URL: 'https://script.google.com/macros/s/AK/exec' };
  const r = ctx.revisarAmbiente(props({ ...base, ...PROPS }), [...CONFIG, ['mail_avisos', 'a@b.test']]);
  assert.equal(r.errores.length, 1);
  assert.match(r.errores[0], /MICORREO_AMBIENTE tiene que ser produccion/);
  assert.match(r.correo, /precio fijo/);
});
