/**
 * Card de una prenda, compartida por el catálogo (#7) y la portada (#16):
 * foto cuadrada, nombre con link a la ficha, precio y talles con stock o
 * "Sin stock". `nivel` es la etiqueta del título (h2 en el catálogo, h3 en
 * la portada, que ya tiene un h2 de sección).
 *
 * #78: la foto aparece con un fundido al cargar y, con mouse (hover: hover),
 * la segunda foto de la prenda se ve al pasar por encima. En celular la
 * segunda foto ni se pide.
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

  /* Fundido al cargar: si la foto ya estaba (caché) o falla, se ve igual. */
  function fundirAlCargar(img) {
    img.classList.add('foto-carga');
    function lista() { img.classList.add('foto--lista'); }
    if (img.complete) lista();
    else {
      img.addEventListener('load', lista, { once: true });
      img.addEventListener('error', lista, { once: true });
    }
  }

  function conMouse() {
    return Boolean(raiz.matchMedia && raiz.matchMedia('(hover: hover)').matches);
  }

  function crearFoto(src, clase, alt) {
    var img = crear('img', clase);
    img.alt = alt;
    img.width = 600;
    img.height = 600;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = src;
    return img;
  }

  raiz.SisaTarjeta = function (prenda, nivel) {
    var item = crear('li', 'card');
    var agotada = L.sinStock(prenda);
    if (agotada) item.classList.add('card--sin-stock');

    var marco = crear('div', 'card__marco');
    var foto = crearFoto(prenda.fotos[0], 'card__foto', prenda.nombre);
    marco.appendChild(foto);
    fundirAlCargar(foto);
    if (prenda.fotos[1] && conMouse()) {
      // Decorativa: repite la prenda, el lector ya leyó el nombre.
      marco.appendChild(crearFoto(prenda.fotos[1], 'card__foto card__foto--2', ''));
    }
    item.appendChild(marco);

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
  raiz.SisaTarjeta.fundirAlCargar = fundirAlCargar;
})(this);
