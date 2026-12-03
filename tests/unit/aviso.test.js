// Issue #14: mail de aviso a las dueñas (lógica pura de apps-script/aviso.js).
// La integración con el webhook está en pago.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');

const gs = cargarAppsScript();

// Datos de prueba: no son clientas reales.
const PEDIDO = {
  id: 'ABC234', fecha: '', estado: 'pagado', nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789',
  dni: '30123456', metodo_envio: 'correo_domicilio', direccion: 'Calle 742, 3 B, Rosario', cp: '2000', zona: '',
  precio_envio: 9000, subtotal: 50000, total: 59000, mp_preference_id: 'pref-1', mp_payment_id: '123',
};
const ITEMS = [
  { pedido_id: 'ABC234', variante_id: 'P1-S', nombre_snapshot: 'Remera de lino', color: 'Crudo', talle: 'S', precio_unitario_snapshot: 25000, cantidad: 2 },
];

test('formatea pesos con punto de miles', () => {
  assert.equal(gs.pesosAviso(91000), '$ 91.000');
  assert.equal(gs.pesosAviso(1234567), '$ 1.234.567');
  assert.equal(gs.pesosAviso(0), '$ 0');
  assert.equal(gs.pesosAviso(999), '$ 999');
  assert.equal(gs.pesosAviso('x'), '$ ?');
});

test('toma mail_avisos de config y rechaza lo que no parece un mail', () => {
  const config = (valor) => [['clave', 'valor'], ['whatsapp', '11'], ['mail_avisos', valor]];
  assert.equal(gs.destinatarioAvisos(config(' sisa.tiendaweb@gmail.com ')), 'sisa.tiendaweb@gmail.com');
  for (const malo of ['', 'sisa', 'a@b', 'a@b.com, otro@c.com', 'a@b.com; c@d.com', 'A <a@b.com>']) {
    assert.equal(gs.destinatarioAvisos(config(malo)), null, malo);
  }
  assert.equal(gs.destinatarioAvisos([['clave', 'valor']]), null);
});

test('correo a domicilio: precio de envío, dirección y CP; producción sin [PRUEBA]', () => {
  const m = gs.mailPedidoPagado(PEDIDO, ITEMS, [], 'produccion');
  assert.equal(m.asunto, 'Pedido ABC234 pagado');
  assert.ok(!m.cuerpo.includes('ambiente de pruebas'));
  assert.ok(m.cuerpo.includes('Envío: Correo Argentino a domicilio: $ 9.000'));
  assert.ok(m.cuerpo.includes('Total cobrado: $ 59.000'));
  assert.ok(m.cuerpo.includes('Dirección: Calle 742, 3 B, Rosario\nCP: 2000'));
  assert.ok(m.cuerpo.includes('Escribirle para coordinar la entrega por Correo Argentino.'));
});

test('retiro: sin cargo, sin dirección ni CP', () => {
  const m = gs.mailPedidoPagado({ ...PEDIDO, metodo_envio: 'retiro', direccion: '', precio_envio: 0, total: 50000 }, ITEMS, [], 'pruebas');
  assert.ok(m.cuerpo.startsWith('Este pedido es del ambiente de pruebas'));
  assert.ok(m.cuerpo.includes('Envío: Retiro en Villa del Parque: sin cargo'));
  assert.ok(!m.cuerpo.includes('Dirección:'));
  assert.ok(!m.cuerpo.includes('CP:'));
});

test('el asunto no lleva datos de la clienta y el cuerpo los deja en una sola línea', () => {
  const pedido = { ...PEDIDO, nombre: 'Ana\nBcc: x@y.com', metodo_envio: 'moto', zona: 'GBA', precio_envio: 0, total: 50000 };
  const m = gs.mailPedidoPagado(pedido, ITEMS, ['P1-S'], 'pruebas');
  for (const v of ['Ana', 'ana@ejemplo.com', '30123456', '2345']) assert.ok(!m.asunto.includes(v), v);
  assert.ok(m.cuerpo.includes('Nombre: Ana Bcc: x@y.com\n'));
  // Con faltantes, el asunto prioriza la devolución sobre la moto.
  assert.equal(m.asunto, '[PRUEBA] DEVOLVER DINERO · Pedido ABC234 pagado sin stock suficiente');
  assert.ok(m.cuerpo.includes('Moto (GBA): a convenir por WhatsApp'));
});

test('una prenda vieja sin color se lista sin el separador de color', () => {
  const m = gs.mailPedidoPagado(PEDIDO, [{ ...ITEMS[0], color: '' }], [], 'produccion');
  assert.ok(m.cuerpo.includes('- 2 × Remera de lino · talle S · $ 25.000 c/u = $ 50.000'));
});
