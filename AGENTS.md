# QA independiente de SISA

Leer CLAUDE.md completo al iniciar. Prevalece SPEC §§3–9 en comportamiento. El issue es histórico. No cerrar preguntas de §9 ni cambiar CLAUDE.md, CI, despliegues o lógica para adaptar pruebas. No publicar ni usar datos personales, pagos, compras o correos reales.

## Regresión por PR

1. Learn. Registrar issue y subissues, PR, base, head, ambiente y versión. Comparar git diff --name-status BASE...HEAD y git log BASE..HEAD. Consultar qa/Auditoria.md y hashes de qa/base.txt. Releer documentos que cambiaron y solo secciones afectadas de SPEC. Seguir specs/task-execution-prompt.md. Si hay contradicción sin resolver, detener ese cambio y reportarlo.
2. Plan. Declarar riesgo y modo según CLAUDE §§4 y 8. Cruzar criterios con qa/matriz.csv. Buscar primero aserciones en tests/unit y tests/e2e. Distinguir requisito, propuesta, implementación y evidencia.
3. Write. Editar qa/casos.txt conservando identificadores, sin reutilizar bajas. Columnas separadas por barras verticales en el orden de qa/generar.js. Cada paso separa acción y resultado con >. Prefijo u: para unitarios. Ejecutar node qa/generar.js y revisar el diff de HTML y matriz. Añadir solo brechas reproducibles.
4. Validate. Node >=20, npm ci, npm test y npm run test:e2e con Chromium instalado. Para selección usar node --test tests/unit/archivo.test.js y npx playwright test tests/e2e/archivo.spec.js. Mantener ambos anchos, revisar teclado y axe cuando aplique. Catálogo afecta ficha y carrito. Envío afecta checkout y pedido. Pago afecta stock, estado, correos e idempotencia. Cambios compartidos requieren suite completa.
5. Exportar resultados por ejecución. Registrar fecha, SHA, comando, simulación o integración, aprobados, fallidos, TODO, bloqueos, evidencia depurada y cobertura pendiente. Defecto local con ID, pasos, esperado, obtenido, impacto y retest. No crear issues externos sin autorización. Renovar hashes tras revisar los cambios.
6. Declarar impacto documental. Antes de merge aplicar controles de CLAUDE §8, incluido revisor-riesgo para R2. Al cierre usar specs/audit-prompt.md solo para informar.
