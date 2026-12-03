/**
 * Portada (#16): pide el catálogo (`?action=catalogo`, SPEC §4) y muestra
 * hasta 4 prendas con stock, en el orden de la planilla. Si el catálogo no
 * carga o no hay prendas con stock, la sección no se muestra: la portada
 * sigue llevando al catálogo con "Ver prendas".
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var seccion = document.getElementById('destacadas');
  var grilla = document.getElementById('destacadas-grilla');
  var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
  if (!seccion || !grilla || !url) return;

  fetch(url + '?action=catalogo')
    .then(function (r) { return r.json(); })
    .then(function (datos) {
      if (!datos || !datos.ok || !Array.isArray(datos.prendas)) return;
      var lista = L.destacadas(datos.prendas, 4);
      if (lista.length === 0) return;
      grilla.replaceChildren.apply(grilla, lista.map(function (p) { return window.SisaTarjeta(p, 'h3'); }));
      seccion.hidden = false;
    })
    .catch(function () { /* la portada funciona sin las prendas */ });
})();
