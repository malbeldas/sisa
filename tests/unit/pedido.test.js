// Issue #12: acción `pedido` (recalcula, guarda pendiente_pago y crea la
// preferencia de Mercado Pago) y acción `estado` (SPEC §4, §7.1, §7.3, §7.4).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');
const K = require('../../web/js/checkout-logica.js');

const plano = (v) => JSON.parse(JSON.stringify(v));
const FOTO = 'https://ejemplo.test/p.jpg';

// Datos de prueba: no son prendas, precios ni clientas reales (SPEC §9, pregunta 2 al cliente).
const PRODUCTOS = [
  ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo'],
  ['P1', 'Remera de lino', 'remeras', '', 25000, FOTO, 'sí'],
  ['P2', 'Pantalón recto', 'pantalones', '', 41000, FOTO, 'sí'],
  ['P3', 'Camisa vieja', 'camisas', '', 30000, FOTO, 'no'],
];
const VARIANTES = [
  ['id', 'producto_id', 'color', 'talle', 'stock'],
  ['P1-S', 'P1', 'Crudo', 'S', 2],
  ['P1-M', 'P1', 'Crudo', 'M', 0],
  ['P2-L', 'P2', 'Negro', 'L', 3],
  ['P3-S', 'P3', 'Negro', 'S', 5],
];
const ZONAS = [
  ['cp_desde', 'cp_hasta', 'zona', 'metodo'],
  [1000, 1499, 'CABA', 'moto'],
];
const CONFIG = [
  ['clave', 'valor'],
  ['envio_correo_domicilio', 9000],
  ['envio_correo_sucursal', 7000],
];
const CAB_PEDIDOS = ['id', 'fecha', 'estado', 'nombre', 'email', 'telefono', 'dni', 'metodo_envio', 'direccion', 'cp', 'zona',
  'precio_envio', 'subtotal', 'total', 'mp_preference_id', 'mp_payment_id'];
const CAB_ITEMS = ['pedido_id', 'variante_id', 'nombre_snapshot', 'color', 'talle', 'precio_unitario_snapshot', 'cantidad'];

const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };
const DIRECCION = { calle: 'Av. Siempreviva', numero: '742', piso: '3 B', localidad: 'Villa del Parque' };

const cuerpo = (extra = {}) => ({
  items: [{ variante_id: 'P1-S', cantidad: 2 }, { variante_id: 'P2-L', cantidad: 1 }],
  envio: { cp: '1416', opcion: 'retiro' },
  clienta: { ...CLIENTA },
  direccion: null,
  ...extra,
});

const gs = cargarAppsScript();
const prendas = () => gs.armarCatalogo(PRODUCTOS, VARIANTES);
const calcular = (c) => plano(gs.calcularPedido(c, prendas(), ZONAS, CONFIG));
const codigo = (c) => (e) => e.name === 'ErrorSolicitud' && e.codigo === c;

/* --- Datos de la clienta: mismas reglas que el checkout --- */

test('valida los datos de la clienta con las mismas reglas que el checkout', () => {
  const casos = {
    nombre: ['', 'Ana', 'Ana Pérez', '  Ana   Pérez  ', 'A'.repeat(50) + ' ' + 'B'.repeat(49), 'A'.repeat(50) + ' ' + 'B'.repeat(50), '=HYPERLINK("x") y'],
    email: ['', 'ana', 'ana@ejemplo', 'ana@ejemplo.c', 'ana@ejemplo.com', 'ANA@Ejemplo.COM', 'a b@ejemplo.com', `${'a'.repeat(245)}@ejemplo.com`],
    telefono: ['', '1234567', '12345678', '11 2345 6789', '+54 9 11 2345-6789', '(011) 4567-8901', '1234567890123456', 'once dos', '+'.repeat(31)],
    dni: ['', '123456', '1234567', '30.123.456', '30 123 456', '123456789', 'abcdefg', '30123456 '],
    calle: ['', 'Av. Siempreviva', 'x'.repeat(100), 'x'.repeat(101)],
    numero: ['', '742', '1'.repeat(10), '1'.repeat(11), 's/n'],
    piso: ['', '3 B', 'x'.repeat(20), 'x'.repeat(21)],
    localidad: ['', 'Villa del Parque', 'x'.repeat(60), 'x'.repeat(61)],
  };
  for (const [campo, valores] of Object.entries(casos)) {
    for (const v of [...valores, null, undefined]) {
      assert.equal(gs.campoClientaValido(campo, v), K.validarCampo(campo, v) === '', `${campo}: ${v}`);
    }
  }
});

