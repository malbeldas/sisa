// Issue #13: acción `webhook_mp`. El pago se consulta siempre a Mercado Pago,
// el pedido pasa a pagado o rechazado y el stock baja una sola vez con el lock
// (SPEC §4, §7.2, §7.3, §7.4 y §8).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');
const { LibroFalso, spreadsheetAppFalso } = require('../helpers/planilla-falsa');

const plano = (v) => JSON.parse(JSON.stringify(v));
const FOTO = 'https://ejemplo.test/p.jpg';
const TOKEN = 'TEST-secreto-123';

// Datos de prueba: no son prendas, precios ni clientas reales.
const PRODUCTOS = [
  ['id', 'nombre', 'categoria', 'descripcion', 'precio', 'fotos', 'activo'],
  ['P1', 'Remera de lino', 'remeras', '', 25000, FOTO, 'sí'],
  ['P2', 'Pantalón recto', 'pantalones', '', 41000, FOTO, 'sí'],
];
const VARIANTES = [
  ['id', 'producto_id', 'color', 'talle', 'stock'],
  ['P1-S', 'P1', 'Crudo', 'S', 2],
  ['P1-M', 'P1', 'Crudo', 'M', 4],
  ['P2-L', 'P2', 'Negro', 'L', 3],
];
const ZONAS = [['cp_desde', 'cp_hasta', 'zona', 'metodo'], [1000, 1499, 'CABA', 'moto']];
const CONFIG = [['clave', 'valor'], ['envio_correo_domicilio', 9000], ['envio_correo_sucursal', 7000]];
const CAB_PEDIDOS = ['id', 'fecha', 'estado', 'nombre', 'email', 'telefono', 'dni', 'metodo_envio', 'direccion', 'cp', 'zona',
  'precio_envio', 'subtotal', 'total', 'mp_preference_id', 'mp_payment_id'];
const CAB_ITEMS = ['pedido_id', 'variante_id', 'nombre_snapshot', 'color', 'talle', 'precio_unitario_snapshot', 'cantidad'];
const CLIENTA = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456' };

const cuerpoPedido = (items = [{ variante_id: 'P1-S', cantidad: 2 }, { variante_id: 'P2-L', cantidad: 1 }]) => ({
  items,
  envio: { cp: '1416', opcion: 'retiro' },
  clienta: { ...CLIENTA },
  direccion: null,
});

const gs = cargarAppsScript();

/* --- Lógica pura --- */

test('toma el id del pago de la URL del aviso, en los dos formatos de Mercado Pago', () => {
  assert.equal(gs.idPagoDeNotificacion({ action: 'webhook_mp', 'data.id': '123456', type: 'payment' }, null), '123456');
  assert.equal(gs.idPagoDeNotificacion({ id: '987', topic: 'payment' }, null), '987');
  assert.equal(gs.idPagoDeNotificacion({}, { type: 'payment', data: { id: 555 } }), '555');
  assert.equal(gs.idPagoDeNotificacion({ 'data.id': '1', type: 'payment' }, { type: 'payment', data: { id: '2' } }), '1');
});

test('un aviso que no es de un pago o con un id raro se ignora', () => {
  for (const [p, c] of [
    [{ id: '123', topic: 'merchant_order' }, null],
    [{ 'data.id': '123' }, null],
    [{ 'data.id': 'abc', type: 'payment' }, null],
    [{ 'data.id': '12/../../users/me', type: 'payment' }, null],
    [{ 'data.id': '1'.repeat(21), type: 'payment' }, null],
    [{ type: 'payment' }, { data: null }],
    [null, null],
  ]) assert.equal(gs.idPagoDeNotificacion(p, c), null, JSON.stringify(p));
});

test('decide según el pago consultado y el estado del pedido', () => {
  const aprobado = { status: 'approved', currency_id: 'ARS', transaction_amount: 91000 };
  const pendiente = { estado: 'pendiente_pago', total: 91000 };
  const d = (pago, pedido) => plano(gs.decidirPago(pago, pedido)).accion;
  assert.equal(d(aprobado, pendiente), 'pagar');
  assert.equal(d(aprobado, { estado: 'rechazado', total: 91000 }), 'pagar');
  assert.equal(d(aprobado, { estado: 'pagado', total: 91000 }), 'ninguna');
  assert.equal(d({ ...aprobado, transaction_amount: 1 }, pendiente), 'ninguna');
  assert.equal(d({ ...aprobado, transaction_amount: '91000' }, pendiente), 'ninguna');
  assert.equal(d({ ...aprobado, currency_id: 'USD' }, pendiente), 'ninguna');
  assert.equal(d(aprobado, { estado: 'pendiente_pago', total: '' }), 'ninguna');
  assert.equal(d({ status: 'rejected' }, pendiente), 'rechazar');
  assert.equal(d({ status: 'cancelled' }, pendiente), 'rechazar');
  assert.equal(d({ status: 'rejected' }, { estado: 'pagado', total: 91000 }), 'ninguna');
  for (const status of ['pending', 'in_process', 'authorized', 'refunded', 'charged_back', undefined]) {
    assert.equal(d({ ...aprobado, status }, pendiente), 'ninguna', status);
  }
});

