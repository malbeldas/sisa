/**
 * Lógica pura de la ficha de prenda (issue #8): talles, textos del botón y
 * de la confirmación. Sin DOM ni red, para poder testearla con node:test.
 *
 * Una prenda es la que devuelve la acción `catalogo` del Apps Script
 * (SPEC §4): { id, nombre, categoria, descripcion, precio, fotos, talles: [{ id, talle, stock }] }.
 */
(function (raiz) {
  'use strict';

  var TALLES = ['S', 'M', 'L'];

  /** Busca la prenda por id (el de la URL). Devuelve null si no está. */
  function buscarPrenda(prendas, id) {
    var clave = String(id == null ? '' : id).trim();
    if (!clave) return null;
    for (var i = 0; i < prendas.length; i++) {
      if (prendas[i].id === clave) return prendas[i];
    }
    return null;
  }

  /**
   * Opciones del selector: siempre S, M y L, en ese orden. Un talle que la
   * prenda no tiene cargado, o con stock 0, sale como no disponible: se
   * muestra tachado con "Sin stock" en vez de ocultarse.
   */
  function opcionesTalle(prenda) {
    var porTalle = {};
    (prenda.talles || []).forEach(function (t) { porTalle[t.talle] = t; });
    return TALLES.map(function (talle) {
      var v = porTalle[talle];
      var stock = v && v.stock > 0 ? v.stock : 0;
      return { talle: talle, varianteId: v ? v.id : null, stock: stock, disponible: stock > 0 };
    });
  }

  function hayStock(prenda) {
    return opcionesTalle(prenda).some(function (o) { return o.disponible; });
  }

  /** Busca la opción elegida, solo si está disponible. */
  function opcionElegida(prenda, talle) {
    var lista = opcionesTalle(prenda);
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].talle === talle && lista[i].disponible) return lista[i];
    }
    return null;
  }

  /**
   * Estado del botón de agregar: { habilitado, texto }.
   * Deshabilitado dice qué falta (guía visual-system, componente Botón).
   */
  function estadoBoton(prenda, talle) {
    if (!hayStock(prenda)) return { habilitado: false, texto: 'Sin stock' };
    if (!opcionElegida(prenda, talle)) return { habilitado: false, texto: 'Elegí un talle' };
    return { habilitado: true, texto: 'Agregar al carrito' };
  }

  /** Texto alternativo de cada foto: nombre de la prenda y número de foto. */
  function textoFoto(prenda, indice) {
    var total = prenda.fotos.length;
    return total > 1 ? prenda.nombre + ', foto ' + (indice + 1) + ' de ' + total : prenda.nombre;
  }

  /** Texto que confirma el resultado de agregar al carrito. */
  function textoConfirmacion(prenda, talle, resultado) {
    if (resultado === 'agregado') return 'Agregaste ' + prenda.nombre + ', talle ' + talle + ', al carrito.';
    if (resultado === 'tope') return 'Ya tenés en el carrito todas las unidades disponibles de ' + prenda.nombre + ', talle ' + talle + '.';
    return 'No hay stock de ' + prenda.nombre + ', talle ' + talle + '.';
  }

  var api = {
    TALLES: TALLES,
    buscarPrenda: buscarPrenda,
    opcionesTalle: opcionesTalle,
    hayStock: hayStock,
    opcionElegida: opcionElegida,
    estadoBoton: estadoBoton,
    textoFoto: textoFoto,
    textoConfirmacion: textoConfirmacion
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaFicha = api;
  }
})(this);
