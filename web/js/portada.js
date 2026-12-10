/**
 * Portada (#16): pide el catálogo (`?action=catalogo`, SPEC §4) y muestra
 * hasta 4 prendas con stock, en el orden de la planilla. Mientras carga, la
 * sección ya está con 4 tarjetas esqueleto en index.html (#49), así lo de
 * abajo no se mueve cuando llegan. Si el catálogo no carga (o se corta a los
 * 30 s, SisaEspera #48) o no hay prendas con stock, la sección se oculta: la
 * portada sigue llevando al catálogo con "Ver prendas". Desde #50 el catálogo
 * sale de catalogo-cache.js (guardado en la visita y refrescado por detrás).
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var seccion = document.getElementById('destacadas');
  var grilla = document.getElementById('destacadas-grilla');
  if (!seccion || !grilla) return;
  var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;

  function ocultar() {
    seccion.hidden = true;
    grilla.replaceChildren();
    grilla.removeAttribute('aria-busy');
  }

  if (!url) return ocultar();

  // #50: con el catálogo de la visita se dibuja al instante; si el refresco
  // trae otra cosa, se vuelve a dibujar.
  window.SisaCatalogoCache.obtener({
    alDatos: function (prendas) {
      var lista = L.destacadas(prendas, 4);
      if (lista.length === 0) return ocultar();
      seccion.hidden = false;
      grilla.replaceChildren.apply(grilla, lista.map(function (p) { return window.SisaTarjeta(p, 'h3'); }));
      grilla.removeAttribute('aria-busy');
    },
    alError: ocultar // la portada funciona sin las prendas
  });
})();
