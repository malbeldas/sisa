/**
 * Carrito (issue #9): botón del header con la cantidad y panel "Tu carrito".
 * Panel lateral en escritorio y pantalla completa en celular (sisa.css, .panel).
 *
 * En el navegador se guarda solo { producto_id, variante_id, cantidad }
 * (carrito-logica.js). Nombre, foto, color, talle, precio y stock salen del
 * catálogo (`?action=catalogo`, SPEC §4). Desde #50, si la visita ya lo tiene
 * guardado (catalogo-cache.js) el panel se abre al instante con eso y se
 * vuelve a dibujar si el refresco trae otro precio o stock; si no, muestra
 * líneas esqueleto. El subtotal es informativo: el servidor recalcula todo al
 * crear el pedido (SPEC §7.1).
 *
 * Issue #11: "Iniciar compra" lleva a checkout.html; prendas.html#carrito
 * abre el panel al cargar (link "Modificar el carrito" del checkout).
 *
 * Issue #10: debajo de las prendas va el cálculo del envío por código postal
 * (envio.js) y el resumen suma subtotal, envío y total, todos informativos.
 *
 * Necesita en la página: #abrir-carrito (botón del header) y los scripts
 * config.js, catalogo-logica.js, carrito-logica.js, envio-logica.js,
 * espera.js, catalogo-cache.js y envio.js antes que este.
 */
