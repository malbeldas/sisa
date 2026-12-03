/**
 * Lógica pura de la ficha de prenda (issues #8 y #28): colores, talles, textos
 * del botón y de la confirmación. Sin DOM ni red, para poder testearla con
 * node:test.
 *
 * Una prenda es la que devuelve la acción `catalogo` del Apps Script
 * (SPEC §4): { id, nombre, categoria, descripcion, precio, fotos, colores,
 * talles: [{ id, color, talle, stock }] }. Cada entrada de `talles` es una
 * variante: un color en un talle.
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

  function variantes(prenda) {
    return Array.isArray(prenda.talles) ? prenda.talles : [];
  }

  function stockDe(v) {
    return v && Number.isInteger(v.stock) && v.stock > 0 ? v.stock : 0;
  }

  /**
   * Opciones del selector de color, en el orden de la planilla. Un color sin
   * stock en ningún talle sale como no disponible: se muestra tachado con
   * "Sin stock" y no se puede elegir (#28 escenario 4).
   */
  function opcionesColor(prenda) {
    var lista = Array.isArray(prenda.colores) ? prenda.colores : [];
    return lista.map(function (color) {
      var disponible = variantes(prenda).some(function (v) { return v.color === color && stockDe(v) > 0; });
      return { color: color, disponible: disponible };
    });
  }

  /** Color ya elegido al abrir la ficha: el único, si la prenda tiene uno solo (#28 escenario 6). */
  function colorInicial(prenda) {
    var lista = opcionesColor(prenda);
    return lista.length === 1 && lista[0].disponible ? lista[0].color : '';
  }

  /** El color, solo si existe y tiene stock en algún talle. */
  function colorValido(prenda, color) {
    var lista = opcionesColor(prenda);
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].color === color && lista[i].disponible) return true;
    }
    return false;
  }

  /**
   * Opciones del selector de talle: siempre S, M y L, en ese orden. Con un
   * color elegido, el stock de cada talle es el de ese color. Sin color, un
   * talle está disponible si algún color lo tiene, para poder elegir el talle
   * primero. Un talle sin fila o con stock 0 sale tachado con "Sin stock".
   */
  function opcionesTalle(prenda, color) {
    var conColor = colorValido(prenda, color);
    return TALLES.map(function (talle) {
      var delTalle = variantes(prenda).filter(function (v) {
        return v.talle === talle && (!conColor || v.color === color);
      });
      var stock = delTalle.reduce(function (max, v) { return Math.max(max, stockDe(v)); }, 0);
      var variante = conColor && delTalle.length ? delTalle[0] : null;
      return { talle: talle, varianteId: variante ? variante.id : null, stock: stock, disponible: stock > 0 };
    });
  }

  function hayStock(prenda) {
    return opcionesColor(prenda).some(function (o) { return o.disponible; });
  }

  /** Talle disponible en las opciones dadas, o null. */
  function talleDisponible(opciones, talle) {
    for (var i = 0; i < opciones.length; i++) {
      if (opciones[i].talle === talle && opciones[i].disponible) return opciones[i];
    }
    return null;
  }

  /** La variante elegida (color y talle con stock), o null. */
  function opcionElegida(prenda, color, talle) {
    if (!colorValido(prenda, color)) return null;
    return talleDisponible(opcionesTalle(prenda, color), talle);
  }

  /**
   * Estado del botón de agregar: { habilitado, texto }.
   * Deshabilitado dice qué falta (guía visual-system, componente Botón).
   */
  function estadoBoton(prenda, color, talle) {
    if (!hayStock(prenda)) return { habilitado: false, texto: 'Sin stock' };
    var faltaColor = !colorValido(prenda, color);
    var faltaTalle = !talleDisponible(opcionesTalle(prenda, color), talle);
    if (faltaColor && faltaTalle) return { habilitado: false, texto: 'Elegí un color y un talle' };
    if (faltaColor) return { habilitado: false, texto: 'Elegí un color' };
    if (faltaTalle) return { habilitado: false, texto: 'Elegí un talle' };
    return { habilitado: true, texto: 'Agregar al carrito' };
  }

  /** Texto alternativo de cada foto: nombre de la prenda y número de foto. */
  function textoFoto(prenda, indice) {
    var total = prenda.fotos.length;
    return total > 1 ? prenda.nombre + ', foto ' + (indice + 1) + ' de ' + total : prenda.nombre;
  }

  /** Texto que confirma el resultado de agregar al carrito. */
  function textoConfirmacion(prenda, color, talle, resultado) {
    var cual = prenda.nombre + ', ' + color + ', talle ' + talle;
    if (resultado === 'agregado') return 'Agregaste ' + cual + ', al carrito.';
    if (resultado === 'tope') return 'Ya tenés en el carrito todas las unidades disponibles de ' + cual + '.';
    return 'No hay stock de ' + cual + '.';
  }

  var api = {
    TALLES: TALLES,
    buscarPrenda: buscarPrenda,
    opcionesColor: opcionesColor,
    colorInicial: colorInicial,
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
