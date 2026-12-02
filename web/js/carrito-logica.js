/**
 * Lógica pura del carrito (issue #8: agregar; el resto llega con #9).
 * Sin DOM ni almacenamiento, para poder testearla con node:test.
 *
 * El carrito guarda solo qué eligió la clienta: { producto_id, variante_id, cantidad }.
 * No guarda precios: el precio lo recalcula el servidor al crear el pedido
 * (SPEC §7.1). Tampoco guarda datos de la clienta (SPEC §7.4).
 */
(function (raiz) {
  'use strict';

  var CLAVE = 'sisa-carrito';

  function esId(valor) {
    return typeof valor === 'string' && valor.trim() !== '' && valor.length <= 100;
  }

  /**
   * Lee el texto guardado y devuelve una lista de ítems válidos.
   * Si el texto está roto o tiene ítems mal formados, los descarta en vez de fallar.
   */
  function leer(texto) {
    var datos;
    try {
      datos = JSON.parse(texto);
    } catch (e) {
      return [];
    }
    if (!Array.isArray(datos)) return [];
    var vistos = {};
    var items = [];
    datos.forEach(function (it) {
      if (!it || !esId(it.producto_id) || !esId(it.variante_id)) return;
      if (!Number.isInteger(it.cantidad) || it.cantidad < 1) return;
      if (vistos[it.variante_id]) return;
      vistos[it.variante_id] = true;
      items.push({ producto_id: it.producto_id, variante_id: it.variante_id, cantidad: it.cantidad });
    });
    return items;
  }

  function serializar(items) {
    return JSON.stringify(items);
  }

  /**
   * Suma una unidad de la variante, sin pasar el stock que mostró el catálogo.
   * Devuelve { items, resultado } con resultado 'agregado', 'tope' (ya tiene
   * todo el stock) o 'sin_stock'. No modifica la lista recibida.
   */
  function agregar(items, productoId, varianteId, stock) {
    var copia = items.map(function (it) {
      return { producto_id: it.producto_id, variante_id: it.variante_id, cantidad: it.cantidad };
    });
    if (!(stock > 0)) return { items: copia, resultado: 'sin_stock' };
    var existente = null;
    copia.forEach(function (it) { if (it.variante_id === varianteId) existente = it; });
    if (existente) {
      if (existente.cantidad >= stock) return { items: copia, resultado: 'tope' };
      existente.cantidad += 1;
    } else {
      copia.push({ producto_id: productoId, variante_id: varianteId, cantidad: 1 });
    }
    return { items: copia, resultado: 'agregado' };
  }

  /** Cantidad total de unidades. */
  function cantidadTotal(items) {
    return items.reduce(function (suma, it) { return suma + it.cantidad; }, 0);
  }

  var api = {
    CLAVE: CLAVE,
    leer: leer,
    serializar: serializar,
    agregar: agregar,
    cantidadTotal: cantidadTotal
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaCarrito = api;
  }
})(this);
