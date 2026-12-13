/**
 * Checkout (issue #11): datos de la clienta, envío, dirección si hace falta,
 * pago y resumen del pedido. Diseño: prompt 05-checkout de Figma Make.
 *
 * Las prendas, los precios y el envío salen del Apps Script (acciones
 * `catalogo` y `envio`, SPEC §4). El navegador guarda solo el carrito
 * ({ producto_id, variante_id, cantidad }) y la elección de envío ({ cp,
 * opcion }); los datos de la clienta no se guardan en el navegador ni se
 * escriben en la consola ni en la URL (SPEC §7.4). El total es informativo:
 * el servidor lo recalcula al crear el pedido (SPEC §7.1).
 *
 * Pagar (#48): mientras crea el pedido muestra el spinner y "Abriendo Mercado
 * Pago…", a los 8 s avisa que sigue en curso y a los 30 s corta con un error
 * ("no se te cobró nada": un pedido sin pago no reserva stock, SPEC §7.2). Si
 * la clienta vuelve de Mercado Pago con "atrás" y la página sale de la caché
 * del navegador, el botón vuelve a estar usable.
 *
 * Sin esperar el catálogo (#50): con prendas en el carrito, el formulario se
 * ve y se puede llenar enseguida y el envío se recalcula en paralelo. El
 * resumen sale del catálogo guardado en la visita (catalogo-cache.js) o, si
 * no hay, muestra un esqueleto y Pagar espera. Si el refresco trae otro
 * precio o stock, el resumen y el botón se vuelven a dibujar (no mientras se
 * está creando el pedido: el servidor recalcula igual, SPEC §7.1).
 *
 * Necesita config.js, catalogo-logica.js, carrito-logica.js,
 * envio-logica.js, espera.js, catalogo-cache.js, envio.js y
 * checkout-logica.js antes que este.
 */