test('descuenta el stock sumando variantes repetidas y sin quedar negativo', () => {
  const r = plano(gs.descontarStock(VARIANTES, [
    { variante_id: 'P1-S', cantidad: 1 }, { variante_id: 'P2-L', cantidad: 2 }, { variante_id: 'P1-S', cantidad: 1 },
  ]));
  assert.deepEqual(r, { cambios: [{ fila: 2, stock: 0 }, { fila: 4, stock: 1 }], faltantes: [] });
  const falta = plano(gs.descontarStock(VARIANTES, [{ variante_id: 'P1-S', cantidad: 3 }, { variante_id: 'NO', cantidad: 1 }]));
  assert.deepEqual(falta, { cambios: [{ fila: 2, stock: 0 }], faltantes: ['P1-S', 'NO'] });
});

/* --- Acción completa, con dobles de Google y Mercado Pago --- */

function entorno({ lockLibre = true, variantes = VARIANTES } = {}) {
  const libro = new LibroFalso();
  const cargar = (nombre, valores) => libro.insertSheet(nombre).getRange(1, 1, valores.length, valores[0].length).setValues(valores);
  cargar('productos', PRODUCTOS);
  cargar('variantes', variantes);
  cargar('zonas_envio', ZONAS);
  cargar('config', CONFIG);
  cargar('pedidos', [CAB_PEDIDOS]);
  cargar('items_pedido', [CAB_ITEMS]);

  const pagos = {};
  const llamadas = [];
  const logs = [];
  const lock = { libre: lockLibre, tomado: 0, liberado: 0 };
  const respuesta = (codigo, cuerpo) => ({ getResponseCode: () => codigo, getContentText: () => JSON.stringify(cuerpo) });
  const registrar = (...m) => logs.push(m.join(' '));
  const ctx = cargarAppsScript({
    SpreadsheetApp: spreadsheetAppFalso(libro),
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => ({
          MP_ACCESS_TOKEN: TOKEN, AMBIENTE: 'pruebas', SITIO_URL: 'https://sisa.test/',
          WEBAPP_URL: 'https://script.google.com/macros/s/AKfy-123/exec',
        })[k] || null,
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => { if (lock.libre) lock.tomado++; return lock.libre; },
        releaseLock: () => { lock.liberado++; (libro.eventos = libro.eventos || []).push('release'); },
      }),
    },
    UrlFetchApp: {
      fetch: (url, opciones) => {
        llamadas.push({ url, opciones });
        if (url.endsWith('/checkout/preferences')) {
          return respuesta(201, { id: 'pref-1', sandbox_init_point: 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1' });
        }
        const m = url.match(/\/v1\/payments\/(\d+)$/);
        if (m) {
          const pago = pagos[m[1]];
          if (typeof pago === 'number') return respuesta(pago, { message: 'error' });
          return pago ? respuesta(200, pago) : respuesta(404, { message: 'not found' });
        }
        throw new Error('URL inesperada: ' + url);
      },
    },
    console: { error: registrar, log: registrar, warn: registrar, info: registrar },
  });

  const filaDe = (valores) => Object.fromEntries(CAB_PEDIDOS.map((c, i) => [c, valores[i]]));
  const pedidos = () => libro.getSheetByName('pedidos').valores().slice(1).map(filaDe);
  const crearPedido = (items) => {
    const r = plano(ctx.resolverPost({ action: 'pedido' }, JSON.stringify(cuerpoPedido(items))));
    assert.equal(r.ok, true, JSON.stringify(r));
    return pedidos().at(-1);
  };
  const avisar = (idPago, cuerpo = { type: 'payment', data: { id: idPago } }) =>
    plano(ctx.resolverPost({ action: 'webhook_mp', 'data.id': idPago, type: 'payment', source_news: 'webhooks' }, JSON.stringify(cuerpo)));
  const pagar = (idPago, pedido, extra = {}) => {
    pagos[idPago] = { id: Number(idPago), status: 'approved', currency_id: 'ARS', transaction_amount: pedido.total, external_reference: pedido.id, ...extra };
  };
  const stock = () => Object.fromEntries(libro.getSheetByName('variantes').valores().slice(1).map((f) => [f[0], f[4]]));
  const consultas = () => llamadas.filter((l) => l.url.includes('/v1/payments/'));
  return { ctx, libro, pagos, llamadas, logs, lock, pedidos, crearPedido, avisar, pagar, stock, consultas };
}