test('normaliza los datos igual que el cuerpo que arma el checkout', () => {
  const datos = { nombre: '  Ana   Pérez ', email: 'ANA@Ejemplo.com ', telefono: ' 11  2345 6789', dni: '30.123.456', ...DIRECCION, calle: ' Av.  Siempreviva ' };
  const delNavegador = K.armarPedido([], { cp: '1416', opcion: { id: 'moto', domicilio: true } }, datos);
  const delServidor = plano(gs.validarDatosClienta(datos, datos, true));
  assert.deepEqual(delServidor.clienta, delNavegador.clienta);
  assert.deepEqual(delServidor.direccion, delNavegador.direccion);
});

/* --- Escenario 1: el total se calcula en el servidor --- */

test('escenario 1: precios, envío y total salen de la planilla, no del navegador', () => {
  const c = cuerpo({
    items: [{ variante_id: 'P1-S', cantidad: 2, precio: 1 }, { variante_id: 'P2-L', cantidad: 1, precio: 1 }],
    envio: { cp: 'C1416ABC', opcion: 'moto', precio: 0 },
    direccion: DIRECCION,
    total: 10,
    subtotal: 10,
  });
  const r = calcular(c);
  assert.deepEqual(r.lineas, [
    { variante_id: 'P1-S', nombre: 'Remera de lino', color: 'Crudo', talle: 'S', precio: 25000, cantidad: 2 },
    { variante_id: 'P2-L', nombre: 'Pantalón recto', color: 'Negro', talle: 'L', precio: 41000, cantidad: 1 },
  ]);
  assert.equal(r.subtotal, 91000);
  assert.deepEqual(r.envio, { id: 'moto', zona: 'CABA', precio: 0 });
  assert.equal(r.cp, '1416');
  assert.equal(r.total, 91000);
});

test('escenario 1: el correo suma su precio del servidor aunque el navegador mande otro', () => {
  const r = calcular(cuerpo({ envio: { cp: '5000', opcion: 'correo_domicilio', precio: 1 }, direccion: DIRECCION }));
  assert.deepEqual(r.envio, { id: 'correo_domicilio', zona: '', precio: 9000 });
  assert.equal(r.total, 100000);
});

test('#30 escenario 3: con moto el envío es 0 y el total es solo el de las prendas, aunque el navegador mande un precio', () => {
  const r = calcular(cuerpo({ envio: { cp: '1416', opcion: 'moto', precio: 12000 }, direccion: DIRECCION, total: 103000 }));
  assert.equal(r.envio.precio, 0);
  assert.equal(r.total, r.subtotal);
});

test('escenario 1: el retiro no suma y no guarda dirección aunque el navegador la mande', () => {
  const r = calcular(cuerpo({ direccion: DIRECCION }));
  assert.equal(r.total, 91000);
  assert.equal(r.direccion, null);
});

test('una opción de envío que no corresponde al CP es envio_invalido', () => {
  assert.throws(() => calcular(cuerpo({ envio: { cp: '5000', opcion: 'moto' }, direccion: DIRECCION })), codigo('envio_invalido'));
  assert.throws(() => calcular(cuerpo({ envio: { cp: '1416', opcion: 'correo_sucursal' } })), codigo('envio_invalido'));
  assert.throws(() => calcular(cuerpo({ envio: { cp: '1416', opcion: 'drone' } })), codigo('envio_invalido'));
  assert.throws(() => calcular(cuerpo({ envio: { cp: 'abcd', opcion: 'retiro' } })), codigo('cp_invalido'));
  assert.throws(() => calcular(cuerpo({ envio: null })), codigo('cp_invalido'));
});

test('la dirección se exige según la opción calculada en el servidor', () => {
  assert.throws(() => calcular(cuerpo({ envio: { cp: '1416', opcion: 'moto' }, direccion: null })), codigo('datos_invalidos'));
  assert.throws(() => calcular(cuerpo({ envio: { cp: '5000', opcion: 'correo_domicilio' }, direccion: { ...DIRECCION, localidad: '' } })), codigo('datos_invalidos'));
  assert.equal(calcular(cuerpo({ envio: { cp: '5000', opcion: 'correo_sucursal' } })).total, 98000);
});

test('datos de la clienta inválidos son datos_invalidos', () => {
  assert.throws(() => calcular(cuerpo({ clienta: { ...CLIENTA, dni: '123' } })), codigo('datos_invalidos'));
  assert.throws(() => calcular(cuerpo({ clienta: null })), codigo('datos_invalidos'));
  assert.throws(() => calcular(cuerpo({ clienta: { ...CLIENTA, email: { $ne: 1 } } })), codigo('datos_invalidos'));
});

