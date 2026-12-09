/**
 * Lógica pura del checkout (issue #11). Sin DOM ni almacenamiento, para poder
 * testearla con node:test.
 *
 * Valida los datos de la clienta y la dirección, arma el texto del botón
 * (que dice qué falta) y el cuerpo que se manda a la acción `pedido`.
 * El cuerpo lleva solo qué eligió la clienta y sus datos: ningún precio ni
 * total, porque el servidor recalcula todo (SPEC §7.1). Los datos de la
 * clienta van en el cuerpo del POST, nunca en la URL (SPEC §7.4).
 */
(function (raiz) {
  'use strict';

  var MAXIMOS = { nombre: 100, email: 254, telefono: 30, dni: 12, calle: 100, numero: 10, piso: 20, localidad: 60 };

  var DATOS = ['nombre', 'email', 'telefono', 'dni'];
  var DIRECCION = ['calle', 'numero', 'piso', 'localidad'];

  /** Cómo nombra el botón a cada campo que falta. */
  var FALTANTES = {
    nombre: 'nombre',
    email: 'email',
    telefono: 'teléfono',
    dni: 'DNI',
    calle: 'dirección',
    numero: 'dirección',
    localidad: 'dirección'
  };

  function texto(valor) {
    return String(valor == null ? '' : valor).trim().replace(/\s+/g, ' ');
  }

  function soloNumeros(valor) {
    return texto(valor).replace(/[\s.\-()+]/g, '');
  }

  function largo(campo, valor) {
    return valor.length > MAXIMOS[campo] ? 'Es demasiado largo: usá hasta ' + MAXIMOS[campo] + ' caracteres.' : '';
  }

  var VALIDADORES = {
    nombre: function (v) {
      if (!v) return 'Escribí tu nombre y apellido.';
      if (v.split(' ').length < 2) return 'Escribí también tu apellido.';
      return largo('nombre', v);
    },
    email: function (v) {
      if (!v) return 'Escribí tu email.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Revisá el email: tiene que ser como nombre@ejemplo.com.';
      return largo('email', v);
    },
    telefono: function (v) {
      if (!v) return 'Escribí tu teléfono.';
      var n = soloNumeros(v);
      if (!/^\d{8,15}$/.test(n)) return 'Escribí el teléfono con código de área, por ejemplo 11 2345 6789.';
      return largo('telefono', v);
    },
    dni: function (v) {
      if (!v) return 'Escribí tu DNI.';
      if (!/^\d{7,8}$/.test(soloNumeros(v))) return 'El DNI tiene 7 u 8 números, por ejemplo 30123456.';
      return '';
    },
    calle: function (v) {
      return v ? largo('calle', v) : 'Escribí la calle.';
    },
    numero: function (v) {
      return v ? largo('numero', v) : 'Escribí la altura de la calle.';
    },
    piso: function (v) {
      return largo('piso', v);
    },
    localidad: function (v) {
      return v ? largo('localidad', v) : 'Escribí la localidad.';
    }
  };

  /** Error de un campo ('' si está bien). */
  function validarCampo(campo, valor) {
    return VALIDADORES[campo](texto(valor));
  }

  /** Campos que se piden: la dirección solo si la opción de envío la necesita. */
  function camposPedidos(domicilio) {
    return domicilio ? DATOS.concat(DIRECCION) : DATOS.slice();
  }

  /**
   * Valida todo. `opcion` es la opción de envío elegida (o null).
   * Devuelve { errores: { campo: mensaje }, faltan: ['email', 'envío', ...] }.
   */
  function validar(datos, opcion) {
    var errores = {};
    var faltan = [];
    camposPedidos(Boolean(opcion && opcion.domicilio)).forEach(function (campo) {
      var e = validarCampo(campo, datos && datos[campo]);
      if (!e) return;
      errores[campo] = e;
      var nombre = FALTANTES[campo] || 'dirección';
      if (faltan.indexOf(nombre) === -1) faltan.push(nombre);
    });
    if (!opcion) faltan.splice(DATOS.filter(function (c) { return errores[c]; }).length, 0, 'envío');
    return { errores: errores, faltan: faltan };
  }

  function listar(cosas) {
    if (cosas.length <= 1) return cosas.join('');
    return cosas.slice(0, -1).join(', ') + ' y ' + cosas[cosas.length - 1];
  }

  /**
   * Texto del botón: "Pagar $ 66.000" si está todo, o qué falta
   * ("Completá email, DNI y dirección"). Con los cuatro datos personales
   * vacíos los resume en "tus datos".
   */
  function textoBoton(faltan, total, formatearPrecio) {
    if (!faltan.length) return 'Pagar ' + formatearPrecio(total);
    var datos = DATOS.map(function (c) { return FALTANTES[c]; });
    var todos = datos.every(function (d) { return faltan.indexOf(d) !== -1; });
    var cosas = todos
      ? ['tus datos'].concat(faltan.filter(function (f) { return datos.indexOf(f) === -1; }))
      : faltan;
    return 'Completá ' + listar(cosas);
  }

  /**
   * Cuerpo para `POST ?action=pedido`. Sin precios ni totales (SPEC §7.1).
   * `items` es el carrito ({ producto_id, variante_id, cantidad }).
   */
  function armarPedido(items, envio, datos) {
    var opcion = envio.opcion;
    var pedido = {
      items: items.map(function (it) { return { variante_id: it.variante_id, cantidad: it.cantidad }; }),
      envio: { cp: envio.cp, opcion: opcion.id },
      clienta: {
        nombre: texto(datos.nombre),
        email: texto(datos.email).toLowerCase(),
        telefono: texto(datos.telefono),
        dni: soloNumeros(datos.dni)
      },
      direccion: null
    };
    if (opcion.domicilio) {
      pedido.direccion = {
        calle: texto(datos.calle),
        numero: texto(datos.numero),
        piso: texto(datos.piso),
        localidad: texto(datos.localidad)
      };
    }
    return pedido;
  }

  /** El link de pago tiene que ser de Mercado Pago, por https. */
  function urlPagoValida(url) {
    try {
      var u = new URL(url);
      return u.protocol === 'https:' && /(^|\.)mercadopago\.com\.ar$/.test(u.hostname);
    } catch (e) {
      return false;
    }
  }

  /**
   * Mensaje en texto para un error de la acción `pedido` (SPEC §4). En todos
   * los casos no se cobró nada: el pago se hace recién en Mercado Pago.
   */
  function mensajeErrorPedido(codigo) {
    if (codigo === 'sin_stock') {
      return 'Una prenda de tu carrito se quedó sin stock mientras comprabas. Recargá la página para ver tu compra actualizada; no se te cobró nada.';
    }
    if (codigo === 'envio_invalido' || codigo === 'cp_invalido') {
      return 'Cambiaron las opciones de envío para tu código postal. Volvé a calcular el envío; no se te cobró nada.';
    }
    if (codigo === 'datos_invalidos') return 'Revisá tus datos y la dirección y probá de nuevo; no se te cobró nada.';
    if (codigo === 'demora') {
      return 'Mercado Pago tardó demasiado en responder y cortamos la espera. No se te cobró nada: tocá Pagar para probar de nuevo.';
    }
    return 'No pudimos abrir Mercado Pago. Probá de nuevo en un rato; no se te cobró nada.';
  }

  var api = {
    MAXIMOS: MAXIMOS,
    validarCampo: validarCampo,
    camposPedidos: camposPedidos,
    validar: validar,
    textoBoton: textoBoton,
    armarPedido: armarPedido,
    urlPagoValida: urlPagoValida,
    mensajeErrorPedido: mensajeErrorPedido
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    raiz.SisaCheckout = api;
  }
})(this);
