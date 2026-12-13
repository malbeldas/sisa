// Issue #88: pie completo (beneficios, columnas, logos, fila legal) y WhatsApp flotante.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../../web/js/contacto.js');

const WEB = path.join(__dirname, '..', '..', 'web');
const leer = (f) => fs.readFileSync(path.join(WEB, f), 'utf8');

test('columnas del pie: Comprá, Ayuda y SISA, con links a páginas que existen', () => {
  assert.deepEqual(C.PIE.map((c) => c.titulo), ['Comprá', 'Ayuda', 'SISA']);
  const ayuda = C.PIE[1].enlaces.map((e) => e.texto);
  assert.deepEqual(ayuda, ['Cómo comprar', 'Preguntas frecuentes', 'Envíos', 'Cambios y devoluciones', 'Botón de arrepentimiento', 'Privacidad']);
  for (const e of C.PIE.flatMap((c) => c.enlaces)) {
    assert.ok(fs.existsSync(path.join(WEB, e.href)), `${e.href} no existe`);
  }
});

test('contacto: WhatsApp, zona e Instagram; email y horario solo si las dueñas los dieron', () => {
  const lineas = C.lineasContacto();
  assert.equal(lineas[0].href, C.enlaceWhatsapp(C.WHATSAPP));
  assert.equal(lineas[0].icono, 'whatsapp');
  assert.ok(lineas.some((l) => l.texto === 'Villa del Parque, CABA' && !l.href));
  const ig = lineas[lineas.length - 1];
  assert.equal(ig.href, C.enlaceInstagram(C.INSTAGRAM));
  assert.equal(ig.icono, 'instagram');
  // Hoy faltan: no se inventan.
  assert.equal(C.EMAIL, null);
  assert.equal(C.HORARIO, null);
  assert.equal(lineas.length, 3);
  assert.ok(!lineas.some((l) => /mailto:/.test(l.href || '')));
});

test('beneficios: envíos, Mercado Pago y cambios en 5 días, sin montos', () => {
  assert.ok(C.BENEFICIOS.every((b) => !b.href), 'los títulos no son links: Envíos y Cambios ya están en Ayuda');
  assert.deepEqual(C.BENEFICIOS.map((b) => b.titulo), ['Envíos', 'Pagás con Mercado Pago', 'Cambios en 5 días']);
  const envios = C.BENEFICIOS[0].texto;
  for (const t of ['Villa del Parque', 'moto', 'Correo Argentino']) assert.match(envios, new RegExp(t));
  for (const b of C.BENEFICIOS) assert.doesNotMatch(b.texto, /\$|a confirmar/i);
});

test('logos: solo medios aceptados, con texto alternativo y archivo SVG en web/', () => {
  assert.deepEqual(C.LOGOS.map((l) => l.alt), ['Mercado Pago', 'Visa', 'Mastercard', 'American Express', 'Correo Argentino']);
  for (const l of C.LOGOS) {
    assert.match(l.archivo, /^img\/pagos\/[a-z-]+\.svg$/);
    const svg = leer(l.archivo);
    assert.match(svg, /^<svg [^>]*viewBox=/);
    assert.doesNotMatch(svg, /<script|href=/i, `${l.archivo} no lleva scripts ni links`);
  }
});

test('fila legal: sin CUIT, Data Fiscal ni Términos inventados; Ventanilla Federal oficial', () => {
  assert.deepEqual(C.LEGAL, { cuit: null, dataFiscal: null, terminos: null });
  assert.deepEqual(C.lineasLegales(), []);
  assert.deepEqual(C.lineasLegales({ cuit: 'CUIT 27-00000000-0', terminos: 'terminos.html' }), [
    { texto: 'CUIT 27-00000000-0' },
    { texto: 'Términos y condiciones', href: 'terminos.html' },
  ]);
  assert.match(C.DEFENSA_CONSUMIDOR, /^https:\/\/www\.argentina\.gob\.ar\//);
});

test('WhatsApp flotante: nombre accesible y mensaje sin datos de la clienta', () => {
  assert.equal(C.WHATSAPP_FLOTANTE.nombre, 'Escribinos por WhatsApp');
  assert.equal(C.enlaceWhatsapp(C.WHATSAPP, C.WHATSAPP_FLOTANTE.texto), 'https://wa.me/5491164244895?text=Hola%2C%20tengo%20una%20consulta.');
});

test('el checkout no lleva el WhatsApp flotante; las demás páginas sí', () => {
  for (const f of fs.readdirSync(WEB).filter((x) => x.endsWith('.html'))) {
    const sin = /<body[^>]*data-sin-whatsapp/.test(leer(f));
    assert.equal(sin, f === 'checkout.html', f);
  }
});
