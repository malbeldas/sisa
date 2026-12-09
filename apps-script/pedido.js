/**
 * Acciones `pedido` y `estado` (SPEC §4, issue #12).
 *
 * `pedido` recibe lo que eligió la clienta (variantes y cantidades, CP y
 * opción de envío) y sus datos, sin precios. El servidor vuelve a calcular
 * todo con la planilla (SPEC §7.1): precio de cada prenda desde `catalogo`,
 * envío desde `opcionesEnvio` y stock desde `variantes`. Guarda el pedido como
 * `pendiente_pago` y crea la preferencia de Mercado Pago.
 *
 * El stock no se descuenta acá: solo cuando Mercado Pago confirma el pago
 * (SPEC §7.2, issue #13). Un pedido sin pago no reserva stock.
 *
 * `estado` devuelve solo el estado y el método de envío de un pedido, sin
 * datos de la clienta (SPEC §7.4).
 *
 * Nada de lo que manda la clienta se escribe en los logs (SPEC §7.4).
 */

/** Topes de un pedido: una compra normal está muy por debajo. */
var MAX_LINEAS_PEDIDO = 20;
var MAX_UNIDADES_LINEA = 10;
var MAX_CUERPO_PEDIDO = 10000;

/** Letras y números sin los que se confunden (I, L, O, 0, 1): se dictan por WhatsApp. */
var ALFABETO_ID_PEDIDO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var LARGO_ID_PEDIDO = 6;

/** Opciones de envío tal como se guardan en `pedidos.metodo_envio`. */
var METODOS_ENVIO = ['retiro', 'moto', 'correo_domicilio', 'correo_sucursal'];

/** Genera un número de pedido de 6 caracteres. `azar` devuelve un número en [0, 1). */
function generarIdPedido(azar) {
  var id = '';
  for (var i = 0; i < LARGO_ID_PEDIDO; i++) {
    id += ALFABETO_ID_PEDIDO.charAt(Math.floor(azar() * ALFABETO_ID_PEDIDO.length));
  }
  return id;
}

/** Normaliza un número de pedido que llega por la URL, o devuelve null. */
function normalizarIdPedido(valor) {
  var id = String(valor == null ? '' : valor).trim().toUpperCase();
  var patron = new RegExp('^[' + ALFABETO_ID_PEDIDO + ']{' + LARGO_ID_PEDIDO + '}$');
  return patron.test(id) ? id : null;
}

/**
 * Revisa la forma de los ítems y junta las variantes repetidas.
 * Devuelve [{ variante_id, cantidad }] o tira ErrorSolicitud('pedido_invalido').
 */
function itemsDelPedido(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_LINEAS_PEDIDO) {
    throw new ErrorSolicitud('pedido_invalido');
  }
  var porVariante = Object.create(null);
  var orden = [];
  items.forEach(function (it) {
    var id = it && typeof it.variante_id === 'string' ? it.variante_id.trim() : '';
    var cantidad = it ? it.cantidad : null;
    var valida = id !== '' && id.length <= 64 && typeof cantidad === 'number' &&
      Number.isInteger(cantidad) && cantidad >= 1 && cantidad <= MAX_UNIDADES_LINEA;
    if (!valida) throw new ErrorSolicitud('pedido_invalido');
    if (!(id in porVariante)) {
      porVariante[id] = 0;
      orden.push(id);
    }
    porVariante[id] += cantidad;
  });
  return orden.map(function (id) {
    if (porVariante[id] > MAX_UNIDADES_LINEA) throw new ErrorSolicitud('pedido_invalido');
    return { variante_id: id, cantidad: porVariante[id] };
  });
}

/**
 * Calcula el pedido en el servidor (SPEC §7.1). Lógica pura.
 *
 * - `cuerpo`: lo que mandó el checkout.
 * - `prendas`: el resultado de `armarCatalogo` (solo prendas activas y bien cargadas).
 * - `valoresZonas`, `valoresConfig`: pestañas para `opcionesEnvio`.
 * - `cotizacion` (opcional): precios de MiCorreo para el CP (#19), pedidos
 *   antes de tomar el lock con `cotizacionCorreo`.
 *
 * Devuelve { lineas, subtotal, envio: { id, zona, precio }, cp, total, clienta, direccion }.
 * Errores (ErrorSolicitud): pedido_invalido, cp_invalido, envio_invalido,
 * datos_invalidos y sin_stock.
 */