test('un id de variante repetido en la planilla no se cobra con el precio de otra prenda: es sin_stock (#36)', () => {
  const variantes = [...VARIANTES, ['P1-S', 'P2', 'Negro', 'M', 9]];
  const calcularCon = (prendas) => gs.calcularPedido(cuerpo({ items: [{ variante_id: 'P1-S', cantidad: 1 }] }), prendas, ZONAS, CONFIG);
  assert.throws(() => calcularCon(gs.armarCatalogo(PRODUCTOS, variantes)), codigo('sin_stock'));
  // Aunque llegue un catálogo con el id dos veces, el servidor no elige uno.
  const ambiguo = [
    { nombre: 'Remera de lino', precio: 25000, talles: [{ id: 'P1-S', color: 'Crudo', talle: 'S', stock: 2 }] },
    { nombre: 'Pantalón recto', precio: 41000, talles: [{ id: 'P1-S', color: 'Negro', talle: 'M', stock: 9 }] },
  ];
  assert.throws(() => calcularCon(ambiguo), codigo('sin_stock'));
  // Las demás variantes siguen a la venta.
  const ok = plano(gs.calcularPedido(cuerpo({ items: [{ variante_id: 'P2-L', cantidad: 1 }] }), gs.armarCatalogo(PRODUCTOS, variantes), ZONAS, CONFIG));
  assert.equal(ok.subtotal, 41000);
});

test('sin stock suficiente, prenda inactiva o variante inexistente es sin_stock', () => {
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'P1-S', cantidad: 3 }] })), codigo('sin_stock'));
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'P1-M', cantidad: 1 }] })), codigo('sin_stock'));
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'P3-S', cantidad: 1 }] })), codigo('sin_stock'));
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'NO', cantidad: 1 }] })), codigo('sin_stock'));
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'toString', cantidad: 1 }] })), codigo('sin_stock'));
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: '__proto__', cantidad: 1 }] })), codigo('sin_stock'));
});

test('las variantes repetidas se suman antes de mirar el stock', () => {
  assert.throws(() => calcular(cuerpo({ items: [{ variante_id: 'P1-S', cantidad: 1 }, { variante_id: 'P1-S', cantidad: 2 }] })), codigo('sin_stock'));
  const r = calcular(cuerpo({ items: [{ variante_id: 'P2-L', cantidad: 1 }, { variante_id: 'P2-L', cantidad: 2 }] }));
  assert.deepEqual(r.lineas.map((l) => l.cantidad), [3]);
});

test('ítems mal formados son pedido_invalido', () => {
  const malos = [
    undefined, [], 'P1-S', [{ variante_id: 'P1-S', cantidad: 0 }], [{ variante_id: 'P1-S', cantidad: 1.5 }],
    [{ variante_id: 'P1-S', cantidad: '1' }], [{ variante_id: '', cantidad: 1 }], [{ variante_id: 7, cantidad: 1 }],
    [{ variante_id: 'P2-L', cantidad: 11 }], [null], Array.from({ length: 21 }, () => ({ variante_id: 'P2-L', cantidad: 1 })),
  ];
  for (const items of malos) assert.throws(() => calcular(cuerpo({ items })), codigo('pedido_invalido'), JSON.stringify(items));
  assert.throws(() => calcular(null), codigo('pedido_invalido'));
  assert.throws(() => calcular([]), codigo('pedido_invalido'));
});

/* --- Preferencia de Mercado Pago --- */

test('la preferencia lleva los precios del servidor, el envío y las vueltas al sitio, sin datos de la clienta', () => {
  const calculo = gs.calcularPedido(cuerpo({ envio: { cp: '5000', opcion: 'correo_domicilio' }, direccion: DIRECCION }), prendas(), ZONAS, CONFIG);
  const p = plano(gs.preferenciaMp('ABC234', calculo, 'https://sisa.test/', 'https://script.google.com/macros/s/AKfy-123/exec'));
  assert.deepEqual(p.items, [
    { id: 'P1-S', title: 'Remera de lino · Crudo · Talle S', quantity: 2, unit_price: 25000, currency_id: 'ARS' },
    { id: 'P2-L', title: 'Pantalón recto · Negro · Talle L', quantity: 1, unit_price: 41000, currency_id: 'ARS' },
    { id: 'envio', title: 'Correo Argentino a domicilio', quantity: 1, unit_price: 9000, currency_id: 'ARS' },
  ]);
  assert.equal(p.items.reduce((s, i) => s + i.unit_price * i.quantity, 0), calculo.total);
  assert.equal(p.external_reference, 'ABC234');
  assert.deepEqual(p.back_urls, {
    success: 'https://sisa.test/pedido.html?id=ABC234&r=aprobado',
    failure: 'https://sisa.test/pedido.html?id=ABC234&r=rechazado',
    pending: 'https://sisa.test/pedido.html?id=ABC234&r=pendiente',
  });
  assert.equal(p.auto_return, 'approved');
  assert.equal(p.notification_url, 'https://script.google.com/macros/s/AKfy-123/exec?action=webhook_mp&source_news=webhooks');
  const texto = JSON.stringify(p);
  for (const v of [...Object.values(CLIENTA), 'Siempreviva']) assert.ok(!texto.includes(v), v);
});

