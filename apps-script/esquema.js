/**
 * Esquema de la planilla de SISA (SPEC §3).
 *
 * Cada pestaña es una tabla: la fila 1 tiene los encabezados (las claves de
 * abajo, en este orden) y cada fila siguiente es un registro.
 *
 * Tipos de columna:
 * - texto: cualquier texto.
 * - entero: número entero; `min` y `max` opcionales.
 * - opcion: uno de los valores de `opciones` (desplegable en la planilla).
 * - fotos: una o más direcciones https, una por línea o separadas por coma.
 * - fecha: fecha y hora (la escribe el sistema).
 *
 * `requerido` indica que la celda no puede quedar vacía.
 * `editaSistema` marca las pestañas que escribe el Apps Script y no las dueñas.
 * `agregada` marca una columna sumada después de que la planilla ya podía
 * existir: "Armar planilla" la inserta en su lugar si la pestaña tiene los
 * encabezados de antes (planilla.js, `columnasParaAgregar`).
 */
var ESQUEMA = [
  {
    nombre: 'productos',
    columnas: [
      { clave: 'id', tipo: 'texto', requerido: true },
      { clave: 'nombre', tipo: 'texto', requerido: true },
      { clave: 'categoria', tipo: 'texto', requerido: true },
      { clave: 'descripcion', tipo: 'texto', requerido: false },
      { clave: 'precio', tipo: 'entero', requerido: true, min: 1 },
      { clave: 'fotos', tipo: 'fotos', requerido: false },
      { clave: 'activo', tipo: 'opcion', requerido: true, opciones: ['sí', 'no'] }
    ]
  },
  {
    nombre: 'variantes',
    columnas: [
      { clave: 'id', tipo: 'texto', requerido: true },
      { clave: 'producto_id', tipo: 'texto', requerido: true },
      // Una prenda viene en varios colores y se publica una sola vez (#28).
      { clave: 'color', tipo: 'texto', requerido: true, agregada: true },
      { clave: 'talle', tipo: 'opcion', requerido: true, opciones: ['S', 'M', 'L'] },
      { clave: 'stock', tipo: 'entero', requerido: true, min: 0 }
    ]
  },
  {
    nombre: 'zonas_envio',
    columnas: [
      { clave: 'cp_desde', tipo: 'entero', requerido: true, min: 1000, max: 9999 },
      { clave: 'cp_hasta', tipo: 'entero', requerido: true, min: 1000, max: 9999 },
      { clave: 'zona', tipo: 'opcion', requerido: true, opciones: ['CABA', 'GBA'] },
      { clave: 'metodo', tipo: 'opcion', requerido: true, opciones: ['moto'] }
    ]
  },
  {
    nombre: 'pedidos',
    editaSistema: true,
    columnas: [
      { clave: 'id', tipo: 'texto' },
      { clave: 'fecha', tipo: 'fecha' },
      { clave: 'estado', tipo: 'opcion', opciones: ['pendiente_pago', 'pagado', 'rechazado', 'cancelado'] },
      { clave: 'nombre', tipo: 'texto' },
      { clave: 'email', tipo: 'texto' },
      { clave: 'telefono', tipo: 'texto' },
      { clave: 'dni', tipo: 'texto' },
      { clave: 'metodo_envio', tipo: 'texto' },
      { clave: 'direccion', tipo: 'texto' },
      { clave: 'cp', tipo: 'texto' },
      { clave: 'zona', tipo: 'texto' },
      { clave: 'precio_envio', tipo: 'entero' },
      { clave: 'subtotal', tipo: 'entero' },
      { clave: 'total', tipo: 'entero' },
      { clave: 'mp_preference_id', tipo: 'texto' },
      { clave: 'mp_payment_id', tipo: 'texto' }
    ]
  },
  {
    nombre: 'items_pedido',
    editaSistema: true,
    columnas: [
      { clave: 'pedido_id', tipo: 'texto' },
      { clave: 'variante_id', tipo: 'texto' },
      { clave: 'nombre_snapshot', tipo: 'texto' },
      { clave: 'color', tipo: 'texto', agregada: true },
      { clave: 'talle', tipo: 'texto' },
      { clave: 'precio_unitario_snapshot', tipo: 'entero' },
      { clave: 'cantidad', tipo: 'entero' }
    ]
  },
  {
    // Solicitudes del Botón de arrepentimiento, una por pedido (#17).
    nombre: 'arrepentimientos',
    editaSistema: true,
    columnas: [
      { clave: 'codigo', tipo: 'texto' },
      { clave: 'fecha', tipo: 'fecha' },
      { clave: 'pedido_id', tipo: 'texto' },
      { clave: 'nombre', tipo: 'texto' },
      { clave: 'email', tipo: 'texto' }
    ]
  },
  {
    nombre: 'config',
    columnas: [
      { clave: 'clave', tipo: 'texto', requerido: true },
      { clave: 'valor', tipo: 'texto', requerido: false }
    ]
  }
];

/**
 * Claves de `config` que el armado crea si no existen (SPEC §3).
 * Un valor vacío significa que falta el dato (SPEC §9).
 */
var CONFIG_INICIAL = [
  ['mail_avisos', 'sisa.tiendaweb@gmail.com'],
  ['whatsapp', '11 6424 4895'],
  ['instagram', ''],
  ['texto_cambios', ''],
  ['texto_arrepentimiento', ''],
  ['envio_correo_domicilio', ''],
  ['envio_correo_sucursal', ''],
  // Cotización en línea de MiCorreo (#19): si falta un dato, se usa el precio fijo.
  ['correo_cp_origen', ''],
  ['paquete_peso_g', ''],
  ['paquete_alto_cm', ''],
  ['paquete_ancho_cm', ''],
  ['paquete_largo_cm', '']
];

/** Nombre de la pestaña de instrucciones para las dueñas. */
var PESTANA_INSTRUCCIONES = 'instrucciones';

/** Devuelve la definición de una pestaña por nombre, o null. */
function pestanaPorNombre(nombre) {
  for (var i = 0; i < ESQUEMA.length; i++) {
    if (ESQUEMA[i].nombre === nombre) return ESQUEMA[i];
  }
  return null;
}

/** Devuelve los encabezados de una pestaña, en orden. */
function encabezados(nombre) {
  return pestanaPorNombre(nombre).columnas.map(function (c) { return c.clave; });
}
