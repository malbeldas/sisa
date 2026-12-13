/**
 * Ambiente del sitio (#18): pruebas o producción, según js/config.js.
 *
 * - Todo lo que no diga 'produccion' es de pruebas, así un config.js viejo o
 *   vacío nunca se presenta como la tienda real.
 * - El sitio publica un solo ambiente en la raíz (#85): pruebas (UAT
 *   preproductiva) hasta la salida y después producción, en el mismo origen.
 *   El carrito y el envío elegido se guardan con otra clave en pruebas, así
 *   lo cargado durante las pruebas no aparece en la tienda real.
 * - La UAT se ve como la versión final: no hay franja de aviso (#85).
 *
 * Va después de config.js y antes de carrito-logica.js y envio-logica.js.
 */
(function (raiz) {
  'use strict';

  function nombreAmbiente(config) {
    return config && config.ambiente === 'produccion' ? 'produccion' : 'pruebas';
  }

  /** Clave de almacenamiento del ambiente: 'sisa-carrito' o 'sisa-pruebas-carrito'. */
  function claveDe(base, ambiente) {
    return ambiente === 'produccion' ? base : base.replace(/^sisa-/, 'sisa-pruebas-');
  }

  var api = { nombreAmbiente: nombreAmbiente, claveDe: claveDe };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  var ambiente = nombreAmbiente(raiz.SISA_CONFIG);
  raiz.SisaAmbiente = {
    ambiente: ambiente,
    clave: function (base) { return claveDe(base, ambiente); }
  };
})(this);
