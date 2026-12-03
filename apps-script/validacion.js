/**
 * Revisión de lo que cargan las dueñas en la planilla (SPEC §3).
 *
 * Lógica pura: recibe los valores de cada pestaña (matriz con la fila de
 * encabezados primero, como devuelve `Range.getValues()`) y devuelve la lista
 * de errores, cada uno con pestaña, número de fila de la planilla, columna y
 * un mensaje en texto para la dueña. No lee ni escribe la planilla.
 *
 * Solo revisa las pestañas que cargan las dueñas: productos, variantes,
 * zonas_envio y config. Las de pedidos las escribe el sistema y tienen datos
 * de clientas (SPEC §7.4): no se leen acá.
 */

/** Saca acentos y espacios, en minúscula: "Sí " -> "si". */
function normalizarTexto(valor) {
  return String(valor == null ? '' : valor)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function estaVacio(valor) {
  return valor === null || valor === undefined || String(valor).trim() === '';
}

/**
 * Pasa la matriz de una pestaña a objetos por encabezado.
 * Saltea las filas vacías. Cada objeto lleva `_fila`, el número de fila en la planilla.
 */
function filasAObjetos(valores) {
  if (!valores || valores.length === 0) return [];
  var cabecera = valores[0].map(function (c) { return String(c).trim(); });
  var filas = [];
  for (var i = 1; i < valores.length; i++) {
    var fila = valores[i];
    var vacia = fila.every(estaVacio);
    if (vacia) continue;
    var obj = { _fila: i + 1 };
    for (var j = 0; j < cabecera.length; j++) {
      if (cabecera[j]) obj[cabecera[j]] = fila[j];
    }
    filas.push(obj);
  }
  return filas;
}

/** Separa la celda de fotos en direcciones: una por línea o separadas por coma. */
function separarFotos(valor) {
  if (estaVacio(valor)) return [];
  return String(valor)
    .split(/[\n,]+/)
    .map(function (u) { return u.trim(); })
    .filter(function (u) { return u !== ''; });
}

/** Convierte una celda a entero, o devuelve null si no es un entero. */
function aEntero(valor) {
  if (typeof valor === 'number') return Number.isInteger(valor) ? valor : null;
  var texto = String(valor).trim();
  if (!/^-?\d+$/.test(texto)) return null;
  return parseInt(texto, 10);
}

function mensajeEntero(columna) {
  if (columna.min === 1 && columna.max === undefined) {
    return 'Tiene que ser un número entero mayor a 0, sin puntos ni signo $.';
  }
  if (columna.max !== undefined) {
    return 'Tiene que ser un número entero entre ' + columna.min + ' y ' + columna.max + '.';
  }
  return 'Tiene que ser un número entero desde ' + columna.min + ', sin puntos.';
}

/** Revisa encabezados y cada celda según el tipo de su columna. */
function validarCeldas(definicion, valores) {
  var errores = [];
  var esperada = definicion.columnas.map(function (c) { return c.clave; });
  var cabecera = valores && valores.length ? valores[0].map(function (c) { return String(c).trim(); }) : [];

  for (var k = 0; k < esperada.length; k++) {
    if (cabecera[k] !== esperada[k]) {
      errores.push({
        pestana: definicion.nombre,
        fila: 1,
        columna: esperada[k],
        mensaje: 'Los encabezados no coinciden. La columna ' + (k + 1) + ' tiene que llamarse "' + esperada[k] + '". Volvé a correr "Armar planilla" desde el menú SISA.'
      });
      return errores;
    }
  }

  var filas = filasAObjetos(valores);
  filas.forEach(function (fila) {
    definicion.columnas.forEach(function (col) {
      var valor = fila[col.clave];
      var error = null;
      if (estaVacio(valor)) {
        if (col.requerido) error = 'No puede quedar vacía.';
      } else if (col.tipo === 'entero') {
        var n = aEntero(valor);
        var fueraDeRango = n === null ||
          (col.min !== undefined && n < col.min) ||
          (col.max !== undefined && n > col.max);
        if (fueraDeRango) error = mensajeEntero(col);
      } else if (col.tipo === 'opcion') {
        var normalizadas = col.opciones.map(normalizarTexto);
        if (normalizadas.indexOf(normalizarTexto(valor)) === -1) {
          error = 'Tiene que ser ' + col.opciones.join(', ').replace(/, ([^,]*)$/, ' o $1') + '.';
        }
      } else if (col.tipo === 'fotos') {
        var malas = separarFotos(valor).filter(function (u) { return !/^https:\/\/\S+$/.test(u); });
        if (malas.length) error = 'Cada foto tiene que ser una dirección que empiece con https://, una por línea.';
      }
      if (error) {
        errores.push({ pestana: definicion.nombre, fila: fila._fila, columna: col.clave, mensaje: error });
      }
    });
  });
  return errores;
}

/** Busca ids repetidos en una columna. */
function validarUnicos(nombrePestana, filas, clave, mensaje) {
  var vistos = {};
  var errores = [];
  filas.forEach(function (fila) {
    if (estaVacio(fila[clave])) return;
    var id = String(fila[clave]).trim();
    if (vistos[id]) {
      errores.push({ pestana: nombrePestana, fila: fila._fila, columna: clave, mensaje: mensaje + ' (ya está en la fila ' + vistos[id] + ').' });
    } else {
      vistos[id] = fila._fila;
    }
  });
  return errores;
}

function validarProductos(valores) {
  var def = pestanaPorNombre('productos');
  var errores = validarCeldas(def, valores);
  if (errores.length && errores[0].fila === 1) return errores;
  var filas = filasAObjetos(valores);
  errores = errores.concat(validarUnicos('productos', filas, 'id', 'Este id ya existe'));
  filas.forEach(function (fila) {
    if (normalizarTexto(fila.activo) === 'si' && separarFotos(fila.fotos).length === 0) {
      errores.push({ pestana: 'productos', fila: fila._fila, columna: 'fotos', mensaje: 'Una prenda activa necesita al menos una foto.' });
    }
  });
  return errores;
}

function validarVariantes(valores, valoresProductos) {
  var def = pestanaPorNombre('variantes');
  var errores = validarCeldas(def, valores);
  if (errores.length && errores[0].fila === 1) return errores;
  var filas = filasAObjetos(valores);
  var productos = {};
  filasAObjetos(valoresProductos).forEach(function (p) {
    if (!estaVacio(p.id)) productos[String(p.id).trim()] = true;
  });

  errores = errores.concat(validarUnicos('variantes', filas, 'id', 'Este id ya existe'));

  // Una sola fila por prenda, color y talle (#28). El color se compara sin
  // mayúsculas, acentos ni espacios de más, como en el catálogo.
  var combinaciones = {};
  filas.forEach(function (fila) {
    if (estaVacio(fila.producto_id)) return;
    var productoId = String(fila.producto_id).trim();
    if (!productos[productoId]) {
      errores.push({ pestana: 'variantes', fila: fila._fila, columna: 'producto_id', mensaje: 'No hay ninguna prenda con id "' + productoId + '" en la pestaña productos.' });
    }
    if (estaVacio(fila.talle) || estaVacio(fila.color)) return;
    var clave = productoId + '|' + normalizarTexto(fila.color).replace(/\s+/g, ' ') + '|' + normalizarTexto(fila.talle);
    if (combinaciones[clave]) {
      errores.push({ pestana: 'variantes', fila: fila._fila, columna: 'talle', mensaje: 'Esta prenda ya tiene el color ' + String(fila.color).trim() + ' en talle ' + String(fila.talle).trim() + ' en la fila ' + combinaciones[clave] + '. Sumá el stock en una sola fila.' });
    } else {
      combinaciones[clave] = fila._fila;
    }
  });
  return errores;
}

function validarZonas(valores) {
  var def = pestanaPorNombre('zonas_envio');
  var errores = validarCeldas(def, valores);
  if (errores.length && errores[0].fila === 1) return errores;

  var rangos = [];
  filasAObjetos(valores).forEach(function (fila) {
    var desde = aEntero(fila.cp_desde);
    var hasta = aEntero(fila.cp_hasta);
    // Los CP fuera de rango ya se informaron en validarCeldas.
    var valido = function (cp) { return cp !== null && cp >= 1000 && cp <= 9999; };
    if (!valido(desde) || !valido(hasta)) return;
    if (desde > hasta) {
      errores.push({ pestana: 'zonas_envio', fila: fila._fila, columna: 'cp_hasta', mensaje: 'cp_hasta tiene que ser igual o mayor que cp_desde.' });
      return;
    }
    rangos.push({ desde: desde, hasta: hasta, fila: fila._fila });
  });

  // Un mismo código postal no puede caer en dos filas: la zona sería ambigua.
  rangos.sort(function (a, b) { return a.desde - b.desde || a.fila - b.fila; });
  for (var i = 1; i < rangos.length; i++) {
    for (var j = 0; j < i; j++) {
      if (rangos[i].desde <= rangos[j].hasta) {
        errores.push({
          pestana: 'zonas_envio',
          fila: rangos[i].fila,
          columna: 'cp_desde',
          mensaje: 'Este rango se superpone con el de la fila ' + rangos[j].fila + '. Cada código postal tiene que estar en una sola fila.'
        });
        break;
      }
    }
  }
  errores.sort(function (a, b) { return a.fila - b.fila; });
  return errores;
}

function validarConfig(valores) {
  var def = pestanaPorNombre('config');
  var errores = validarCeldas(def, valores);
  if (errores.length && errores[0].fila === 1) return errores;
  var filas = filasAObjetos(valores);
  errores = errores.concat(validarUnicos('config', filas, 'clave', 'Esta clave ya existe'));

  // Precios fijos de Correo Argentino (acción envio, SPEC §4): sin precio, esa
  // opción no se ofrece, así que falta o error se informan.
  CLAVES_CORREO.forEach(function (c) {
    var fila = null;
    for (var i = 0; i < filas.length; i++) {
      if (String(filas[i].clave == null ? '' : filas[i].clave).trim() === c.clave) { fila = filas[i]; break; }
    }
    if (!fila) {
      errores.push({ pestana: 'config', fila: 0, columna: '', mensaje: 'Falta la clave ' + c.clave + '. Corré "Armar planilla" desde el menú SISA y cargá el precio.' });
      return;
    }
    var precio = aEntero(fila.valor);
    if (estaVacio(fila.valor)) {
      errores.push({ pestana: 'config', fila: fila._fila, columna: 'valor', mensaje: 'Falta el precio de ' + c.clave + ': sin este dato la tienda no ofrece esa opción de Correo Argentino.' });
    } else if (precio === null || precio < 1) {
      errores.push({ pestana: 'config', fila: fila._fila, columna: 'valor', mensaje: 'El precio de ' + c.clave + ' tiene que ser un número entero mayor a 0, sin puntos ni signo $.' });
    }
  });

  // Paquete típico para cotizar con MiCorreo (#19): es opcional (sin él se usa
  // el precio fijo), pero si se cargó algo, tiene que estar completo y bien.
  var paquete = CLAVES_PAQUETE.map(function (c) {
    for (var i = 0; i < filas.length; i++) {
      if (String(filas[i].clave == null ? '' : filas[i].clave).trim() === c.clave) return { def: c, fila: filas[i] };
    }
    return { def: c, fila: null };
  });
  var algunoCargado = paquete.some(function (p) { return p.fila && !estaVacio(p.fila.valor); });
  if (algunoCargado) {
    paquete.forEach(function (p) {
      var c = p.def;
      if (!p.fila || estaVacio(p.fila.valor)) {
        errores.push({ pestana: 'config', fila: p.fila ? p.fila._fila : 0, columna: p.fila ? 'valor' : '', mensaje: 'Falta ' + c.clave + ' (' + c.nombre + '): sin todos los datos del paquete, el correo se cobra con el precio fijo.' });
        return;
      }
      var n = aEntero(p.fila.valor);
      if (n === null || n < c.min || n > c.max) {
        errores.push({ pestana: 'config', fila: p.fila._fila, columna: 'valor', mensaje: c.clave + ' tiene que ser ' + c.nombre + ', número entero sin puntos.' });
      }
    });
  }
  return errores;
}

/**
 * Revisa todas las pestañas que cargan las dueñas.
 * `datos` = { productos, variantes, zonas_envio, config }, cada una matriz de valores.
 * Una pestaña que falta se informa como error.
 */
function validarPlanilla(datos) {
  var faltantes = ['productos', 'variantes', 'zonas_envio', 'config'].filter(function (n) { return !datos[n]; });
  if (faltantes.length) {
    return faltantes.map(function (n) {
      return { pestana: n, fila: 0, columna: '', mensaje: 'Falta la pestaña. Corré "Armar planilla" desde el menú SISA.' };
    });
  }
  return []
    .concat(validarProductos(datos.productos))
    .concat(validarVariantes(datos.variantes, datos.productos))
    .concat(validarZonas(datos.zonas_envio))
    .concat(validarConfig(datos.config));
}

/** Arma el texto que ve la dueña: un error por línea. */
function describirErrores(errores, maximo) {
  var lista = errores.slice(0, maximo).map(function (e) {
    var donde = e.fila > 0 ? 'fila ' + e.fila + (e.columna ? ', columna ' + e.columna : '') : '';
    return e.pestana + (donde ? ', ' + donde : '') + ': ' + e.mensaje;
  });
  if (errores.length > maximo) {
    lista.push('Y ' + (errores.length - maximo) + ' más. Corregí estos y volvé a revisar.');
  }
  return lista.join('\n');
}