test('escenario 1: pago aprobado según la API: el pedido queda pagado y baja el stock de cada prenda y talle', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });

  e.pagar('1234567890', pedido);
  assert.deepEqual(e.avisar('1234567890'), { ok: true });

  const p = e.pedidos()[0];
  assert.equal(p.estado, 'pagado');
  assert.equal(p.mp_payment_id, '1234567890');
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 2 });

  const [consulta] = e.consultas();
  assert.equal(consulta.url, 'https://api.mercadopago.com/v1/payments/1234567890');
  assert.equal(consulta.opciones.method, 'get');
  assert.equal(consulta.opciones.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('escenario 2: el cuerpo del aviso dice aprobado pero la API no lo confirma: no cambia nada', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('111', pedido, { status: 'pending' });
  const cuerpoFalso = { type: 'payment', data: { id: '111' }, status: 'approved', external_reference: pedido.id, transaction_amount: pedido.total };
  assert.deepEqual(e.avisar('111', cuerpoFalso), { ok: true });
  e.pagos['111'].status = 'in_process';
  e.avisar('111');
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.equal(e.pedidos()[0].mp_payment_id, '');
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
});

test('escenario 2: un pago que no existe para la cuenta, de otro pedido o por otro monto no cambia nada', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  assert.deepEqual(e.avisar('999'), { ok: true }); // 404 en Mercado Pago
  e.pagar('201', pedido, { external_reference: 'ZZZZZZ' });
  e.pagar('202', pedido, { external_reference: null });
  e.pagar('203', pedido, { transaction_amount: 1 });
  e.pagar('204', pedido, { currency_id: 'USD' });
  for (const id of ['201', '202', '203', '204']) assert.deepEqual(e.avisar(id), { ok: true }, id);
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
  assert.match(e.logs.join('\n'), /no coincide con el total/);
});

test('escenario 2: si Mercado Pago no responde, no cambia nada y responde pago_no_disponible', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagos['300'] = 500;
  assert.deepEqual(e.avisar('300'), { ok: false, error: 'pago_no_disponible' });
  e.ctx.UrlFetchApp = { fetch: () => { throw new Error('Timeout'); } };
  assert.deepEqual(e.avisar('300'), { ok: false, error: 'pago_no_disponible' });
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.equal(pedido.estado, 'pendiente_pago');
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
});

test('un aviso sin id de pago o que no es de un pago no consulta a Mercado Pago', () => {
  const e = entorno();
  e.crearPedido();
  const post = (p, c) => plano(e.ctx.resolverPost({ action: 'webhook_mp', ...p }, c));
  assert.deepEqual(post({}, ''), { ok: true });
  assert.deepEqual(post({ topic: 'merchant_order', id: '5' }, null), { ok: true });
  assert.deepEqual(post({ type: 'payment' }, 'no es json'), { ok: true });
  assert.equal(e.consultas().length, 0);
});

test('el aviso se acepta con el cuerpo vacío o que no es JSON (el id viene en la URL)', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('400', pedido);
  assert.deepEqual(plano(e.ctx.resolverPost({ action: 'webhook_mp', id: '400', topic: 'payment' }, 'x'.repeat(20000))), { ok: true });
  assert.equal(e.pedidos()[0].estado, 'pagado');

  let salida = null;
  e.ctx.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => (salida = JSON.parse(t)) }) };
  e.ctx.doPost({ parameter: { action: 'webhook_mp', 'data.id': '400', type: 'payment' } });
  assert.deepEqual(salida, { ok: true });
  // `pedido` sigue exigiendo un cuerpo JSON.
  e.ctx.doPost({ parameter: { action: 'pedido' } });
  assert.deepEqual(salida, { ok: false, error: 'pedido_invalido' });
});

test('escenario 3: pago rechazado: el pedido queda rechazado y el stock no cambia', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('500', pedido, { status: 'rejected' });
  assert.deepEqual(e.avisar('500'), { ok: true });
  assert.equal(e.pedidos()[0].estado, 'rechazado');
  assert.equal(e.pedidos()[0].mp_payment_id, '500');
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
});