function calcularPedido(cuerpo, prendas, valoresZonas, valoresConfig, cotizacion) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) throw new ErrorSolicitud('pedido_invalido');
  var items = itemsDelPedido(cuerpo.items);

  var envioPedido = cuerpo.envio && typeof cuerpo.envio === 'object' ? cuerpo.envio : {};
  if (typeof envioPedido.cp !== 'string' && typeof envioPedido.cp !== 'number') throw new ErrorSolicitud('cp_invalido');
  var calculado = opcionesEnvio(envioPedido.cp, valoresZonas, valoresConfig, cotizacion);
  var opcion = null;
  calculado.opciones.forEach(function (o) {
    if (o.id === envioPedido.opcion) opcion = o;
  });
  if (!opcion) throw new ErrorSolicitud('envio_invalido');

  // La dirección se pide según la opción calculada en el servidor.
  var datos = validarDatosClienta(cuerpo.clienta, cuerpo.direccion, opcion.domicilio);

  // Un id que aparece dos veces no se vende: no se sabe qué prenda y precio
  // eligió la clienta (#36). El catálogo ya no los publica; esto es por las dudas.
  var variantes = Object.create(null);
  var ambiguos = Object.create(null);
  prendas.forEach(function (p) {
    p.talles.forEach(function (t) {
      if (t.id in variantes) ambiguos[t.id] = true;
      variantes[t.id] = { nombre: p.nombre, precio: p.precio, color: t.color, talle: t.talle, stock: t.stock };
    });
  });

  var lineas = items.map(function (it) {
    var v = it.variante_id in variantes && !(it.variante_id in ambiguos) ? variantes[it.variante_id] : null;
    if (!v || v.stock < it.cantidad) throw new ErrorSolicitud('sin_stock');
    return { variante_id: it.variante_id, nombre: v.nombre, color: v.color, talle: v.talle, precio: v.precio, cantidad: it.cantidad };
  });

  var subtotal = lineas.reduce(function (s, l) { return s + l.precio * l.cantidad; }, 0);
  // La moto es "a convenir" (#30): precio_envio 0, el total es solo el de las
  // prendas y la preferencia no lleva ítem de envío. Se cobra aparte por WhatsApp.
  return {
    lineas: lineas,
    subtotal: subtotal,
    envio: { id: opcion.id, zona: opcion.zona || '', precio: opcion.precio },
    cp: calculado.cp,
    total: subtotal + opcion.precio,
    clienta: datos.clienta,
    direccion: datos.direccion
  };
}

/**
 * Texto que la planilla guarda tal cual: con el apóstrofo adelante, Google no
 * lo toma como fórmula (=, +, -, @) ni como número (se perderían los ceros
 * del DNI o el + del teléfono). El apóstrofo no se ve en la celda.
 */
function celdaTexto(valor) {
  return "'" + String(valor);
}

/** Fila de `pedidos` en el orden del esquema (SPEC §3). */
function filaPedido(id, fecha, calculo) {
  var valores = {
    // Con apóstrofo: un número como 2E3456 no se convierte en notación científica.
    id: celdaTexto(id),
    fecha: fecha,
    estado: 'pendiente_pago',
    nombre: celdaTexto(calculo.clienta.nombre),
    email: celdaTexto(calculo.clienta.email),
    telefono: celdaTexto(calculo.clienta.telefono),
    dni: celdaTexto(calculo.clienta.dni),
    metodo_envio: calculo.envio.id,
    direccion: calculo.direccion ? celdaTexto(direccionEnTexto(calculo.direccion)) : '',
    cp: celdaTexto(calculo.cp),
    zona: calculo.envio.zona,
    precio_envio: calculo.envio.precio,
    subtotal: calculo.subtotal,
    total: calculo.total,
    mp_preference_id: '',
    mp_payment_id: ''
  };
  return encabezados('pedidos').map(function (clave) { return valores[clave]; });
}

/** Filas de `items_pedido`, con el nombre y el precio del momento de la compra. */
function filasItemsPedido(id, calculo) {
  return calculo.lineas.map(function (l) {
    var valores = {
      pedido_id: celdaTexto(id),
      variante_id: celdaTexto(l.variante_id),
      nombre_snapshot: celdaTexto(l.nombre),
      color: celdaTexto(l.color),
      talle: l.talle,
      precio_unitario_snapshot: l.precio,
      cantidad: l.cantidad
    };
    return encabezados('items_pedido').map(function (clave) { return valores[clave]; });
  });
}

/* --- Acceso a la planilla --- */

function hojaDelLibro(libro, nombre) {
  var hoja = libro.getSheetByName(nombre);
  if (!hoja) throw new ErrorPlanilla('Falta la pestaña ' + nombre + '.');
  return hoja;
}

/** Revisa solo la fila de encabezados: las pestañas de pedidos tienen datos de clientas. */
function revisarEncabezadosHoja(hoja, nombre) {
  revisarEncabezados(nombre, hoja.getRange(1, 1, 1, encabezados(nombre).length).getValues());
}

/** Valores de una columna desde la fila 2 (sin leer el resto de la pestaña). */
function columnaDesdeFila2(hoja, numeroColumna) {
  var ultima = hoja.getLastRow();
  if (ultima < 2) return [];
  return hoja.getRange(2, numeroColumna, ultima - 1, 1).getValues().map(function (f) { return String(f[0]); });
}

/** Número de fila del pedido en `pedidos`, o null. */
function filaDelPedido(hoja, id) {
  var ids = columnaDesdeFila2(hoja, 1);
  for (var i = 0; i < ids.length; i++) {
    if (ids[i] === id) return i + 2;
  }
  return null;
}

function tomarLock() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new ErrorSolicitud('ocupado');
  return lock;
}

