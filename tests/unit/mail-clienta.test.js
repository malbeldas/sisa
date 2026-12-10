// Issue #59: mail de confirmación a la clienta (lógica pura de apps-script/mail-clienta.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarAppsScript } = require('../helpers/apps-script');

const gs = cargarAppsScript();

// Datos de prueba: no son clientas reales.
const PEDIDO = {
  id: 'ABC234', estado: 'pagado', nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345 6789', dni: '30123456',
  metodo_envio: 'correo_domicilio', direccion: 'Calle 742, 3 B, Rosario', cp: '2000', zona: '', precio_envio: 9000,
  subtotal: 50000, total: 59000, mp_payment_id: '123',
};
const ITEMS = [{ pedido_id: 'ABC234', variante_id: 'P1-S', nombre_snapshot: 'Remera de lino', color: 'Crudo', talle: 'S', precio_unitario_snapshot: 25000, cantidad: 2 }];
const CONTACTO = { sitioUrl: 'https://sisa.com.ar/', whatsapp: '11 6424 4895', instagram: '@sisa.tienda' };

test('#59 asunto sin datos de la clienta, con [PRUEBA] fuera de producción', () => {
  assert.equal(gs.mailClientaPedido(PEDIDO, ITEMS, [], 'produccion', CONTACTO).asunto, 'Tu compra en SISA · pedido ABC234');
  assert.equal(gs.mailClientaPedido(PEDIDO, ITEMS, [], 'pruebas', CONTACTO).asunto, '[PRUEBA] Tu compra en SISA · pedido ABC234');
});

test('#59 lleva pedido, prendas, envío, total, qué sigue y el botón de arrepentimiento', () => {
  const m = gs.mailClientaPedido(PEDIDO, ITEMS, [], 'produccion', CONTACTO);
  for (const t of ['¡Gracias por tu compra!', 'Tu número de pedido es ABC234', '- 2 × Remera de lino · Crudo · talle S · $ 50.000',
    'Envío (Correo Argentino a domicilio): $ 9.000', 'Total pagado: $ 59.000', 'Lo preparamos y te escribimos para coordinar la entrega.',
    'Mercado Pago te manda el comprobante', '10 días corridos', 'Pedilo acá: https://sisa.com.ar/arrepentimiento.html?pedido=ABC234']) {
    assert.ok(m.cuerpo.includes(t), t);
  }
  assert.ok(m.html.includes('>Botón de arrepentimiento</a>'));
  assert.ok(m.html.includes('href="https://sisa.com.ar/arrepentimiento.html?pedido=ABC234"'));
  assert.ok(!m.html.includes('ambiente de pruebas'));
});

test('#59 ningún link lleva datos de la clienta y todo se escapa', () => {
  const malo = '<img src=x onerror=alert(1)>';
  const m = gs.mailClientaPedido({ ...PEDIDO, nombre: malo }, [{ ...ITEMS[0], nombre_snapshot: malo, color: '"Rojo"' }], [], 'pruebas', CONTACTO);
  assert.ok(!m.html.includes('<img'));
  assert.ok(!m.html.includes('"Rojo"'));
  const links = (m.html.match(/href="[^"]*"/g) || []).join(' ');
  for (const v of ['ana@', 'Ana', '30123456', '2345', 'Rosario', '2000']) assert.ok(!links.includes(v), v);
  // El mail a la clienta no repite su DNI, teléfono ni dirección.
  for (const v of ['30123456', '11 2345 6789', 'Calle 742']) assert.ok(!m.html.includes(v) && !m.cuerpo.includes(v), v);
});

test('#59 retiro, moto y faltante de stock cambian qué sigue', () => {
  const retiro = gs.mailClientaPedido({ ...PEDIDO, metodo_envio: 'retiro', precio_envio: 0 }, ITEMS, [], 'produccion', CONTACTO);
  assert.ok(retiro.cuerpo.includes('retirar en Villa del Parque'));
  assert.ok(retiro.cuerpo.includes('Envío (Retiro en Villa del Parque): Sin cargo'));
  const moto = gs.mailClientaPedido({ ...PEDIDO, metodo_envio: 'moto', precio_envio: 0 }, ITEMS, [], 'produccion', CONTACTO);
  assert.ok(moto.cuerpo.includes('A convenir por WhatsApp (se paga aparte)'));
  assert.ok(moto.cuerpo.includes('Mercado Pago cobró solo las prendas'));
  const falta = gs.mailClientaPedido(PEDIDO, ITEMS, ['P1-S'], 'produccion', CONTACTO);
  assert.ok(falta.cuerpo.includes('se quedaron sin stock'));
  assert.ok(!falta.cuerpo.includes('Lo preparamos y te escribimos'));
});

test('#59 WhatsApp con el mismo formato que el sitio y sin datos de la clienta', () => {
  assert.equal(gs.whatsappClienta('11 6424 4895', 'Hola, mi pedido ABC234'), 'https://wa.me/5491164244895?text=Hola%2C%20mi%20pedido%20ABC234');
  assert.equal(gs.whatsappClienta('', 'x'), '');
});

test('#59 con un email del pedido que no es válido no manda nada y el log lleva solo el número de pedido', () => {
  const logs = [];
  const mails = [];
  const registrar = (...m) => logs.push(m.join(' '));
  const ctx = cargarAppsScript({ MailApp: { sendEmail: (m) => mails.push(m) }, console: { warn: registrar, error: registrar, log: registrar } });
  for (const email of ['', 'ana', 'ana@ejemplo.com, otro@x.com', 'Ana <ana@ejemplo.com>']) {
    const ok = ctx.mandarMailClienta({}, { pedido: { ...PEDIDO, email }, items: ITEMS }, [], { ambiente: 'pruebas', sitioUrl: 'https://sisa.test/' });
    assert.equal(ok, false, email);
  }
  assert.equal(mails.length, 0);
  assert.ok(logs.every((l) => l === 'Pedido ABC234 pagado sin mail a la clienta: el email del pedido no es válido.'));
  assert.ok(!logs.join('').includes('ana'));
});
