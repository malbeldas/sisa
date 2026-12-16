// Genera qa/SISA.html y qa/matriz.csv desde qa/casos.txt y qa/plantilla.html.
// node qa/generar.js           regenera los dos archivos
// node qa/generar.js --check   falla si casos.txt no es válido o si los generados no están al día
const fs = require('node:fs');
process.chdir(__dirname);

// Columnas de casos.txt, separadas por barras verticales y en este orden.
const COLUMNS = [
  'n', 'mod', 'p', 'title', 'ref', 'file', 'data', 'a', 'b', 'alt', 'exc',
  'auto', 'val', 'uat', 'grep',
];
const VALIDATION = {
  S: 'Simulación con dobles',
  T: 'Sitio de pruebas',
  R: 'Validación real pendiente',
};
const fail = (n, msg) => {
  throw Error('casos.txt, caso ' + n + ': ' + msg);
};

const seen = new Set();
const cases = fs
  .readFileSync('casos.txt', 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const parts = line.split('|');
    const r = Object.fromEntries(COLUMNS.map((k, i) => [k, parts[i]]));
    const { n, file, a, b, auto, val, uat, grep } = r;
    if (parts.length !== COLUMNS.length)
      fail(n, parts.length + ' columnas, se esperan ' + COLUMNS.length);
    if (!/^\d\d$/.test(n) || seen.has(n)) fail(n, 'identificador inválido o repetido');
    seen.add(n);
    for (const k of COLUMNS) if (k !== 'uat' && !r[k]?.trim()) fail(n, 'falta ' + k);
    if (!['P0', 'P1', 'P2'].includes(r.p)) fail(n, 'prioridad ' + r.p);
    if (!['Total', 'Parcial'].includes(auto)) fail(n, 'alcance ' + auto);
    if (!VALIDATION[val]) fail(n, 'validación ' + val);
    if (uat && !/^[1-9]$/.test(uat)) fail(n, 'prueba UAT ' + uat);
    for (const step of [a, b])
      if (step.split('>').length !== 2) fail(n, 'cada paso separa acción y resultado con >');
    const unit = file.startsWith('u:');
    const test = unit
      ? 'tests/unit/' + file.slice(2) + '.test.js'
      : 'tests/e2e/' + file + '.spec.js';
    // La referencia a la automatización tiene que seguir existiendo en el test.
    if (!fs.readFileSync('../' + test, 'utf8').includes(grep))
      fail(n, 'no se encontró "' + grep + '" en ' + test);
    return {
      id: 'QA-0' + n,
      cu: 'CU-0' + n,
      mod: r.mod,
      p: r.p,
      title: r.title,
      ref: 'SPEC ' + (r.ref.startsWith('#') ? '§4 · ' : '') + r.ref,
      test,
      testName: grep,
      data: r.data,
      steps: [a.split('>'), b.split('>')],
      alt: r.alt,
      exc: r.exc,
      actor: unit ? 'Sistema · revisión de las dueñas' : 'Clienta',
      auto,
      validation: VALIDATION[val],
      uat: uat ? 'Prueba ' + uat : 'Fuera del guion',
      result:
        val === 'R'
          ? 'Pendiente de despliegue en pruebas'
          : auto === 'Total'
            ? 'Cubierto en CI con dobles'
            : 'Verificar por commit',
      evidence: 'Pendiente',
    };
  });

const html = fs
  .readFileSync('plantilla.html', 'utf8')
  .replace("'__CASOS__'", () => JSON.stringify(cases));
const csv =
  '﻿Requisito;Uso;Objetivo;Caso;Automatización relacionada;Alcance;Estado automático;Manual;Evidencia;Validación;Guion UAT\n' +
  cases
    .map((c) =>
      [
        c.ref,
        c.cu,
        c.title,
        c.id,
        c.test,
        c.auto,
        c.result,
        'Pendiente',
        c.evidence,
        c.validation,
        c.uat,
      ].join(';'),
    )
    .join('\n');

if (process.argv.includes('--check')) {
  const stale = [
    ['SISA.html', html],
    ['matriz.csv', csv],
  ].filter(([f, s]) => fs.readFileSync(f, 'utf8') !== s);
  if (stale.length) {
    console.error('Desactualizado: ' + stale.map(([f]) => f).join(', ') + '. Ejecutá node qa/generar.js');
    process.exit(1);
  }
  console.log(cases.length + ' casos válidos y generados al día');
} else {
  fs.writeFileSync('SISA.html', html);
  fs.writeFileSync('matriz.csv', csv);
  console.log(cases.length + ' casos generados');
}
