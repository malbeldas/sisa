/**
 * Catálogo guardado en la visita (#50): las páginas dibujan al instante con
 * el último catálogo y lo refrescan por detrás.
 *
 * - Se guarda en `sessionStorage` (clave `sisa-catalogo`, o
 *   `sisa-pruebas-catalogo` en pruebas, #18) con la hora: `{ t, prendas }`.
 *   Vence a los 10 minutos; uno vencido, roto o del futuro no se usa.
 * - Es solo para mostrar: el servidor recalcula precio, envío y stock al
 *   crear el pedido (SPEC §7.1). Por eso siempre se vuelve a pedir el
 *   catálogo por detrás; si trae otra cosa, `alDatos` se llama otra vez con lo
 *   nuevo y la página se vuelve a dibujar.
 * - En la misma página, una llamada en curso o terminada hace menos de 1
 *   minuto se reusa (el carrito que se abre y se cierra no vuelve a pedir);
 *   la terminada se entrega con `guardado: false`, porque es del servidor.
 * - `guardado: true` avisa que lo dibujado puede estar viejo: quien lo usa no
 *   debe guardar ajustes del carrito con eso (#50).
 * - Si el refresco falla y ya se mostró lo guardado, se sigue con eso; si no
 *   había nada guardado, `alError`.
 *
 * `obtener({ alDatos(prendas, { guardado }), alConfirmado(prendas), alError(e), alDemorar() })`.
 * `alConfirmado` (opcional): el servidor trajo lo mismo que se dibujó como
 * guardado; no hace falta redibujar, pero ya se pueden guardar ajustes.
 * `guardado()`: lo guardado o ya traído en la página, o null; no pide nada (#90).
 * Va después de ambiente.js y espera.js. No escribe en la consola.
 */
(function (raiz) {
  'use strict';

  var VENCE_MS = 10 * 60 * 1000;
  var FRESCO_MS = 60 * 1000;
  var CLAVE_BASE = 'sisa-catalogo';

  /** Lo guardado si sirve a la hora `ahora`, o null. */
  function leer(texto, ahora) {
    var e;
    try {
      e = JSON.parse(texto);
    } catch (err) {
      return null;
    }
    if (!e || typeof e.t !== 'number' || !Array.isArray(e.prendas)) return null;
    if (e.t > ahora || ahora - e.t >= VENCE_MS) return null;
    return e;
  }

  function serializar(prendas, ahora) {
    return JSON.stringify({ t: ahora, prendas: prendas });
  }

  function iguales(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  /**
   * entorno: { storage, clave, url, pedir(url, opciones, ajustes), ahora() }.
   * Separado del navegador para poder probarlo con dobles.
   */
  function crear(entorno) {
    var llamada = null;

    function leerGuardado() {
      try {
        return leer(entorno.storage.getItem(entorno.clave), entorno.ahora());
      } catch (e) {
        return null;
      }
    }

    function guardar(prendas) {
      try {
        entorno.storage.setItem(entorno.clave, serializar(prendas, entorno.ahora()));
      } catch (e) {
        // Sin lugar o sin almacenamiento: se sigue sin guardar.
      }
    }

    function pedirCatalogo() {
      if (llamada && (llamada.fin === null || entorno.ahora() - llamada.fin < FRESCO_MS)) return llamada;
      var nueva = { fin: null, demorados: [], promesa: null };
      var espera = entorno.pedir(entorno.url + '?action=catalogo', {}, {
        alDemorar: function () { nueva.demorados.forEach(function (f) { f(); }); }
      });
      nueva.promesa = espera.promesa.then(function (datos) {
        if (!datos || !datos.ok || !Array.isArray(datos.prendas)) throw new Error('catalogo');
        nueva.fin = entorno.ahora();
        nueva.prendas = datos.prendas;
        guardar(datos.prendas);
        return datos.prendas;
      });
      nueva.promesa.catch(function () {
        if (llamada === nueva) llamada = null;
      });
      llamada = nueva;
      return nueva;
    }

    function obtener(opciones) {
      // Lo que esta página ya trajo del servidor hace menos de 1 minuto se
      // usa tal cual, como respuesta del servidor (no como guardado).
      if (llamada && llamada.fin !== null && entorno.ahora() - llamada.fin < FRESCO_MS) {
        opciones.alDatos(llamada.prendas, { guardado: false });
        return Promise.resolve();
      }
      var guardado = leerGuardado();
      if (guardado) opciones.alDatos(guardado.prendas, { guardado: true });
      if (!entorno.url) {
        if (!guardado && opciones.alError) opciones.alError(new Error('sin_url'));
        return Promise.resolve();
      }
      var l = pedirCatalogo();
      if (!guardado && opciones.alDemorar) l.demorados.push(opciones.alDemorar);
      return l.promesa.then(function (prendas) {
        if (!guardado || !iguales(guardado.prendas, prendas)) opciones.alDatos(prendas, { guardado: false });
        else if (opciones.alConfirmado) opciones.alConfirmado(prendas);
      }, function (e) {
        if (!guardado && opciones.alError) opciones.alError(e);
      });
    }

    /** Lo guardado (o lo que la página ya trajo), sin pedir nada: para el menú (#90). */
    function guardado() {
      if (llamada && llamada.fin !== null) return llamada.prendas;
      var g = leerGuardado();
      return g ? g.prendas : null;
    }

    return { obtener: obtener, guardado: guardado };
  }

  var api = { VENCE_MS: VENCE_MS, FRESCO_MS: FRESCO_MS, CLAVE_BASE: CLAVE_BASE, leer: leer, serializar: serializar, iguales: iguales, crear: crear };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
    return;
  }

  var almacen = null;
  try {
    almacen = raiz.sessionStorage;
  } catch (e) {
    // Bloqueado: se usa un almacén que no guarda nada.
  }
  var instancia = crear({
    storage: almacen || { getItem: function () { return null; }, setItem: function () {} },
    clave: raiz.SisaAmbiente ? raiz.SisaAmbiente.clave(CLAVE_BASE) : CLAVE_BASE,
    url: raiz.SISA_CONFIG && raiz.SISA_CONFIG.apiUrl,
    pedir: raiz.SisaEspera.pedir,
    ahora: function () { return Date.now(); }
  });
  raiz.SisaCatalogoCache = { obtener: instancia.obtener, guardado: instancia.guardado };
})(typeof window !== 'undefined' ? window : globalThis);
