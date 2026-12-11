/**
 * Lógica pura de la página "Pedido confirmado / pago rechazado" (issue #12).
 * Sin DOM ni almacenamiento, para poder testearla con node:test.
 *
 * Mercado Pago vuelve a pedido.html?id=<pedido>&r=aprobado|rechazado|pendiente
 * (las back_urls que arma el Apps Script) y suma sus propios parámetros
 * (status, payment_id, ...). La URL solo dice qué mostrar: lo que vale es el
 * estado del pedido en la planilla, que la página consulta con la acción
 * `estado` (SPEC §4). Si el pedido ya está pagado o rechazado, manda eso.
 * La URL nunca lleva datos de la clienta (SPEC §7.4).
 */
(function (raiz) {
  'use strict';

  var ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var RESULTADOS = ['aprobado', 'rechazado', 'pendiente'];

  /** Estados de Mercado Pago (parámetro status o collection_status). */
  var ESTADOS_MP = {
    approved: 'aprobado',
    rejected: 'rechazado',
    cancelled: 'rechazado',
    pending: 'pendiente',
    in_process: 'pendiente',
    in_mediation: 'pendiente'
  };

  /** Igual que `normalizarIdPedido` del Apps Script: 6 caracteres o null. */
  function normalizarId(valor) {
    var id = String(valor == null ? '' : valor).trim().toUpperCase();
    return new RegExp('^[' + ALFABETO + ']{6}$').test(id) ? id : null;
  }

  /**
   * Lee la vuelta de Mercado Pago. `parametros` es un URLSearchParams (o algo
   * con get). Devuelve { id, resultado } con null si falta o no se entiende.
   */
  function leerVuelta(parametros) {
    var r = parametros.get('r');
    var resultado = RESULTADOS.indexOf(r) !== -1 ? r : null;
    if (!resultado) {
      var mp = parametros.get('collection_status') || parametros.get('status');
      resultado = Object.prototype.hasOwnProperty.call(ESTADOS_MP, mp) ? ESTADOS_MP[mp] : null;
    }
    return { id: normalizarId(parametros.get('id') || parametros.get('external_reference')), resultado: resultado };
  }

  /**
   * Qué se muestra: aprobado, rechazado, pendiente o desconocido.
   * `estado` es el de la planilla (o null si no se pudo consultar).
   */
  function vista(resultado, estado) {
    if (estado === 'pagado') return 'aprobado';
    if (estado === 'rechazado' || estado === 'cancelado') return 'rechazado';
    if (resultado) return resultado;
    return estado === 'pendiente_pago' ? 'pendiente' : 'desconocido';
  }

  function queSigue(metodo) {
    if (metodo === 'retiro') {
      return 'Lo preparamos para retirar en Villa del Parque: está listo en 24/48 h hábiles, de lunes a viernes, y te avisamos por WhatsApp.';
    }
    if (metodo === 'moto') {
      // Moto a convenir (#30): se paga aparte, fuera de Mercado Pago.
      return 'Te escribimos por WhatsApp para coordinar el día, el horario y el costo de la moto. El envío se paga aparte: Mercado Pago cobró solo las prendas.';
    }
    return 'Lo preparamos y te escribimos para coordinar la entrega.';
  }

  /**
   * Textos y acciones de cada vista. `vaciarCarrito` es true cuando el pedido
   * ya se pagó o el pago está en proceso: el carrito no se vuelve a comprar.
   */
  function textos(v, id, metodo) {
    var numero = id ? 'Tu número de pedido es ' + id + '.' : '';
    var verPrendas = { texto: 'Seguir viendo prendas', href: 'prendas.html', tipo: 'secundario' };
    if (v === 'aprobado') {
      return {
        titulo: 'Gracias por tu compra',
        parrafos: [numero, queSigue(metodo), 'Mercado Pago te manda el comprobante por email.'].filter(Boolean),
        acciones: [verPrendas],
        vaciarCarrito: true
      };
    }
    if (v === 'pendiente') {
      return {
        titulo: 'Tu pago está en proceso',
        parrafos: [numero, 'Mercado Pago todavía no lo acreditó. Cuando se acredite te avisa por email y preparamos tu pedido.'].filter(Boolean),
        acciones: [verPrendas],
        vaciarCarrito: true
      };
    }
    if (v === 'rechazado') {
      return {
        titulo: 'No se pudo hacer el pago',
        parrafos: ['Mercado Pago no aprobó el pago y no se te cobró nada. Podés volver a intentar con otro medio de pago.'],
        acciones: [
          { texto: 'Volver a intentar', href: 'checkout.html', tipo: 'primario' },
          { texto: 'Modificar el carrito', href: 'prendas.html#carrito', tipo: 'secundario' }
        ],
        vaciarCarrito: false
      };
    }
    return {
      titulo: 'No encontramos tu pedido',
      parrafos: ['Si pagaste, Mercado Pago te manda el comprobante por email.'],
      acciones: [verPrendas],
      vaciarCarrito: false
    };
  }

  /** URL limpia para el historial: solo id y r, sin los parámetros de Mercado Pago. */
  function urlLimpia(vuelta) {
    var partes = [];
    if (vuelta.id) partes.push('id=' + vuelta.id);
    if (vuelta.resultado) partes.push('r=' + vuelta.resultado);
    return 'pedido.html' + (partes.length ? '?' + partes.join('&') : '');
  }

  /**
   * Reconsulta (#51): si el webhook todavía no llegó, la vista queda en
   * "pendiente" y la página vuelve a consultar `estado` cada 5 s, hasta 3
   * veces. `hechas` es cuántas reconsultas ya se hicieron.
   */
  var RECONSULTAS = 3;
  var RECONSULTA_MS = 5000;
  function reconsultar(v, hechas) {
    return v === 'pendiente' && hechas < RECONSULTAS;
  }

  /**
   * Resumen de lo comprado para la vista aprobada (#78, D14). `estado` no
   * devuelve las prendas, así que el checkout guarda al tocar Pagar, en
   * `sessionStorage` (clave CLAVE_RESUMEN), lo que mostró: prendas, envío y
   * total, ya escritos como texto. Nunca datos de la clienta (SPEC §7.4). Es
   * solo para mostrar: lo cobrado lo decide el servidor (SPEC §7.1).
   * Vale 2 h: un resumen viejo de otra compra en la misma pestaña no se muestra.
   */
  var CLAVE_RESUMEN = raiz.SisaAmbiente ? raiz.SisaAmbiente.clave('sisa-compra') : 'sisa-compra';
  var VIGENCIA_RESUMEN_MS = 2 * 60 * 60 * 1000;
  var MAX_LINEAS = 50;

  /**
   * `lineas`: las del checkout ({ nombre, color, talle, precio, cantidad }).
   * `envio`: { nombre, precio } en texto ("Sin cargo", "A convenir", "$ 8.300"),
   * con `aConvenir` true en la moto. `total` en pesos. Devuelve el texto a guardar.
   */
  function armarResumen(lineas, envio, total, formatearPrecio, ahora) {
    return JSON.stringify({
      guardado: ahora,
      lineas: (lineas || []).slice(0, MAX_LINEAS).map(function (l) {
        var partes = [l.nombre];
        if (l.color) partes.push(l.color);
        if (l.talle) partes.push('Talle ' + l.talle);
        return { texto: partes.join(' · ') + ' × ' + l.cantidad, monto: formatearPrecio(l.precio * l.cantidad) };
      }),
      envio: envio ? { texto: envio.nombre, monto: envio.precio } : null,
      moto: Boolean(envio && envio.aConvenir),
      total: formatearPrecio(total)
    });
  }

  function textoCorto(v) {
    return typeof v === 'string' && v.length > 0 && v.length <= 200;
  }

  /** Lee lo guardado por armarResumen; null si falta, está roto o venció. */
  function leerResumen(texto, ahora) {
    var r;
    try { r = JSON.parse(texto || 'null'); } catch (e) { return null; }
    if (!r || typeof r !== 'object' || typeof r.guardado !== 'number') return null;
    if (!(ahora - r.guardado >= 0 && ahora - r.guardado <= VIGENCIA_RESUMEN_MS)) return null;
    if (!Array.isArray(r.lineas) || !r.lineas.length || r.lineas.length > MAX_LINEAS) return null;
    var lineasOk = r.lineas.every(function (l) { return l && textoCorto(l.texto) && textoCorto(l.monto); });
    if (!lineasOk || !textoCorto(r.total)) return null;
    var envio = r.envio && textoCorto(r.envio.texto) && textoCorto(r.envio.monto) ? { texto: r.envio.texto, monto: r.envio.monto } : null;
    return {
      lineas: r.lineas.map(function (l) { return { texto: l.texto, monto: l.monto }; }),
      envio: envio,
      moto: r.moto === true,
      total: r.total
    };
  }

  var api = {
    CLAVE_RESUMEN: CLAVE_RESUMEN,
    VIGENCIA_RESUMEN_MS: VIGENCIA_RESUMEN_MS,
    armarResumen: armarResumen,
    leerResumen: leerResumen,
    RECONSULTAS: RECONSULTAS,
    RECONSULTA_MS: RECONSULTA_MS,
    normalizarId: normalizarId,
    leerVuelta: leerVuelta,
    vista: vista,
    textos: textos,
    urlLimpia: urlLimpia,
    reconsultar: reconsultar
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaPedido = api;
  }
})(this);
