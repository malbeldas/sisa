// Doble mínimo de SpreadsheetApp: guarda celdas en memoria y registra
// validaciones y protecciones, para testear el armado sin Google.

class RangoFalso {
  constructor(hoja, fila, col, filas, cols) {
    Object.assign(this, { hoja, fila, col, filas, cols });
  }
  getValues() {
    const salida = [];
    for (let i = 0; i < this.filas; i++) {
      const fila = [];
      for (let j = 0; j < this.cols; j++) fila.push(this.hoja.leer(this.fila + i, this.col + j));
      salida.push(fila);
    }
    return salida;
  }
  setValues(valores) {
    valores.forEach((fila, i) => fila.forEach((v, j) => this.hoja.escribir(this.fila + i, this.col + j, v)));
    return this;
  }
  setValue(v) { this.hoja.escribir(this.fila, this.col, v); return this; }
  setFontWeight() { return this; }
  setNumberFormat(formato) { this.hoja.formatos.push({ col: this.col, formato }); return this; }
  setDataValidation(regla) { this.hoja.validaciones.push({ col: this.col, regla }); return this; }
  clearDataValidations() { this.hoja.validaciones.push({ col: this.col, regla: null }); return this; }
  protect() {
    const proteccion = new ProteccionFalsa('RANGE');
    this.hoja.protecciones.push(proteccion);
    return proteccion;
  }
}

class ProteccionFalsa {
  constructor(tipo) { this.tipo = tipo; this.descripcion = ''; this.soloAviso = false; }
  setDescription(d) { this.descripcion = d; return this; }
  getDescription() { return this.descripcion; }
  setWarningOnly(v) { this.soloAviso = v; return this; }
}

class HojaFalsa {
  constructor(nombre) {
    this.nombre = nombre;
    this.celdas = new Map();
    this.validaciones = [];
    this.formatos = [];
    this.protecciones = [];
    this.filasFijas = 0;
    // Tamaño de una hoja nueva de Google.
    this.maxFilas = 1000;
    this.maxColumnas = 26;
  }
  leer(f, c) { return this.celdas.has(`${f},${c}`) ? this.celdas.get(`${f},${c}`) : ''; }
  // Como Google: un texto con apóstrofo adelante queda como texto, sin el apóstrofo.
  escribir(f, c, v) { this.celdas.set(`${f},${c}`, typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v); }
  getName() { return this.nombre; }
  getLastRow() {
    let ultima = 0;
    for (const [clave, v] of this.celdas) if (v !== '') ultima = Math.max(ultima, Number(clave.split(',')[0]));
    return ultima;
  }
  getLastColumn() {
    let ultima = 0;
    for (const [clave, v] of this.celdas) if (v !== '') ultima = Math.max(ultima, Number(clave.split(',')[1]));
    return ultima;
  }
  getMaxRows() { return this.maxFilas; }
  getMaxColumns() { return this.maxColumnas; }
  insertRowsAfter(_despues, cuantas) { this.maxFilas += cuantas; }
  // Como Google: corre a la derecha las celdas desde esa columna.
  insertColumnBefore(col) {
    const corridas = new Map();
    for (const [clave, v] of this.celdas) {
      const [f, c] = clave.split(',').map(Number);
      corridas.set(`${f},${c >= col ? c + 1 : c}`, v);
    }
    this.celdas = corridas;
    this.maxColumnas += 1;
  }
  appendRow(fila) {
    const n = this.getLastRow() + 1;
    if (n > this.maxFilas) this.maxFilas = n;
    if (fila.length > this.maxColumnas) this.maxColumnas = fila.length;
    fila.forEach((v, j) => this.escribir(n, j + 1, v));
    return this;
  }
  getRange(fila, col, filas = 1, cols = 1) {
    // Como Apps Script: un rango fuera de la hoja tira excepción.
    if (fila < 1 || col < 1 || fila + filas - 1 > this.maxFilas || col + cols - 1 > this.maxColumnas) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    return new RangoFalso(this, fila, col, filas, cols);
  }
  getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
  setFrozenRows(n) { this.filasFijas = n; }
  setColumnWidth() {}
  clear() { this.celdas.clear(); }
  protect() {
    const proteccion = new ProteccionFalsa('SHEET');
    this.protecciones.push(proteccion);
    return proteccion;
  }
  getProtections(tipo) { return this.protecciones.filter((p) => p.tipo === tipo); }
  /** Matriz con los valores cargados, para inspeccionar en los tests. */
  valores() { return this.getDataRange().getValues(); }
}

class LibroFalso {
  constructor() { this.hojas = []; this.activa = null; }
  getSheetByName(nombre) { return this.hojas.find((h) => h.nombre === nombre) || null; }
  insertSheet(nombre) { const h = new HojaFalsa(nombre); this.hojas.push(h); return h; }
  setActiveSheet(h) { this.activa = h; }
  moveActiveSheet(posicion) {
    this.hojas = this.hojas.filter((h) => h !== this.activa);
    this.hojas.splice(posicion - 1, 0, this.activa);
  }
  nombres() { return this.hojas.map((h) => h.nombre); }
}

function constructorValidacion() {
  const regla = {};
  const b = {
    requireValueInList(lista, desplegable) { regla.lista = lista; regla.desplegable = desplegable; return b; },
    requireNumberGreaterThanOrEqualTo(n) { regla.min = n; return b; },
    requireNumberBetween(a, z) { regla.min = a; regla.max = z; return b; },
    setAllowInvalid(v) { regla.permiteInvalido = v; return b; },
    setHelpText(t) { regla.ayuda = t; return b; },
    build() { return regla; },
  };
  return b;
}

function spreadsheetAppFalso(libro) {
  return {
    getActiveSpreadsheet: () => libro,
    // Registra cada flush para comprobar que pasa antes de soltar el lock.
    flush: () => { (libro.eventos = libro.eventos || []).push('flush'); },
    newDataValidation: constructorValidacion,
    ProtectionType: { RANGE: 'RANGE', SHEET: 'SHEET' },
  };
}

module.exports = { LibroFalso, spreadsheetAppFalso };
