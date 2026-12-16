// Sheets aplica todas las celdas o ninguna. No reescribir filas completas:
// contienen datos de la clienta y campos ajenos al pago.
function celdaLotePago(hoja, fila, columna, valor) {
  var dato = typeof valor === 'number' ? { numberValue: valor } : { stringValue: String(valor) };
  return { updateCells: {
    start: { sheetId: hoja.getSheetId(), rowIndex: fila - 1, columnIndex: columna - 1 },
    rows: [{ values: [{ userEnteredValue: dato }] }],
    fields: 'userEnteredValue'
  } };
}

function guardarAprobacion(libro, pedidos, fila, idPago, variantes, cambios) {
  var columnas = encabezados('pedidos');
  var estado = columnas.indexOf('estado');
  var pago = columnas.indexOf('mp_payment_id');
  var colStock = encabezados('variantes').indexOf('stock') + 1;
  var requests = [
    celdaLotePago(pedidos, fila, estado + 1, 'pagado'),
    celdaLotePago(pedidos, fila, pago + 1, idPago)
  ];
  cambios.forEach(function (c) {
    requests.push(celdaLotePago(variantes, c.fila, colStock, c.stock));
  });
  try {
    Sheets.Spreadsheets.batchUpdate({ requests: requests }, libro.getId());
  } catch (err) {
    // Si se perdió la respuesta después del commit, confirmar bajo el mismo
    // lock antes de emitir avisos. Leer solo las dos columnas de control.
    try {
      var rango = function (col) { return 'pedidos!' + String.fromCharCode(65 + col) + fila; };
      var lectura = Sheets.Spreadsheets.Values.batchGet(libro.getId(), {
        ranges: [rango(estado), rango(pago)], valueRenderOption: 'UNFORMATTED_VALUE'
      }).valueRanges;
      if (lectura[0].values[0][0] === 'pagado' && String(lectura[1].values[0][0]) === idPago) return;
    } catch (ignorado) {
      // Nunca registrar mensajes del proveedor (SPEC §7.4).
    }
    throw new Error('No se pudo confirmar el lote de pago.');
  }
}

/**
 * Acción `webhook_mp` (SPEC §4, issue #13).
 *
 * Mercado Pago avisa a la `notification_url` de la preferencia
 * (`<WEBAPP_URL>?action=webhook_mp&source_news=webhooks`) y agrega a la URL
 * el id del pago (`data.id` y `type=payment`; el formato viejo trae `id` y
 * `topic=payment`). Del aviso solo se usa ese id: el pago se consulta siempre
 * a la API de Mercado Pago y lo que dice la API es lo que manda (SPEC §4 y
 * §8: Apps Script no puede validar la firma del aviso).
 *
 * Con el pago consultado:
 * - aprobado, en pesos y por el total del pedido: el pedido pasa a `pagado`,
 *   se guarda `mp_payment_id` y baja el stock de cada prenda y talle, una
 *   sola vez (SPEC §7.2). Todo pasa con el lock del script, el mismo que usa
 *   `pedido`, así que dos pagos no leen el mismo stock.
 * - rechazado o cancelado, con el pedido en `pendiente_pago`: el pedido pasa
 *   a `rechazado` y el stock no cambia.
 * - cualquier otro caso (en proceso, monto distinto, pedido ya pagado, pago
 *   que no es de esta tienda): no cambia nada.
 *
 * Un pedido pagado no vuelve atrás. Si la clienta reintenta con otra tarjeta
 * después de un rechazo, Mercado Pago crea otro pago con el mismo pedido y el
 * pedido rechazado puede pasar a pagado.
 *
 * Si al pagar ya no alcanza el stock (por ejemplo, se vendió en Marketplace o
 * dos clientas pagaron la última unidad, porque un pedido sin pago no reserva
 * stock), el pedido queda pagado igual, el stock baja hasta 0 y el mail a las
 * dueñas lo avisa: hay que devolver el dinero (SPEC §8).
 *
 * Al pasar a pagado, y solo entonces, sale el mail a las dueñas (aviso.js,
 * issue #14). Se manda después de soltar el lock; si falla, el pedido sigue
 * pagado y el log lo dice.
 *
 * Los logs llevan solo números de pedido, de pago y de variante: nunca datos
 * de la clienta ni el token (SPEC §7.3 y §7.4).
 */

var ESTADOS_RECHAZO_MP = ['rejected', 'cancelled'];

