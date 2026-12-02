// Sirve web/ en un origen falso y responde la API del Apps Script con datos
// de prueba. Nada sale a la red (las fuentes de Google se cortan).
const fs = require('node:fs');
const path = require('node:path');

const ORIGEN = 'https://sisa.test/';
const API = 'https://api.test/exec';
const WEB = path.join(__dirname, '..', '..', 'web');

const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
// PNG de 1×1, para las fotos de prueba.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

async function prepararSitio(page, respuestaApi) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(ORIGEN)) {
      if (url.pathname === '/js/config.js') {
        return route.fulfill({ contentType: 'text/javascript', body: `window.SISA_CONFIG = { apiUrl: '${API}' };` });
      }
      const archivo = path.join(WEB, path.normalize(url.pathname));
      if (!archivo.startsWith(WEB) || !fs.existsSync(archivo)) return route.fulfill({ status: 404 });
      return route.fulfill({ contentType: TIPOS[path.extname(archivo)] || 'application/octet-stream', body: fs.readFileSync(archivo) });
    }
    if (url.href.startsWith(API)) {
      const r = typeof respuestaApi === 'function' ? respuestaApi(url) : respuestaApi;
      if (r === 'falla') return route.abort();
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(r) });
    }
    if (url.hostname === 'img.test') return route.fulfill({ contentType: 'image/png', body: PNG });
    return route.abort();
  });
}

const prenda = (id, nombre, categoria, precio, talles, extra = {}) => ({
  id, nombre, categoria, descripcion: '', precio,
  fotos: [`https://img.test/${id}.png`],
  ...extra,
  talles: Object.entries(talles).map(([talle, stock]) => ({ id: `${id}-${talle}`, talle, stock })),
});

// Datos de prueba, no son prendas reales.
const CATALOGO = {
  ok: true,
  prendas: [
    prenda('P1', 'Remera de lino', 'remeras', 25000, { S: 2, M: 1, L: 0 }, {
      descripcion: 'Lino liviano, calce recto.\nS: busto 92 cm, largo 64 cm\nM: busto 98 cm, largo 66 cm',
      fotos: ['https://img.test/P1.png', 'https://img.test/P1-2.png'],
    }),
    prenda('P2', 'Pantalón recto', 'pantalones', 41000, { M: 1, L: 3 }),
    prenda('P3', 'Camisa amplia', 'camisas', 38000, { S: 0, M: 0, L: 0 }),
    prenda('P4', 'Musculosa básica', 'remeras', 18000, { S: 1 }),
    prenda('P5', 'Falda midi', 'faldas', 33000, { M: 2 }),
  ],
};

module.exports = { ORIGEN, CATALOGO, prepararSitio };
