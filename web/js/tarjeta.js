/**
 * Card de una prenda, compartida por el catálogo (#7) y la portada (#16):
 * foto cuadrada, nombre con link a la ficha, precio y talles con stock o
 * "Sin stock". `nivel` es la etiqueta del título (h2 en el catálogo, h3 en
 * la portada, que ya tiene un h2 de sección).
 */
(function (raiz) {
  'use strict';

  var L = raiz.SisaCatalogo;

  function crear(tag, clase, texto) {
    var nodo = document.createElement(tag);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  raiz.SisaTarjeta = function (prenda, nivel) {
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
    var titulo = crear(nivel || 'h2', 'card__nombre');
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
  };
})(this);
