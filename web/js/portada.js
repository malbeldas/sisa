/**
 * Portada (#16): pide el catálogo (`?action=catalogo`, SPEC §4) y muestra
 * hasta 4 prendas con stock, en el orden de la planilla. Mientras carga, la
 * sección ya está con 4 tarjetas esqueleto en index.html (#49), así lo de
 * abajo no se mueve cuando llegan. Si el catálogo no carga (o se corta a los
 * 30 s, SisaEspera #48) o no hay prendas con stock, la sección se oculta: la
 * portada sigue llevando al catálogo con "Ver prendas".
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

  window.SisaEspera.pedir(url + '?action=catalogo').promesa
    .then(function (datos) {
      if (!datos || !datos.ok || !Array.isArray(datos.prendas)) return ocultar();
      var lista = L.destacadas(datos.prendas, 4);
      if (lista.length === 0) return ocultar();
      grilla.replaceChildren.apply(grilla, lista.map(function (p) { return window.SisaTarjeta(p, 'h3'); }));
      grilla.removeAttribute('aria-busy');
    })
    .catch(ocultar); // la portada funciona sin las prendas
})();
