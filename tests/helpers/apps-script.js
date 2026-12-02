// Carga los archivos de apps-script/ en un mismo contexto, como hace Apps
// Script (todos los archivos comparten el ámbito global). Los servicios de
// Google se pasan como dobles en `globales`.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CARPETA = path.join(__dirname, '..', '..', 'apps-script');

function cargarAppsScript(globales = {}) {
  const contexto = vm.createContext({ ...globales });
  const archivos = fs.readdirSync(CARPETA).filter((f) => f.endsWith('.js')).sort();
  for (const archivo of archivos) {
    const codigo = fs.readFileSync(path.join(CARPETA, archivo), 'utf8');
    vm.runInContext(codigo, contexto, { filename: archivo });
  }
  return contexto;
}

module.exports = { cargarAppsScript };