test('#30 escenario 3: con moto a convenir la preferencia no lleva ítem de envío y suma solo las prendas', () => {
  const calculo = gs.calcularPedido(cuerpo({ envio: { cp: '1416', opcion: 'moto' }, direccion: DIRECCION }), prendas(), ZONAS, CONFIG);
  const p = plano(gs.preferenciaMp('ABC234', calculo, 'https://sisa.test/', 'https://script.google.com/macros/s/AKfy-123/exec'));
  assert.deepEqual(p.items.map((i) => i.id), ['P1-S', 'P2-L']);
  assert.equal(p.items.reduce((s, i) => s + i.unit_price * i.quantity, 0), 91000);
});

test('con retiro sin cargo la preferencia no suma ítem de envío', () => {
  const calculo = gs.calcularPedido(cuerpo(), prendas(), ZONAS, CONFIG);
  assert.deepEqual(plano(gs.preferenciaMp('ABC234', calculo, 'https://sisa.test/', 'https://script.google.com/macros/s/AKfy-123/exec')).items.map((i) => i.id), ['P1-S', 'P2-L']);
});

test('números de pedido: 6 caracteres fáciles de dictar', () => {
  let n = 0;
  const azar = () => [0, 0.99, 0.5, 0.25, 0.75, 0.1][n++ % 6];
  const id = gs.generarIdPedido(azar);
  assert.match(id, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(gs.normalizarIdPedido(` ${id.toLowerCase()} `), id);
  for (const malo of ['', 'ABC23', 'ABC2345', 'ABCI23', 'ABC0O1', null, '<b>12']) assert.equal(gs.normalizarIdPedido(malo), null, malo);
});

/* --- Acción completa, con dobles de Google y Mercado Pago --- */

function entorno({
  propiedades = { MP_ACCESS_TOKEN: 'TEST-123', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' },
  mp = {},
  lockLibre = true,
  pedidos = [CAB_PEDIDOS],
  config = CONFIG,
  micorreo = null,
} = {}) {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  cargar('productos', PRODUCTOS);
  cargar('variantes', VARIANTES);
  cargar('zonas_envio', ZONAS);
  cargar('config', config);
  cargar('pedidos', pedidos);
  cargar('items_pedido', [CAB_ITEMS]);

  const llamadas = [];
  const logs = [];
  const lock = { tomado: 0, liberado: 0 };
  const orden = [];
  const respuestaMp = {
    users: mp.users || { codigo: 200, cuerpo: { id: 1, tags: ['normal'] } },
    preferencia: mp.preferencia || {
      codigo: 201,
      cuerpo: { id: 'pref-1', init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1', sandbox_init_point: 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1' },
    },
  };
  const respuesta = ({ codigo, cuerpo }) => ({ getResponseCode: () => codigo, getContentText: () => JSON.stringify(cuerpo) });
  const registrar = (...m) => logs.push(m.join(' '));
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in propiedades ? propiedades[k] : null) }) },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { orden.push('lock'); if (lockLibre) lock.tomado++; return lockLibre; },
        releaseLock: () => { lock.liberado++; },
      }),
    },
    UrlFetchApp: {
      fetch: (url, opciones) => {
        llamadas.push({ url, opciones, cuerpo: opciones.payload ? JSON.parse(opciones.payload) : null });
        if (url.includes('correoargentino.com.ar')) {
          orden.push('micorreo');
          return micorreo(url);
        }
        if (url.endsWith('/users/me')) return respuesta(respuestaMp.users);
        if (url.endsWith('/checkout/preferences')) return respuesta(respuestaMp.preferencia);
        throw new Error('URL inesperada');
      },
    },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {}, remove: () => {} }) },
    Utilities: { base64Encode: (t) => Buffer.from(t).toString('base64'), Charset: { UTF_8: 'UTF-8' } },
    console: { error: registrar, log: registrar, warn: registrar, info: registrar },
  });
  const post = (c) => plano(ctx.resolverPost({ action: 'pedido' }, typeof c === 'string' ? c : JSON.stringify(c)));
  return { ctx, libro, llamadas, logs, lock, orden, post, hoja: (n) => libro.getSheetByName(n).valores() };
}

const fila = (cab, valores) => Object.fromEntries(cab.map((c, i) => [c, valores[i]]));