(function () {
  'use strict';

  var C = window.SisaCarrito;
  var K = window.SisaCheckout;
  var W = window.SisaEspera;
  var formatearPrecio = window.SisaCatalogo.formatearPrecio;

  var estado = document.getElementById('estado');
  var contenedor = document.getElementById('checkout');
  var form = document.getElementById('form-checkout');
  var pagar = document.getElementById('pagar');
  var pagarEstado = document.getElementById('pagar-estado');
  var pagarEspera = document.getElementById('pagar-espera');
  var pagarError = document.getElementById('pagar-error');
  var avisos = document.getElementById('avisos');
  var direccion = document.getElementById('direccion');
  var direccionCp = document.getElementById('direccion-cp');
  var alternar = document.getElementById('resumen-alternar');
  var alternarTexto = document.getElementById('resumen-alternar-texto');
  var resumenContenido = document.getElementById('resumen-contenido');
  var resumenLineas = document.getElementById('resumen-lineas');
  var resumenMontos = document.getElementById('resumen-montos');

  var CAMPOS = ['nombre', 'email', 'telefono', 'dni', 'calle', 'numero', 'piso', 'localidad'];
  var tocados = {};
  var lineas = [];
  var items = [];
  var enviando = false;
  var llamadaPedido = null;
  var cpEnvio = null;
  var cargado = false;
  var medido = false;
  var envioRestaurado = false;
  var pendiente = null;

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function entrada(campo) {
    return document.getElementById(campo);
  }

  /* Almacenamiento. null = no disponible (modo privado o bloqueado). */
  function leerCarrito() {
    try {
      return C.leer(window.localStorage.getItem(C.CLAVE) || '[]');
    } catch (e) {
      return null;
    }
  }

  function guardarCarrito(nuevos) {
    try {
      window.localStorage.setItem(C.CLAVE, C.serializar(nuevos));
    } catch (e) {
      // Si no se puede guardar, la compra sigue con lo que se ve en pantalla.
    }
  }

  function mostrarEstado(mensaje, accion) {
    estado.replaceChildren(crear('p', 'estado__texto', mensaje));
    if (accion) estado.appendChild(accion);
    estado.hidden = false;
    contenedor.hidden = true;
  }

  function linkVerPrendas() {
    var link = crear('a', 'boton boton--secundario', 'Ver prendas');
    link.href = 'prendas.html';
    return link;
  }

  function aviso(texto, tipo) {
    var p = crear('p', 'aviso aviso--' + tipo, texto);
    if (tipo === 'error') p.setAttribute('role', 'alert');
    avisos.appendChild(p);
    return p;
  }

  /* Sección de envío: la misma del carrito, con la elección guardada. */
  var envio = window.SisaEnvioSeccion.crear({ sinTitulo: true, alCambiar: actualizar });
  document.getElementById('envio-lugar').appendChild(envio.nodo);
  envio.nodo.classList.add('envio--checkout');

  function leerDatos() {
    var datos = {};
    CAMPOS.forEach(function (c) { datos[c] = entrada(c).value; });
    return datos;
  }

  function mostrarErrorCampo(campo, mensaje) {
    var input = entrada(campo);
    var error = document.getElementById(campo + '-error');
    var ayuda = campo === 'telefono' ? 'telefono-ayuda' : '';
    if (mensaje) {
      error.textContent = mensaje;
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', (ayuda ? ayuda + ' ' : '') + error.id);
    } else {
      error.textContent = '';
      error.hidden = true;
      input.removeAttribute('aria-invalid');
      if (ayuda) input.setAttribute('aria-describedby', ayuda);
      else input.removeAttribute('aria-describedby');
    }
  }

  function subtotal() {
    return C.subtotal(lineas);
  }

  function filaMonto(nombre, valor, id, clase) {
    var fila = crear('p', 'resumen__fila' + (clase ? ' ' + clase : ''));
    fila.appendChild(crear('span', '', nombre));
    var monto = crear('span', 'resumen__monto', valor);
    monto.id = id;
    fila.appendChild(monto);
    return fila;
  }

  function dibujarLineas() {
    resumenLineas.replaceChildren();
    lineas.forEach(function (l) {
      var li = crear('li', 'resumen-linea');
      var img = crear('img', 'resumen-linea__foto');
      img.src = l.foto;
      img.alt = l.nombre;
      img.width = 64;
      img.height = 64;
      img.decoding = 'async';
      li.appendChild(img);
      var datos = crear('div', 'resumen-linea__datos');
      datos.appendChild(crear('p', 'resumen-linea__nombre', l.nombre));
      datos.appendChild(crear('p', 'resumen-linea__detalle', C.textoVariante(l) + ' · ' + (l.cantidad === 1 ? '1 unidad' : l.cantidad + ' unidades')));
      li.appendChild(datos);
      li.appendChild(crear('p', 'resumen-linea__precio', formatearPrecio(l.precio * l.cantidad)));
      resumenLineas.appendChild(li);
    });
  }

  /** Resumen esqueleto mientras llega el catálogo (#50). */
  function esqueletoResumen(cantidad) {
    var barra = function (clase, ancho) {
      var p = crear('p', clase);
      var b = crear('span', 'esqueleto esqueleto--texto');
      b.style.width = ancho;
      p.appendChild(b);
      return p;
    };
    resumenLineas.setAttribute('aria-hidden', 'true');
    resumenLineas.replaceChildren();
    for (var i = 0; i < Math.min(Math.max(cantidad, 1), 3); i++) {
      var li = crear('li', 'resumen-linea resumen-linea--esqueleto');
      li.appendChild(crear('span', 'esqueleto esqueleto--foto resumen-linea__foto'));
      var datos = crear('div', 'resumen-linea__datos');
      datos.appendChild(barra('resumen-linea__nombre', '70%'));
      datos.appendChild(barra('resumen-linea__detalle', '50%'));
      li.appendChild(datos);
      li.appendChild(barra('resumen-linea__precio', '56px'));
      resumenLineas.appendChild(li);
    }
    var cargando = crear('p', 'resumen__fila');
    cargando.appendChild(crear('span', 'visualmente-oculto', 'Cargando tu compra…'));
    var b = crear('span', 'esqueleto esqueleto--texto');
    b.style.width = '100%';
    b.setAttribute('aria-hidden', 'true');
    cargando.appendChild(b);
    resumenMontos.replaceChildren(cargando);
  }

  /** Recalcula resumen, dirección y botón con lo que hay en pantalla. */
  function actualizar() {
    var opcion = envio.elegida();
    if (!cargado) return actualizarSinResumen(opcion);
    var sub = subtotal();
    var total = window.SisaEnvio.total(sub, opcion);

    var filas = [filaMonto('Subtotal', formatearPrecio(sub), 'checkout-subtotal')];
    if (opcion) {
      filas.push(filaMonto('Envío', window.SisaEnvio.textoPrecio(opcion, formatearPrecio), 'checkout-envio'));
      filas.push(filaMonto('Total', formatearPrecio(total), 'checkout-total', 'resumen__fila--total'));
      // Moto a convenir (#30): no está en el total y se paga aparte.
      var nota = window.SisaEnvio.notaTotal(opcion);
      if (nota) {
        var aviso = crear('p', 'resumen__nota', nota);
        aviso.id = 'checkout-nota-envio';
        filas.push(aviso);
      }
    } else {
      filas.push(filaMonto('Envío', 'Elegí una opción', 'checkout-envio'));
    }
    resumenMontos.replaceChildren.apply(resumenMontos, filas);
    alternarTexto.textContent = (alternar.getAttribute('aria-expanded') === 'true' ? 'Ocultar resumen' : 'Ver resumen') +
      ' · ' + formatearPrecio(total === null ? sub : total);

    var conDomicilio = Boolean(opcion && opcion.domicilio);
    direccion.hidden = !conDomicilio;
    cpEnvio = envio.cp();
    direccionCp.textContent = cpEnvio || '';
    if (!conDomicilio) ['calle', 'numero', 'piso', 'localidad'].forEach(function (c) { mostrarErrorCampo(c, ''); });

    var r = K.validar(leerDatos(), opcion);
    // Solo se muestran los errores de los campos que ya tocó.
    K.camposPedidos(conDomicilio).forEach(function (c) {
      if (tocados[c]) mostrarErrorCampo(c, r.errores[c] || '');
    });
    if (!enviando) {
      pagar.textContent = K.textoBoton(r.faltan, total, formatearPrecio);
      pagar.setAttribute('aria-disabled', r.faltan.length ? 'true' : 'false');
    }
    return r;
  }

  /* Antes del catálogo: dirección y errores igual, sin montos y sin pagar. */
  function actualizarSinResumen(opcion) {
    var conDomicilio = Boolean(opcion && opcion.domicilio);
    direccion.hidden = !conDomicilio;
    cpEnvio = envio.cp();
    direccionCp.textContent = cpEnvio || '';
    if (!conDomicilio) ['calle', 'numero', 'piso', 'localidad'].forEach(function (c) { mostrarErrorCampo(c, ''); });
    var r = K.validar(leerDatos(), opcion);
    K.camposPedidos(conDomicilio).forEach(function (c) {
      if (tocados[c]) mostrarErrorCampo(c, r.errores[c] || '');
    });
    alternarTexto.textContent = alternar.getAttribute('aria-expanded') === 'true' ? 'Ocultar resumen' : 'Ver resumen';
    pagar.textContent = 'Cargando tu compra…';
    pagar.setAttribute('aria-disabled', 'true');
    return { faltan: ['compra'].concat(r.faltan), errores: r.errores };
  }

  // Si la clienta sale del campo para tocar "Pagar", el error del campo no se
  // dibuja en el blur: correría el botón hacia abajo y el toque se perdería.
  // El submit muestra todos los errores juntos.
  var pulsandoPagar = false;
  pagar.addEventListener('pointerdown', function () { pulsandoPagar = true; });
  window.addEventListener('pointerup', function () {
    window.setTimeout(function () { pulsandoPagar = false; }, 0);
  });

  /* Sugerencia de email mal tipeado (#57): no bloquea el pago. */
  var sugerencia = document.getElementById('email-sugerencia');

  function ocultarSugerencia() {
    sugerencia.replaceChildren();
  }

  function mostrarSugerencia() {
    var sugerido = K.sugerirEmail(entrada('email').value);
    if (!sugerido) { ocultarSugerencia(); return; }
    // Si ya se ve la misma, no se redibuja: un toque en curso sobre el botón se perdería.
    if (sugerencia.dataset.sugerido === sugerido && sugerencia.childNodes.length) return;
    sugerencia.dataset.sugerido = sugerido;
    var p = crear('p', 'campo__sugerencia-texto', '¿Quisiste decir ');
    p.appendChild(crear('strong', '', sugerido));
    p.appendChild(document.createTextNode('?'));
    var boton = crear('button', 'boton boton--secundario campo__sugerencia-boton', 'Sí, corregir');
    boton.type = 'button';
    boton.addEventListener('click', function () {
      entrada('email').value = sugerido;
      ocultarSugerencia();
      actualizar();
      entrada('email').focus();
    });
    sugerencia.replaceChildren(p, boton);
  }

  entrada('email').addEventListener('input', ocultarSugerencia);

  CAMPOS.forEach(function (c) {
    var input = entrada(c);
    input.addEventListener('blur', function (e) {
      if (input.value.trim() !== '') tocados[c] = true;
      if (pulsandoPagar || e.relatedTarget === pagar) return;
      if (tocados[c]) actualizar();
      // Si el foco va al botón de la sugerencia, no se redibuja: el toque se perdería.
      if (c === 'email' && !sugerencia.contains(e.relatedTarget)) mostrarSugerencia();
    });
    input.addEventListener('input', function () { actualizar(); });
    // Enter en un campo no paga: solo el botón (el envío implícito del formulario lo tomaría como "Pagar").
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') e.preventDefault();
    });
  });

  alternar.addEventListener('click', function () {
    var abierto = alternar.getAttribute('aria-expanded') === 'true';
    alternar.setAttribute('aria-expanded', abierto ? 'false' : 'true');
    resumenContenido.classList.toggle('resumen-pedido__contenido--abierto', !abierto);
    actualizar();
  });

  function mostrarEspera(texto) {
    pagarEspera.textContent = texto;
  }

  /** Deja Pagar como antes de tocarlo (sin aviso de error). */
  function soltarPagar() {
    if (llamadaPedido) llamadaPedido.cancelar();
    llamadaPedido = null;
    enviando = false;
    pagarEstado.textContent = '';
    mostrarEspera('');
    W.listo(pagar);
    if (pendiente) {
      var p = pendiente;
      pendiente = null;
      conCatalogo(p.prendas, p.guardados, p.persistir);
    }
  }

  // El error de Pagar va debajo del botón, donde está mirando la clienta.
  function errorPago(codigo) {
    soltarPagar();
    // Un refresco aplicado al soltar pudo dejar el carrito sin prendas (ya se ve el estado).
    if (contenedor.hidden) return;
    var p = crear('p', 'aviso aviso--error', K.mensajeErrorPedido(typeof codigo === 'string' ? codigo : ''));
    p.setAttribute('role', 'alert');
    pagarError.replaceChildren(p);
    actualizar();
    pagar.focus();
  }

  /* #78 (D14): lo que se ve al tocar Pagar, para el resumen de pedido.html.
     Solo prendas, envío y montos: nunca datos de la clienta (SPEC §7.4). */
  function guardarResumen(opcion) {
    var P = window.SisaPedido;
    if (!P || !opcion) return;
    var t = window.SisaEnvio.textos(opcion, formatearPrecio);
    var envioTexto = { nombre: t.nombre, precio: t.precio, aConvenir: window.SisaEnvio.aConvenir(opcion) };
    try {
      window.sessionStorage.setItem(P.CLAVE_RESUMEN, P.armarResumen(lineas, envioTexto, window.SisaEnvio.total(subtotal(), opcion), formatearPrecio, Date.now()));
    } catch (e) { /* sin almacenamiento, pedido.html no muestra el resumen */ }
  }

  function enviarPedido() {
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    var opcion = envio.elegida();
    var pedido = K.armarPedido(items, { cp: cpEnvio, opcion: opcion }, leerDatos());
    avisos.replaceChildren();
    pagarError.replaceChildren();
    enviando = true;
    // #61: prendas y total para medir la compra en pedido.html (sin datos de la clienta).
    if (window.SisaAnalitica) {
      var totalCompra = window.SisaEnvio.total(subtotal(), opcion);
      window.SisaAnalitica.guardarCompra(lineas, totalCompra === null ? subtotal() : totalCompra);
    }
    guardarResumen(opcion);
    W.cargando(pagar, 'Abriendo Mercado Pago…');
    pagarEstado.textContent = 'Abriendo Mercado Pago…';
    if (!url) {
      console.warn('SISA: falta apiUrl en js/config.js');
      return Promise.resolve(errorPago());
    }
    // text/plain evita la consulta previa de CORS, que Apps Script no responde.
    var llamada = W.pedir(url + '?action=pedido', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(pedido)
    }, {
      alDemorar: function () {
        if (llamadaPedido === llamada) mostrarEspera('Seguimos preparando tu pago. No cierres esta página.');
      }
    });
    llamadaPedido = llamada;
    return llamada.promesa
      .then(function (datos) {
        if (llamadaPedido !== llamada) return;
        if (datos && datos.ok && K.urlPagoValida(datos.url_pago)) {
          // El botón sigue cargando hasta que se va la página.
          llamadaPedido = null;
          window.location.assign(datos.url_pago);
          return;
        }
        errorPago(datos && !datos.ok ? datos.error : '');
      })
      .catch(function (e) {
        if (llamadaPedido !== llamada) return;
        errorPago(e && e.corte ? 'demora' : '');
      });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (enviando || !cargado) return;
    K.camposPedidos(Boolean(envio.elegida() && envio.elegida().domicilio)).forEach(function (c) { tocados[c] = true; });
    var r = actualizar();
    if (r.faltan.length) {
      var primero = K.camposPedidos(true).filter(function (c) { return r.errores[c]; })[0];
      // Sin envío elegido se marca el grupo de opciones o el código postal (#99);
      // el foco va al primer dato con error y, si no hay, al envío.
      envio.marcarFalta(!primero);
      if (primero) entrada(primero).focus();
      return;
    }
    enviarPedido();
  });

  /** Cruza el carrito con el catálogo y dibuja el resumen. `persistir` =
      guardar los ajustes en el carrito: solo con el catálogo del servidor,
      nunca con el guardado en la visita, que puede estar viejo (#50). */
  function conCatalogo(prendas, guardados, persistir) {
    var r = C.armarLineas(guardados, prendas);
    var sinStock = r.lineas.filter(function (l) { return !l.disponible; });
    var ajustadas = r.lineas.filter(function (l) { return l.ajustada; });
    lineas = r.lineas.filter(function (l) { return l.disponible; });
    // Lo que no tiene stock sale del carrito: no se puede comprar.
    items = r.items.filter(function (it) {
      return lineas.some(function (l) { return l.variante_id === it.variante_id; });
    });
    if (persistir && C.serializar(items) !== C.serializar(guardados)) guardarCarrito(items);
    if (!lineas.length) {
      cargado = false;
      return mostrarEstado('Las prendas de tu carrito se quedaron sin stock.', linkVerPrendas());
    }

    avisos.replaceChildren();
    if (sinStock.length) {
      aviso(sinStock.length === 1
        ? 'Una prenda de tu carrito se quedó sin stock y la sacamos.'
        : sinStock.length + ' prendas de tu carrito se quedaron sin stock y las sacamos.', 'info');
    }
    ajustadas.forEach(function (l) {
      aviso('Bajamos ' + l.nombre + (l.color ? ', ' + l.color : '') + ', talle ' + l.talle + ', a ' + l.cantidad + ': no hay más unidades.', 'info');
    });
    resumenLineas.removeAttribute('aria-hidden');
    dibujarLineas();
    estado.hidden = true;
    contenedor.hidden = false;
    cargado = true;
    if (!medido && window.SisaAnalitica) {
      medido = true;
      window.SisaAnalitica.evento('begin_checkout', { value: subtotal(), lineas: lineas });
    }
    actualizar();
  }

  function cargar() {
    var guardados = leerCarrito();
    if (guardados === null) {
      return Promise.resolve(mostrarEstado('No pudimos leer el carrito en este navegador. Revisá que no esté en modo privado.'));
    }
    if (guardados.length === 0) return Promise.resolve(mostrarEstado('Tu carrito está vacío', linkVerPrendas()));

    if (!(window.SISA_CONFIG && window.SISA_CONFIG.apiUrl)) {
      console.warn('SISA: falta apiUrl en js/config.js');
    }
    var reintentar = crear('button', 'boton boton--secundario', 'Reintentar');
    reintentar.type = 'button';
    reintentar.addEventListener('click', function () { cargar(); });

    // El formulario se ve y se llena mientras llega el catálogo.
    cargado = false;
    esqueletoResumen(guardados.length);
    estado.hidden = true;
    contenedor.hidden = false;
    actualizar();
    // El envío guardado se recalcula en paralelo, una sola vez.
    if (!envioRestaurado) {
      envioRestaurado = true;
      envio.restaurar();
    }
    return window.SisaCatalogoCache.obtener({
      alDatos: function (prendas, info) {
        // Con Pagar en curso no se toca nada (el servidor recalcula igual):
        // se dibuja cuando Pagar se suelta, si el pedido no siguió.
        if (enviando) {
          pendiente = { prendas: prendas, guardados: guardados, persistir: !info.guardado };
          return;
        }
        // Siempre sobre lo guardado al abrir: un refresco puede devolver lo que sacó el anterior.
        conCatalogo(prendas, guardados, !info.guardado);
      },
      // El servidor confirmó lo guardado: igual, pero ahora sí se guardan los ajustes.
      alConfirmado: function (prendas) {
        if (enviando) {
          pendiente = { prendas: prendas, guardados: guardados, persistir: true };
          return;
        }
        conCatalogo(prendas, guardados, true);
      },
      alError: function () {
        mostrarEstado('No pudimos cargar tu compra. Probá de nuevo en un rato.', reintentar);
      }
    });
  }

  // Volver con "atrás" desde Mercado Pago puede restaurar la página tal como
  // quedó (bfcache), con Pagar cargando: se suelta y se recalcula.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted || !enviando) return;
    soltarPagar();
    pagarError.replaceChildren();
    actualizar();
  });

  cargar();
})();
