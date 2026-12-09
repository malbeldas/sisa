/**
 * Esperas al Apps Script (issue #48): llamada con tiempo máximo y botón
 * "cargando".
 *
 * `pedir(url, opciones, ajustes)` hace el fetch y lee el JSON con un corte a
 * los `ajustes.corte` ms (30 s): aborta con AbortController y rechaza con un
 * error que tiene `corte = true`. A los `ajustes.aviso` ms (8 s) llama a
 * `ajustes.alDemorar()` para mostrar que sigue en curso. Devuelve
 * { promesa, cancelar }.
 *
 * `cargando(boton, texto)` y `listo(boton, texto)` ponen y sacan el estado
 * `boton--cargando` de visual-system.md: aria-busy y aria-disabled (no
 * disabled, para que el foco no se pierda), el color del botón, un spinner de
 * 16 px a la izquierda y un ancho que no se achica mientras carga.
 *
 * No escribe en la consola ni en la URL (SPEC §7.4). Sin dependencias: va
 * antes de envio.js, checkout.js y arrepentimiento.js.
 */
(function (raiz) {
  'use strict';

  var AVISO_MS = 8000;
  var CORTE_MS = 30000;

  function errorCorte() {
    var e = new Error('corte');
    e.corte = true;
    return e;
  }

  function pedir(url, opciones, ajustes) {
    ajustes = ajustes || {};
    var control = typeof raiz.AbortController === 'function' ? new raiz.AbortController() : null;
    var tAviso = null;
    var tCorte = null;
    function limpiar() {
      raiz.clearTimeout(tAviso);
      raiz.clearTimeout(tCorte);
    }
    var o = {};
    Object.keys(opciones || {}).forEach(function (k) { o[k] = opciones[k]; });
    if (control) o.signal = control.signal;

    tAviso = raiz.setTimeout(function () {
      if (typeof ajustes.alDemorar === 'function') ajustes.alDemorar();
    }, ajustes.aviso || AVISO_MS);
    // El corte no depende de AbortController: aunque el navegador no lo tenga,
    // la promesa termina a los 30 s y la respuesta tardía se ignora.
    var corte = new Promise(function (_, rechazar) {
      tCorte = raiz.setTimeout(function () {
        if (control) control.abort();
        rechazar(errorCorte());
      }, ajustes.corte || CORTE_MS);
    });
    var llamada = Promise.resolve()
      .then(function () { return raiz.fetch(url, o); })
      .then(function (resp) { return resp.json(); });
    var promesa = Promise.race([llamada, corte]);
    promesa.then(limpiar, limpiar);
    return {
      promesa: promesa,
      cancelar: function () {
        limpiar();
        if (control) control.abort();
      }
    };
  }

  function cargando(boton, texto) {
    var doc = boton.ownerDocument;
    if (!boton.classList.contains('boton--cargando')) {
      boton.style.minWidth = boton.getBoundingClientRect().width + 'px';
    }
    var spinner = doc.createElement('span');
    spinner.className = 'boton__spinner';
    spinner.setAttribute('aria-hidden', 'true');
    var etiqueta = doc.createElement('span');
    etiqueta.textContent = texto;
    boton.replaceChildren(spinner, etiqueta);
    boton.classList.add('boton--cargando');
    boton.setAttribute('aria-busy', 'true');
    boton.setAttribute('aria-disabled', 'true');
  }

  function listo(boton, texto) {
    boton.classList.remove('boton--cargando');
    boton.removeAttribute('aria-busy');
    boton.removeAttribute('aria-disabled');
    boton.style.minWidth = '';
    if (texto !== undefined) boton.textContent = texto;
  }

  var api = { AVISO_MS: AVISO_MS, CORTE_MS: CORTE_MS, pedir: pedir, cargando: cargando, listo: listo };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaEspera = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
