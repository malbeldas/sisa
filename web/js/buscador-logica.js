/**
 * Lógica pura del buscador (#91): búsqueda simple por texto sobre el catálogo
 * que ya tiene el navegador (catalogo-cache.js, #50). Sin DOM ni red, para
 * poder testearla con node:test. El texto buscado no sale del navegador hacia
 * el Apps Script ni se escribe en la consola (SPEC §5).
 *
 * - Busca en nombre, categoría, colores y descripción, sin mayúsculas ni
 *   acentos. Cada palabra buscada tiene que aparecer (como parte de una
 *   palabra: "rem" encuentra "remera"); una palabra en plural también
 *   encuentra el singular ("remeras" → "remera", "pantalones" → "pantalón").
 * - Orden: primero las que tienen todas las palabras en el nombre, después
 *   las demás, cada grupo en el orden de la planilla; las sin stock al final.
 * - No sugiere búsquedas, no corrige tipeos y no registra lo buscado (SPEC §5).
 */
(function (raiz) {
  'use strict';

  var MIN_LETRAS = 2;
  var MAX_LETRAS = 60;
  var SUGERENCIAS = 5;

  /** Minúsculas, sin acentos y sin signos: "Pantalón  RECTO!" → "pantalon recto". */
  function normalizar(texto) {
    // Evitar que el corte deje medio par UTF-16 y falle encodeURIComponent.
    return String(texto == null ? '' : texto)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  /** El texto como lo escribió la clienta, sin espacios de más y hasta 60 letras. */
  function limpiar(texto) {
    // Evitar que el corte deje medio par UTF-16 y falle encodeURIComponent.
    return String(texto == null ? '' : texto).replace(/\s+/g, ' ').trim().slice(0, MAX_LETRAS)
      .replace(/[\uD800-\uDBFF]$/, '');
  }

  /** Palabras a buscar, sin repetir. */
  function palabras(texto) {
    return normalizar(limpiar(texto)).split(' ').filter(function (p, i, lista) {
      return p && lista.indexOf(p) === i;
    });
  }

  /** Alcanza para buscar: 2 letras o números como mínimo, sin contar signos ni espacios. */
  function alcanza(texto) {
    return palabras(texto).join('').length >= MIN_LETRAS;
  }

  /** Formas de una palabra: la escrita y su singular si parece plural. */
  function formas(palabra) {
    var lista = [palabra];
    if (palabra.length > 3 && /s$/.test(palabra)) lista.push(palabra.slice(0, -1));
    if (palabra.length > 4 && /es$/.test(palabra)) lista.push(palabra.slice(0, -2));
    return lista;
  }

  function contiene(texto, palabra) {
    return formas(palabra).some(function (f) { return texto.indexOf(f) !== -1; });
  }

  function textoDe(prenda) {
    return normalizar([prenda.nombre, prenda.categoria, (prenda.colores || []).join(' '), prenda.descripcion].join(' '));
  }

  function tieneStock(prenda) {
    return (prenda.talles || []).some(function (t) { return t.stock > 0; });
  }

  /**
   * Prendas que coinciden con `texto`, ordenadas (ver arriba). Con menos de 2
   * letras devuelve [] (la página muestra todo el catálogo sin buscar).
   */
  function buscar(prendas, texto) {
    var lista = palabras(texto);
    if (lista.join('').length < MIN_LETRAS) return [];
    return (prendas || [])
      .map(function (p, i) {
        var todo = textoDe(p);
        if (!lista.every(function (w) { return contiene(todo, w); })) return null;
        var nombre = normalizar(p.nombre);
        var enNombre = lista.every(function (w) { return contiene(nombre, w); });
        return { prenda: p, grupo: (tieneStock(p) ? 0 : 2) + (enNombre ? 0 : 1), i: i };
      })
      .filter(Boolean)
      .sort(function (a, b) { return a.grupo - b.grupo || a.i - b.i; })
      .map(function (x) { return x.prenda; });
  }

  /** Las primeras 5 para la lista del header y cuántas hay en total. */
  function sugerencias(prendas, texto, cantidad) {
    var todas = buscar(prendas, texto);
    return { prendas: todas.slice(0, cantidad == null ? SUGERENCIAS : cantidad), total: todas.length };
  }

  /** Lleva las sin stock al final sin cambiar el orden de las demás (después de ordenar por precio). */
  function sinStockAlFinal(prendas) {
    return prendas.filter(tieneStock).concat(prendas.filter(function (p) { return !tieneStock(p); }));
  }

  /** `?q=` de la dirección, limpio; '' si no viene o está mal escrito. */
  function textoDeUrl(search) {
    var m = /[?&]q=([^&#]*)/.exec(String(search || ''));
    if (!m) return '';
    try {
      return limpiar(decodeURIComponent(m[1].replace(/\+/g, ' ')));
    } catch (e) {
      return '';
    }
  }

  /** Link a los resultados: prendas.html?q=texto. */
  function enlaceBusqueda(texto) {
    var t = limpiar(texto);
    return t ? 'prendas.html?q=' + encodeURIComponent(t) : 'prendas.html';
  }

  function textoSinResultados(texto) {
    return 'No encontramos prendas con ‘' + limpiar(texto) + '’';
  }

  /** Aviso para lector de pantalla cuando cambia la lista del header. */
  function textoAnuncio(total) {
    if (total === 0) return 'No hay prendas que coincidan.';
    var n = total === 1 ? '1 prenda' : total + ' prendas';
    return n + '. Usá las flechas para recorrerlas.';
  }

  function textoVerTodos(total) {
    return 'Ver todos los resultados (' + total + ')';
  }

  var api = {
    MIN_LETRAS: MIN_LETRAS,
    MAX_LETRAS: MAX_LETRAS,
    SUGERENCIAS: SUGERENCIAS,
    normalizar: normalizar,
    limpiar: limpiar,
    palabras: palabras,
    alcanza: alcanza,
    buscar: buscar,
    sugerencias: sugerencias,
    sinStockAlFinal: sinStockAlFinal,
    tieneStock: tieneStock,
    textoDeUrl: textoDeUrl,
    enlaceBusqueda: enlaceBusqueda,
    textoSinResultados: textoSinResultados,
    textoAnuncio: textoAnuncio,
    textoVerTodos: textoVerTodos
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaBuscador = api;
  }
})(this);