test('POST pedido guarda el pedido pendiente_pago con el total del servidor y devuelve el link de pago', () => {
  const e = entorno();
  const r = e.post(cuerpo({ envio: { cp: '1416', opcion: 'moto' }, direccion: DIRECCION, total: 1 }));
  assert.deepEqual(r, { ok: true, url_pago: 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1' });
  assert.ok(K.urlPagoValida(r.url_pago));

  const pedidos = e.hoja('pedidos');
  assert.equal(pedidos.length, 2);
  const p = fila(CAB_PEDIDOS, pedidos[1]);
  assert.match(p.id, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(Object.prototype.toString.call(p.fecha), '[object Date]');
  assert.equal(p.estado, 'pendiente_pago');
  assert.equal(p.nombre, 'Ana Pérez');
  assert.equal(p.dni, '30123456');
  assert.equal(p.telefono, '11 2345 6789');
  assert.equal(p.metodo_envio, 'moto');
  assert.equal(p.direccion, 'Av. Siempreviva 742, 3 B, Villa del Parque');
  assert.equal(p.cp, '1416');
  assert.equal(p.zona, 'CABA');
  // #30 escenario 3: moto con precio_envio 0 y total solo de prendas.
  assert.equal(p.precio_envio, 0);
  assert.equal(p.subtotal, 91000);
  assert.equal(p.total, 91000);
  assert.equal(p.mp_preference_id, 'pref-1');
  assert.equal(p.mp_payment_id, '');

  assert.deepEqual(e.hoja('items_pedido').slice(1), [
    // #28 escenario 5: items_pedido guarda el color.
    [p.id, 'P1-S', 'Remera de lino', 'Crudo', 'S', 25000, 2],
    [p.id, 'P2-L', 'Pantalón recto', 'Negro', 'L', 41000, 1],
  ]);

  const pref = e.llamadas.find((l) => l.url.endsWith('/checkout/preferences'));
  assert.equal(pref.opciones.method, 'post');
  assert.equal(pref.opciones.headers.Authorization, 'Bearer TEST-123');
  assert.equal(pref.cuerpo.external_reference, p.id);
  assert.equal(pref.cuerpo.back_urls.success, `https://sisa.test/pedido.html?id=${p.id}&r=aprobado`);
  assert.equal(pref.cuerpo.notification_url, 'https://script.google.com/macros/s/AKfy-123/exec?action=webhook_mp&source_news=webhooks');
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('SPEC §7.2: crear el pedido no descuenta stock', () => {
  const e = entorno();
  assert.equal(e.post(cuerpo()).ok, true);
  assert.deepEqual(e.hoja('variantes'), VARIANTES);
});

test('SPEC §7.4: los datos de la clienta no van a los logs ni a Mercado Pago', () => {
  const e = entorno({ mp: { preferencia: { codigo: 500, cuerpo: { message: 'error' } } } });
  e.post(cuerpo({ envio: { cp: '1416', opcion: 'moto' }, direccion: DIRECCION }));
  e.post(cuerpo({ clienta: { ...CLIENTA, dni: 'x' } }));
  const salida = e.logs.join('\n') + JSON.stringify(e.llamadas.map((l) => [l.url, l.cuerpo]));
  for (const v of [...Object.values(CLIENTA), 'Siempreviva', '1416']) assert.ok(!salida.includes(v), v);
  assert.ok(!e.logs.join('\n').includes('TEST-123'));
});

test('los textos y el número de pedido van con apóstrofo: ni fórmula ni notación científica', () => {
  const calculo = gs.calcularPedido(cuerpo({ clienta: { ...CLIENTA, nombre: '=IMPORTXML("x") Pérez' } }), prendas(), ZONAS, CONFIG);
  const p = fila(CAB_PEDIDOS, plano(gs.filaPedido('2E3456', new Date(0), calculo)));
  assert.equal(p.id, "'2E3456");
  assert.equal(p.nombre, '\'=IMPORTXML("x") Pérez');
  for (const c of ['email', 'telefono', 'dni', 'cp']) assert.ok(p[c].startsWith("'"), c);
  const items = plano(gs.filasItemsPedido('2E3456', calculo));
  assert.equal(items[0][0], "'2E3456");
});

test('un pedido con E en el número se guarda, se actualiza y se consulta', () => {
  const e = entorno();
  e.ctx.Math = Object.assign(Object.create(Math), { random: (() => { const v = [0.06, 0.88, 0.13, 0.88, 0.85, 0.94]; let i = 0; return () => v[i++ % 6]; })() });
  const r = e.post(cuerpo());
  assert.equal(r.ok, true);
  const p = fila(CAB_PEDIDOS, e.hoja('pedidos')[1]);
  assert.match(p.id, /E/);
  assert.equal(p.mp_preference_id, 'pref-1');
  assert.equal(plano(e.ctx.resolverGet({ action: 'estado', id: p.id })).estado, 'pendiente_pago');
});

test('#38: el ítem lleva el color por nombre y, sin color, queda "nombre · Talle"', () => {
  assert.equal(gs.tituloItemMp({ nombre: 'Remera de lino', color: 'Negro', talle: 'M' }), 'Remera de lino · Negro · Talle M');
  assert.equal(gs.tituloItemMp({ nombre: 'Remera de lino', color: '', talle: 'M' }), 'Remera de lino · Talle M');
  assert.equal(gs.tituloItemMp({ nombre: 'Remera de lino', color: '  ', talle: 'M' }), 'Remera de lino · Talle M');
  assert.equal(gs.tituloItemMp({ nombre: 'Remera de lino', talle: 'M' }), 'Remera de lino · Talle M');
  assert.equal(gs.tituloItemMp({ nombre: 'x'.repeat(300), color: 'Negro', talle: 'M' }).length, 250);
});

test('#38: si Mercado Pago falla y el lock está ocupado al cancelar, la respuesta sigue siendo pago_no_disponible', () => {
  const e = entorno({ mp: { preferencia: { codigo: 500, cuerpo: {} } } });
  let llamadas = 0;
  e.ctx.LockService = { getScriptLock: () => ({ tryLock: () => ++llamadas === 1, releaseLock: () => {} }) };
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  // No se pudo marcar: queda pendiente_pago, sin link de pago (no reserva stock, SPEC §7.2).
  const p = fila(CAB_PEDIDOS, e.hoja('pedidos')[1]);
  assert.equal(p.estado, 'pendiente_pago');
  assert.equal(p.mp_preference_id, '');
  assert.deepEqual(e.hoja('variantes'), VARIANTES);
  assert.ok(e.logs.some((l) => l.includes('No se pudo marcar cancelado')));
  assert.ok(!e.logs.some((l) => l.includes(CLIENTA.email) || l.includes(CLIENTA.dni) || l.includes(CLIENTA.telefono) || l.includes(CLIENTA.nombre)));
});

test('si Mercado Pago no responde (red), el pedido queda cancelado y responde pago_no_disponible', () => {
  const e = entorno();
  e.ctx.UrlFetchApp = { fetch: () => { throw new Error('Timeout'); } };
  e.ctx.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => ({ MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' })[k] }) };
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  assert.equal(fila(CAB_PEDIDOS, e.hoja('pedidos')[1]).estado, 'cancelado');
});

test('si no se puede guardar mp_preference_id, igual devuelve el link de pago', () => {
  const e = entorno();
  let llamadas = 0;
  e.ctx.LockService = { getScriptLock: () => ({ tryLock: () => ++llamadas === 1, releaseLock: () => {} }) };
  const r = e.post(cuerpo());
  assert.equal(r.ok, true);
  assert.equal(fila(CAB_PEDIDOS, e.hoja('pedidos')[1]).estado, 'pendiente_pago');
});

test('si Mercado Pago falla, el pedido queda cancelado y la respuesta es pago_no_disponible', () => {
  const e = entorno({ mp: { preferencia: { codigo: 500, cuerpo: {} } } });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  assert.equal(fila(CAB_PEDIDOS, e.hoja('pedidos')[1]).estado, 'cancelado');
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('un link de pago que no es de mercadopago.com.ar no se devuelve', () => {
  const e = entorno({ mp: { preferencia: { codigo: 201, cuerpo: { id: 'p', sandbox_init_point: 'https://otro.test/pagar' } } } });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  assert.equal(fila(CAB_PEDIDOS, e.hoja('pedidos')[1]).estado, 'cancelado');
});

test('escenario 5: en pruebas, un token que no es de prueba no crea pedido ni preferencia', () => {
  const e = entorno({ propiedades: { MP_ACCESS_TOKEN: 'APP_USR-real', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' } });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  assert.equal(e.hoja('pedidos').length, 1);
  assert.ok(!e.llamadas.some((l) => l.url.endsWith('/checkout/preferences')));
  assert.match(e.logs.join('\n'), /no es una credencial de prueba/);
  assert.ok(!e.logs.join('\n').includes('APP_USR-real'));
});

test('escenario 5: en pruebas se acepta el token de una cuenta de prueba y se usa su link', () => {
  const e = entorno({
    propiedades: { MP_ACCESS_TOKEN: 'APP_USR-prueba', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' },
    mp: { users: { codigo: 200, cuerpo: { id: 2, tags: ['normal', 'test_user'] } } },
  });
  assert.deepEqual(e.post(cuerpo()), { ok: true, url_pago: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1' });
});

test('en producción no se acepta un token de prueba', () => {
  const e = entorno({ propiedades: { MP_ACCESS_TOKEN: 'TEST-123', AMBIENTE: 'produccion', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' } });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' });
  assert.equal(e.hoja('pedidos').length, 1);
});

test('sin configuración de Mercado Pago responde pago_no_disponible sin guardar nada', () => {
  for (const propiedades of [
    {},
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas' },
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'http://sisa.test/' },
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'otro', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec' },
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/' },
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://otro.test/macros/s/AKfy-123/exec' },
    { MP_ACCESS_TOKEN: 'TEST-1', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/dev' },
  ]) {
    const e = entorno({ propiedades });
    assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'pago_no_disponible' }, JSON.stringify(propiedades));
    assert.equal(e.hoja('pedidos').length, 1);
  }
});

test('errores de la solicitud: no guardan nada y no repiten lo que mandó el navegador', () => {
  const e = entorno();
  assert.deepEqual(e.post('no es json'), { ok: false, error: 'pedido_invalido' });
  assert.deepEqual(e.post('x'.repeat(10001)), { ok: false, error: 'pedido_invalido' });
  assert.deepEqual(e.post(cuerpo({ items: [{ variante_id: 'P1-S', cantidad: 3 }] })), { ok: false, error: 'sin_stock' });
  assert.deepEqual(e.post(cuerpo({ clienta: { ...CLIENTA, email: 'x' } })), { ok: false, error: 'datos_invalidos' });
  assert.deepEqual(plano(e.ctx.resolverPost({ action: 'otra' }, '{}')), { ok: false, error: 'accion_desconocida' });
  assert.equal(e.hoja('pedidos').length, 1);
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('si el lock está ocupado responde ocupado sin guardar', () => {
  const e = entorno({ lockLibre: false });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'ocupado' });
  assert.equal(e.hoja('pedidos').length, 1);
});

test('si cambiaron los encabezados de pedidos responde planilla_invalida sin guardar', () => {
  const e = entorno({ pedidos: [['id', 'otra']] });
  assert.deepEqual(e.post(cuerpo()), { ok: false, error: 'planilla_invalida' });
  assert.equal(e.hoja('items_pedido').length, 1);
});

test('doPost responde JSON', () => {
  const e = entorno();
  let salida = null;
  e.ctx.ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: (t) => ({ setMimeType: () => (salida = JSON.parse(t)) }),
  };
  e.ctx.doPost({ parameter: { action: 'pedido' }, postData: { contents: JSON.stringify(cuerpo()) } });
  assert.equal(salida.ok, true);
  e.ctx.doPost({ parameter: { action: 'pedido' } });
  assert.deepEqual(salida, { ok: false, error: 'pedido_invalido' });
});

/* --- Acción estado --- */

test('GET estado devuelve el estado y el método de envío, sin datos de la clienta', () => {
  const e = entorno();
  e.post(cuerpo());
  const id = e.hoja('pedidos')[1][0];
  const r = plano(e.ctx.resolverGet({ action: 'estado', id: id.toLowerCase() }));
  assert.deepEqual(r, { ok: true, estado: 'pendiente_pago', metodo_envio: 'retiro' });
});

test('GET estado con un número que no existe o mal formado responde pedido_no_encontrado', () => {
  const e = entorno();
  e.post(cuerpo());
  assert.deepEqual(plano(e.ctx.resolverGet({ action: 'estado', id: 'ZZZZZZ' })), { ok: false, error: 'pedido_no_encontrado' });
  assert.deepEqual(plano(e.ctx.resolverGet({ action: 'estado', id: '<script>' })), { ok: false, error: 'pedido_no_encontrado' });
  assert.deepEqual(plano(e.ctx.resolverGet({ action: 'estado' })), { ok: false, error: 'pedido_no_encontrado' });
});

/* --- #19: cotización de MiCorreo en el pedido --- */

const PROPS_MICORREO = {
  MP_ACCESS_TOKEN: 'TEST-123', AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test', WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec',
  MICORREO_USUARIO: 'u', MICORREO_CLAVE: 'c', MICORREO_CUSTOMER_ID: '0090000025', MICORREO_AMBIENTE: 'pruebas',
};
const CONFIG_PAQUETE = [...CONFIG, ['correo_cp_origen', '1417'], ['paquete_peso_g', 500], ['paquete_alto_cm', 5], ['paquete_ancho_cm', 25], ['paquete_largo_cm', 30]];
const micorreoOk = (url) => (url.endsWith('/token')
  ? { getResponseCode: () => 200, getContentText: () => JSON.stringify({ token: 'jwt' }) }
  : { getResponseCode: () => 200, getContentText: () => JSON.stringify({ rates: [{ deliveredType: 'D', price: 11873.4 }, { deliveredType: 'S', price: 8120 }] }) });

test('#19 calcularPedido usa el precio cotizado por MiCorreo y, si falta, el fijo', () => {
  const c = cuerpo({ envio: { cp: '5000', opcion: 'correo_sucursal' } });
  const r = plano(gs.calcularPedido(c, prendas(), ZONAS, CONFIG, { correo_domicilio: 11874, correo_sucursal: 8120 }));
  assert.deepEqual(r.envio, { id: 'correo_sucursal', zona: '', precio: 8120 });
  assert.equal(r.total, 91000 + 8120);
  assert.equal(plano(gs.calcularPedido(c, prendas(), ZONAS, CONFIG, null)).envio.precio, 7000);
});

test('#19 SPEC §7.1: el pedido cobra el envío cotizado en el servidor, pedido antes del lock', () => {
  const e = entorno({ propiedades: PROPS_MICORREO, config: CONFIG_PAQUETE, micorreo: micorreoOk });
  const r = e.post(cuerpo({ envio: { cp: '5000', opcion: 'correo_domicilio', precio: 1 }, direccion: DIRECCION }));
  assert.equal(r.ok, true);
  const p = fila(CAB_PEDIDOS, e.hoja('pedidos')[1]);
  assert.equal(p.precio_envio, 11874);
  assert.equal(p.total, 91000 + 11874);
  // La API externa nunca se llama con el lock tomado.
  assert.deepEqual(e.orden, ['micorreo', 'micorreo', 'lock', 'lock']);
  const pref = e.llamadas.find((l) => l.url.endsWith('/checkout/preferences'));
  assert.ok(pref.cuerpo.items.some((i) => i.unit_price === 11874));
});

test('#19 escenario 2: con Correo caído, el pedido cobra el precio fijo', () => {
  const e = entorno({ propiedades: PROPS_MICORREO, config: CONFIG_PAQUETE, micorreo: () => { throw new Error('Timeout'); } });
  assert.equal(e.post(cuerpo({ envio: { cp: '5000', opcion: 'correo_domicilio' }, direccion: DIRECCION })).ok, true);
  assert.equal(fila(CAB_PEDIDOS, e.hoja('pedidos')[1]).precio_envio, 9000);
  assert.ok(e.logs.every((m) => !m.includes('5000') && !m.includes('Ana')));
});

test('#19 un pedido con moto o retiro en CABA no llama a MiCorreo', () => {
  const e = entorno({ propiedades: PROPS_MICORREO, config: CONFIG_PAQUETE, micorreo: () => { throw new Error('no'); } });
  assert.equal(e.post(cuerpo()).ok, true);
  assert.equal(e.orden.includes('micorreo'), false);
});

test('SPEC §7.1: cambio de precio y tarifa entre carrito y checkout coincide en planilla, ítems y preferencia', () => {
  const e = entorno();
  const solicitud = cuerpo({
    items: [{ variante_id: 'P1-S', cantidad: 2, precio: 25000 }],
    envio: { cp: '5000', opcion: 'correo_sucursal', precio: 7000 },
    total: 57000,
  });
  e.libro.getSheetByName('productos').getRange(2, 5).setValue(26000);
  e.libro.getSheetByName('config').getRange(3, 2).setValue(7800);
  assert.equal(e.post(solicitud).ok, true);
  const p = fila(CAB_PEDIDOS, e.hoja('pedidos')[1]);
  const item = fila(CAB_ITEMS, e.hoja('items_pedido')[1]);
  assert.equal(item.pedido_id, p.id);
  assert.equal(item.precio_unitario_snapshot, 26000);
  assert.equal(item.cantidad, 2);
  assert.deepEqual([p.subtotal, p.precio_envio, p.total], [52000, 7800, 59800]);
  const [pref] = e.llamadas.filter(l => l.url.endsWith('/checkout/preferences'));
  assert.equal(pref.cuerpo.external_reference, p.id);
  assert.equal(pref.cuerpo.items.reduce((s, i) => s + i.quantity * i.unit_price, 0), p.total);
});

test('SPEC §7.1: al agotarse una sola línea del carrito no queda un pedido parcial ni se inicia el pago', () => {
  const e = entorno();
  const carrito = cuerpo();
  const stock = e.libro.getSheetByName('variantes').getRange(4, 5);
  stock.setValue(0);
  assert.deepEqual(e.post(carrito), { ok: false, error: 'sin_stock' });
  assert.equal(e.hoja('pedidos').length, 1);
  assert.equal(e.hoja('items_pedido').length, 1);
  assert.equal(e.llamadas.length, 0);
  stock.setValue(1);
  assert.equal(e.post(carrito).ok, true);
  assert.equal(e.hoja('pedidos').length, 2);
  assert.equal(e.hoja('items_pedido').length, 3);
  assert.equal(e.llamadas.length, 1);
  assert.equal(e.hoja('variantes')[3][4], 1);
});
