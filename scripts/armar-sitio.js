#!/usr/bin/env node
/**
 * Arma la carpeta que publica GitHub Pages (#18, SPEC §6).
 *
 * El sitio no tiene build: este script solo copia web/ dos veces y escribe el
 * js/config.js de cada ambiente con los datos de ambientes.json.
 * - Raíz: producción (la tienda real, con el dominio propio).
 * - /pruebas/: ambiente de pruebas, con su franja de aviso (js/ambiente.js).
 * - robots.txt: pide a los buscadores que no indexen /pruebas/.
 *
 * Corta sin publicar nada si una apiUrl no es una URL /exec de Apps Script o
 * si los dos ambientes apuntan al mismo Web App: pruebas y producción nunca
 * comparten script ni planilla (#18, escenario 1).
 *
 * Uso: node scripts/armar-sitio.js [carpeta-de-salida]   (por defecto _site)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const URL_EXEC = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const AMBIENTES = ['pruebas', 'produccion'];

/** Revisa ambientes.json. Devuelve la lista de errores (vacía si está bien). */
function revisarAmbientes(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return ['ambientes.json tiene que ser un objeto con pruebas y produccion.'];
  const errores = [];
  Object.keys(datos).forEach((nombre) => {
    if (AMBIENTES.indexOf(nombre) === -1) errores.push(`Ambiente desconocido: ${nombre}.`);
  });
  AMBIENTES.forEach((nombre) => {
    const amb = datos[nombre];
    if (!amb || typeof amb !== 'object' || typeof amb.apiUrl !== 'string') {
      errores.push(`Falta ${nombre}.apiUrl (texto; vacío si el ambiente todavía no existe).`);
    } else if (amb.apiUrl !== '' && !URL_EXEC.test(amb.apiUrl)) {
      errores.push(`${nombre}.apiUrl tiene que ser la URL /exec del Web App de Apps Script.`);
    }
  });
  if (errores.length === 0 && datos.pruebas.apiUrl !== '' && datos.pruebas.apiUrl === datos.produccion.apiUrl) {
    errores.push('pruebas y produccion apuntan al mismo Web App: cada ambiente tiene su propio script y planilla.');
  }
  return errores;
}

/** Contenido de js/config.js para un ambiente. */
function textoConfig(ambiente, apiUrl) {
  return '/* Generado por scripts/armar-sitio.js desde ambientes.json. No editar acá. */\n' +
    'window.SISA_CONFIG = ' + JSON.stringify({ apiUrl: apiUrl, ambiente: ambiente }, null, 2) + ';\n';
}

const ROBOTS = 'User-agent: *\nDisallow: /pruebas/\n';

function copiar(origen, destino) {
  fs.cpSync(origen, destino, { recursive: true });
}

/** Arma la salida. Tira un Error con los problemas de ambientes.json. */
function armarSitio(salida, datos, web) {
  const errores = revisarAmbientes(datos);
  if (errores.length) throw new Error('ambientes.json:\n- ' + errores.join('\n- '));
  fs.rmSync(salida, { recursive: true, force: true });
  copiar(web, salida);
  fs.writeFileSync(path.join(salida, 'js', 'config.js'), textoConfig('produccion', datos.produccion.apiUrl));
  const pruebas = path.join(salida, 'pruebas');
  copiar(web, pruebas);
  fs.writeFileSync(path.join(pruebas, 'js', 'config.js'), textoConfig('pruebas', datos.pruebas.apiUrl));
  fs.writeFileSync(path.join(salida, 'robots.txt'), ROBOTS);
}

module.exports = { revisarAmbientes, textoConfig, armarSitio, ROBOTS };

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
