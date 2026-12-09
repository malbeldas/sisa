/**
 * Armado y revisión de la planilla de SISA (SPEC §3).
 *
 * Este archivo va en el Apps Script vinculado a la planilla. Agrega el menú
 * "SISA" con dos opciones:
 * - Armar planilla: crea las pestañas que falten con sus encabezados,
 *   desplegables y validaciones, y reescribe la pestaña de instrucciones.
 *   Nunca borra ni pisa filas cargadas.
 * - Revisar planilla: busca errores en productos, variantes, zonas y config
 *   y los muestra en una ventana.
 * - Revisar ambiente: revisa las propiedades del script (ambiente.js, #18).
 */

var FILAS_CON_VALIDACION = 1000;

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('SISA')
    .addItem('Armar planilla', 'armarPlanillaDesdeMenu')
    .addItem('Revisar planilla', 'revisarPlanillaDesdeMenu')
    .addItem('Revisar ambiente', 'revisarAmbienteDesdeMenu')
    .addToUi();
}

/**
 * Crea o completa la planilla activa. Devuelve un resumen de lo que hizo
 * y de los problemas que no pudo resolver solo.
 */
function armarPlanilla() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var resumen = { creadas: [], actualizadas: [], conProblemas: [] };

  ESQUEMA.forEach(function (definicion) {
    var hoja = libro.getSheetByName(definicion.nombre);
    if (!hoja) {
      hoja = libro.insertSheet(definicion.nombre);
      resumen.creadas.push(definicion.nombre);
    }
    var claves = definicion.columnas.map(function (c) { return c.clave; });

    if (hoja.getLastRow() === 0) {
      hoja.getRange(1, 1, 1, claves.length).setValues([claves]);
    } else {
      var actuales = leerCabecera(hoja, claves.length);
      var nuevas = columnasParaAgregar(definicion, actuales);
      if (nuevas.length) {
        nuevas.forEach(function (n) { agregarColumna(hoja, n.posicion, n.clave); });
        resumen.actualizadas.push(definicion.nombre);
        actuales = leerCabecera(hoja, claves.length);
      }
      var iguales = claves.every(function (c, i) { return actuales[i] === c; });
      if (!iguales) {
        // No se tocan los datos: la dueña o Maxi lo corrigen a mano.
        resumen.conProblemas.push(definicion.nombre);
        return;
      }
    }

    hoja.getRange(1, 1, 1, claves.length).setFontWeight('bold');
    hoja.setFrozenRows(1);
    aplicarValidaciones(hoja, definicion);
    proteger(hoja, definicion);
  });

  if (resumen.conProblemas.indexOf('config') === -1) {
    completarConfig(libro.getSheetByName('config'));
  }
  escribirInstrucciones(libro);
  return resumen;
}

function leerCabecera(hoja, columnas) {
  return hoja.getRange(1, 1, 1, columnas).getValues()[0].map(function (c) { return String(c).trim(); });
}

/**
 * Columnas `agregada` del esquema que le faltan a una pestaña armada antes de
 * que existieran (por ejemplo `color` en variantes e items_pedido, #28).
 * Lógica pura: si la fila 1 tiene exactamente los encabezados de antes, en
 * orden, devuelve [{ clave, posicion }] con la posición final de cada columna
 * (de menor a mayor, para insertarlas en ese orden). Si no, devuelve [].
 */
function columnasParaAgregar(definicion, actuales) {
  var nuevas = [];
  var viejas = [];
  definicion.columnas.forEach(function (col, i) {
    if (col.agregada) nuevas.push({ clave: col.clave, posicion: i + 1 });
    else viejas.push(col.clave);
  });
  if (!nuevas.length) return [];
  var tieneLasDeAntes = viejas.every(function (clave, i) { return actuales[i] === clave; });
  var yaTieneAlguna = nuevas.some(function (n) { return actuales.indexOf(n.clave) !== -1; });
  return tieneLasDeAntes && !yaTieneAlguna ? nuevas : [];
}

/**
 * Inserta una columna vacía con su encabezado. Las filas cargadas se corren a
 * la derecha sin perder datos. Se le sacan los desplegables que pudiera
 * heredar de la columna vecina (por ejemplo S, M, L).
 */