/** Id del pago que trae el aviso, o null si el aviso no es de un pago. Lógica pura. */
function idPagoDeNotificacion(parametros, cuerpo) {
  var p = parametros && typeof parametros === 'object' ? parametros : {};
  var c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  var tipo = p.type || p.topic || c.type || c.topic;
  if (tipo !== 'payment') return null;
  var id = p['data.id'] || p.id || (c.data && typeof c.data === 'object' ? c.data.id : null);
  id = String(id == null ? '' : id).trim();
  return /^[0-9]{1,20}$/.test(id) ? id : null;
}

/**
 * Qué hacer con el pedido según el pago consultado a Mercado Pago. Lógica pura.
 * `pedido`: { estado, total } leídos de la planilla.
 * Devuelve { accion: 'pagar' | 'rechazar' | 'ninguna', motivo }.
 */
function decidirPago(pago, pedido) {
  if (pedido.estado === 'pagado') return { accion: 'ninguna', motivo: 'ya_pagado' };
  if (pago.status === 'approved') {
    var total = Number(pedido.total);
    var montoOk = pago.currency_id === 'ARS' && typeof pago.transaction_amount === 'number' &&
      isFinite(total) && total > 0 && pago.transaction_amount === total;
    if (!montoOk) return { accion: 'ninguna', motivo: 'monto_distinto' };
    return { accion: 'pagar', motivo: 'aprobado' };
  }
  if (ESTADOS_RECHAZO_MP.indexOf(pago.status) !== -1) {
    if (pedido.estado === 'pendiente_pago') return { accion: 'rechazar', motivo: 'rechazado' };
    return { accion: 'ninguna', motivo: 'rechazo_sin_pendiente' };
  }
  return { accion: 'ninguna', motivo: 'sin_confirmar' };
}

/** Prendas del pedido desde `items_pedido` (con encabezados): [{ variante_id, cantidad }]. Lógica pura. */
function itemsDeUnPedido(valoresItems, idPedido) {
  var columnas = encabezados('items_pedido');
  var colPedido = columnas.indexOf('pedido_id');
  var colVariante = columnas.indexOf('variante_id');
  var colCantidad = columnas.indexOf('cantidad');
  return valoresItems.slice(1)
    .filter(function (f) { return String(f[colPedido]).trim() === idPedido; })
    .map(function (f) { return { variante_id: String(f[colVariante]).trim(), cantidad: Number(f[colCantidad]) }; });
}

/**
 * Stock nuevo de cada variante del pedido. Lógica pura.
 * `valoresVariantes`: la pestaña `variantes` con encabezados.
 * Devuelve { cambios: [{ fila, stock }] (fila de la planilla, desde 1),
 * faltantes: [variante_id] (sin fila, en más de una fila o sin stock
 * suficiente) }.
 * El stock nunca queda negativo.
 */
function descontarStock(valoresVariantes, items) {
  var columnas = encabezados('variantes');
  var colId = columnas.indexOf('id');
  var colStock = columnas.indexOf('stock');
  var porVariante = Object.create(null);
  var orden = [];
  items.forEach(function (it) {
    var cantidad = Number.isInteger(it.cantidad) && it.cantidad > 0 ? it.cantidad : 0;
    if (!(it.variante_id in porVariante)) {
      porVariante[it.variante_id] = 0;
      orden.push(it.variante_id);
    }
    porVariante[it.variante_id] += cantidad;
  });

  var cambios = [];
  var faltantes = [];
  orden.forEach(function (id) {
    // Con el id en más de una fila no se toca ninguna: no se sabe cuál es (#36).
    var fila = -1;
    var repetido = false;
    for (var i = 1; i < valoresVariantes.length; i++) {
      if (String(valoresVariantes[i][colId]).trim() !== id) continue;
      if (fila !== -1) { repetido = true; break; }
      fila = i;
    }
    if (fila === -1 || repetido) {
      faltantes.push(id);
      return;
    }
    var actual = Number(valoresVariantes[fila][colStock]);
    if (!Number.isInteger(actual) || actual < 0) actual = 0;
    if (actual < porVariante[id]) faltantes.push(id);
    cambios.push({ fila: fila + 1, stock: Math.max(0, actual - porVariante[id]) });
  });
  return { cambios: cambios, faltantes: faltantes };
}

/** Consulta el pago a Mercado Pago. null si no existe para esta cuenta (404). */
function consultarPagoMp(config, idPago) {
  var respuesta = pedirMp('/v1/payments/' + idPago, opcionesFetch(config.token, 'get'));
  var codigo = respuesta.getResponseCode();
  if (codigo === 404) return null;
  if (codigo !== 200) throw new ErrorPago('Mercado Pago respondió ' + codigo + ' al consultar el pago ' + idPago + '.');
  var pago = leerJson(respuesta);
  if (!pago || typeof pago !== 'object') throw new ErrorPago('Mercado Pago no devolvió el pago ' + idPago + '.');
  return pago;
}

