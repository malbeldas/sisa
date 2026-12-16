const fs = require('node:fs');
process.chdir(__dirname);
const cases = fs
  .readFileSync('casos.txt', 'utf8')
  .trim()
  .split('\n')
  .map((line) => {
    const [n, mod, p, title, ref, file, data, a, b, alt, exc] = line.split('|');
    const unit = file.startsWith('u:');
    const test = unit
      ? 'tests/unit/' + file.slice(2) + '.test.js'
      : 'tests/e2e/' + file + '.spec.js';
    fs.accessSync('../' + test);
    return {
      id: 'QA-0' + n,
      cu: 'CU-0' + n,
      mod,
      p,
      title,
      ref: 'SPEC ' + (ref.startsWith('#') ? '§4 · ' : '') + ref,
      test,
      data,
      steps: [a.split('>'), b.split('>')],
      alt,
      exc,
      actor: unit ? 'Sistema · revisión de las dueñas' : 'Clienta',
      auto: ['19', '20'].includes(n) ? 'Total' : 'Parcial',
      result: ['19', '20'].includes(n)
        ? 'Propuesto en PR #103'
        : 'Verificar por commit',
      evidence: 'Pendiente',
    };
  });
fs.writeFileSync(
  'SISA.html',
  fs
    .readFileSync('plantilla.html', 'utf8')
    .replace("'__CASOS__'", () => JSON.stringify(cases)),
);
fs.writeFileSync(
  'matriz.csv',
  '\ufeffRequisito;Uso;Objetivo;Caso;Automatización relacionada;Alcance;Estado automático;Manual;Evidencia\n' +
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
        ].join(';'),
      )
      .join('\n'),
);
