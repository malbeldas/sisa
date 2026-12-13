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

  var CLAVE = raiz.SisaAmbiente ? raiz.SisaAmbiente.clave('sisa-envio') : 'sisa-envio';

  var NOMBRES = {
    retiro: 'Retiro en Villa del Parque',
    moto: 'Moto a domicilio',
    correo_domicilio: 'Correo Argentino a domicilio',
    correo_sucursal: 'Correo Argentino a sucursal'
  };

  var ZONAS = { CABA: 'CABA', GBA: 'Gran Buenos Aires' };

  var ERROR_CP = 'Escribí un código postal de 4 números, por ejemplo 1416.';

  /**
   * Qué marcar cuando se quiere pagar sin opción de envío elegida (#99).
   * `estado` = { hayOpciones, cpEscrito, calculando, conError }.
   * Devuelve { donde: 'opciones' | 'cp', texto } o texto '' si no hay que
   * cambiar el mensaje (calculando, o el campo ya muestra su error).
   */
  function faltaEnvio(estado) {
    var e = estado || {};
    if (e.hayOpciones) return { donde: 'opciones', texto: 'Elegí cómo querés recibir tu pedido.' };
    if (e.calculando || e.conError) return { donde: 'cp', texto: '' };
    var escrito = String(e.cpEscrito == null ? '' : e.cpEscrito).trim();
    return {
      donde: 'cp',
      texto: escrito ? 'Tocá Calcular para ver las opciones de envío.' : 'Escribí tu código postal y tocá Calcular.'
    };
  }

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

  var NOTA_MOTO = 'El envío en moto se paga aparte: el costo lo arreglamos por WhatsApp.';

  /** La moto es "a convenir" (#30): sin precio en la tienda, se paga aparte. */
  function aConvenir(opcion) {
    return Boolean(opcion) && opcion.id === 'moto';
  }

  /**
   * Filtra la respuesta del servidor: solo opciones conocidas, con precio
   * entero. Precio 0 solo para el retiro (sin cargo) y la moto, que tiene que
   * venir con `a_convenir: true`; la moto nunca suma un precio. Fuera de la
   * moto no hay "a confirmar" (SPEC §4, acción `envio`).
   */
  function opcionesValidas(opciones) {
    if (!Array.isArray(opciones)) return [];
    return opciones.filter(function (o) {
      if (!o || !Object.prototype.hasOwnProperty.call(NOMBRES, o.id)) return false;
      if (o.id === 'moto') return o.precio === 0 && o.a_convenir === true;
      if (!Number.isInteger(o.precio) || o.precio < 0) return false;
      return o.precio > 0 || o.id === 'retiro';
    });
  }

  /** Precio de una opción para mostrar: "Sin cargo", "A convenir" o "$ 12.000". */
  function textoPrecio(opcion, formatearPrecio) {
    if (aConvenir(opcion)) return 'A convenir';
    return opcion.precio === 0 ? 'Sin cargo' : formatearPrecio(opcion.precio);
  }

  /** Textos de una opción: nombre, precio y detalle. */
  function textos(opcion, formatearPrecio) {
    var detalle = '';
    if (opcion.id === 'retiro') detalle = 'Listo en 24/48 h hábiles, de lunes a viernes. Te avisamos por WhatsApp.';
    if (opcion.id === 'moto') {
      detalle = (ZONAS[opcion.zona] ? ZONAS[opcion.zona] + '. ' : '') +
        'Llega en 24/48 h. A convenir por WhatsApp: el día, el horario y el costo los arreglamos con vos y el envío se paga aparte.';
    }
    return {
      nombre: NOMBRES[opcion.id],
      precio: textoPrecio(opcion, formatearPrecio),
      detalle: detalle
    };
  }

  /** Aclaración debajo del total: solo con la moto, que no está en el total. */
  function notaTotal(opcion) {
    return aConvenir(opcion) ? NOTA_MOTO : '';
  }

  function buscar(opciones, id) {
    for (var i = 0; i < opciones.length; i++) {
      if (opciones[i].id === id) return opciones[i];
    }
    return null;
  }

  /**
   * Total informativo: subtotal más el envío elegido (null si no eligió).
   * La moto no suma: se paga aparte.
   */
  function total(subtotal, opcion) {
    if (!opcion) return null;
    return aConvenir(opcion) ? subtotal : subtotal + opcion.precio;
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
    faltaEnvio: faltaEnvio,
    normalizarCp: normalizarCp,
    opcionesValidas: opcionesValidas,
    aConvenir: aConvenir,
    textoPrecio: textoPrecio,
    textos: textos,
    notaTotal: notaTotal,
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
