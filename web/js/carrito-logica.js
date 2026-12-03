/**
 * Lógica pura del carrito (issue #8: agregar; issue #9: cantidades, quitar,
 * cruce con el catálogo y subtotal).
 * Sin DOM ni almacenamiento, para poder testearla con node:test.
 *
 * El carrito guarda solo qué eligió la clienta: { producto_id, variante_id, cantidad }.
 * No guarda precios: el precio lo recalcula el servidor al crear el pedido
 * (SPEC §7.1). Tampoco guarda datos de la clienta (SPEC §7.4).
 */
(function (raiz) {
  'use strict';

  var CLAVE = raiz.SisaAmbiente ? raiz.SisaAmbiente.clave('sisa-carrito') : 'sisa-carrito';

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
    var copia = copiar(items);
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

  function copiar(items) {
    return items.map(function (it) {
      return { producto_id: it.producto_id, variante_id: it.variante_id, cantidad: it.cantidad };
    });
  }

  /**
   * Cambia la cantidad de una variante, entre 1 y el stock que mostró el
   * catálogo. Devuelve una lista nueva; no modifica la recibida.
   */
  function cambiarCantidad(items, varianteId, cantidad, stock) {
    var tope = Number.isInteger(stock) && stock > 0 ? stock : 1;
    var n = Number.isInteger(cantidad) ? cantidad : 1;
    n = Math.min(Math.max(n, 1), tope);
    return copiar(items).map(function (it) {
      if (it.variante_id === varianteId) it.cantidad = n;
      return it;
    });
  }

  /** Quita la variante del carrito. Devuelve una lista nueva. */
  function quitar(items, varianteId) {
    return copiar(items).filter(function (it) { return it.variante_id !== varianteId; });
  }

  /**
   * Cruza el carrito con el catálogo (acción `catalogo`, SPEC §4) para
   * mostrarlo: nombre, foto, color, talle, precio y stock salen del catálogo, nunca
   * del navegador. Devuelve { lineas, items }:
   * - lineas: una por ítem, en el orden del carrito, con
   *   { producto_id, variante_id, nombre, foto, color, talle, precio, stock, cantidad,
   *     disponible, ajustada }. `disponible` es false si la prenda o el talle
   *   ya no están en el catálogo o no tienen stock. `ajustada` es true si la
   *   cantidad guardada pasaba el stock y se bajó al stock.
   * - items: el carrito con las cantidades ajustadas, para volver a guardarlo.
   */
  function armarLineas(items, prendas) {
    var porId = {};
    (prendas || []).forEach(function (p) { porId[p.id] = p; });
    var nuevos = copiar(items);
    var lineas = nuevos.map(function (it) {
      var prenda = porId[it.producto_id];
      var variante = null;
      if (prenda) {
        (prenda.talles || []).forEach(function (t) { if (t.id === it.variante_id) variante = t; });
      }
      var stock = variante && Number.isInteger(variante.stock) && variante.stock > 0 ? variante.stock : 0;
      var linea = {
        producto_id: it.producto_id,
        variante_id: it.variante_id,
        nombre: prenda ? prenda.nombre : '',
        foto: prenda && prenda.fotos && prenda.fotos[0] ? prenda.fotos[0] : '',
        color: variante && variante.color ? variante.color : '',
        talle: variante ? variante.talle : '',
        precio: prenda ? prenda.precio : 0,
        stock: stock,
        cantidad: it.cantidad,
        disponible: Boolean(prenda && variante && stock > 0),
        ajustada: false
      };
      if (linea.disponible && it.cantidad > stock) {
        it.cantidad = stock;
        linea.cantidad = stock;
        linea.ajustada = true;
      }
      return linea;
    });
    return { lineas: lineas, items: nuevos };
  }

  /**
   * Subtotal informativo de las líneas disponibles. El total que se cobra lo
   * calcula el servidor al crear el pedido (SPEC §7.1).
   */
  function subtotal(lineas) {
    return lineas.reduce(function (suma, l) {
      return l.disponible ? suma + l.precio * l.cantidad : suma;
    }, 0);
  }

  /** "1 prenda", "3 prendas". */
  function textoCantidad(n) {
    return n === 1 ? '1 prenda' : n + ' prendas';
  }

  /** Color y talle de una línea, para el carrito y el checkout: "Negro · Talle M" (#28). */
  function textoVariante(linea) {
    var talle = 'Talle ' + linea.talle;
    return linea.color ? linea.color + ' · ' + talle : talle;
  }

  var api = {
    CLAVE: CLAVE,
    leer: leer,
    serializar: serializar,
    agregar: agregar,
    cantidadTotal: cantidadTotal,
    cambiarCantidad: cambiarCantidad,
    quitar: quitar,
    armarLineas: armarLineas,
    subtotal: subtotal,
    textoCantidad: textoCantidad,
    textoVariante: textoVariante
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaCarrito = api;
  }
})(this);