(function () {
  'use strict';

  var C = window.SisaCarrito;
  var formatearPrecio = window.SisaCatalogo.formatearPrecio;

  var boton = document.getElementById('abrir-carrito');
  if (!boton) return;
  var cantidadBoton = boton.querySelector('.carrito-boton__cantidad');

  var prendas = null;
  // Con un catálogo guardado (puede estar viejo, #50) no se guardan ajustes
  // de cantidad ni de stock: se guardan cuando llega el del servidor.
  var prendasGuardadas = false;
  var pedidoEnCurso = 0;
  var ultimasLineas = [];

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  /* Almacenamiento. null = no disponible (modo privado o bloqueado). */
  function leerCarrito() {
    try {
      return C.leer(window.localStorage.getItem(C.CLAVE) || '[]');
    } catch (e) {
      return null;
    }
  }

  function guardarCarrito(items) {
    try {
      window.localStorage.setItem(C.CLAVE, C.serializar(items));
    } catch (e) {
      return false;
    }
    actualizarContador();
    return true;
  }

  /* #78: el número del botón late una vez cuando cambia (no al cargar la página). */
  function actualizarContador() {
    var items = leerCarrito() || [];
    var n = C.cantidadTotal(items);
    var antes = cantidadBoton.getAttribute('data-cantidad');
    cantidadBoton.setAttribute('data-cantidad', String(n));
    if (antes !== null && antes !== String(n)) {
      cantidadBoton.classList.remove('carrito-boton__cantidad--cambio');
      void cantidadBoton.offsetWidth; // reinicia la animación si cambia dos veces seguidas
      cantidadBoton.classList.add('carrito-boton__cantidad--cambio');
    }
    cantidadBoton.textContent = String(n);
    boton.setAttribute('aria-label', 'Carrito, ' + C.textoCantidad(n));
  }

  /* Panel: se arma una sola vez con <dialog>, que encierra el foco, cierra
     con Escape y devuelve el foco al botón del header. */
  var panel = crear('dialog', 'panel');
  panel.id = 'carrito';
  panel.setAttribute('aria-labelledby', 'carrito-titulo');

  var interior = crear('div', 'panel__interior');
  var cabecera = crear('div', 'panel__cabecera');
  var titulo = crear('h2', 'panel__titulo', 'Tu carrito');
  titulo.id = 'carrito-titulo';
  titulo.tabIndex = -1;
  var cerrar = crear('button', 'panel__cerrar', 'Cerrar');
  cerrar.type = 'button';
  cabecera.appendChild(titulo);
  cabecera.appendChild(cerrar);

  var anuncio = crear('p', 'visualmente-oculto');
  anuncio.setAttribute('role', 'status');
  anuncio.setAttribute('aria-live', 'polite');

  var cuerpo = crear('div', 'panel__cuerpo');
  var pie = crear('div', 'panel__pie');

  interior.appendChild(cabecera);
  interior.appendChild(anuncio);
  interior.appendChild(cuerpo);
  interior.appendChild(pie);
  panel.appendChild(interior);
  document.body.appendChild(panel);

  var envio = window.SisaEnvioSeccion.crear({
    alCambiar: function () { resumen(ultimasLineas); },
    alMostrarOpciones: mostrarOpciones
  });

  /**
   * #73: en celulares bajos el pie fijo del panel tapa las opciones recién
   * calculadas. Desplaza solo el cuerpo del panel (no la página) para que se
   * vean todas o, si no entran, la leyenda y las primeras. Con "reducir
   * movimiento", el salto es instantáneo.
   */
  function mostrarOpciones(grupo) {
    var MARGEN = 16;
    var caja = cuerpo.getBoundingClientRect();
    var g = grupo.getBoundingClientRect();
    var arriba = g.top - caja.top - MARGEN;
    var abajo = g.bottom - caja.bottom + MARGEN;
    var delta = 0;
    if (g.height + 2 * MARGEN > caja.height || arriba < 0) delta = arriba;
    else if (abajo > 0) delta = abajo;
    if (!delta) return;
    var reducir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cuerpo.scrollBy({ top: delta, behavior: reducir ? 'auto' : 'smooth' });
  }

  function anunciar(texto) {
    anuncio.textContent = '';
    // El cambio en dos pasos hace que el lector de pantalla repita un texto igual.
    window.setTimeout(function () { anuncio.textContent = texto; }, 50);
  }

  function enPaginaDePrendas() {
    return /\/prendas\.html$/.test(window.location.pathname);
  }

  function linkVerPrendas() {
    var link = crear('a', 'boton boton--secundario', 'Ver prendas');
    link.href = 'prendas.html';
    link.addEventListener('click', function (e) {
      if (enPaginaDePrendas()) {
        e.preventDefault();
        cerrarPanel();
      }
    });
    return link;
  }

  function mostrarEstado(mensaje, accion) {
    var caja = crear('div', 'panel__estado');
    caja.appendChild(crear('p', 'estado__texto', mensaje));
    if (accion) caja.appendChild(accion);
    cuerpo.replaceChildren(caja);
    pie.replaceChildren();
  }

  function vacio() {
    mostrarEstado('Tu carrito está vacío', linkVerPrendas());
  }

  function errorDeCarga() {
    var reintentar = crear('button', 'boton boton--secundario', 'Reintentar');
    reintentar.type = 'button';
    reintentar.addEventListener('click', function () { cargar(); });
    mostrarEstado('No pudimos cargar tu carrito. Probá de nuevo en un rato.', reintentar);
  }

  function sinAlmacenamiento() {
    mostrarEstado('No pudimos leer el carrito en este navegador. Revisá que no esté en modo privado.');
  }

  /* Nombre para lectores de pantalla: "Remera, Negro, talle M". Sin color o
     talle (variante que ya no está), se omiten en vez de quedar vacíos. */
  function etiqueta(linea) {
    var partes = [linea.nombre];
    if (linea.color) partes.push(linea.color);
    if (linea.talle) partes.push('talle ' + linea.talle);
    return partes.join(', ');
  }

  function botonCantidad(texto, accion, linea, deshabilitado) {
    var b = crear('button', 'cantidad__boton', texto);
    b.type = 'button';
    b.disabled = deshabilitado;
    b.dataset.accion = accion;
    b.dataset.variante = linea.variante_id;
    b.setAttribute('aria-label', (accion === 'sumar' ? 'Sumar una unidad de ' : 'Restar una unidad de ') + etiqueta(linea));
    return b;
  }

  function lineaDisponible(linea, item) {
    var datos = item.querySelector('.linea__datos');

    var grupo = crear('div', 'cantidad');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Cantidad de ' + etiqueta(linea));
    grupo.appendChild(botonCantidad('−', 'restar', linea, linea.cantidad <= 1));
    var numero = crear('span', 'cantidad__numero', String(linea.cantidad));
    grupo.appendChild(numero);
    grupo.appendChild(botonCantidad('+', 'sumar', linea, linea.cantidad >= linea.stock));
    datos.appendChild(grupo);

    if (linea.ajustada) {
      datos.appendChild(crear('p', 'linea__nota', 'Bajamos la cantidad a ' + linea.cantidad + ': no hay más unidades en este color y talle.'));
    } else if (linea.cantidad >= linea.stock) {
      datos.appendChild(crear('p', 'linea__nota', 'No hay más unidades en este color y talle.'));
    }
  }

  function lineaItem(linea) {
    var item = crear('li', 'linea' + (linea.disponible ? '' : ' linea--no-disponible'));

    if (linea.foto) {
      var img = crear('img', 'linea__foto');
      img.src = linea.foto;
      img.alt = linea.nombre;
      img.width = 96;
      img.height = 96;
      img.decoding = 'async';
      item.appendChild(img);
    } else {
      item.appendChild(crear('div', 'linea__foto'));
    }

    var datos = crear('div', 'linea__datos');
    item.appendChild(datos);

    if (linea.nombre) {
      var nombre = crear('p', 'linea__nombre');
      var link = crear('a', '', linea.nombre);
      link.href = 'prenda.html?id=' + encodeURIComponent(linea.producto_id);
      nombre.appendChild(link);
      datos.appendChild(nombre);
    } else {
      datos.appendChild(crear('p', 'linea__nombre', 'Prenda que ya no está a la venta'));
    }

    if (linea.talle) datos.appendChild(crear('p', 'linea__talle', C.textoVariante(linea)));

    if (linea.disponible) {
      datos.appendChild(crear('p', 'linea__precio', formatearPrecio(linea.precio)));
      lineaDisponible(linea, item);
    } else {
      datos.appendChild(crear('p', 'linea__aviso', 'Sin stock: quitala del carrito.'));
    }

    var quitar = crear('button', 'boton-link linea__quitar', 'Quitar');
    quitar.type = 'button';
    quitar.dataset.accion = 'quitar';
    quitar.dataset.variante = linea.variante_id;
    quitar.setAttribute('aria-label', 'Quitar ' + (linea.nombre ? etiqueta(linea) : 'la prenda que ya no está a la venta'));
    datos.appendChild(quitar);

    return item;
  }

  function filaResumen(nombre, valor, id, clase) {
    var fila = crear('p', 'resumen__fila' + (clase ? ' ' + clase : ''));
    fila.appendChild(crear('span', '', nombre));
    var monto = crear('span', 'resumen__monto', valor);
    monto.id = id;
    fila.appendChild(monto);
    return fila;
  }

  /** Subtotal, envío y total: informativos, el servidor recalcula todo (SPEC §7.1). */
  function resumen(lineas) {
    var subtotal = C.subtotal(lineas);
    var opcion = envio.elegida();
    var filas = [filaResumen('Subtotal', formatearPrecio(subtotal), 'carrito-subtotal')];
    if (opcion) {
      filas.push(filaResumen('Envío', window.SisaEnvio.textoPrecio(opcion, formatearPrecio), 'carrito-envio'));
      filas.push(filaResumen('Total', formatearPrecio(window.SisaEnvio.total(subtotal, opcion)), 'carrito-total', 'resumen__fila--total'));
      // Moto a convenir (#30): no está en el total y se paga aparte.
      var nota = window.SisaEnvio.notaTotal(opcion);
      if (nota) {
        var aviso = crear('p', 'resumen__nota', nota);
        aviso.id = 'carrito-nota-envio';
        filas.push(aviso);
      }
    } else {
      filas.push(filaResumen('Envío', 'Elegí una opción', 'carrito-envio'));
    }

    // Issue #11: el checkout. Con prendas sin stock no se puede seguir (el botón dice por qué).
    var sinStock = lineas.some(function (l) { return !l.disponible; });
    var iniciar;
    if (sinStock) {
      iniciar = crear('button', 'boton boton--primario', 'Quitá las prendas sin stock para seguir');
      iniciar.type = 'button';
      iniciar.disabled = true;
    } else {
      iniciar = crear('a', 'boton boton--primario panel__iniciar', 'Iniciar compra');
      iniciar.href = 'checkout.html';
    }
    filas.push(iniciar);

    var seguir = crear('button', 'boton-link', 'Seguir comprando');
    seguir.type = 'button';
    seguir.addEventListener('click', function () { cerrarPanel(); });

    filas.push(seguir);
    pie.replaceChildren.apply(pie, filas);
  }

  /** Dibuja el carrito con el catálogo ya cargado. Devuelve las líneas. */
  function render() {
    var items = leerCarrito();
    if (items === null) return sinAlmacenamiento();
    if (items.length === 0) return vacio();

    var r = C.armarLineas(items, prendas);
    if (!prendasGuardadas && C.serializar(r.items) !== C.serializar(items)) guardarCarrito(r.items);

    var lista = crear('ul', 'lineas');
    lista.setAttribute('aria-label', 'Prendas en tu carrito');
    r.lineas.forEach(function (l) { lista.appendChild(lineaItem(l)); });
    // La sección de envío se crea una vez y se vuelve a poner: guarda lo calculado.
    cuerpo.replaceChildren(lista, envio.nodo);
    ultimasLineas = r.lineas;
    resumen(r.lineas);
    return r.lineas;
  }

  function buscarLinea(lineas, varianteId) {
    for (var i = 0; i < lineas.length; i++) {
      if (lineas[i].variante_id === varianteId) return lineas[i];
    }
    return null;
  }

  function enfocarCantidad(varianteId, preferida) {
    var otra = preferida === 'sumar' ? 'restar' : 'sumar';
    var candidatos = [preferida, otra].map(function (a) {
      return cuerpo.querySelector('[data-accion="' + a + '"][data-variante="' + CSS.escape(varianteId) + '"]');
    });
    for (var i = 0; i < candidatos.length; i++) {
      if (candidatos[i] && !candidatos[i].disabled) return candidatos[i].focus();
    }
    titulo.focus();
  }

  cuerpo.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-accion]');
    if (!b || b.disabled) return;
    var items = leerCarrito();
    if (items === null) return sinAlmacenamiento();
    var r = C.armarLineas(items, prendas);
    var linea = buscarLinea(r.lineas, b.dataset.variante);
    if (!linea) return;
    // Con catálogo guardado, los ajustes de las otras líneas no se guardan.
    var base = prendasGuardadas ? items : r.items;

    var accion = b.dataset.accion;
    if (accion === 'quitar') {
      if (!guardarCarrito(C.quitar(base, linea.variante_id))) return sinAlmacenamiento();
      render();
      anunciar('Quitaste ' + (linea.nombre ? etiqueta(linea) : 'la prenda') + ' del carrito.');
      titulo.focus();
      return;
    }

    var nueva = linea.cantidad + (accion === 'sumar' ? 1 : -1);
    var nuevos = C.cambiarCantidad(base, linea.variante_id, nueva, linea.stock);
    if (!guardarCarrito(nuevos)) return sinAlmacenamiento();
    var lineas = render();
    var actual = buscarLinea(lineas || [], linea.variante_id);
    if (actual) anunciar('Cantidad de ' + etiqueta(actual) + ': ' + actual.cantidad + '.');
    enfocarCantidad(linea.variante_id, accion);
  });

  /** Mientras llega el catálogo: de 1 a 3 líneas esqueleto (#50). */
  function esqueleto(cantidad) {
    var lista = crear('ul', 'lineas');
    lista.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < Math.min(Math.max(cantidad, 1), 3); i++) {
      var item = crear('li', 'linea linea--esqueleto');
      item.appendChild(crear('span', 'esqueleto esqueleto--foto linea__foto'));
      var datos = crear('div', 'linea__datos');
      [['linea__nombre', '70%'], ['linea__talle', '45%'], ['linea__precio', '30%']].forEach(function (f) {
        var p = crear('p', f[0]);
        var barra = crear('span', 'esqueleto esqueleto--texto');
        barra.style.width = f[1];
        p.appendChild(barra);
        datos.appendChild(p);
      });
      item.appendChild(datos);
      lista.appendChild(item);
    }
    cuerpo.replaceChildren(crear('p', 'visualmente-oculto', 'Cargando tu carrito…'), lista);
    cuerpo.setAttribute('aria-busy', 'true');
    pie.replaceChildren();
  }

  /* Un redibujo por el refresco no debe sacarle el foco a la clienta: si
     estaba en el envío (mismo nodo, se vuelve a poner) se le devuelve; si
     estaba en una línea, va al mismo botón de la línea nueva. */
  function redibujarConFoco() {
    var activo = cuerpo.contains(document.activeElement) ? document.activeElement : null;
    var accion = activo && activo.dataset ? activo.dataset.accion : null;
    var variante = accion ? activo.dataset.variante : null;
    var lineas = render();
    if (!activo) return lineas;
    if (activo.isConnected && !accion) {
      activo.focus();
    } else {
      var mismo = accion && cuerpo.querySelector('[data-accion="' + accion + '"][data-variante="' + CSS.escape(variante) + '"]');
      if (mismo && !mismo.disabled) mismo.focus();
      else titulo.focus();
    }
    return lineas;
  }

  function cargar() {
    var items = leerCarrito();
    if (items === null) return Promise.resolve(sinAlmacenamiento());
    if (items.length === 0) return Promise.resolve(vacio());

    if (!(window.SISA_CONFIG && window.SISA_CONFIG.apiUrl)) {
      console.warn('SISA: falta apiUrl en js/config.js');
    }
    var numero = ++pedidoEnCurso;
    var dibujado = false;
    esqueleto(items.length);
    return window.SisaCatalogoCache.obtener({
      alDatos: function (datos, info) {
        if (numero !== pedidoEnCurso) return;
        prendas = datos;
        prendasGuardadas = info.guardado;
        cuerpo.removeAttribute('aria-busy');
        var lineas = dibujado ? redibujarConFoco() : render();
        // El envío se recalcula una vez por apertura, con la primera versión.
        if (lineas && !dibujado) envio.restaurar();
        dibujado = true;
      },
      // El servidor confirmó lo guardado: los ajustes ya se pueden guardar.
      alConfirmado: function () {
        if (numero !== pedidoEnCurso) return;
        prendasGuardadas = false;
        var actuales = leerCarrito();
        if (!actuales || !prendas) return;
        var r = C.armarLineas(actuales, prendas);
        if (C.serializar(r.items) !== C.serializar(actuales)) guardarCarrito(r.items);
      },
      alError: function () {
        if (numero !== pedidoEnCurso) return;
        cuerpo.removeAttribute('aria-busy');
        errorDeCarga();
      }
    });
  }

  /* #78: al cerrar, el panel sale hacia la derecha (200 ms) y recién después
     se cierra el <dialog>, que devuelve el foco al botón que lo abrió. Con
     "reducir movimiento" se cierra en el acto. */
  var salida = null;
  function sinMovimiento() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function terminarSalida() {
    if (!salida) return;
    window.clearTimeout(salida.corte);
    panel.removeEventListener('animationend', salida.alTerminar);
    panel.classList.remove('panel--saliendo');
    salida = null;
  }

  function cerrarPanel() {
    if (!panel.open || salida) return;
    if (sinMovimiento()) { panel.close(); return; }
    var alTerminar = function (e) {
      if (e && e.target !== panel) return;
      terminarSalida();
      panel.close();
    };
    // Por si el navegador no avisa el fin de la animación.
    salida = { alTerminar: alTerminar, corte: window.setTimeout(alTerminar, 400) };
    panel.addEventListener('animationend', alTerminar);
    panel.classList.add('panel--saliendo');
  }

  function abrir() {
    terminarSalida();
    if (!panel.open) panel.showModal();
    titulo.focus();
    return cargar();
  }

  boton.addEventListener('click', abrir);
  cerrar.addEventListener('click', cerrarPanel);
  // Escape también sale con la animación.
  panel.addEventListener('cancel', function (e) {
    if (sinMovimiento()) return;
    e.preventDefault();
    cerrarPanel();
  });
  // Si el <dialog> se cierra por otro lado, no queda nada a medio salir.
  panel.addEventListener('close', terminarSalida);
  // Un toque en el fondo, fuera del panel, lo cierra.
  panel.addEventListener('click', function (e) {
    if (e.target === panel) cerrarPanel();
  });
  // Otra pestaña cambió el carrito.
  window.addEventListener('storage', function (e) {
    if (e.key !== C.CLAVE) return;
    actualizarContador();
    if (panel.open && prendas) render();
  });

  actualizarContador();
  // "Modificar el carrito" del checkout llega con #carrito: abre el panel.
  if (window.location.hash === '#carrito') abrir();

  window.SisaCarritoPanel = { abrir: abrir, actualizarContador: actualizarContador };
})();
