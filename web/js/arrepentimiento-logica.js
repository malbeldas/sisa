/**
 * Lógica pura del formulario del Botón de arrepentimiento (issue #17).
 * Sin DOM ni almacenamiento, para poder testearla con node:test.
 *
 * La clienta escribe el número de pedido, su nombre y apellido y su email; no
 * necesita cuenta (Disposición 954/2025, SPEC §8). El nombre y el email usan
 * las reglas del checkout (checkout-logica.js) y el número de pedido la del
 * Apps Script (`normalizarIdPedido`): un test compara las dos versiones.
 * Los datos van solo en el cuerpo del POST, nunca en la URL ni en la consola
 * (SPEC §7.4), y no se guardan en el navegador.
 */
(function (raiz) {
  'use strict';

  var K = typeof module === 'object' && module.exports ? require('./checkout-logica.js') : raiz.SisaCheckout;

  var ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var CAMPOS = ['pedido', 'nombre', 'email'];

  /** Igual que `normalizarIdPedido` del Apps Script: 6 caracteres o null. */
  function normalizarPedido(valor) {
    var id = String(valor == null ? '' : valor).trim().toUpperCase();
    return new RegExp('^[' + ALFABETO + ']{6}$').test(id) ? id : null;
  }

  /** Error de un campo ('' si está bien). */
  function validarCampo(campo, valor) {
    if (campo === 'pedido') {
      var v = String(valor == null ? '' : valor).trim();
      if (!v) return 'Escribí el número de pedido.';
      if (!normalizarPedido(v)) return 'El número de pedido tiene 6 letras y números, por ejemplo ABC234.';
      return '';
    }
    return K.validarCampo(campo, valor);
  }

  /** Valida todo. Devuelve { errores: { campo: mensaje }, primero: campo | null }. */
  function validar(datos) {
    var errores = {};
    var primero = null;
    CAMPOS.forEach(function (campo) {
      var e = validarCampo(campo, datos && datos[campo]);
      if (!e) return;
      errores[campo] = e;
      if (!primero) primero = campo;
    });
    return { errores: errores, primero: primero };
  }

  /** Cuerpo del POST `arrepentimiento` (SPEC §4). */
  function armarSolicitud(datos) {
    var texto = function (v) { return String(v == null ? '' : v).trim().replace(/\s+/g, ' '); };
    return {
      pedido: normalizarPedido(datos.pedido),
      nombre: texto(datos.nombre),
      email: texto(datos.email).toLowerCase()
    };
  }

  /** true si el código que devolvió el servidor tiene la forma esperada. */
  function codigoValido(codigo) {
    return typeof codigo === 'string' && new RegExp('^ARR-[' + ALFABETO + ']{6}$').test(codigo);
  }

  /** Mensaje en texto para un error de la acción `arrepentimiento`. */
  function mensajeError(codigo) {
    if (codigo === 'pedido_no_encontrado') {
      return 'No encontramos ese número de pedido. Revisalo: son 6 letras y números, por ejemplo ABC234, y está en la página de confirmación de tu compra. Si no lo encontrás, pedilo por WhatsApp.';
    }
    if (codigo === 'demasiadas_solicitudes') {
      return 'Ya recibimos varias solicitudes para ese pedido. Pedila por WhatsApp y la vemos con vos.';
    }
    if (codigo === 'datos_invalidos') return 'Revisá el número de pedido, tu nombre y tu email y probá de nuevo.';
    if (codigo === 'demora') {
      return 'Tu solicitud tardó demasiado y cortamos la espera. Tocá «Pedir el arrepentimiento» para probar de nuevo: si ya nos había llegado, te mostramos el mismo código.';
    }
    return 'No pudimos registrar tu solicitud. Probá de nuevo en un rato o pedila por WhatsApp.';
  }

  var api = {
    CAMPOS: CAMPOS,
    normalizarPedido: normalizarPedido,
    validarCampo: validarCampo,
    validar: validar,
    armarSolicitud: armarSolicitud,
    codigoValido: codigoValido,
    mensajeError: mensajeError
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaArrepentimiento = api;
  }
})(this);
