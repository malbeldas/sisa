// Issue #12: lógica de la página de resultado del pago (web/js/pedido-logica.js)
// y mensajes de error del checkout al crear el pedido.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../web/js/pedido-logica.js');
const K = require('../../web/js/checkout-logica.js');
const { cargarAppsScript } = require('../helpers/apps-script');

const vuelta = (q) => P.leerVuelta(new URLSearchParams(q));

test('normaliza el número de pedido igual que el Apps Script', () => {
  const gs = cargarAppsScript();
  for (const c of ['ABC234', 'abc234', ' ABC234 ', 'ABC23', 'ABC2345', 'ABCI23', 'ABC0O1', '', null, '<b>12', 'ZZZZZZ']) {
    assert.equal(P.normalizarId(c), gs.normalizarIdPedido(c), String(c));
  }
});

test('lee la vuelta de Mercado Pago: r manda, y si falta usa el status de Mercado Pago', () => {
  assert.deepEqual(vuelta('id=ABC234&r=aprobado&status=approved&payment_id=1'), { id: 'ABC234', resultado: 'aprobado' });
  assert.deepEqual(vuelta('id=ABC234&r=rechazado'), { id: 'ABC234', resultado: 'rechazado' });
  assert.deepEqual(vuelta('external_reference=ABC234&collection_status=in_process'), { id: 'ABC234', resultado: 'pendiente' });
  assert.deepEqual(vuelta('id=ABC234&status=null'), { id: 'ABC234', resultado: null });
  assert.deepEqual(vuelta('id=<script>&r=hackeo'), { id: null, resultado: null });
  assert.deepEqual(vuelta(''), { id: null, resultado: null });
});

test('el estado de la planilla manda sobre lo que dice la URL', () => {
  assert.equal(P.vista('rechazado', 'pagado'), 'aprobado');
  assert.equal(P.vista('aprobado', 'rechazado'), 'rechazado');
  assert.equal(P.vista('aprobado', 'cancelado'), 'rechazado');
  assert.equal(P.vista('aprobado', 'pendiente_pago'), 'aprobado');
  assert.equal(P.vista('pendiente', 'pendiente_pago'), 'pendiente');
  assert.equal(P.vista(null, 'pendiente_pago'), 'pendiente');
  assert.equal(P.vista('rechazado', null), 'rechazado');
  assert.equal(P.vista(null, null), 'desconocido');
});

test('escenario 2: aprobado dice gracias, el número de pedido y qué sigue, y vacía el carrito', () => {
  const t = P.textos('aprobado', 'ABC234', 'retiro');
  assert.equal(t.titulo, 'Gracias por tu compra');
  assert.ok(t.parrafos.includes('Tu número de pedido es ABC234.'));
  assert.ok(t.parrafos.some((p) => /Villa del Parque.*24\/48 h hábiles.*WhatsApp/.test(p)));
  assert.ok(t.parrafos.some((p) => /comprobante por email/.test(p)));
  assert.equal(t.vaciarCarrito, true);
  assert.ok(P.textos('aprobado', 'ABC234', 'correo_domicilio').parrafos.some((p) => /coordinar la entrega/.test(p)));
});

test('#30 escenario 4: con moto, le escriben por WhatsApp para coordinar el día y el costo, que se paga aparte', () => {
  const parrafos = P.textos('aprobado', 'ABC234', 'moto').parrafos.join(' ');
  assert.match(parrafos, /WhatsApp/);
  assert.match(parrafos, /el día, el horario y el costo de la moto/);
  assert.match(parrafos, /se paga aparte/);
});

test('escenario 3: rechazado avisa en texto y deja volver a intentar sin vaciar el carrito', () => {
  const t = P.textos('rechazado', 'ABC234', 'retiro');
  assert.equal(t.titulo, 'No se pudo hacer el pago');
  assert.match(t.parrafos.join(' '), /no se te cobró nada/);
  assert.deepEqual(t.acciones[0], { texto: 'Volver a intentar', href: 'checkout.html', tipo: 'primario' });
  assert.equal(t.vaciarCarrito, false);
});

test('escenario 4: pendiente dice que el pago está en proceso y que le van a avisar', () => {
  const t = P.textos('pendiente', 'ABC234', 'retiro');
  assert.equal(t.titulo, 'Tu pago está en proceso');
  assert.match(t.parrafos.join(' '), /todavía no lo acreditó.*te avisa por email/);
  assert.ok(t.parrafos.includes('Tu número de pedido es ABC234.'));
  assert.equal(t.vaciarCarrito, true);
});

test('la URL limpia deja solo id y r', () => {
  assert.equal(P.urlLimpia({ id: 'ABC234', resultado: 'aprobado' }), 'pedido.html?id=ABC234&r=aprobado');
  assert.equal(P.urlLimpia({ id: null, resultado: null }), 'pedido.html');
});