function agregarColumna(hoja, posicion, clave) {
  hoja.insertColumnBefore(posicion);
  hoja.getRange(1, posicion).setValue(clave);
  asegurarFilas(hoja, FILAS_CON_VALIDACION + 1);
  hoja.getRange(2, posicion, FILAS_CON_VALIDACION, 1).clearDataValidations();
}

/** Texto para la dueña con lo que hizo el armado. */
function describirArmado(resumen) {
  var lineas = [];
  lineas.push(resumen.creadas.length
    ? 'Pestañas creadas: ' + resumen.creadas.join(', ') + '.'
    : 'No hubo que crear pestañas.');
  if (resumen.actualizadas.length) {
    lineas.push('Se agregaron columnas nuevas en: ' + resumen.actualizadas.join(', ') +
      '. En variantes, completá la columna color de cada fila: sin color, ese talle no se ve en la tienda.');
  }
  if (resumen.conProblemas.length) {
    lineas.push('No se tocaron estas pestañas porque sus encabezados no coinciden con los esperados: ' +
      resumen.conProblemas.join(', ') + '. Revisá la fila 1 de cada una o avisale a Maxi.');
  }
  lineas.push('La pestaña instrucciones explica qué va en cada una.');
  return lineas.join('\n');
}

function armarPlanillaDesdeMenu() {
  var resumen = armarPlanilla();
  var ui = SpreadsheetApp.getUi();
  ui.alert('Armado de la planilla', describirArmado(resumen), ui.ButtonSet.OK);
}

/**
 * Se asegura de que la hoja tenga filas suficientes para las validaciones:
 * un rango fuera de la hoja hace fallar a Apps Script.
 */
function asegurarFilas(hoja, filas) {
  var faltan = filas - hoja.getMaxRows();
  if (faltan > 0) hoja.insertRowsAfter(hoja.getMaxRows(), faltan);
}

/** Desplegables y reglas por columna, desde la fila 2. */
function aplicarValidaciones(hoja, definicion) {
  if (definicion.editaSistema) return;
  asegurarFilas(hoja, FILAS_CON_VALIDACION + 1);
  definicion.columnas.forEach(function (col, i) {
    var rango = hoja.getRange(2, i + 1, FILAS_CON_VALIDACION, 1);
    var regla = null;
    if (col.tipo === 'opcion') {
      regla = SpreadsheetApp.newDataValidation()
        .requireValueInList(col.opciones, true)
        .setAllowInvalid(false)
        .setHelpText('Elegí ' + col.opciones.join(', ') + '.')
        .build();
    } else if (col.tipo === 'entero') {
      var minimo = col.min === undefined ? 0 : col.min;
      var constructor = SpreadsheetApp.newDataValidation();
      constructor = col.max === undefined
        ? constructor.requireNumberGreaterThanOrEqualTo(minimo)
        : constructor.requireNumberBetween(minimo, col.max);
      regla = constructor
        .setAllowInvalid(false)
        .setHelpText(mensajeEntero(col))
        .build();
      rango.setNumberFormat('0');
    }
    if (regla) rango.setDataValidation(regla);
  });
}

/**
 * Encabezados protegidos con advertencia en las pestañas de las dueñas.
 * Las pestañas que escribe el sistema quedan enteras con advertencia.
 */
function proteger(hoja, definicion) {
  var descripcion = definicion.editaSistema
    ? 'La escribe la tienda. No la edites a mano.'
    : 'Encabezados: no cambiar.';
  var existentes = hoja.getProtections(SpreadsheetApp.ProtectionType.RANGE)
    .concat(hoja.getProtections(SpreadsheetApp.ProtectionType.SHEET));
  var yaEsta = existentes.some(function (p) { return p.getDescription() === descripcion; });
  if (yaEsta) return;
  var objetivo = definicion.editaSistema
    ? hoja
    : hoja.getRange(1, 1, 1, definicion.columnas.length);
  objetivo.protect().setDescription(descripcion).setWarningOnly(true);
}

