/**
 * Pantalla de catálogo (issue #7). Pide las prendas al Apps Script
 * (`?action=catalogo`, SPEC §4) y arma la grilla con filtros y orden.
 * La lógica de filtros está en catalogo-logica.js.
 */
(function () {
  'use strict';

  var L = window.SisaCatalogo;
  var prendas = [];

  var el = {
    form: document.getElementById('filtros'),
    categoria: document.getElementById('filtro-categoria'),
    talle: document.getElementById('filtro-talle'),
    orden: document.getElementById('filtro-orden'),
    resultados: document.getElementById('resultados'),
    grilla: document.getElementById('grilla'),
    estado: document.getElementById('estado')
  };

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function opcion(valor, texto) {
    var o = document.createElement('option');
    o.value = valor;
    o.textContent = texto;
    return o;
  }

  function llenarFiltros() {
    L.categorias(prendas).forEach(function (c) { el.categoria.appendChild(opcion(c.valor, c.texto)); });
    L.TALLES.forEach(function (t) { el.talle.appendChild(opcion(t, t)); });
    L.ORDENES.forEach(function (o) { el.orden.appendChild(opcion(o.valor, o.texto)); });
  }

  function filtrosActuales() {
    return { categoria: el.categoria.value, talle: el.talle.value, orden: el.orden.value };
  }

  function tarjeta(prenda) {
    var item = crear('li', 'card');
    var agotada = L.sinStock(prenda);
    if (agotada) item.classList.add('card--sin-stock');

    var foto = crear('img', 'card__foto');
    foto.src = prenda.fotos[0];
    foto.alt = prenda.nombre;
    foto.width = 600;
    foto.height = 600;
    foto.loading = 'lazy';
    foto.decoding = 'async';
    item.appendChild(foto);

    // El nombre lleva a la ficha; el link cubre toda la card (ver .card__link en sisa.css).
    var titulo = crear('h2', 'card__nombre');
    var link = crear('a', 'card__link', prenda.nombre);
    link.href = 'prenda.html?id=' + encodeURIComponent(prenda.id);
    titulo.appendChild(link);
    item.appendChild(titulo);
    item.appendChild(crear('p', 'card__precio', L.formatearPrecio(prenda.precio)));

    if (agotada) {
      item.appendChild(crear('p', 'card__sin-stock', 'Sin stock'));
    } else {
      item.appendChild(crear('p', 'card__talles', 'Talles: ' + L.tallesConStock(prenda).join(' · ')));
    }
    return item;
  }

  function mostrarEstado(mensaje, accion) {
    el.estado.replaceChildren();
    el.estado.hidden = false;
    el.estado.appendChild(crear('p', 'estado__texto', mensaje));
    if (accion) {
      var boton = crear('button', 'boton boton--secundario', accion.texto);
      boton.type = 'button';
      boton.addEventListener('click', accion.alHacer);
      el.estado.appendChild(boton);
    }
  }

  function ocultarEstado() {
    el.estado.hidden = true;
    el.estado.replaceChildren();
  }

  function render() {
    var filtros = filtrosActuales();
    var lista = L.filtrarYOrdenar(prendas, filtros);
    el.resultados.textContent = L.textoResultados(lista.length);
    el.grilla.replaceChildren.apply(el.grilla, lista.map(tarjeta));

    if (lista.length > 0) {
      ocultarEstado();
    } else if (L.hayFiltros(filtros)) {
      mostrarEstado('No hay prendas con estos filtros.', { texto: 'Limpiar filtros', alHacer: limpiar });
    } else {
      mostrarEstado('Todavía no hay prendas cargadas. Volvé a mirar en unos días.');
    }
  }

  function limpiar() {
    el.form.reset();
    render();
    el.categoria.focus();
  }

  function cargar() {
    var url = window.SISA_CONFIG && window.SISA_CONFIG.apiUrl;
    el.form.hidden = true;
    el.resultados.textContent = '';
    mostrarEstado('Cargando prendas…');
    if (!url) {
      console.warn('SISA: falta apiUrl en js/config.js');
      return Promise.resolve(errorDeCarga());
    }
    return fetch(url + '?action=catalogo')
      .then(function (r) { return r.json(); })
      .then(function (datos) {
        if (!datos || !datos.ok || !Array.isArray(datos.prendas)) throw new Error(datos && datos.error);
        prendas = datos.prendas;
        llenarFiltros();
        el.form.hidden = false;
        render();
      })
      .catch(errorDeCarga);
  }

  function errorDeCarga() {
    mostrarEstado('No pudimos cargar las prendas. Probá de nuevo en un rato.', {
      texto: 'Reintentar',
      alHacer: function () { cargar(); }
    });
  }

  el.form.addEventListener('change', render);
  el.form.addEventListener('submit', function (e) { e.preventDefault(); });
  cargar();
})();