test('escenario 3: si después del rechazo reintenta con otra tarjeta y se aprueba, el pedido queda pagado', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('501', pedido, { status: 'rejected' });
  e.avisar('501');
  e.pagar('502', pedido);
  e.avisar('502');
  assert.equal(e.pedidos()[0].estado, 'pagado');
  assert.equal(e.pedidos()[0].mp_payment_id, '502');
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 2 });
  // Un rechazo viejo que llega tarde no lo vuelve atrás.
  e.avisar('501');
  assert.equal(e.pedidos()[0].estado, 'pagado');
  assert.equal(e.pedidos()[0].mp_payment_id, '502');
});

test('escenario 4: el mismo aviso repetido no descuenta dos veces', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('600', pedido);
  for (let i = 0; i < 3; i++) assert.deepEqual(e.avisar('600'), { ok: true });
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 2 });
  // Otro pago aprobado del mismo pedido tampoco descuenta de nuevo.
  e.pagar('601', pedido);
  e.avisar('601');
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 2 });
  assert.equal(e.pedidos()[0].mp_payment_id, '600');
});

test('escenario 5: un pedido sin pago no reserva stock y otra clienta puede comprar la misma prenda', () => {
  const e = entorno();
  const abandonado = e.crearPedido([{ variante_id: 'P1-S', cantidad: 2 }]);
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
  const otro = e.crearPedido([{ variante_id: 'P1-S', cantidad: 2 }]);
  e.pagar('700', otro);
  e.avisar('700');
  assert.equal(e.pedidos()[1].estado, 'pagado');
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 3 });

  // Si el abandonado paga tarde, queda pagado, el stock no baja de 0 y el log avisa para devolver el dinero.
  e.pagar('701', abandonado);
  e.avisar('701');
  assert.equal(e.pedidos()[0].estado, 'pagado');
  assert.deepEqual(e.stock(), { 'P1-S': 0, 'P1-M': 4, 'P2-L': 3 });
  assert.match(e.logs.join('\n'), new RegExp(`Pedido ${abandonado.id} pagado sin stock suficiente de P1-S`));
});

test('SPEC §7.2: con el lock ocupado responde ocupado y no cambia nada', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.pagar('800', pedido);
  e.lock.libre = false;
  assert.deepEqual(e.avisar('800'), { ok: false, error: 'ocupado' });
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.deepEqual(e.stock(), { 'P1-S': 2, 'P1-M': 4, 'P2-L': 3 });
  e.lock.libre = true;
  e.avisar('800');
  assert.equal(e.pedidos()[0].estado, 'pagado');
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('si cambiaron los encabezados de variantes responde planilla_invalida y el pedido no se marca pagado', () => {
  const e = entorno();
  const pedido = e.crearPedido();
  e.libro.getSheetByName('variantes').getRange(1, 4).setValue('cantidad');
  e.pagar('900', pedido);
  assert.deepEqual(e.avisar('900'), { ok: false, error: 'planilla_invalida' });
  assert.equal(e.pedidos()[0].estado, 'pendiente_pago');
  assert.equal(e.lock.tomado, e.lock.liberado);
});

test('SPEC §7.3 y §7.4: los logs no llevan datos de la clienta ni el token', () => {
  const e = entorno();
  const pedido = e.crearPedido([{ variante_id: 'P1-S', cantidad: 2 }]);
  e.pagar('1000', pedido, { transaction_amount: 1, payer: { email: CLIENTA.email } });
  e.avisar('1000');
  e.pagar('1001', { ...pedido, id: 'ZZZZZZ' });
  e.avisar('1001');
  e.avisar('1002');
  e.pagos['1003'] = 500;
  e.avisar('1003');
  const otro = e.crearPedido([{ variante_id: 'P1-S', cantidad: 2 }]);
  e.pagar('1004', otro);
  e.avisar('1004');
  e.pagar('1005', pedido);
  e.avisar('1005');
  const salida = e.logs.join('\n');
  assert.ok(e.logs.length >= 4);
  for (const v of [...Object.values(CLIENTA), TOKEN]) assert.ok(!salida.includes(v), v);
});

test('SPEC §7.2: las escrituras se aplican (flush) antes de soltar el lock', () => {
  for (const status of ['approved', 'rejected']) {
    const e = entorno();
    const pedido = e.crearPedido();
    e.pagar('1100', pedido, { status });
    e.libro.eventos = [];
    e.avisar('1100');
    assert.deepEqual(e.libro.eventos, ['flush', 'release'], status);
  }
});
