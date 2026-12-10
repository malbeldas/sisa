// Issue #11: lógica del checkout en el sitio (web/js/checkout-logica.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../../web/js/checkout-logica.js');
const { formatearPrecio } = require('../../web/js/catalogo-logica.js');

// Datos de prueba, no son de una clienta real.
const DATOS = { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345-6789', dni: '30.123.456' };
const DIRECCION = { calle: 'Av. Siempreviva', numero: '742', piso: '', localidad: 'Villa del Parque' };
const RETIRO = { id: 'retiro', precio: 0, domicilio: false };
const MOTO = { id: 'moto', precio: 0, a_convenir: true, domicilio: true, zona: 'CABA' };
const SUCURSAL = { id: 'correo_sucursal', precio: 7000, domicilio: false };

test('escenario 1: con datos válidos y un envío elegido no falta nada', () => {
  const r = K.validar(DATOS, RETIRO);
  assert.deepEqual(r.errores, {});
  assert.deepEqual(r.faltan, []);
  assert.equal(K.textoBoton(r.faltan, 66000, formatearPrecio), 'Pagar $ 66.000');
});

test('escenario 2: moto o correo a domicilio piden la dirección; retiro y sucursal no', () => {
  assert.deepEqual(K.validar(DATOS, MOTO).faltan, ['dirección']);
  assert.deepEqual(K.validar(DATOS, { id: 'correo_domicilio', precio: 9000, domicilio: true }).faltan, ['dirección']);
  assert.deepEqual(K.validar({ ...DATOS, ...DIRECCION }, MOTO).faltan, []);
  assert.deepEqual(K.validar(DATOS, RETIRO).faltan, []);
  assert.deepEqual(K.validar(DATOS, SUCURSAL).faltan, []);
  assert.deepEqual(K.camposPedidos(false), ['nombre', 'email', 'telefono', 'dni']);
  assert.ok(K.camposPedidos(true).includes('calle'));
});

test('escenario 2: piso y depto es opcional', () => {
  assert.equal(K.validarCampo('piso', ''), '');
  assert.equal(K.validar({ ...DATOS, ...DIRECCION, piso: '' }, MOTO).errores.piso, undefined);
});

test('escenario 3: cada campo vacío o mal escrito tiene su error en texto', () => {
  assert.equal(K.validarCampo('nombre', '   '), 'Escribí tu nombre y apellido.');
  assert.equal(K.validarCampo('nombre', 'Ana'), 'Escribí también tu apellido.');
  assert.equal(K.validarCampo('email', ''), 'Escribí tu email.');
  for (const malo of ['ana', 'ana@', 'ana@ejemplo', 'ana @ejemplo.com', '@ejemplo.com']) {
    assert.match(K.validarCampo('email', malo), /Revisá el email/, malo);
  }
  assert.equal(K.validarCampo('telefono', ''), 'Escribí tu teléfono.');
  assert.match(K.validarCampo('telefono', '1234'), /código de área/);
  assert.match(K.validarCampo('telefono', 'once'), /código de área/);
  assert.equal(K.validarCampo('telefono', '+54 9 11 2345-6789'), '');
  assert.equal(K.validarCampo('dni', ''), 'Escribí tu DNI.');
  assert.match(K.validarCampo('dni', '123456'), /7 u 8 números/);
  assert.match(K.validarCampo('dni', '30a23456'), /7 u 8 números/);
  assert.equal(K.validarCampo('dni', '30.123.456'), '');
  assert.equal(K.validarCampo('dni', '7123456'), '');
  assert.equal(K.validarCampo('calle', ''), 'Escribí la calle.');
  assert.equal(K.validarCampo('numero', ''), 'Escribí la altura de la calle.');
  assert.equal(K.validarCampo('localidad', ''), 'Escribí la localidad.');
  assert.match(K.validarCampo('nombre', 'Ana ' + 'x'.repeat(100)), /hasta 100 caracteres/);
});

test('escenario 3: el botón dice qué falta', () => {
  const f = (datos, opcion) => K.textoBoton(K.validar(datos, opcion).faltan, 0, formatearPrecio);
  assert.equal(f({}, null), 'Completá tus datos y envío');
  assert.equal(f({}, RETIRO), 'Completá tus datos');
  assert.equal(f({}, MOTO), 'Completá tus datos y dirección');
  assert.equal(f({ ...DATOS, email: 'ana@' }, RETIRO), 'Completá email');
  assert.equal(f({ ...DATOS, email: '', dni: '1' }, MOTO), 'Completá email, DNI y dirección');
  assert.equal(f({ ...DATOS, nombre: 'Ana' }, null), 'Completá nombre y envío');
  assert.equal(f(DATOS, null), 'Completá envío');
});

test('el pedido lleva solo lo elegido y los datos, sin precios ni totales (SPEC §7.1)', () => {
  const items = [
    { producto_id: 'P1', variante_id: 'P1-S', cantidad: 2 },
    { producto_id: 'P2', variante_id: 'P2-L', cantidad: 1 },
  ];
  const pedido = K.armarPedido(items, { cp: '1416', opcion: RETIRO }, { ...DATOS, email: ' Ana@Ejemplo.com ', ...DIRECCION });
  assert.deepEqual(pedido, {
    items: [{ variante_id: 'P1-S', cantidad: 2 }, { variante_id: 'P2-L', cantidad: 1 }],
    envio: { cp: '1416', opcion: 'retiro' },
    clienta: { nombre: 'Ana Pérez', email: 'ana@ejemplo.com', telefono: '11 2345-6789', dni: '30123456' },
    direccion: null,
  });
  assert.doesNotMatch(JSON.stringify(pedido), /precio|total|subtotal/);
});

test('con envío a domicilio el pedido lleva la dirección', () => {
  const pedido = K.armarPedido([], { cp: '1416', opcion: MOTO }, { ...DATOS, ...DIRECCION, piso: ' 3  B ' });
  assert.deepEqual(pedido.direccion, { calle: 'Av. Siempreviva', numero: '742', piso: '3 B', localidad: 'Villa del Parque' });
  assert.equal(pedido.envio.opcion, 'moto');
});

test('solo se abre un link de pago de Mercado Pago por https', () => {
  assert.ok(K.urlPagoValida('https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=1'));
  assert.ok(K.urlPagoValida('https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=1'));
  for (const malo of ['http://www.mercadopago.com.ar/x', 'https://mercadopago.com.ar.malo.test/x', 'https://evilmercadopago.com.ar/x', 'javascript:alert(1)', '', null, undefined]) {
    assert.equal(K.urlPagoValida(malo), false, String(malo));
  }
});

/* --- Issue #57: sugerir la corrección de un email mal tipeado --- */

test('#57 sugiere el proveedor común cuando la terminación está mal escrita', () => {
  const casos = {
    'ana@gmail.cm': 'ana@gmail.com',
    'ana@gmail.con': 'ana@gmail.com',
    'ana@gmail.co': 'ana@gmail.com',
    'ana@gmail.com.ar': 'ana@gmail.com',
    'ana@hotmail.com.ra': 'ana@hotmail.com.ar',
    'ana@hotmail.ar': 'ana@hotmail.com.ar',
    'ana@icloud.co': 'ana@icloud.com',
    'ana@live.cm': 'ana@live.com',
    ' Ana.P@Gmail.Cm ': 'Ana.P@gmail.com',
  };
  for (const [email, sugerido] of Object.entries(casos)) assert.equal(K.sugerirEmail(email), sugerido, email);
});

test('#57 sugiere el proveedor cuando el nombre tiene una letra cambiada, de más, de menos o invertida', () => {
  const casos = {
    'ana@gmial.com': 'ana@gmail.com',
    'ana@gmal.com': 'ana@gmail.com',
    'ana@lgmail.com': 'ana@gmail.com',
    'ana@hotmal.com': 'ana@hotmail.com',
    'ana@hotmial.com': 'ana@hotmail.com',
    'ana@outlok.com': 'ana@outlook.com',
    'ana@yaho.com.ar': 'ana@yahoo.com.ar',
  };
  for (const [email, sugerido] of Object.entries(casos)) assert.equal(K.sugerirEmail(email), sugerido, email);
});

test('#57 no sugiere nada con un email correcto, otro dominio o un email incompleto', () => {
  for (const email of ['ana@gmail.com', 'ana@hotmail.com.ar', 'ana@yahoo.es', 'ana@outlook.com', 'ana@estudio.com.ar',
    'ana@mail.com', 'ana@email.com', 'ana@ymail.com', 'ana@life.com', 'ana@fibertel.com.ar', 'ana@gmail', 'ana@', '', null,
    // Emails reales de otros países o de otros proveedores (hallazgo del revisor).
    'ana@hotmail.com.uy', 'ana@yahoo.com.mx', 'ana@yahoo.com.br', 'ana@yahoo.com.co', 'ana@yahoo.com.pe', 'ana@hotmail.fr',
    'ana@hotmail.it', 'ana@hotmail.de', 'ana@yahoo.fr', 'ana@hotmail.co.uk', 'ana@hotmail.cl', 'ana@outlook.com.br',
    'ana@live.fr', 'ana@live.ca', 'ana@mail.ru', 'ana@cloud.com', 'ana@gmail.es', 'ana@gmail.net']) {
    assert.equal(K.sugerirEmail(email), null, String(email));
  }
});
