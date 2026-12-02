/**
 * Pantalla de ficha de prenda (issue #8). Lee el id de la URL
 * (prenda.html?id=P001), pide el catálogo al Apps Script (`?action=catalogo`,
 * SPEC §4) y muestra fotos, precio, talles y medidas. "Agregar al carrito"
 * guarda en el navegador solo la variante y la cantidad (ver carrito-logica.js).
 */
(function () {
  'use strict';

  var F = window.SisaFicha;
  var C = window.SisaCarrito;
  var formatearPrecio = window.SisaCatalogo.formatearPrecio;

  var prenda = null;

  var el = {
    estado: document.getElementById('estado'),
    ficha: document.getElementById('ficha'),
    migas: document.getElementById('migas-actual'),
    fotos: document.getElementById('fotos'),
    nombre: document.getElementById('nombre'),
    precio: document.getElementById('precio'),
    form: document.getElementById('form-talle'),
    talles: document.getElementById('talles'),
    elegido: document.getElementById('talle-elegido'),
    boton: document.getElementById('agregar'),
    confirmacion: document.getElementById('confirmacion'),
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

  function talleActual() {
    var marcado = el.form.querySelector('input[name="talle"]:checked');
    return marcado ? marcado.value : '';
  }

  function actualizarBoton() {
    var talle = talleActual();
    var estado = F.estadoBoton(prenda, talle);
    el.boton.disabled = !estado.habilitado;
    el.boton.textContent = estado.texto;
    el.elegido.textContent = F.opcionElegida(prenda, talle) ? 'Talle elegido: ' + talle : '';
  }

  function mostrarConfirmacion(texto, tipo) {
    el.confirmacion.textContent = texto;
    el.confirmacion.className = 'aviso' + (tipo ? ' aviso--' + tipo : '');
    el.confirmacion.hidden = false;
  }

  function opcionTalle(opcion) {
    var label = crear('label', 'talle' + (opcion.disponible ? '' : ' talle--sin-stock'));
    var input = crear('input', 'visualmente-oculto');
    input.type = 'radio';
    input.name = 'talle';
    input.value = opcion.talle;
    input.disabled = !opcion.disponible;
    label.appendChild(input);
    label.appendChild(crear('span', 'talle__chip', opcion.talle));
    if (!opcion.disponible) label.appendChild(crear('span', 'talle__nota', 'Sin stock'));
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
    item.appendChild(img);
    return item;
  }

  function render() {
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

    el.talles.replaceChildren.apply(el.talles, F.opcionesTalle(prenda).map(opcionTalle));

    el.seccionDescripcion.hidden = !prenda.descripcion;
    el.descripcion.textContent = prenda.descripcion || '';

    el.ficha.hidden = false;
    actualizarBoton();
  }

  function agregar(evento) {
    evento.preventDefault();
    var talle = talleActual();
    var opcion = F.opcionElegida(prenda, talle);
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
    mostrarConfirmacion(F.textoConfirmacion(prenda, talle, r.resultado), r.resultado === 'agregado' ? 'ok' : '');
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
    var boton = crear('button', 'boton boton--secundario', 'Reintentar');
    boton.type = 'button';
    boton.addEventListener('click', function () { cargar(); });
    mostrarEstado('No pudimos cargar la prenda. Probá de nuevo en un rato.', boton);
  }

  function cargar() {
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    var id = idDeLaUrl();
    el.ficha.hidden = true;
    if (!id) return Promise.resolve(noEncontrada());
    mostrarEstado('Cargando prenda…');
    if (!url) {
      console.warn('SISA: falta apiUrl en js/config.js');
      return Promise.resolve(errorDeCarga());
    }
    return fetch(url + '?action=catalogo')
      .then(function (r) { return r.json(); })
      .then(function (datos) {
        if (!datos || !datos.ok || !Array.isArray(datos.prendas)) throw new Error(datos && datos.error);
        prenda = F.buscarPrenda(datos.prendas, id);
        if (!prenda) return noEncontrada();
        el.estado.hidden = true;
        el.estado.replaceChildren();
        render();
      })
      .catch(errorDeCarga);
  }

  el.form.addEventListener('change', function () {
    el.confirmacion.hidden = true;
    actualizarBoton();
  });
  el.form.addEventListener('submit', agregar);
  cargar();
})();