test('el checkout explica en texto cada error del pedido', () => {
  assert.match(K.mensajeErrorPedido('sin_stock'), /sin stock/);
  assert.match(K.mensajeErrorPedido('envio_invalido'), /calcular el envío/);
  assert.match(K.mensajeErrorPedido('cp_invalido'), /calcular el envío/);
  assert.match(K.mensajeErrorPedido('datos_invalidos'), /Revisá tus datos/);
  for (const c of ['error_interno', 'pago_no_disponible', 'ocupado', '', undefined]) {
    assert.match(K.mensajeErrorPedido(c), /No pudimos abrir Mercado Pago/);
  }
  for (const c of ['sin_stock', 'envio_invalido', 'datos_invalidos', 'error_interno']) assert.match(K.mensajeErrorPedido(c), /no se te cobró nada/);
});

test('#51: con la vista en pendiente reconsulta cada 5 s, hasta 3 veces', () => {
  assert.equal(P.RECONSULTA_MS, 5000);
  assert.equal(P.RECONSULTAS, 3);
  assert.equal(P.reconsultar('pendiente', 0), true);
  assert.equal(P.reconsultar('pendiente', 2), true);
  assert.equal(P.reconsultar('pendiente', 3), false);
  for (const v of ['aprobado', 'rechazado', 'desconocido']) assert.equal(P.reconsultar(v, 0), false, v);
  // Si la planilla ya dice pagado, la vista deja de ser pendiente y corta.
  assert.equal(P.reconsultar(P.vista('pendiente', 'pagado'), 1), false);
  assert.equal(P.reconsultar(P.vista('pendiente', 'pendiente_pago'), 1), true);
  // Sin respuesta del servidor, sigue lo que dijo Mercado Pago.
  assert.equal(P.reconsultar(P.vista('pendiente', null), 0), true);
});

// #78 (D14): resumen de lo comprado que el checkout deja para pedido.html.
const precio = (n) => '$ ' + n.toLocaleString('es-AR');
const LINEAS = [
  { nombre: 'Remera de lino', color: 'Negro', talle: 'M', precio: 25000, cantidad: 2 },
  { nombre: 'Falda midi', color: '', talle: 'S', precio: 30000, cantidad: 1 },
];

test('#78: arma y lee el resumen de la compra con prendas, envío y total en texto', () => {
  const texto = P.armarResumen(LINEAS, { nombre: 'Correo Argentino a sucursal', precio: '$ 8.300', aConvenir: false }, 88300, precio, 1000);
  const r = P.leerResumen(texto, 1000 + 60 * 1000);
  assert.deepEqual(r, {
    lineas: [
      { texto: 'Remera de lino · Negro · Talle M × 2', monto: '$ 50.000' },
      { texto: 'Falda midi · Talle S × 1', monto: '$ 30.000' },
    ],
    envio: { texto: 'Correo Argentino a sucursal', monto: '$ 8.300' },
    moto: false,
    total: '$ 88.300',
  });
});

test('#78: el resumen marca la moto, que se paga aparte', () => {
  const texto = P.armarResumen(LINEAS.slice(0, 1), { nombre: 'Moto a domicilio', precio: 'A convenir', aConvenir: true }, 50000, precio, 0);
  const r = P.leerResumen(texto, 0);
  assert.equal(r.moto, true);
  assert.equal(r.total, '$ 50.000');
});

test('#78: el resumen no guarda datos de la clienta', () => {
  const texto = P.armarResumen(LINEAS, { nombre: 'Retiro en Villa del Parque', precio: 'Sin cargo' }, 80000, precio, 0);
  assert.deepEqual(Object.keys(JSON.parse(texto)).sort(), ['envio', 'guardado', 'lineas', 'moto', 'total']);
});

test('#78: un resumen roto, vacío o de hace más de 2 h no se muestra', () => {
  const bueno = P.armarResumen(LINEAS, null, 80000, precio, 0);
  assert.equal(P.leerResumen(bueno, P.VIGENCIA_RESUMEN_MS + 1), null);
  assert.equal(P.leerResumen(bueno, -1), null);
  assert.notEqual(P.leerResumen(bueno, P.VIGENCIA_RESUMEN_MS), null);
  assert.equal(P.leerResumen(bueno, 0).envio, null);
  for (const malo of [null, '', '{', '"x"', '[]', JSON.stringify({ guardado: 0, lineas: [], total: '$ 1' }),
    JSON.stringify({ guardado: 0, lineas: [{ texto: 'a', monto: 5 }], total: '$ 1' }),
    JSON.stringify({ guardado: 0, lineas: [{ texto: 'a', monto: '$ 1' }] }),
    JSON.stringify({ guardado: '0', lineas: [{ texto: 'a', monto: '$ 1' }], total: '$ 1' })]) {
    assert.equal(P.leerResumen(malo, 0), null, String(malo));
  }
});
