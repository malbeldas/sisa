/**
 * Portada (#16): pide el catálogo (`?action=catalogo`, SPEC §4) y muestra
 * hasta 4 prendas con stock, en el orden de la planilla. Mientras carga, la
 * sección ya está con 4 tarjetas esqueleto en index.html (#49), así lo de
 * abajo no se mueve cuando llegan. Si el catálogo no carga (o se corta a los
 * 30 s, SisaEspera #48) o no hay prendas con stock, la sección se oculta: la
 * portada sigue llevando al catálogo con "Ver prendas". Desde #50 el catálogo
 * sale de catalogo-cache.js (guardado en la visita y refrescado por detrás).
 *
 * #92: arriba de las destacadas, "Categorías": un bloque por categoría con la
 * foto de su primera prenda y el nombre debajo (nunca sobre la foto), que
 * lleva a `prendas.html?categoria=…`. Mientras carga, 6 bloques esqueleto en
 * una fila: la fila tiene siempre el mismo alto (si hay más categorías de las
 * que entran, se desliza de costado), así que lo de abajo no se mueve.
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var seccion = document.getElementById('destacadas');
  var grilla = document.getElementById('destacadas-grilla');
  if (!seccion || !grilla) return;
  var cats = document.getElementById('categorias');
  var catsLista = document.getElementById('categorias-lista');
  var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;

  function ocultarSeccion(sec, lista) {
    if (!sec || !lista) return;
    sec.hidden = true;
    lista.replaceChildren();
    lista.removeAttribute('aria-busy');
  }

  function ocultar() {
    ocultarSeccion(seccion, grilla);
    ocultarSeccion(cats, catsLista);
  }

  if (!url) return ocultar();

  function bloqueCategoria(c) {
    var item = document.createElement('li');
    item.className = 'categoria';
    var link = document.createElement('a');
    link.className = 'categoria__link';
    link.href = c.href;
    var img = document.createElement('img');
    img.className = 'categoria__foto';
    img.alt = ''; // decorativa: el nombre de la categoría ya es el texto del link
    img.width = 480;
    img.height = 600;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = c.foto;
    var nombre = document.createElement('span');
    nombre.className = 'categoria__nombre';
    nombre.textContent = c.texto;
    link.appendChild(img);
    link.appendChild(nombre);
    item.appendChild(link);
    window.SisaTarjeta.fundirAlCargar(img);
    return item;
  }

  function dibujarCategorias(prendas) {
    if (!cats || !catsLista) return;
    var lista = L.categoriasConFoto(prendas);
    if (lista.length === 0) return ocultarSeccion(cats, catsLista);
    cats.hidden = false;
    catsLista.replaceChildren.apply(catsLista, lista.map(bloqueCategoria));
    catsLista.removeAttribute('aria-busy');
  }

  // #50: con el catálogo de la visita se dibuja al instante; si el refresco
  // trae otra cosa, se vuelve a dibujar.
  window.SisaCatalogoCache.obtener({
    alDatos: function (prendas) {
      dibujarCategorias(prendas);
      var lista = L.destacadas(prendas, 4);
      if (lista.length === 0) return ocultarSeccion(seccion, grilla);
      seccion.hidden = false;
      grilla.replaceChildren.apply(grilla, lista.map(function (p) { return window.SisaTarjeta(p, 'h3'); }));
      grilla.removeAttribute('aria-busy');
    },
    alError: ocultar // la portada funciona sin las prendas
  });
})();
