/**
 * Lógica pura del envío en el sitio (issue #10). Sin DOM ni almacenamiento,
 * para poder testearla con node:test.
 *
 * Los precios salen siempre de la acción `envio` del Apps Script (SPEC §4).
 * El navegador guarda solo qué eligió la clienta: { cp, opcion }. El servidor
 * vuelve a calcular el envío al crear el pedido (SPEC §7.1).
 */
(function (raiz) {
  'use strict';

  var CLAVE = 'sisa-envio';

  var NOMBRES = {
    retiro: 'Retiro en Villa del Parque',
    moto: 'Moto a domicilio',
    correo_domicilio: 'Correo Argentino a domicilio',
    correo_sucursal: 'Correo Argentino a sucursal'
  };

  var ZONAS = { CABA: 'CABA', GBA: 'Gran Buenos Aires' };

  var ERROR_CP = 'Escribí un código postal de 4 números, por ejemplo 1416.';

  /**
   * Igual que `normalizarCp` del Apps Script: 4 cifras (1416) o CPA (C1416ABC).
   * Devuelve las 4 cifras o null.
   */
  function normalizarCp(valor) {
    var t = String(valor == null ? '' : valor).trim().toUpperCase();
    var m = /^(\d{4})$/.exec(t) || /^[A-Z](\d{4})[A-Z]{3}$/.exec(t);
    if (!m) return null;
    var n = parseInt(m[1], 10);
    return n >= 1000 && n <= 9999 ? m[1] : null;
  }

  /**
   * Filtra la respuesta del servidor: solo opciones conocidas, con precio
   * entero (0 solo para el retiro). Una opción sin precio no se muestra nunca
   * (no hay "a confirmar").
   */
  function opcionesValidas(opciones) {
    if (!Array.isArray(opciones)) return [];
    return opciones.filter(function (o) {
      if (!o || !Object.prototype.hasOwnProperty.call(NOMBRES, o.id)) return false;
      if (!Number.isInteger(o.precio) || o.precio < 0) return false;
      return o.precio > 0 || o.id === 'retiro';
    });
  }

  /** Textos de una opción: nombre, precio ("Sin cargo" o "$ 12.000") y detalle. */
  function textos(opcion, formatearPrecio) {
    var detalle = '';
    if (opcion.id === 'retiro') detalle = 'Listo en 24/48 h hábiles, de lunes a viernes. Te avisamos por WhatsApp.';
    if (opcion.id === 'moto') detalle = ZONAS[opcion.zona] || '';
    return {
      nombre: NOMBRES[opcion.id],
      precio: opcion.precio === 0 ? 'Sin cargo' : formatearPrecio(opcion.precio),
      detalle: detalle
    };
  }

  function buscar(opciones, id) {
    for (var i = 0; i < opciones.length; i++) {
      if (opciones[i].id === id) return opciones[i];
    }
    return null;
  }

  /** Total informativo: subtotal más el envío elegido (null si no eligió). */
  function total(subtotal, opcion) {
    return opcion ? subtotal + opcion.precio : null;
  }

  /** Lee la elección guardada; si está rota, devuelve null. */
  function leer(texto) {
    var datos;
    try {
      datos = JSON.parse(texto);
    } catch (e) {
      return null;
    }
    if (!datos || typeof datos !== 'object') return null;
    var cp = normalizarCp(datos.cp);
    if (!cp) return null;
    var opcion = Object.prototype.hasOwnProperty.call(NOMBRES, datos.opcion) ? datos.opcion : null;
    return { cp: cp, opcion: opcion };
  }

  function serializar(eleccion) {
    return JSON.stringify({ cp: eleccion.cp, opcion: eleccion.opcion || null });
  }

  var api = {
    CLAVE: CLAVE,
    ERROR_CP: ERROR_CP,
    normalizarCp: normalizarCp,
    opcionesValidas: opcionesValidas,
    textos: textos,
    buscar: buscar,
    total: total,
    leer: leer,
    serializar: serializar
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaEnvio = api;
  }
})(this);