/** Cambia columnas de un pedido ya guardado ({ columna: valor }). */
function actualizarPedido(id, cambios) {
  var lock = tomarLock();
  try {
    var hoja = hojaDelLibro(SpreadsheetApp.getActiveSpreadsheet(), 'pedidos');
    var fila = filaDelPedido(hoja, id);
    if (!fila) throw new Error('No se encontró el pedido recién creado.');
    var columnas = encabezados('pedidos');
    Object.keys(cambios).forEach(function (clave) {
      hoja.getRange(fila, columnas.indexOf(clave) + 1).setValue(cambios[clave]);
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Acción `pedido`: calcula, guarda como pendiente_pago y crea la preferencia.
 * Devuelve { url_pago }.
 */
function crearPedido(cuerpo) {
  // Sin la configuración de Mercado Pago no se guarda nada.
  var mp = configMercadoPago(PropertiesService.getScriptProperties());
  verificarAmbienteMp(mp);

  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var leer = function (nombre) { return hojaDelLibro(libro, nombre).getDataRange().getValues(); };
  var id;
  var calculo;

  // La cotización de MiCorreo (#19) se pide antes del lock, para que una API
  // lenta no frene los otros pedidos ni los avisos de pago. Sale de la caché
  // de la cotización que vio la clienta en el carrito, si sigue vigente.
  var envioPedido = cuerpo && typeof cuerpo === 'object' && cuerpo.envio && typeof cuerpo.envio === 'object' ? cuerpo.envio : {};
  var cotizacion = null;
  if (typeof envioPedido.cp === 'string' || typeof envioPedido.cp === 'number') {
    var configAntes = leer('config');
    revisarEncabezados('config', configAntes);
    cotizacion = cotizacionCorreo(envioPedido.cp, leer('zonas_envio'), configAntes, cotizarConGoogle);
  }

  // El lock hace que el stock leído y el pedido guardado sean de la misma foto
  // de la planilla, y que dos pedidos no reciban el mismo número.
  var lock = tomarLock();
  try {
    calculo = calcularPedido(cuerpo, armarCatalogo(leer('productos'), leer('variantes')), leer('zonas_envio'), leer('config'), cotizacion);
    var hojaPedidos = hojaDelLibro(libro, 'pedidos');
    var hojaItems = hojaDelLibro(libro, 'items_pedido');
    revisarEncabezadosHoja(hojaPedidos, 'pedidos');
    revisarEncabezadosHoja(hojaItems, 'items_pedido');

    var existentes = columnaDesdeFila2(hojaPedidos, 1);
    do {
      id = generarIdPedido(Math.random);
    } while (existentes.indexOf(id) !== -1);

    hojaPedidos.appendRow(filaPedido(id, new Date(), calculo));
    filasItemsPedido(id, calculo).forEach(function (fila) { hojaItems.appendRow(fila); });
    // Que el pedido quede escrito antes de soltar el lock (número único).
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  var preferencia;
  try {
    preferencia = crearPreferenciaMp(mp, preferenciaMp(id, calculo, mp.sitioUrl, mp.webAppUrl));
  } catch (err) {
    // Sin link de pago la clienta no puede pagar este pedido: queda cancelado.
    // Si no se puede marcar (por ejemplo, el lock está ocupado), la clienta
    // igual recibe pago_no_disponible (#38): el pedido queda pendiente_pago,
    // sin link de pago ni stock reservado (SPEC §7.2).
    try {
      actualizarPedido(id, { estado: 'cancelado' });
    } catch (errCancelar) {
      console.error('No se pudo marcar cancelado el pedido ' + id + ': ' + (errCancelar && errCancelar.message));
    }
    throw err;
  }
  try {
    actualizarPedido(id, { mp_preference_id: preferencia.id });
  } catch (err) {
    // El link ya existe: la clienta puede pagar igual. El pago se encuentra
    // por external_reference (el número de pedido), no por la preferencia.
    console.error('No se pudo guardar mp_preference_id: ' + (err && err.message));
  }
  return { url_pago: preferencia.url };
}

/** Acción `estado`: { estado, metodo_envio } del pedido, sin datos de la clienta. */
function estadoPedido(valorId) {
  var id = normalizarIdPedido(valorId);
  if (!id) throw new ErrorSolicitud('pedido_no_encontrado');
  var hoja = hojaDelLibro(SpreadsheetApp.getActiveSpreadsheet(), 'pedidos');
  revisarEncabezadosHoja(hoja, 'pedidos');
  var fila = filaDelPedido(hoja, id);
  if (!fila) throw new ErrorSolicitud('pedido_no_encontrado');
  var columnas = encabezados('pedidos');
  var estado = String(hoja.getRange(fila, columnas.indexOf('estado') + 1).getValues()[0][0]);
  var metodo = String(hoja.getRange(fila, columnas.indexOf('metodo_envio') + 1).getValues()[0][0]);
  return { estado: estado, metodo_envio: METODOS_ENVIO.indexOf(metodo) === -1 ? '' : metodo };
}
