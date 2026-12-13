/**
 * Lógica pura del catálogo (issue #7): filtros, orden y textos.
 * Sin DOM ni red, para poder testearla con node:test.
 *
 * Una prenda es la que devuelve la acción `catalogo` del Apps Script
 * (SPEC §4): { id, nombre, categoria, descripcion, precio, fotos, colores,
 * talles: [{ id, color, talle, stock }] }: una entrada por color y talle (#28).
 */
(function (raiz) {
  'use strict';

  var TALLES = ['S', 'M', 'L'];

  var ORDENES = [
    { valor: '', texto: 'Predeterminado' },
    { valor: 'precio-asc', texto: 'Menor precio' },
    { valor: 'precio-desc', texto: 'Mayor precio' }
  ];

  /** Clave para comparar categorías sin importar mayúsculas, acentos ni espacios. */
  function claveCategoria(valor) {
    return String(valor == null ? '' : valor)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, ' ');
  }

  function capitalizar(texto) {
    var t = String(texto).trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /** `?categoria=` de la dirección (#90), como clave de `categorias()`; '' si no viene. */
  function categoriaDeUrl(search) {
    var m = /[?&]categoria=([^&#]*)/.exec(String(search || ''));
    if (!m) return '';
    var valor;
    try {
      valor = decodeURIComponent(m[1].replace(/\+/g, ' '));
    } catch (e) {
      return '';
    }
    return claveCategoria(valor);
  }

  /** Link del catálogo filtrado por una categoría (#90); sin clave, el catálogo entero. */
  function enlaceCategoria(clave) {
    return clave ? 'prendas.html?categoria=' + encodeURIComponent(clave) : 'prendas.html';
  }

  /** Categorías presentes, sin repetir, en orden alfabético: [{ valor, texto }]. */
  function categorias(prendas) {
    var vistas = {};
    var lista = [];
    prendas.forEach(function (p) {
      var clave = claveCategoria(p.categoria);
      if (!clave || vistas[clave]) return;
      vistas[clave] = true;
      lista.push({ valor: clave, texto: capitalizar(p.categoria) });
    });
    return lista.sort(function (a, b) { return a.valor.localeCompare(b.valor, 'es'); });
  }

  /**
   * Categorías de la portada (#92): las de `categorias()` (orden alfabético,
   * como el menú del header), cada una con la primera foto de su primera
   * prenda en el orden de la planilla y el link al catálogo filtrado.
   * `catalogo` solo trae prendas activas (SPEC §4), así que una categoría sin
   * prendas activas no aparece. Una prenda sin foto se saltea.
   * Devuelve [{ valor, texto, foto, href }].
   */
  function categoriasConFoto(prendas) {
    var fotos = {};
    (prendas || []).forEach(function (p) {
      var clave = claveCategoria(p.categoria);
      var foto = p.fotos && p.fotos[0];
      if (clave && foto && !fotos[clave]) fotos[clave] = foto;
    });
    return categorias(prendas || [])
      .filter(function (c) { return fotos[c.valor]; })
      .map(function (c) {
        return { valor: c.valor, texto: c.texto, foto: fotos[c.valor], href: enlaceCategoria(c.valor) };
      });
  }

  /** Talles con stock en algún color, sin repetir, en orden S, M, L. */
  function tallesConStock(prenda) {
    return (prenda.talles || [])
      .filter(function (t) { return t.stock > 0; })
      .map(function (t) { return t.talle; })
      .filter(function (talle, i, lista) { return lista.indexOf(talle) === i; })
      .sort(function (a, b) { return TALLES.indexOf(a) - TALLES.indexOf(b); });
  }

  function sinStock(prenda) {
    return tallesConStock(prenda).length === 0;
  }

  /**
   * Aplica los filtros y el orden. `filtros` = { categoria, talle, orden }.
   * - categoria: clave de `categorias()`; vacía = todas.
   * - talle: S, M o L; muestra solo las prendas con stock en ese talle.
   * - orden: '' (el de la planilla), 'precio-asc' o 'precio-desc'. Ante igual
   *   precio se mantiene el orden de la planilla.
   */
  function filtrarYOrdenar(prendas, filtros) {
    var f = filtros || {};
    var lista = prendas
      .map(function (p, i) { return { prenda: p, i: i }; })
      .filter(function (x) {
        if (f.categoria && claveCategoria(x.prenda.categoria) !== f.categoria) return false;
        if (f.talle && tallesConStock(x.prenda).indexOf(f.talle) === -1) return false;
        return true;
      });
    if (f.orden === 'precio-asc' || f.orden === 'precio-desc') {
      var signo = f.orden === 'precio-asc' ? 1 : -1;
      lista.sort(function (a, b) { return signo * (a.prenda.precio - b.prenda.precio) || a.i - b.i; });
    }
    return lista.map(function (x) { return x.prenda; });
  }

  function hayFiltros(filtros) {
    var f = filtros || {};
    return Boolean(f.categoria || f.talle || f.orden);
  }

  /** 25000 -> "$ 25.000" */
  function formatearPrecio(precio) {
    return '$ ' + String(Math.round(precio)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /**
   * Prendas para la portada (#16): las primeras `cantidad` con stock, en el
   * orden de la planilla. Las sin stock no se destacan.
   */
  function destacadas(prendas, cantidad) {
    var n = cantidad == null ? 4 : cantidad;
    return (prendas || []).filter(function (p) { return !sinStock(p); }).slice(0, n);
  }

  function textoResultados(cantidad) {
    return cantidad === 1 ? '1 prenda' : cantidad + ' prendas';
  }

  /** Cuántos filtros u orden hay elegidos, para el botón plegado del celular (#78): "(2)" o "". */
  function textoFiltrosActivos(filtros) {
    var f = filtros || {};
    var n = [f.categoria, f.talle, f.orden].filter(Boolean).length;
    return n ? '(' + n + ')' : '';
  }

  var api = {
    TALLES: TALLES,
    ORDENES: ORDENES,
    claveCategoria: claveCategoria,
    categorias: categorias,
    categoriasConFoto: categoriasConFoto,
    categoriaDeUrl: categoriaDeUrl,
    enlaceCategoria: enlaceCategoria,
    tallesConStock: tallesConStock,
    sinStock: sinStock,
    filtrarYOrdenar: filtrarYOrdenar,
    hayFiltros: hayFiltros,
    formatearPrecio: formatearPrecio,
    destacadas: destacadas,
    textoResultados: textoResultados,
    textoFiltrosActivos: textoFiltrosActivos
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaCatalogo = api;
  }
})(this);
