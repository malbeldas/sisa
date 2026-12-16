# Regresión · 16/12/2026 · PR #103 a #109 y #111

Base 3a7de9e (merge del PR #111 en main). Cubre los PR fusionados #103, #104, #105, #106, #108, #109 y #111. El #107 se fusionó contra la rama de #105 y no llegó a main; su contenido entró por #110 en el PR #111. Ejecución local con Node 22: `npm test` 409 aprobados y `npm run test:e2e` 446 aprobados y 14 omitidos. `node qa/generar.js --check` valida casos.txt, que cada caso nombre un test existente y que HTML y matriz estén al día. Todo esto es simulación: la CI usa dobles y sitio interceptado. No acredita integración con Google, correo ni Mercado Pago.

Compatibilidad. Se conservan QA-001 a 020, la clave local `sisa.qa.v1` y las copias JSON `schema: 1`: una copia del 15/12 se importa y se vuelve a exportar igual. El informe CSV y la matriz suman al final las columnas Validación y Guion UAT. Se agregan QA-021 a 030, sin reutilizar identificadores.

Tipos de validación en el tablero:
- Simulación con dobles (14 casos): la lógica pasa en CI. No prueba el despliegue.
- Sitio de pruebas (15 casos): revisión manual en la tienda de prueba con datos ficticios.
- Validación real pendiente (1 caso, QA-030): Apps Script de pruebas actualizado y pago de prueba dentro del guion UAT.

Por área:
- Buscador, SPEC §4 · #91. D01 quedó corregido en el PR #103: el enlace se genera sin excepción y se omite solo el emoji que cruza las 60 posiciones. QA-019 y 020 pasan a cubiertos en CI y QA-020 describe el comportamiento fusionado.
- Pago atómico, SPEC §7.2 · #110. El hallazgo alto del PR #105 (corte entre la primera y la segunda variante) se cierra en simulación con el PR #111: QA-021 lote completo o nada, QA-022 respuesta perdida confirmada por relectura y `error_interno` sin avisos si no se confirma el pago exacto, QA-023 última unidad disputada y rechazo tardío. **Validación real pendiente:** al 16/12 no está confirmado que el Apps Script de pruebas tenga el Codigo.gs y el appsscript.json del PR #111, con el servicio avanzado Sheets autorizado y una versión nueva desplegada. Hasta entonces QA-030 queda Bloqueado y el riesgo de §7.2 no se da por cerrado en el ambiente.
- Reintentos y precios, SPEC §7.1 · #19. QA-024 reintento del checkout sin duplicar solicitudes. QA-025 precio y tarifa cambiados entre carrito y checkout coinciden en pedido y preferencia. QA-026 una línea agotada bloquea el pedido entero. El reintento simulado no acredita idempotencia si el pedido ya se guardó y se cortó la conexión (PR #106).
- Accesibilidad, #88, #90 y #9. QA-027 franja y teclado a 320 px (PR #109). QA-028 WhatsApp dentro del pie (PR #109, axe `region` reactivada en ayuda, categorías y buscador). QA-029 anuncio al quitar una prenda, verificado aparte de las líneas (PR #108). Sigue pendiente la revisión con lector de pantalla real.

Referencias obsoletas detectadas (no se tocan fuera de qa/):
- Guion UAT (https://claude.ai/artifact/NPHfXtSXcuSxdaFQiVvFy4), prueba 7: dice que el Botón de arrepentimiento está "arriba de todo". Desde #101 está en el pie y en Cambios. QA-015 ya lo verifica así.
- Guion UAT, prueba 2: no pide dos prendas distintas ni el permiso de Sheets. QA-030 lo agrega como condición para validar §7.2.
- specs/versiones/1.0.0-uat.md: los totales de tests son del 13/12 y la etiqueta `v1.0.0-uat` sigue ausente en el remoto.
- Se renovaron los hashes de qa/base.txt tras revisar los cambios de README, SPEC y la nota de versión del PR #111.

Pendiente: los 30 casos manuales, el lector de pantalla, la cotización real de MiCorreo (§9) y el pago atómico en el Apps Script desplegado.

# Regresión inicial · 15/12/2026 (histórico)

Base 4ebfd126f80ef7420e73e3836263e03788d0698c. [CI de la base](https://github.com/malbeldas/sisa/actions/runs/49167881102) con unit y e2e en verde. La CI usa dobles y sitio interceptado. No acredita integración con Google, correo ni Mercado Pago. Los 20 casos manuales están pendientes. La cobertura es parcial.

Abrir SISA.html localmente. Registrar versión, ambiente y commit. Empezar por P0. Ante falta de simuladores, marcar Bloqueado. Guardar JSON antes de mover el archivo o cambiar de navegador. El CSV es para lectura. No subir resultados con datos de clientas.

- SPEC §§2–4. Clienta sin cuenta, dueñas con planilla y sistema que valida. QA-001 a 004 y 017 a 020 cubren categorías, búsqueda, ficha y recuperación. PR #97 y #98. D01 se reproduce en la base con 59 letras y un emoji al generar el enlace. QA-019 y 020 dependen del PR #103. Pendiente revisión con lector de pantalla.
- SPEC §§3–4 y 7.1. QA-005 a 011 cubren carrito, entrega y validación. PR #100 dirige el foco a las opciones si el CP ya es válido. Revisar precios cambiados y cotización real en ambiente aislado. Confirmar pendientes de MiCorreo y medidas del paquete según §9.
- SPEC §7.2. QA-012 a 014. tests/unit/pago.test.js verifica aviso duplicado, reintento tras rechazo, lock ocupado y aviso único. Falta simular aprobaciones simultáneas para la última unidad y fallos entre escrituras. Conciliar pedidos, stock y avisos.
- QA-015 y 016. PR #102 mueve el acceso de arrepentimiento. Verificar menú, pie y formulario con correo simulado. Pendiente revisión de textos según §9.
- La nota 1.0.0-uat menciona una etiqueta ausente en el remoto al revisar. No se pudo cotejar el contenido de los dos artefactos externos de M1. No se certificó versión desplegada ni aceptación manual.

Para actualizar, seguir AGENTS.md. Solo la plantilla y casos.txt son fuentes del tablero. Ejecutar node qa/generar.js para regenerar HTML y matriz.
