/**
 * Demo de la propuesta de diseño y movimiento (/newDesign). Datos, fotos y
 * precios de ejemplo; no habla con el Apps Script ni con Mercado Pago, y el
 * carrito vive solo en sessionStorage de esta carpeta. No es la tienda.
 */
(function () {
  'use strict';

  var html = document.documentElement;
  html.classList.remove('sin-js');

  var PRENDAS = [
    { id: 'camisa', nombre: 'Camisa de lino amplia', precio: 38900, colores: [['Natural', 'natural', '#E6DCCB'], ['Arena', 'arena', '#CDB592'], ['Carbón', 'carbon', '#4A4541']], sinStock: { carbon: ['L'] },
      descripcion: 'Lino liviano, corte amplio y botones de nácar. Se usa abierta sobre una musculosa o cerrada con el pantalón recto.', medidas: ['S: busto 104 cm, largo 70 cm', 'M: busto 110 cm, largo 72 cm', 'L: busto 116 cm, largo 74 cm'] },
    { id: 'pantalon', nombre: 'Pantalón recto de lino', precio: 42500, colores: [['Arena', 'arena', '#CDB592'], ['Oliva', 'oliva', '#87805C']], sinStock: { oliva: ['S'] },
      descripcion: 'Tiro alto, pierna recta y cintura con elástico atrás.', medidas: ['S: cintura 68 cm, largo 102 cm', 'M: cintura 72 cm, largo 103 cm', 'L: cintura 76 cm, largo 104 cm'] },
    { id: 'vestido', nombre: 'Vestido midi de lino', precio: 49900, colores: [['Terracota', 'terracota', '#B0704F'], ['Natural', 'natural', '#E6DCCB']], sinStock: {},
      descripcion: 'Breteles finos, falda con vuelo y largo a media pierna.', medidas: ['S: busto 84 cm, largo 118 cm', 'M: busto 88 cm, largo 120 cm', 'L: busto 92 cm, largo 122 cm'] },
    { id: 'musculosa', nombre: 'Musculosa básica', precio: 18900, colores: [['Blanco', 'blanco', '#FBF9F4'], ['Carbón', 'carbon', '#4A4541']], sinStock: { blanco: ['M'] },
      descripcion: 'Algodón peinado, escote redondo. La base de todo.', medidas: ['S: busto 82 cm, largo 58 cm', 'M: busto 86 cm, largo 60 cm', 'L: busto 90 cm, largo 62 cm'] },
  ];
  var TALLES = ['S', 'M', 'L'];

  function foto(p, color, n) { return 'fotos/' + p.id + '-' + color + '-' + n + '.svg'; }
  function precio(n) { return '$' + n.toLocaleString('es-AR'); }
  function crear(tag, clase, texto) {
    var n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }
  function buscar(id) { return PRENDAS.filter(function (p) { return p.id === id; })[0]; }

  /* ---- Botón "Ver sin movimiento": compara con y sin animaciones ---- */
  var CLAVE_MOV = 'sisa-demo-sin-movimiento';
  if (sessionStorage.getItem(CLAVE_MOV) === '1') html.classList.add('sin-movimiento');
  function sinMovimiento() {
    return html.classList.contains('sin-movimiento') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  var botonMov = document.getElementById('demo-movimiento');
  if (botonMov) {
    botonMov.setAttribute('aria-pressed', String(html.classList.contains('sin-movimiento')));
    botonMov.addEventListener('click', function () {
      var activo = html.classList.toggle('sin-movimiento');
      sessionStorage.setItem(CLAVE_MOV, activo ? '1' : '0');
      botonMov.setAttribute('aria-pressed', String(activo));
    });
  }
  // Sin movimiento, también se saltea el fundido entre páginas.
  window.addEventListener('pageswap', function (e) { if (e.viewTransition && sinMovimiento()) e.viewTransition.skipTransition(); });
  window.addEventListener('pagereveal', function (e) { if (e.viewTransition && sinMovimiento()) e.viewTransition.skipTransition(); });

  /* ---- #3 Fundido al cargar cada foto ---- */
  function fundirAlCargar(img) {
    img.classList.add('foto-carga');
    function lista() { img.classList.add('foto--lista'); }
    if (img.complete && img.naturalWidth) lista();
    else img.addEventListener('load', lista, { once: true });
  }
  Array.prototype.forEach.call(document.querySelectorAll('img[data-fundido]'), fundirAlCargar);

  /* ---- Carrito de la demo ---- */
  var CLAVE_CARRITO = 'sisa-demo-carrito';
  function leerCarrito() { try { return JSON.parse(sessionStorage.getItem(CLAVE_CARRITO)) || []; } catch (e) { return []; } }
  function guardarCarrito(l) { sessionStorage.setItem(CLAVE_CARRITO, JSON.stringify(l)); }
  var cantidad = document.querySelector('.carrito-boton__cantidad');
  function pintarCantidad(pulso) {
    if (!cantidad) return;
    var n = leerCarrito().reduce(function (s, l) { return s + l.cantidad; }, 0);
    cantidad.textContent = String(n);
    var boton = document.getElementById('abrir-carrito');
    if (boton) boton.setAttribute('aria-label', 'Carrito, ' + n + (n === 1 ? ' prenda' : ' prendas'));
    if (pulso) {
      cantidad.classList.remove('carrito-boton__cantidad--cambio');
      void cantidad.offsetWidth;
      cantidad.classList.add('carrito-boton__cantidad--cambio');
    }
  }
  pintarCantidad(false);

  var panel = document.getElementById('carrito');
  function pintarPanel() {
    var cuerpo = panel.querySelector('.panel__cuerpo');
    var pie = panel.querySelector('.panel__pie');
    var lineas = leerCarrito();
    cuerpo.replaceChildren();
    pie.replaceChildren();
    if (!lineas.length) {
      cuerpo.appendChild(crear('p', 'panel__estado', 'Tu carrito está vacío.'));
      return;
    }
    var lista = crear('ul', 'lineas');
    var total = 0;
    lineas.forEach(function (l) {
      var p = buscar(l.id);
      total += p.precio * l.cantidad;
      var li = crear('li', 'linea');
      var img = crear('img', 'linea__foto');
      img.src = foto(p, l.color, 1);
      img.alt = p.nombre + ', ' + l.colorNombre;
      li.appendChild(img);
      var datos = crear('div', 'linea__datos');
      datos.appendChild(crear('p', 'linea__nombre', p.nombre));
      datos.appendChild(crear('p', 'linea__talle', l.colorNombre + ' · Talle ' + l.talle + ' · ' + l.cantidad + (l.cantidad === 1 ? ' unidad' : ' unidades')));
      datos.appendChild(crear('p', '', precio(p.precio * l.cantidad)));
      li.appendChild(datos);
      lista.appendChild(li);
    });
    cuerpo.appendChild(lista);
    cuerpo.appendChild(seccionEnvio());
    var envio = leerEnvio();
    var fila = function (a, b, fuerte) { var p = crear('p', ''); p.appendChild(crear('span', '', a)); var v = crear(fuerte ? 'strong' : 'span', '', b); p.appendChild(v); return p; };
    pie.appendChild(fila('Subtotal', precio(total)));
    pie.appendChild(fila('Envío', envio.opcion ? (envio.precio ? precio(envio.precio) : envio.texto) : 'Elegí una opción'));
    if (envio.opcion) pie.appendChild(fila('Total', precio(total + (envio.precio || 0)), true));
    var iniciar = crear('a', 'boton boton--primario', 'Iniciar compra (demo)');
    iniciar.href = 'gracias.html';
    iniciar.style.justifyContent = 'center';
    pie.appendChild(iniciar);
    var vaciar = crear('button', 'boton boton--secundario', 'Vaciar la demo');
    vaciar.type = 'button';
    vaciar.addEventListener('click', function () { guardarCarrito([]); pintarCantidad(true); pintarPanel(); });
    pie.appendChild(vaciar);
  }
  /* D5: envío en el carrito. Al calcular, las opciones quedan a la vista
     aunque el pie fijo ocupe media pantalla (iPhone SE). Precios de ejemplo. */
  var CLAVE_ENVIO = 'sisa-demo-envio';
  function leerEnvio() { try { return JSON.parse(sessionStorage.getItem(CLAVE_ENVIO)) || {}; } catch (e) { return {}; } }
  function guardarEnvio(e) { sessionStorage.setItem(CLAVE_ENVIO, JSON.stringify(e)); }
  function opcionesPara(cp) {
    var n = Number(cp);
    var retiro = { id: 'retiro', nombre: 'Retiro en Villa del Parque', precio: 0, texto: 'Sin cargo' };
    if (n >= 1000 && n <= 1499) return [retiro, { id: 'moto', nombre: 'Moto a domicilio (CABA)', precio: 0, texto: 'A convenir' }];
    return [retiro, { id: 'correo_domicilio', nombre: 'Correo Argentino a domicilio', precio: 12000 }, { id: 'correo_sucursal', nombre: 'Correo Argentino a sucursal', precio: 8300 }];
  }
  function seccionEnvio() {
    var envio = leerEnvio();
    var sec = crear('section', 'envio-demo');
    sec.setAttribute('aria-label', 'Envío');
    var label = crear('label', 'rotulo', 'Código postal');
    label.htmlFor = 'demo-cp';
    sec.appendChild(label);
    var filaCp = crear('div', 'envio-demo__fila');
    var input = crear('input');
    input.id = 'demo-cp'; input.inputMode = 'numeric'; input.maxLength = 4; input.autocomplete = 'postal-code';
    input.value = envio.cp || '';
    var boton = crear('button', 'boton boton--secundario', 'Calcular');
    boton.type = 'button';
    filaCp.appendChild(input);
    filaCp.appendChild(boton);
    sec.appendChild(filaCp);
    var estado = crear('p', 'envio-demo__estado');
    estado.setAttribute('aria-live', 'polite');
    sec.appendChild(estado);
    var lista = crear('div', 'envio-demo__opciones');
    sec.appendChild(lista);
    function pintarOpciones(cp, enfocar) {
      var ops = opcionesPara(cp);
      estado.textContent = 'Hay ' + ops.length + ' opciones de envío para ' + cp + '.';
      lista.replaceChildren();
      ops.forEach(function (o) {
        var l = crear('label', 'opcion-demo');
        var r = crear('input');
        r.type = 'radio'; r.name = 'demo-envio'; r.value = o.id;
        r.checked = leerEnvio().opcion === o.id;
        r.addEventListener('change', function () { guardarEnvio({ cp: cp, opcion: o.id, precio: o.precio, texto: o.texto || '', nombre: o.nombre }); pintarPanel(); });
        l.appendChild(r);
        l.appendChild(crear('span', '', o.nombre));
        l.appendChild(crear('span', '', o.texto || precio(o.precio)));
        lista.appendChild(l);
      });
      if (enfocar) {
        // Lleva la primera opción a la vista dentro del panel, sin animación si se pidió reducir movimiento.
        lista.firstChild.scrollIntoView({ block: 'center', behavior: sinMovimiento() ? 'auto' : 'smooth' });
      }
    }
    if (envio.cp) pintarOpciones(envio.cp, false);
    boton.addEventListener('click', function () {
      var cp = input.value.trim();
      if (!/^\d{4}$/.test(cp) || cp === '0000') { estado.textContent = 'Escribí un código postal de 4 números, por ejemplo 1416.'; lista.replaceChildren(); return; }
      boton.textContent = 'Calculando…';
      boton.setAttribute('aria-disabled', 'true');
      setTimeout(function () {
        boton.textContent = 'Calcular';
        boton.removeAttribute('aria-disabled');
        if (leerEnvio().cp !== cp) guardarEnvio({ cp: cp });
        pintarOpciones(cp, true);
      }, 700);
    });
    return sec;
  }
  function abrirPanel() {
    pintarPanel();
    panel.classList.remove('panel--saliendo');
    panel.showModal();
    panel.querySelector('.panel__titulo').focus();
  }
  // Salida animada: el panel se va hacia la derecha y recién después se cierra.
  function cerrarPanel() {
    if (!panel.open || panel.classList.contains('panel--saliendo')) return;
    if (sinMovimiento()) { panel.close(); return; }
    panel.classList.add('panel--saliendo');
    panel.addEventListener('animationend', function () {
      panel.classList.remove('panel--saliendo');
      panel.close();
    }, { once: true });
  }
  if (panel) {
    document.getElementById('abrir-carrito').addEventListener('click', abrirPanel);
    panel.querySelector('.panel__cerrar').addEventListener('click', cerrarPanel);
    panel.addEventListener('cancel', function (e) { e.preventDefault(); cerrarPanel(); });
    panel.addEventListener('click', function (e) { if (e.target === panel) cerrarPanel(); });
  }

  /* ---- Grilla de prendas (portada y catálogo) ---- */
  function tarjeta(p) {
    var c = p.colores[0][1];
    var li = crear('li', 'card');
    var marco = crear('div', 'card__marco');
    var f1 = crear('img', 'card__foto');
    f1.src = foto(p, c, 1);
    f1.alt = p.nombre + ', color ' + p.colores[0][0];
    f1.width = 600; f1.height = 600; f1.loading = 'lazy'; f1.decoding = 'async';
    f1.style.viewTransitionName = 'foto-' + p.id;
    var f2 = crear('img', 'card__foto card__foto--2');
    f2.src = foto(p, c, 2);
    f2.alt = '';
    f2.width = 600; f2.height = 600; f2.loading = 'lazy'; f2.decoding = 'async';
    marco.appendChild(f1);
    marco.appendChild(f2);
    li.appendChild(marco);
    fundirAlCargar(f1);
    var h = crear(document.getElementById('conteo') ? 'h2' : 'h3', 'card__nombre');
    var a = crear('a', 'card__link', p.nombre);
    a.href = 'prenda.html?id=' + p.id;
    h.appendChild(a);
    li.appendChild(h);
    li.appendChild(crear('p', 'card__precio', precio(p.precio)));
    li.appendChild(crear('p', 'card__colores', p.colores.length + (p.colores.length === 1 ? ' color' : ' colores') + ' · Talles S · M · L'));
    return li;
  }
  function tieneTalle(p, t) {
    return p.colores.some(function (c) { return (p.sinStock[c[1]] || []).indexOf(t) === -1; });
  }
  var grilla = document.getElementById('demo-grilla');
  if (grilla) {
    var fCat = document.getElementById('filtro-categoria');
    var fTalle = document.getElementById('filtro-talle');
    var fOrden = document.getElementById('filtro-orden');
    var conteo = document.getElementById('conteo');
    var pintarGrilla = function () {
      var lista = PRENDAS.filter(function (p) {
        return (!fCat || !fCat.value || p.id === fCat.value) && (!fTalle || !fTalle.value || tieneTalle(p, fTalle.value));
      });
      if (fOrden && fOrden.value) lista = lista.slice().sort(function (a, b) { return fOrden.value === 'asc' ? a.precio - b.precio : b.precio - a.precio; });
      grilla.replaceChildren.apply(grilla, lista.map(tarjeta));
      if (conteo) conteo.textContent = lista.length + (lista.length === 1 ? ' prenda' : ' prendas');
      var resumen = document.getElementById('filtros-resumen');
      if (resumen) {
        var activos = [fCat, fTalle, fOrden].filter(function (f) { return f && f.value; }).length;
        resumen.textContent = activos ? '(' + activos + ')' : '';
      }
    };
    [fCat, fTalle, fOrden].forEach(function (f) { if (f) f.addEventListener('change', pintarGrilla); });
    pintarGrilla();
    var alternar = document.getElementById('filtros-alternar');
    if (alternar) {
      alternar.addEventListener('click', function () {
        var caja = alternar.parentNode;
        var abierto = caja.getAttribute('data-abierto') !== 'true';
        caja.setAttribute('data-abierto', String(abierto));
        alternar.setAttribute('aria-expanded', String(abierto));
        if (abierto) fCat.focus();
      });
    }
  }

  /* ---- Ficha ---- */
  var ficha = document.getElementById('demo-ficha');
  if (ficha) {
    var prenda = buscar(new URLSearchParams(location.search).get('id')) || PRENDAS[0];
    document.title = prenda.nombre + ' | SISA · propuesta';
    document.getElementById('ficha-nombre').textContent = prenda.nombre;
    document.getElementById('miga-actual').textContent = prenda.nombre;
    document.getElementById('ficha-precio').textContent = precio(prenda.precio);
    document.getElementById('ficha-descripcion').textContent = prenda.descripcion;
    var medidas = document.getElementById('ficha-medidas');
    prenda.medidas.forEach(function (m) { medidas.appendChild(crear('li', '', m)); });

    var galeria = document.getElementById('galeria');
    var lista = document.getElementById('fotos');
    var colorActual = prenda.colores[0];

    function textoFoto(n) { return prenda.nombre + ', color ' + colorActual[0] + (n === 2 ? ', detalle de la tela' : ''); }
    function armarFotos() {
      lista.replaceChildren();
      [1, 2].forEach(function (n) {
        var li = crear('li', 'fotos__item');
        var img = crear('img', 'fotos__img');
        img.src = foto(prenda, colorActual[1], n);
        img.alt = textoFoto(n);
        img.width = 600; img.height = 750;
        if (n === 1) img.style.viewTransitionName = 'foto-' + prenda.id;
        li.appendChild(img);
        lista.appendChild(li);
      });
    }
    armarFotos();
    lista.tabIndex = 0;
    lista.setAttribute('aria-label', 'Fotos de ' + prenda.nombre + ' (2)');

    // #5 Indicador "1 de 2" con puntos, sincronizado con el deslizamiento.
    var indicadorTexto = document.getElementById('galeria-texto');
    var puntos = document.getElementById('galeria-puntos');
    [0, 1].forEach(function () { puntos.appendChild(crear('span', 'galeria__punto')); });
    function marcarFoto() {
      var i = Math.round(lista.scrollLeft / Math.max(1, lista.clientWidth));
      indicadorTexto.textContent = 'Foto ' + (i + 1) + ' de 2';
      Array.prototype.forEach.call(puntos.children, function (p, j) { p.classList.toggle('galeria__punto--activo', j === i); });
    }
    lista.addEventListener('scroll', marcarFoto, { passive: true });
    marcarFoto();

    // Colores y talles
    var colores = document.getElementById('colores');
    var talles = document.getElementById('talles');
    var colorElegido = document.getElementById('color-elegido');
    function chip(nombre, valor, etiqueta, disponible, marcado, muestra) {
      var label = crear('label', 'talle' + (disponible ? '' : ' talle--sin-stock'));
      var input = crear('input');
      input.type = 'radio'; input.name = nombre; input.value = valor;
      input.disabled = !disponible; input.checked = marcado;
      label.appendChild(input);
      var span = crear('span', 'talle__chip' + (nombre === 'color' ? ' talle__chip--texto' : ''));
      if (muestra) { var m = crear('span', 'color-muestra'); m.style.background = muestra; m.setAttribute('aria-hidden', 'true'); span.appendChild(m); }
      span.appendChild(document.createTextNode(etiqueta));
      label.appendChild(span);
      if (!disponible) label.appendChild(crear('span', 'talle__nota', 'Sin stock'));
      return label;
    }
    prenda.colores.forEach(function (c, i) { colores.appendChild(chip('color', c[1], c[0], true, i === 0, c[2])); });
    function pintarTalles() {
      var sin = prenda.sinStock[colorActual[1]] || [];
      var previo = (talles.querySelector('input:checked') || {}).value;
      talles.replaceChildren();
      TALLES.forEach(function (t) {
        var ok = sin.indexOf(t) === -1;
        talles.appendChild(chip('talle', t, t, ok, ok && previo === t));
      });
    }
    function pintarColorElegido() { colorElegido.textContent = 'Color elegido: ' + colorActual[0]; }
    pintarTalles();
    pintarColorElegido();

    // Fundido al cambiar de color (post-lanzamiento #8: foto por color).
    colores.addEventListener('change', function (e) {
      colorActual = prenda.colores.filter(function (c) { return c[1] === e.target.value; })[0];
      pintarColorElegido();
      pintarTalles();
      if (sinMovimiento()) { armarFotos(); return; }
      galeria.classList.add('galeria--cambiando');
      setTimeout(function () {
        armarFotos();
        var primera = lista.querySelector('img');
        var listo = function () { requestAnimationFrame(function () { galeria.classList.remove('galeria--cambiando'); }); };
        if (primera.complete) listo(); else primera.addEventListener('load', listo, { once: true });
        marcarFoto();
      }, 200);
    });

    var agregar = document.getElementById('agregar');
    var aviso = document.getElementById('agregar-aviso');
    talles.addEventListener('change', function () { aviso.textContent = ''; });
    agregar.addEventListener('click', function () {
      var talle = (talles.querySelector('input:checked') || {}).value;
      if (!talle) { aviso.textContent = 'Elegí un talle para agregar la prenda.'; return; }
      var l = leerCarrito();
      var existente = l.filter(function (x) { return x.id === prenda.id && x.color === colorActual[1] && x.talle === talle; })[0];
      if (existente) existente.cantidad += 1;
      else l.push({ id: prenda.id, color: colorActual[1], colorNombre: colorActual[0], talle: talle, cantidad: 1 });
      guardarCarrito(l);
      pintarCantidad(true);
      agregar.textContent = 'Agregada';
      agregar.classList.add('boton--hecho');
      setTimeout(function () { agregar.textContent = 'Agregar al carrito'; agregar.classList.remove('boton--hecho'); }, 1200);
      abrirPanel();
    });
  }

  /* ---- Compra aprobada (demo) ---- */
  var aprobado = document.getElementById('demo-aprobado');
  if (aprobado) {
    var l = leerCarrito();
    if (!l.length) l = [{ id: 'camisa', color: 'natural', colorNombre: 'Natural', talle: 'M', cantidad: 1 }];
    var env = leerEnvio();
    var total = l.reduce(function (s, x) { return s + buscar(x.id).precio * x.cantidad; }, 0) + (env.precio || 0);
    var ul = document.getElementById('aprobado-lineas');
    l.forEach(function (x) {
      var p = buscar(x.id);
      var li = crear('li');
      li.appendChild(crear('span', '', p.nombre + ' · ' + x.colorNombre + ' · ' + x.talle + ' × ' + x.cantidad));
      li.appendChild(crear('span', '', precio(p.precio * x.cantidad)));
      ul.appendChild(li);
    });
    document.getElementById('aprobado-envio').textContent = 'Envío: ' + (env.nombre ? env.nombre + (env.precio ? ' (' + precio(env.precio) + ')' : '') : 'Retiro en Villa del Parque');
    document.getElementById('aprobado-total').textContent = 'Total pagado: ' + precio(total) + ' (de ejemplo)';
    guardarCarrito([]);
    sessionStorage.removeItem(CLAVE_ENVIO);
    pintarCantidad(false);
  }
})();