/** Agrega las claves de config que falten, sin tocar las que ya tienen valor. */
function completarConfig(hoja) {
  if (!hoja) return;
  var ultima = hoja.getLastRow();
  var existentes = {};
  if (ultima > 1) {
    hoja.getRange(2, 1, ultima - 1, 1).getValues().forEach(function (f) {
      existentes[String(f[0]).trim()] = true;
    });
  }
  var faltan = CONFIG_INICIAL.filter(function (par) { return !existentes[par[0]]; });
  if (faltan.length) {
    hoja.getRange(ultima + 1, 1, faltan.length, 2).setValues(faltan);
  }
}

/** Reescribe la pestaña de instrucciones y la deja primera. */
function escribirInstrucciones(libro) {
  var hoja = libro.getSheetByName(PESTANA_INSTRUCCIONES) || libro.insertSheet(PESTANA_INSTRUCCIONES);
  hoja.clear();
  var lineas = TEXTO_INSTRUCCIONES.map(function (l) { return [l]; });
  asegurarFilas(hoja, lineas.length);
  hoja.getRange(1, 1, lineas.length, 1).setValues(lineas);
  hoja.getRange(1, 1).setFontWeight('bold');
  hoja.setColumnWidth(1, 900);
  libro.setActiveSheet(hoja);
  libro.moveActiveSheet(1);
}

/** Lee las pestañas de las dueñas y devuelve la lista de errores. */
function revisarPlanilla() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var datos = {};
  ['productos', 'variantes', 'zonas_envio', 'config'].forEach(function (nombre) {
    var hoja = libro.getSheetByName(nombre);
    datos[nombre] = hoja ? hoja.getDataRange().getValues() : null;
  });
  return validarPlanilla(datos);
}

function revisarPlanillaDesdeMenu() {
  var errores = revisarPlanilla();
  var ui = SpreadsheetApp.getUi();
  if (errores.length === 0) {
    ui.alert('Revisión de la planilla', 'No hay errores. La tienda puede leer todo lo cargado.', ui.ButtonSet.OK);
  } else {
    ui.alert(
      'Revisión de la planilla: ' + errores.length + (errores.length === 1 ? ' error' : ' errores'),
      describirErrores(errores, 20),
      ui.ButtonSet.OK
    );
  }
}

