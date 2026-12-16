# Regresión inicial · 15/12/2026

Base 4ebfd126f80ef7420e73e3836263e03788d0698c. [CI de la base](https://github.com/malbeldas/sisa/actions/runs/49167881102) con unit y e2e en verde. La CI usa dobles y sitio interceptado. No acredita integración con Google, correo ni Mercado Pago. Los 20 casos manuales están pendientes. La cobertura es parcial.

Abrir SISA.html localmente. Registrar versión, ambiente y commit. Empezar por P0. Ante falta de simuladores, marcar Bloqueado. Guardar JSON antes de mover el archivo o cambiar de navegador. El CSV es para lectura. No subir resultados con datos de clientas.

- SPEC §§2–4. Clienta sin cuenta, dueñas con planilla y sistema que valida. QA-001 a 004 y 017 a 020 cubren categorías, búsqueda, ficha y recuperación. PR #97 y #98. D01 se reproduce en la base con 59 letras y un emoji al generar el enlace. QA-019 y 020 dependen del PR #103. Pendiente revisión con lector de pantalla.
- SPEC §§3–4 y 7.1. QA-005 a 011 cubren carrito, entrega y validación. PR #100 dirige el foco a las opciones si el CP ya es válido. Revisar precios cambiados y cotización real en ambiente aislado. Confirmar pendientes de MiCorreo y medidas del paquete según §9.
- SPEC §7.2. QA-012 a 014. tests/unit/pago.test.js verifica aviso duplicado, reintento tras rechazo, lock ocupado y aviso único. Falta simular aprobaciones simultáneas para la última unidad y fallos entre escrituras. Conciliar pedidos, stock y avisos.
- QA-015 y 016. PR #102 mueve el acceso de arrepentimiento. Verificar menú, pie y formulario con correo simulado. Pendiente revisión de textos según §9.
- La nota 1.0.0-uat menciona una etiqueta ausente en el remoto al revisar. No se pudo cotejar el contenido de los dos artefactos externos de M1. No se certificó versión desplegada ni aceptación manual.

Para actualizar, seguir AGENTS.md. Solo la plantilla y casos.txt son fuentes del tablero. Ejecutar node qa/generar.js para regenerar HTML y matriz.
