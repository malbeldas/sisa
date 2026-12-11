/**
 * Pantalla de ficha de prenda (issue #8). Lee el id de la URL
 * (prenda.html?id=P001), pide el catálogo al Apps Script (`?action=catalogo`,
 * SPEC §4) y muestra fotos, precio, colores, talles y medidas (#28: primero
 * el color, después el talle con el stock de ese color). "Agregar al carrito"
 * guarda en el navegador solo la variante y la cantidad (ver carrito-logica.js).
 *
 * Mientras carga (#49) se ve el esqueleto de la ficha (#esqueleto en
 * prenda.html) y "Cargando prenda…" solo para lector de pantalla; a los 8 s,
 * el aviso de demora. SisaEspera.pedir (#48) corta a los 30 s.
 *
 * Desde #50 el catálogo sale de catalogo-cache.js: si la visita ya lo tiene,
 * la ficha se ve al instante; si el refresco trae otro precio o stock, se
 * vuelve a dibujar conservando el color y el talle elegidos si siguen con
 * stock.
 *
 * #78: las fotos aparecen con un fundido al cargar y, en celular, debajo de
 * la galería un indicador "Foto 1 de 3" con puntos sigue al deslizamiento.
 */
(function () {
  'use strict';

  var F = window.SisaFicha;
  var C = window.SisaCarrito;
  var formatearPrecio = window.SisaCatalogo.formatearPrecio;

  var prenda = null;

  var el = {
    estado: document.getElementById('estado'),
    cargando: document.getElementById('cargando'),
    esqueleto: document.getElementById('esqueleto'),
    ficha: document.getElementById('ficha'),
    migas: document.getElementById('migas-actual'),
    fotos: document.getElementById('fotos'),
    nombre: document.getElementById('nombre'),
    precio: document.getElementById('precio'),
    form: document.getElementById('form-talle'),
    colores: document.getElementById('colores'),
    colorElegido: document.getElementById('color-elegido'),
    talles: document.getElementById('talles'),
    elegido: document.getElementById('talle-elegido'),
    boton: document.getElementById('agregar'),
    confirmacion: document.getElementById('confirmacion'),
    indicador: document.getElementById('galeria-indicador'),
    puntos: document.getElementById('galeria-puntos'),
    textoFoto: document.getElementById('galeria-texto'),
    seccionDescripcion: document.getElementById('seccion-descripcion'),
    descripcion: document.getElementById('descripcion')
  };

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function idDeLaUrl() {
    return new URLSearchParams(window.location.search).get('id');
  }

  /* Carrito en el navegador. Si el almacenamiento no está disponible (modo
     privado, bloqueado), se informa en vez de fallar en silencio. */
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
      return true;
    } catch (e) {
      return false;
    }
  }

  function marcado(nombre) {
    var input = el.form.querySelector('input[name="' + nombre + '"]:checked');
    return input ? input.value : '';
  }

  function actualizarBoton() {
    var color = marcado('color');
    var talle = marcado('talle');
    var estado = F.estadoBoton(prenda, color, talle);
    el.boton.disabled = !estado.habilitado;
    el.boton.textContent = estado.texto;
    el.colorElegido.textContent = color ? 'Color elegido: ' + color : '';
    var talleOk = F.opcionesTalle(prenda, color).some(function (o) { return o.talle === talle && o.disponible; });
    el.elegido.textContent = talleOk ? 'Talle elegido: ' + talle : '';
  }

  /* Vuelve a dibujar los talles con el stock del color elegido. Si el talle
     marcado no tiene stock en ese color, queda sin elegir. */
  function renderTalles() {
    var color = marcado('color');
    var talle = marcado('talle');
    var opciones = F.opcionesTalle(prenda, color);
    el.talles.replaceChildren.apply(el.talles, opciones.map(function (o) {
      return opcionChip('talle', o.talle, o.disponible, o.disponible && o.talle === talle);
    }));
  }

  function mostrarConfirmacion(texto, tipo) {
    el.confirmacion.textContent = texto;
    el.confirmacion.className = 'aviso' + (tipo ? ' aviso--' + tipo : '');
    el.confirmacion.hidden = false;
  }

  /* Chip de radio para color o talle. Sin stock: tachado, con "Sin stock" y
     sin poder elegirse. */
  function opcionChip(nombre, valor, disponible, elegido) {
    var label = crear('label', 'talle' + (disponible ? '' : ' talle--sin-stock'));
    var input = crear('input', 'visualmente-oculto');
    input.type = 'radio';
    input.name = nombre;
    input.value = valor;
    input.disabled = !disponible;
    input.checked = Boolean(elegido);
    label.appendChild(input);
    label.appendChild(crear('span', 'talle__chip' + (nombre === 'color' ? ' talle__chip--texto' : ''), valor));
    if (!disponible) label.appendChild(crear('span', 'talle__nota', 'Sin stock'));
    return label;
  }

  function foto(url, i) {
    var item = crear('li', 'fotos__item');
    var img = crear('img', 'fotos__img');
    img.src = url;
    img.alt = F.textoFoto(prenda, i);
    img.width = 800;
    img.height = 1000;
    img.decoding = 'async';
    if (i > 0) img.loading = 'lazy';
    img.classList.add('foto-carga');
    var lista = function () { img.classList.add('foto--lista'); };
    if (img.complete) lista();
    else {
      img.addEventListener('load', lista, { once: true });
      img.addEventListener('error', lista, { once: true });
    }
    item.appendChild(img);
    return item;
  }

  /* Indicador de la galería en celular: qué foto se ve de cuántas. Es texto
     para todos (no aria-live: no se anuncia en cada deslizamiento). */
  function marcarFoto() {
    var total = el.fotos.children.length;
    if (total < 2) return;
    var i = Math.min(total - 1, Math.round(el.fotos.scrollLeft / Math.max(1, el.fotos.clientWidth)));
    el.textoFoto.textContent = 'Foto ' + (i + 1) + ' de ' + total;
    Array.prototype.forEach.call(el.puntos.children, function (p, j) {
      p.classList.toggle('galeria__punto--activo', j === i);
    });
  }

  function armarIndicador(total) {
    el.indicador.hidden = total < 2;
    var puntos = [];
    for (var i = 0; i < total; i++) puntos.push(crear('span', 'galeria__punto'));
    el.puntos.replaceChildren.apply(el.puntos, total < 2 ? [] : puntos);
    marcarFoto();
  }

  function render(refresco) {
    var colorAntes = refresco ? marcado('color') : '';
    // Un chip con foco se redibuja: el foco vuelve al chip nuevo del mismo valor.
    var activo = refresco && el.form.contains(document.activeElement) && document.activeElement.name ? document.activeElement : null;
    var foco = activo ? { name: activo.name, value: activo.value } : null;
    document.title = prenda.nombre + ' | SISA';
    el.migas.textContent = prenda.nombre;
    el.migas.hidden = false;
    el.nombre.textContent = prenda.nombre;
    el.precio.textContent = formatearPrecio(prenda.precio);

    el.fotos.replaceChildren.apply(el.fotos, prenda.fotos.map(foto));
    if (prenda.fotos.length > 1) {
      // En celular las fotos se deslizan de costado: la lista recibe foco para moverla con el teclado.
      el.fotos.tabIndex = 0;
      el.fotos.setAttribute('aria-label', 'Fotos de ' + prenda.nombre + ' (' + prenda.fotos.length + ')');
    }
    armarIndicador(prenda.fotos.length);

    var inicial = F.colorInicial(prenda);
    var sigue = F.opcionesColor(prenda).some(function (o) { return o.color === colorAntes && o.disponible; });
    if (refresco && sigue) inicial = colorAntes;
    el.colores.replaceChildren.apply(el.colores, F.opcionesColor(prenda).map(function (o) {
      return opcionChip('color', o.color, o.disponible, o.color === inicial);
    }));
    renderTalles();

    el.seccionDescripcion.hidden = !prenda.descripcion;
    el.descripcion.textContent = prenda.descripcion || '';

    el.ficha.hidden = false;
    actualizarBoton();
    if (foco) {
      var chip = el.form.querySelector('input[name="' + foco.name + '"][value="' + CSS.escape(foco.value) + '"]');
      if (chip && !chip.disabled) chip.focus();
    }
    if (!refresco && window.SisaAnalitica) {
      window.SisaAnalitica.evento('view_item', { value: prenda.precio, lineas: [{ producto_id: prenda.id, nombre: prenda.nombre, precio: prenda.precio, cantidad: 1 }] });
    }
  }

  function agregar(evento) {
    evento.preventDefault();
    var color = marcado('color');
    var talle = marcado('talle');
    var opcion = F.opcionElegida(prenda, color, talle);
    if (!opcion) return;
    var items = leerCarrito();
    if (items === null) {
      mostrarConfirmacion('No pudimos guardar el carrito en este navegador. Revisá que no esté en modo privado.', 'error');
      return;
    }
    var r = C.agregar(items, prenda.id, opcion.varianteId, opcion.stock);
    if (r.resultado === 'agregado' && !guardarCarrito(r.items)) {
      mostrarConfirmacion('No pudimos guardar el carrito en este navegador. Revisá que no esté en modo privado.', 'error');
      return;
    }
    if (window.SisaCarritoPanel) window.SisaCarritoPanel.actualizarContador();
    mostrarConfirmacion(F.textoConfirmacion(prenda, color, talle, r.resultado), r.resultado === 'agregado' ? 'ok' : '');
    // #58: si se agregó, se abre el carrito de costado. Al cerrarlo, el
    // <dialog> devuelve el foco a "Agregar al carrito".
    if (r.resultado === 'agregado' && window.SisaAnalitica) {
      window.SisaAnalitica.evento('add_to_cart', { value: prenda.precio, lineas: [{ producto_id: prenda.id, nombre: prenda.nombre, color: color, talle: talle, precio: prenda.precio, cantidad: 1 }] });
    }
    if (r.resultado === 'agregado' && window.SisaCarritoPanel) window.SisaCarritoPanel.abrir();
  }

  function mostrarEstado(mensaje, accion) {
    el.estado.replaceChildren();
    el.estado.hidden = false;
    el.estado.appendChild(crear('p', 'estado__texto', mensaje));
    if (accion) el.estado.appendChild(accion);
  }

  function noEncontrada() {
    var link = crear('a', 'boton boton--secundario', 'Ver prendas');
    link.href = 'prendas.html';
    mostrarEstado('No encontramos esta prenda. Puede que ya no esté a la venta.', link);
  }

  function errorDeCarga() {
    terminarCarga();
    var boton = crear('button', 'boton boton--secundario', 'Reintentar');
    boton.type = 'button';
    boton.addEventListener('click', function () { cargar(); });
    mostrarEstado('No pudimos cargar la prenda. Probá de nuevo en un rato.', boton);
  }

  function mostrarCargando(texto, visible) {
    el.cargando.textContent = texto;
    el.cargando.classList.toggle('visualmente-oculto', !visible);
  }

  function terminarCarga() {
    el.esqueleto.hidden = true;
    el.cargando.textContent = '';
    el.cargando.classList.remove('visualmente-oculto');
  }

  function cargar() {
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    var id = idDeLaUrl();
    el.ficha.hidden = true;
    if (!id) return Promise.resolve(noEncontrada());
    if (!url) console.warn('SISA: falta apiUrl en js/config.js');
    el.estado.hidden = true;
    el.estado.replaceChildren();
    el.esqueleto.hidden = false;
    mostrarCargando('Cargando prenda…', false);
    var dibujada = false;
    return window.SisaCatalogoCache.obtener({
      alDemorar: function () { mostrarCargando('Está tardando más de lo normal…', true); },
      alDatos: function (prendas) {
        terminarCarga();
        prenda = F.buscarPrenda(prendas, id);
        if (!prenda) {
          el.ficha.hidden = true;
          return noEncontrada();
        }
        el.estado.hidden = true;
        render(dibujada);
        dibujada = true;
      },
      alError: errorDeCarga
    });
  }

  el.form.addEventListener('change', function (evento) {
    el.confirmacion.hidden = true;
    if (evento.target && evento.target.name === 'color') renderTalles();
    actualizarBoton();
  });
  el.form.addEventListener('submit', agregar);
  el.fotos.addEventListener('scroll', marcarFoto, { passive: true });
  cargar();
})();
