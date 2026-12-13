#!/usr/bin/env node
/**
 * Arma la carpeta que publica GitHub Pages (#18, SPEC §6).
 *
 * El sitio no tiene build: este script copia web/ a la raíz y escribe su
 * js/config.js con el ambiente que dice `publicar` en ambientes.json (#85):
 * `pruebas` (UAT preproductiva, hasta la salida) o `produccion`. No hay una
 * sección /pruebas/ aparte.
 * - robots.txt: con pruebas, que no se indexe nada; con producción, ni el
 *   checkout ni el resultado del pago, y dónde está el sitemap (#61).
 * - sitemap.xml y GA4 (#61): solo cuando se publica producción.
 *
 * Corta sin publicar nada si una apiUrl no es una URL /exec de Apps Script,
 * si los dos ambientes apuntan al mismo Web App (pruebas y producción nunca
 * comparten script ni planilla, #18) o si el ambiente a publicar no tiene
 * apiUrl.
 *
 * Uso: node scripts/armar-sitio.js [carpeta-de-salida]   (por defecto _site)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const URL_EXEC = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const AMBIENTES = ['pruebas', 'produccion'];
const GA_ID = /^G-[A-Z0-9]{4,15}$/;
const URL_SITIO = /^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~-]+)*\/$/;
// Páginas que se indexan: sin checkout ni resultado del pago.
const PAGINAS_PUBLICAS = ['', 'prendas.html', 'envios.html', 'cambios.html', 'arrepentimiento.html', 'nosotras.html', 'privacidad.html',
  'como-comprar.html', 'preguntas-frecuentes.html', 'contacto.html'];

/** Revisa ambientes.json. Devuelve la lista de errores (vacía si está bien). */
function revisarAmbientes(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return ['ambientes.json tiene que ser un objeto con publicar, pruebas y produccion.'];
  const errores = [];
  Object.keys(datos).forEach((nombre) => {
    if (nombre !== 'publicar' && AMBIENTES.indexOf(nombre) === -1) errores.push(`Ambiente desconocido: ${nombre}.`);
  });
  if (AMBIENTES.indexOf(datos.publicar) === -1) errores.push('publicar tiene que ser pruebas o produccion: es el ambiente que se publica en la raíz.');
  AMBIENTES.forEach((nombre) => {
    const amb = datos[nombre];
    if (!amb || typeof amb !== 'object' || typeof amb.apiUrl !== 'string') {
      errores.push(`Falta ${nombre}.apiUrl (texto; vacío si el ambiente todavía no existe).`);
    } else if (amb.apiUrl !== '' && !URL_EXEC.test(amb.apiUrl)) {
      errores.push(`${nombre}.apiUrl tiene que ser la URL /exec del Web App de Apps Script.`);
    }
  });
  const prod = datos.produccion || {};
  if (prod.gaId !== undefined && prod.gaId !== '' && !GA_ID.test(prod.gaId)) {
    errores.push('produccion.gaId tiene que ser el ID de medición de GA4 (G-XXXXXXX) o quedar vacío.');
  }
  if (prod.sitioUrl !== undefined && prod.sitioUrl !== '' && !URL_SITIO.test(prod.sitioUrl)) {
    errores.push('produccion.sitioUrl tiene que ser la URL https del sitio de producción, terminada en /.');
  }
  if (datos.pruebas && datos.pruebas.gaId) errores.push('pruebas no mide con GA4: sacá pruebas.gaId.');
  if (errores.length === 0 && datos.pruebas.apiUrl !== '' && datos.pruebas.apiUrl === datos.produccion.apiUrl) {
    errores.push('pruebas y produccion apuntan al mismo Web App: cada ambiente tiene su propio script y planilla.');
  }
  if (errores.length === 0 && datos[datos.publicar].apiUrl === '') {
    errores.push(`Se publica ${datos.publicar}, pero ${datos.publicar}.apiUrl está vacío: el sitio no tendría con quién hablar.`);
  }
  return errores;
}

/** Contenido de js/config.js para un ambiente. */
function textoConfig(ambiente, apiUrl, gaId) {
  const config = { apiUrl: apiUrl, ambiente: ambiente };
  if (ambiente === 'produccion' && gaId) config.gaId = gaId;
  return '/* Generado por scripts/armar-sitio.js desde ambientes.json. No editar acá. */\n' +
    'window.SISA_CONFIG = ' + JSON.stringify(config, null, 2) + ';\n';
}

/** robots.txt: pruebas no se indexa; producción sin checkout ni pedido, con sitemap si hay sitioUrl. */
function textoRobots(ambiente, sitioUrl) {
  if (ambiente !== 'produccion') return 'User-agent: *\nDisallow: /\n';
  return 'User-agent: *\nDisallow: /checkout.html\nDisallow: /pedido.html\n' +
    (sitioUrl ? 'Sitemap: ' + sitioUrl + 'sitemap.xml\n' : '');
}

/** sitemap.xml con las páginas públicas de producción. */
function textoSitemap(sitioUrl) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    PAGINAS_PUBLICAS.map((p) => '  <url><loc>' + sitioUrl + p + '</loc></url>\n').join('') + '</urlset>\n';
}

function copiar(origen, destino) {
  fs.cpSync(origen, destino, { recursive: true });
}

/** Arma la salida. Tira un Error con los problemas de ambientes.json. */
function armarSitio(salida, datos, web) {
  const errores = revisarAmbientes(datos);
  if (errores.length) throw new Error('ambientes.json:\n- ' + errores.join('\n- '));
  fs.rmSync(salida, { recursive: true, force: true });
  copiar(web, salida);
  const ambiente = datos.publicar;
  const elegido = datos[ambiente];
  fs.writeFileSync(path.join(salida, 'js', 'config.js'), textoConfig(ambiente, elegido.apiUrl, elegido.gaId));
  const sitioUrl = ambiente === 'produccion' ? (datos.produccion.sitioUrl || '') : '';
  fs.writeFileSync(path.join(salida, 'robots.txt'), textoRobots(ambiente, sitioUrl));
  if (sitioUrl) fs.writeFileSync(path.join(salida, 'sitemap.xml'), textoSitemap(sitioUrl));
}

module.exports = { revisarAmbientes, textoConfig, textoRobots, textoSitemap, armarSitio, PAGINAS_PUBLICAS };

if (require.main === module) {
  const salida = path.resolve(process.argv[2] || path.join(RAIZ, '_site'));
  try {
    const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'ambientes.json'), 'utf8'));
    armarSitio(salida, datos, path.join(RAIZ, 'web'));
    console.log('Sitio armado en ' + salida);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