/** Texto de la pestaña de instrucciones, una línea por fila. */
var TEXTO_INSTRUCCIONES = [
  'Cómo usar esta planilla',
  '',
  'Esta planilla es la base de la tienda. Lo que cargues acá es lo que ve la clienta en la web.',
  'Cada pestaña es una tabla: la fila 1 tiene los nombres de las columnas y no se cambia. Cada fila de abajo es un registro.',
  'Cuando termines de cargar, abrí el menú SISA > Revisar planilla. Te dice en qué fila y columna hay un error y cómo arreglarlo.',
  '',
  'PESTAÑA productos: una fila por prenda',
  'id: un código corto que no se repite, por ejemplo P001. No lo cambies después de publicar la prenda.',
  'nombre: el nombre que ve la clienta.',
  'categoria: por ejemplo remeras, pantalones o vestidos. Escribila siempre igual para que el filtro las junte.',
  'descripcion: tela, calce y medidas de cada talle, que la clienta ve en la ficha. Una por línea, por ejemplo: S: busto 92 cm, largo 64 cm. Opcional.',
  'precio: en pesos, número entero, sin puntos ni signo $. Por ejemplo 25000.',
  'fotos: las direcciones de las fotos, que empiezan con https://. Una por línea (para pasar de línea dentro de la celda: Ctrl + Enter, o Cmd + Enter en Mac). La primera es la principal.',
  'activo: sí para que se vea en la tienda, no para ocultarla. Una prenda activa necesita al menos una foto.',
  '',
  'PESTAÑA variantes: una fila por cada color y talle de cada prenda',
  'id: un código que no se repite. Conviene el id de la prenda más el color y el talle, por ejemplo P001-NEG-S. No lo cambies después de publicarlo. Si se repite (por ejemplo, al copiar y pegar una fila), ninguna de esas filas sale en la tienda hasta que lo corrijas: Revisar planilla te las marca.',
  'producto_id: el id de la prenda tal cual está en la pestaña productos. Una remera que viene en tres colores es una sola prenda: se carga una vez en productos y tiene sus filas por color y talle acá.',
  'color: el nombre del color que ve la clienta, por ejemplo Negro. Escribilo siempre igual en todas las filas de ese color.',
  'talle: S, M o L. Cada prenda tiene una sola fila por color y talle.',
  'stock: cuántas unidades hay. 0 significa sin stock.',
  '',
  'PESTAÑA zonas_envio: códigos postales con envío en moto',
  'cp_desde y cp_hasta: el rango de códigos postales de 4 cifras, por ejemplo 1400 a 1499. Para un solo código, poné el mismo número en las dos.',
  'zona: CABA o GBA.',
  'metodo: moto.',
  'La moto no tiene precio en la tienda: la clienta ve "A convenir por WhatsApp", paga en Mercado Pago solo las prendas y el costo de la moto se arregla y se cobra aparte por WhatsApp.',
  'Un mismo código postal no puede estar en dos filas. Los códigos que no estén en esta tabla se envían por Correo Argentino, con el precio que cotiza MiCorreo o, si no hay cotización, el precio fijo de la pestaña config. El retiro en Villa del Parque es sin cargo y no va acá.',
  '',
  'PESTAÑA config: datos generales de la tienda',
  'mail_avisos: una sola dirección de mail, que recibe el aviso de cada pedido pagado con las prendas, el envío y los datos de la clienta. Si el asunto dice DEVOLVER DINERO, al pagar no alcanzó el stock y hay que devolver lo que falta desde Mercado Pago. También recibe cada solicitud de arrepentimiento.',
  'whatsapp, instagram, texto_cambios y texto_arrepentimiento: completar el valor en la columna valor. No cambies la columna clave.',
  'envio_correo_domicilio y envio_correo_sucursal: precio fijo en pesos del envío por Correo Argentino a domicilio y a sucursal, para los códigos postales que no están en zonas_envio. Número entero, sin puntos ni signo $. Si falta uno, la tienda no ofrece esa opción.',
  'correo_cp_origen, paquete_peso_g, paquete_alto_cm, paquete_ancho_cm y paquete_largo_cm: el código postal desde donde salen los paquetes y el peso (en gramos) y las medidas (en centímetros) del paquete típico. Con estos datos y el acceso a la API de MiCorreo, la tienda cotiza el correo en línea para cada código postal; si falta algo o Correo Argentino no responde, usa el precio fijo de arriba. Números enteros, sin puntos.',
  '',
  'PESTAÑAS pedidos e items_pedido: las escribe la tienda',
  'Ahí aparecen los pedidos y sus prendas. Se pueden mirar, pero no se editan a mano. Tienen datos de las clientas: no las compartas.',
  'estado: pendiente_pago es que la clienta todavía no pagó (no reserva stock); pagado es que Mercado Pago confirmó el pago y la tienda ya bajó el stock; rechazado es que el pago no pasó; cancelado es que no se pudo crear el link de pago.',
  '',
  'PESTAÑA arrepentimientos: la escribe la tienda',
  'Cada fila es una clienta que pidió arrepentirse de una compra con el Botón de arrepentimiento: código de la solicitud, fecha, número de pedido, nombre y email. La clienta ve el código en la pantalla y a mail_avisos llega un aviso con el pedido. Puede haber hasta 3 por pedido, una por email: si hay más de una, confirmá con cada persona antes de devolver dinero. No se edita a mano y tiene datos de las clientas: no la compartas.',
  '',
  'Cosas de todos los días',
  'Dar de alta una prenda: cargá la fila en productos con activo en sí, y una fila por cada color y talle en variantes con su stock.',
  'Llegó un color nuevo de una prenda que ya está: sumá sus filas en variantes con el mismo producto_id. Las fotos son las de la prenda.',
  'Se vendió en Marketplace: bajá el stock de ese color y talle (a 0 si era la última) o poné activo en no para ocultar toda la prenda.',
  'Cambiar un precio: cambialo en productos. Los pedidos ya hechos guardan el precio que pagó la clienta.',
  'No borres filas de prendas que ya se vendieron por la web: mejor poné activo en no.'
];