/** Valor de una columna de `pedidos` en una fila (sin leer las columnas de la clienta). */
function celdaPedido(hoja, fila, clave) {
  return hoja.getRange(fila, encabezados('pedidos').indexOf(clave) + 1).getValues()[0][0];
}

/**
 * Acción `webhook_mp`. Responde { ok: true } también cuando el aviso no
 * cambia nada, para que Mercado Pago no lo siga mandando.
 */
function registrarPagoMp(parametros, cuerpo) {
  var idPago = idPagoDeNotificacion(parametros, cuerpo);
  if (!idPago) return {};

  var mp = configMercadoPago(PropertiesService.getScriptProperties());
  var pago = consultarPagoMp(mp, idPago);
  if (!pago) {
    console.warn('Aviso de Mercado Pago con un pago que no es de esta cuenta: ' + idPago + '.');
    return {};
  }
  var idPedido = normalizarIdPedido(pago.external_reference);
  if (!idPedido) {
    console.warn('El pago ' + idPago + ' no trae un número de pedido de la tienda.');
    return {};
  }

  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var aviso = null;
  var lock = tomarLock();
  try {
    var hojaPedidos = hojaDelLibro(libro, 'pedidos');
    revisarEncabezadosHoja(hojaPedidos, 'pedidos');
    var fila = filaDelPedido(hojaPedidos, idPedido);
    if (!fila) {
      console.warn('El pago ' + idPago + ' es de un pedido que no está en la planilla: ' + idPedido + '.');
      return {};
    }
    var pedido = { estado: String(celdaPedido(hojaPedidos, fila, 'estado')), total: celdaPedido(hojaPedidos, fila, 'total') };
    var decision = decidirPago(pago, pedido);
    var columnas = encabezados('pedidos');
    var escribir = function (clave, valor) { hojaPedidos.getRange(fila, columnas.indexOf(clave) + 1).setValue(valor); };

    if (decision.accion === 'rechazar') {
      escribir('estado', 'rechazado');
      escribir('mp_payment_id', celdaTexto(idPago));
      SpreadsheetApp.flush();
      return {};
    }
    if (decision.accion !== 'pagar') {
      if (decision.motivo === 'monto_distinto') {
        console.warn('El pago ' + idPago + ' no coincide con el total del pedido ' + idPedido + ': no se marca pagado.');
      }
      return {};
    }

    // Se lee todo antes de escribir: si falta una pestaña, no cambia nada.
    var hojaItems = hojaDelLibro(libro, 'items_pedido');
    var hojaVariantes = hojaDelLibro(libro, 'variantes');
    revisarEncabezadosHoja(hojaItems, 'items_pedido');
    revisarEncabezadosHoja(hojaVariantes, 'variantes');
    var valoresItems = hojaItems.getDataRange().getValues();
    var items = itemsDeUnPedido(valoresItems, idPedido);
    var stock = descontarStock(hojaVariantes.getDataRange().getValues(), items);

    SpreadsheetApp.flush();
    guardarAprobacion(libro, hojaPedidos, fila, idPago, hojaVariantes, stock.cambios);
    if (stock.faltantes.length) {
      console.warn('Pedido ' + idPedido + ' pagado sin stock suficiente de ' + stock.faltantes.join(', ') +
        ': hay que devolver el dinero de lo que falta.');
    }
    // El pedido ya quedó pagado: si leer los datos del mail falla, no se
    // responde error (Mercado Pago reintentaría y el mail igual no saldría).
    try {
      aviso = { datos: datosAvisoPedido(hojaPedidos, fila, valoresItems, idPedido), faltantes: stock.faltantes };
      // SpreadsheetApp puede conservar en caché la fila previa al lote.
      aviso.datos.pedido.estado = 'pagado';
      aviso.datos.pedido.mp_payment_id = idPago;
    } catch (err) {
      console.error('Pedido ' + idPedido + ' pagado sin mail de aviso: no se pudieron leer sus datos (' + (err && err.name) + ').');
    }
  } finally {
    lock.releaseLock();
  }
  if (aviso) {
    mandarAvisoPedido(libro, aviso.datos, aviso.faltantes, mp.ambiente);
    // #59: confirmación a la clienta; si falla, el aviso a las dueñas ya salió.
    mandarMailClienta(libro, aviso.datos, aviso.faltantes, mp);
  }
  return {};
}
