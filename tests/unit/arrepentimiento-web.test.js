// Issue #17: lógica del formulario del Botón de arrepentimiento
// (web/js/arrepentimiento-logica.js), con las mismas reglas que el Apps Script.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../web/js/arrepentimiento-logica.js');
const { cargarAppsScript } = require('../helpers/apps-script');

const gs = cargarAppsScript();
// Datos de prueba: no son de una clienta real.
const BIEN = { pedido: ' abc234 ', nombre: ' Ana   Pérez ', email: 'Ana@Ejemplo.com ' };

test('normaliza el número de pedido igual que el Apps Script', () => {
  for (const c of ['ABC234', 'abc234', ' ABC234 ', 'ABC23', 'ABC2345', 'ABCI23', 'ABC0O1', '', null, '<b>12', 'ZZZZZZ']) {
    assert.equal(A.normalizarPedido(c), gs.normalizarIdPedido(c), String(c));
  }
});

test('valida los tres campos y señala el primero con error', () => {
  assert.deepEqual(A.validar(BIEN), { errores: {}, primero: null });
  const r = A.validar({ pedido: '', nombre: 'Ana', email: 'ana' });
  assert.equal(r.primero, 'pedido');
  assert.equal(r.errores.pedido, 'Escribí el número de pedido.');
  assert.equal(r.errores.nombre, 'Escribí también tu apellido.');
  assert.match(r.errores.email, /nombre@ejemplo\.com/);
  assert.equal(A.validar({ ...BIEN, pedido: 'ABC0O1' }).errores.pedido, 'El número de pedido tiene 6 letras y números, por ejemplo ABC234.');
  assert.equal(A.validar({ ...BIEN, email: '' }).primero, 'email');
});

test('lo que el formulario da por bueno, el Apps Script también, y al revés', () => {
  const casos = [
    BIEN,
    { ...BIEN, pedido: 'ABC23' },
    { ...BIEN, pedido: 'ABCL23' },
    { ...BIEN, nombre: 'Ana' },
    { ...BIEN, nombre: 'Ana ' + 'x'.repeat(98) },
    { ...BIEN, nombre: 'Ana ' + 'x'.repeat(97) },
    { ...BIEN, email: 'ana@ejemplo' },
    { ...BIEN, email: 'ana @ejemplo.com' },
    { ...BIEN, email: '' },
  ];
  for (const c of casos) {
    const web = A.validar(c).primero === null;
    let servidor = true;
    try { gs.validarSolicitudArrepentimiento(A.armarSolicitud(c)); } catch (e) { servidor = false; }
    // armarSolicitud deja pedido en null si no es válido: el servidor lo rechaza igual.
    assert.equal(web, servidor, JSON.stringify(c));
  }
});

test('arma la solicitud normalizada y solo con los tres campos', () => {
  assert.deepEqual(A.armarSolicitud({ ...BIEN, dni: '30123456' }), { pedido: 'ABC234', nombre: 'Ana Pérez', email: 'ana@ejemplo.com' });
});

test('solo acepta un código con la forma del servidor', () => {
  assert.equal(A.codigoValido(gs.generarCodigoArrepentimiento(Math.random)), true);
  for (const malo of ['ARR-ABC23', 'arr-ABC234', '<img>', '', null, 'ARR-ABC2340']) assert.equal(A.codigoValido(malo), false, String(malo));
});

test('explica en texto cada error y siempre ofrece otra salida', () => {
  assert.match(A.mensajeError('pedido_no_encontrado'), /No encontramos ese número de pedido/);
  assert.match(A.mensajeError('datos_invalidos'), /Revisá/);
  assert.match(A.mensajeError('demasiadas_solicitudes'), /WhatsApp/);
  for (const c of ['ocupado', 'planilla_invalida', 'error_interno', '']) assert.match(A.mensajeError(c), /WhatsApp/);
});
