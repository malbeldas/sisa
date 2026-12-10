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

/* --- Issue #55: el mismo mail en HTML con el estilo de la web --- */

test('#55 escapa como HTML todo lo que viene de la clienta o la planilla', () => {
  assert.equal(gs.htmlAviso(`<b>"Ana" & 'Bea'</b>`), '&lt;b&gt;&quot;Ana&quot; &amp; &#39;Bea&#39;&lt;/b&gt;');
  assert.equal(gs.htmlAviso(null), '');
  const malo = '<img src=x onerror=alert(1)>';
  const pedido = { ...PEDIDO, nombre: malo, direccion: malo, email: `a"@b.com`, telefono: '<script>', dni: '1&2', mp_payment_id: '<i>' };
  const items = [{ ...ITEMS[0], nombre_snapshot: malo, color: '<u>', talle: '"S"', cantidad: '<2>' }];
  const { html } = gs.mailPedidoPagado(pedido, items, ['P1-S'], 'pruebas');
  for (const crudo of ['<img', '<script', '<u>', '<i>', '"S"', '<2>', 'a"@b']) assert.ok(!html.includes(crudo), crudo);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('1&amp;2'));
});

test('#55 el HTML lleva el mismo contenido que el texto plano, con el estilo de la web', () => {
  const m = gs.mailPedidoPagado(PEDIDO, ITEMS, [], 'produccion');
  for (const texto of ['Pedido ABC234', 'Remera de lino', 'Crudo · Talle S · 2 × $ 25.000', '$ 50.000', '$ 9.000',
    'Correo Argentino a domicilio', '$ 59.000', 'Calle 742, 3 B, Rosario', '2000', 'Ana Pérez', '11 2345 6789',
    'ana@ejemplo.com', '30123456', 'Pago de Mercado Pago: 123']) {
    assert.ok(m.html.includes(texto), texto);
  }
  // Tokens de visual-system.md, sin sombras ni radios grandes.
  for (const token of ['#F5F1EA', '#D7C9B8', '#4A342A', '#7D5A44', 'Italiana', 'Jost']) assert.ok(m.html.includes(token), token);
  assert.ok(!/box-shadow|border-radius/.test(m.html));
  assert.ok(m.html.includes('max-width:600px'));
  // Producción: sin franja de prueba ni avisos.
  assert.ok(!m.html.includes('ambiente de pruebas'));
  assert.ok(!m.html.includes('devolver dinero'));
  assert.ok(!m.html.includes('Sin stock suficiente'));
});

test('#55 los datos de la clienta no van en ningún link ni en el título', () => {
  const m = gs.mailPedidoPagado(PEDIDO, ITEMS, [], 'pruebas');
  const urls = m.html.match(/(?:href|src)="[^"]*"/g) || [];
  assert.deepEqual(urls, ['href="https://fonts.googleapis.com/css2?family=Italiana&family=Jost:wght@400;500;600&display=swap"']);
  const titulo = m.html.match(/<title>(.*)<\/title>/)[1];
  assert.equal(titulo, '[PRUEBA] Pedido ABC234 pagado');
});

test('#55 prueba, faltante de stock y moto se avisan con texto, no solo con color', () => {
  const pedido = { ...PEDIDO, metodo_envio: 'moto', zona: 'CABA', precio_envio: 0, total: 50000 };
  const { html } = gs.mailPedidoPagado(pedido, ITEMS, ['P1-S', 'X9'], 'pruebas');
  assert.ok(html.includes('<strong>PRUEBA</strong> · Este pedido es del ambiente de pruebas'));
  assert.ok(html.includes('Atención: hay que devolver dinero'));
  assert.ok(html.includes('Remera de lino · Crudo · Talle S (pidió 2)'));
  assert.ok(html.includes('Variante X9'));
  assert.ok(html.includes('Sin stock suficiente'));
  assert.ok(html.includes('Envío en moto a convenir'));
  assert.ok(html.includes('Envío · Moto (CABA)'));
  assert.ok(html.includes('A convenir por WhatsApp'));
  assert.ok(html.includes('Se cobra aparte, no está en el total.'));
});

test('#55 retiro: sin cargo y sin dirección ni CP en el HTML', () => {
  const { html } = gs.mailPedidoPagado({ ...PEDIDO, metodo_envio: 'retiro', direccion: '', precio_envio: 0, total: 50000 }, ITEMS, [], 'produccion');
  assert.ok(html.includes('Sin cargo'));
  assert.ok(html.includes('Retira en Villa del Parque'));
  assert.ok(!html.includes('>Dirección<'));
  assert.ok(!html.includes('>CP<'));
});
