/**
 * Ambiente del sitio (#18): pruebas o producción, según js/config.js.
 *
 * - Todo lo que no diga 'produccion' es de pruebas, así un config.js viejo o
 *   vacío nunca se presenta como la tienda real.
 * - Pruebas y producción comparten el origen (producción en la raíz, pruebas
 *   en /pruebas/), así que el carrito y el envío elegido se guardan con otra
 *   clave en pruebas: lo cargado en un ambiente no aparece en el otro.
 * - En pruebas se muestra una franja arriba de todo que avisa que los pagos
 *   no son reales.
 *
 * Va después de config.js y antes de carrito-logica.js y envio-logica.js.
 */
(function (raiz) {
  'use strict';

  var AVISO = 'Ambiente de pruebas: los pagos no son reales y los pedidos no se envían.';

  function nombreAmbiente(config) {
    return config && config.ambiente === 'produccion' ? 'produccion' : 'pruebas';
  }

  /** Clave de almacenamiento del ambiente: 'sisa-carrito' o 'sisa-pruebas-carrito'. */
  function claveDe(base, ambiente) {
    return ambiente === 'produccion' ? base : base.replace(/^sisa-/, 'sisa-pruebas-');
  }

  var api = { AVISO: AVISO, nombreAmbiente: nombreAmbiente, claveDe: claveDe };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  var ambiente = nombreAmbiente(raiz.SISA_CONFIG);
  raiz.SisaAmbiente = {
    ambiente: ambiente,
    clave: function (base) { return claveDe(base, ambiente); }
  };

  if (ambiente === 'pruebas' && raiz.document && raiz.document.body) {
    var franja = raiz.document.createElement('p');
    franja.className = 'aviso-ambiente';
    franja.textContent = AVISO;
    raiz.document.body.insertBefore(franja, raiz.document.body.firstChild);
  }
})(this);
