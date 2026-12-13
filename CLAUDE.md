---
name: sisa
description: Governance file for AI coding agents working on SISA. Defines documentation routing, precedence rules, and operational protocol.
---

# CLAUDE.md — SISA tienda web

> Esta es la primera lectura obligatoria antes de cualquier tarea. Te dice **dónde está la verdad** sobre cada aspecto del proyecto y **en qué orden** consultarla.

---

## 1. Qué es este proyecto

Tienda web propia de SISA, marca de ropa femenina de Cintia y Sabrina (Villa del Parque, Buenos Aires), que revende prendas de proveedores. La clienta ve el catálogo, arma el carrito, elige envío o retiro y paga con Mercado Pago; el pedido queda en una planilla de Google y las dueñas reciben un mail. No es multi-vendedor. Fase actual: alcance mínimo para el ambiente de pruebas del 15/12/2026 (lo usan las dueñas con pagos de prueba); salida el 1/1/2027. Desarrollador solo, unas 4 h por semana.

No hay glosario separado: el vocabulario está en `specs/SPEC.md`.

---

## 2. Stack (resumen — fuente de verdad: `specs/SPEC.md` §6)

- Frontend: HTML, CSS y JavaScript sin build, publicado en GitHub Pages.
- Backend: Google Apps Script (Web App), un deploy por ambiente.
- Datos: planilla de Google, una por ambiente (pruebas y producción). Pestañas en `specs/SPEC.md` §3.
- Pagos: Mercado Pago Checkout Pro; credenciales de prueba en el ambiente de pruebas.
- Email: `MailApp` de Apps Script.
- Tests: `node:test` para la lógica pura (precios, envío, carrito) y Playwright para el flujo de compra.
- Diseño: Figma Make "SISA Foundations y Home" y las guías de diseño (ver §3).

Estructura de carpetas (confirmada en #15): `web/` (sitio estático), `apps-script/` (código del Apps Script, todos los archivos comparten el ámbito global como en Google), `tests/unit/` (`node:test`, corre con `npm test`), `tests/helpers/` (carga de `apps-script/` en un contexto `vm` y dobles de los servicios de Google), `tests/e2e/` (Playwright), `scripts/` (armado de la carpeta que publica GitHub Pages, #18), `specs/`. `ambientes.json` tiene la URL del Web App de cada ambiente.

---

## 3. Mapa de documentación — qué consultar para qué

La documentación está en `specs/`. Cada archivo es **autoritativo en su área** y las áreas no se solapan.

| Pregunta que estás resolviendo | Archivo autoritativo | Tipo de contenido |
|---|---|---|
| ¿Qué hace el sistema, qué datos guarda, qué acciones expone, qué NO hace, qué reglas son duras? | `specs/SPEC.md` | Spec mini: actores, datos (§3), acciones (§4), fuera de alcance (§5), stack (§6), reglas duras (§7), riesgos (§8), pendientes (§9) |
| ¿Cómo ejecuto una tarea paso a paso? | `specs/task-execution-prompt.md` | Workflow Learn → Plan → Write → Validate |
| ¿Cómo audito un deliverable? | `specs/audit-prompt.md` | Reporte de deriva, deuda y convenciones |
| ¿Qué tarea tengo que hacer? | GitHub Issues de `malbeldas/sisa` | Issue con criterios de aceptación y riesgo |
| ¿Qué entró en cada versión publicada y qué falta? | `specs/versiones/<versión>.md` | Notas de versión: qué incluye, qué falta, link al guion de prueba y a la auditoría |
| ¿Cómo se ve una pantalla? | Figma Make "SISA Foundations y Home" y las guías `overview`, `visual-system`, `patterns`, `anti-patterns`, `accessibility` (hoy fuera del repo, en los archivos del proyecto) | Tokens, componentes, convenciones de e-commerce y mínimos de accesibilidad |

### Precedencia ante conflicto

Si dos fuentes se contradicen:

1. `specs/SPEC.md` gana sobre cualquier otra fuente en comportamiento, datos, alcance y reglas duras.
2. Las guías de diseño ganan sobre Figma Make en colores, tipografía, tamaños y accesibilidad; Figma gana en composición de pantallas.
3. Un issue no puede contradecir `specs/SPEC.md`: si lo hace, gana la SPEC y se reporta.
4. Todo lo marcado **[A validar]** en `specs/SPEC.md` no se implementa hasta que la pregunta de §9 tenga respuesta.

Si después de aplicar las reglas anteriores el conflicto persiste: **detenerse y reportar la discrepancia** al humano antes de codear.

---

## 4. Protocolo operativo para cada tarea

**Toda tarea que llega a Claude Code se ejecuta en este orden. Sin excepciones.**

### 4.1 Identificar referencias involucradas

La SPEC no usa IDs de reglas. Se cita por sección: `SPEC §7.2` (regla dura 2), `SPEC §4` (acción `pedido`), `SPEC §3` (pestaña `pedidos`). Los issues se citan por número (`#12`).

> **Regla dura:** las reglas se citan por sección, no se parafrasean.

### 4.2 Ejecutar el workflow Learn → Plan → Write → Validate

Definido en detalle en `specs/task-execution-prompt.md`.

Resumen:

1. **LEARN** — leer docs, citar secciones, escanear código existente. Si el issue tiene sub-issues, traerlas también.
2. **PLAN** — diseñar, justificar decisiones y declarar riesgo (§8), planificando en base al issue y a todas sus sub-issues.
3. **WRITE** — implementar código + tests.
4. **VALIDATE** — checklist contra las reglas duras, tests y accesibilidad.

### 4.3 Reglas duras para producción de código

Citadas de `specs/SPEC.md` §7:

1. **El servidor es la única fuente de precio, envío y stock.** El Apps Script recalcula todo al crear el pedido; lo que manda el navegador solo indica qué se eligió.
2. **El stock se descuenta con `LockService` y solo cuando Mercado Pago confirma el pago,** consultando el pago a la API. Un pedido sin pago no reserva stock.
3. **Secretos fuera del repo y de la planilla:** el access token de Mercado Pago va en las propiedades del script. Las contraseñas de la página 10 de la guía de marca nunca se copian a ningún archivo.
4. **Datos de clientas** (nombre, email, teléfono, DNI, dirección) nunca en URLs, logs ni en la consola del navegador.
5. **Riesgo R2 con `revisor-riesgo` obligatorio antes del merge** en: carrito, checkout, pago, precios, stock, cálculo de envío, datos de clientas y secretos.

Además, de `specs/SPEC.md` §4 y §5:

- El webhook de Mercado Pago nunca confía en el cuerpo de la notificación: siempre consulta el pago a la API.
- Nunca se muestra "envío a confirmar": toda opción de envío tiene precio o es retiro sin cargo. Única excepción: la moto, que es "a convenir por WhatsApp" y se paga aparte (`specs/SPEC.md` §3, #30).
- Nada de lo listado en `specs/SPEC.md` §5 se implementa sin cambiar antes la SPEC.

### 4.4 Reglas duras para testing

| Capa | Test requerido | Obligatorio |
|---|---|---|
| Lógica pura (precio, envío por CP, totales del carrito, validación de datos) | Unitario con `node:test` | Sí, para todo código nuevo |
| Acciones del Apps Script (`catalogo`, `envio`, `pedido`, `webhook_mp`, `estado`, `arrepentimiento`) | Unitario con `node:test` sobre la lógica extraída; las llamadas a Google y Mercado Pago se reemplazan por dobles | Sí, en todo cambio R2 |
| Flujo de compra en el sitio (catálogo → carrito → checkout → pago de prueba) | Playwright | Sí, antes del 15/12 |
| Pantallas | Revisión a 375 y 1280 px contra las guías de accesibilidad: CUMPLE / CORREGIR / NO EVALUADO | Sí, en cada pantalla nueva |

Nunca se usan credenciales reales de Mercado Pago en tests ni en el ambiente de pruebas.

### 4.5 Actualización de documentación viva

Si la tarea cambia el comportamiento real del sistema — una regla, una acción, una pestaña de la planilla, un flujo — **editar directamente** `specs/SPEC.md` para que refleje lo que el sistema ahora hace. La documentación viva se actualiza en la misma tarea que introduce el cambio: no es una sugerencia para después ni un diff que espera aprobación.

Esta verificación es **obligatoria en toda tarea**, incluso cuando no hay nada que cambiar: declarar explícitamente "Sin impacto en documentación viva" en vez de omitir la sección. Omitir esta actualización en silencio es exactamente el modo de falla que esta regla busca evitar.

Al aplicar el cambio, **reportar qué archivos y secciones se tocaron** en el checklist de validación de la tarea, para que el humano lo pueda revisar. Editás la documentación viva; **nunca** tocás la descripción del issue (§4.6).

Las respuestas pendientes de §9 no se cierran por cuenta propia: solo se mueven a "Resueltas" cuando Maxi o el cliente respondieron.

### 4.6 La descripción del issue es un snapshot, no documentación viva

La descripción del issue de GitHub describe lo que se aprobó construir para **esa** tarea puntual, en el momento en que se aprobó.

- **Nunca se reescribe** para que coincida con lo que finalmente se implementó.
- Si la implementación final se desvía del plan aprobado, la desviación se documenta en el checklist de validación de la tarea (`specs/task-execution-prompt.md`, Fase 4.5) — no se retro-edita el issue.
- Los cambios que la tarea introduce al comportamiento real del sistema se reflejan en la **documentación viva** (§4.5 arriba), nunca en el issue — que queda como registro histórico de esa decisión, tal como fue aprobado.

### 4.7 Auditoría periódica de deliverable

Al cerrar cada deliverable (cada milestone: ambiente de pruebas del 15/12 y salida del 1/1, o cada ~10 issues si un milestone se alarga), correr `specs/audit-prompt.md` indicando el rango de issues o commits que cubre. Produce un reporte de deriva de documentación viva, integridad de los issues, deuda técnica y violaciones de convención — **nunca aplica cambios directamente**, ni sobre código ni sobre documentación.

---

## 5. Lo que NO está cubierto por la documentación (todavía)

- Contratos detallados de las acciones del Apps Script (formato de request, response y errores): solo hay la lista de `specs/SPEC.md` §4.
- Design system dentro del repo: las guías viven en los archivos del proyecto y en Figma Make; el color de ok es provisional; el de error es rojo `--error` #B3261E (#99, `specs/SPEC.md` §9).
- Convenciones de nombres del código (la estructura de carpetas está en §2).
- Integración con la API de MiCorreo de Correo Argentino: la cotización está en `apps-script/micorreo.js` (#19, `specs/SPEC.md` §4); el contrato sale de un cliente no oficial y falta validarlo con credenciales reales. La creación de envíos en MiCorreo no está.
- Textos legales finales de cambios y arrepentimiento (pendiente de revisión profesional, `specs/SPEC.md` §8).

---

## 6. Reglas de comunicación con el humano

- **Tono profesional y conciso** en español rioplatense.
- **Citar secciones de la SPEC siempre** (`SPEC §7.1`).
- **Decir "no sé"** cuando la SPEC no cubre el caso.

---

## 7. Cómo arrancar una tarea (cheat sheet)

1. Leer el issue (`gh api repos/malbeldas/sisa/issues/<n>`): título, descripción, criterios de aceptación, riesgo y sub-issues (`gh api repos/malbeldas/sisa/issues/<n>/sub_issues`).
2. Abrir solo las secciones de `specs/SPEC.md` que el issue cita.
3. Seguir `specs/task-execution-prompt.md` en orden: LEARN → PLAN → WRITE → VALIDATE.
4. Trabajar en una rama `tipo/descripcion-corta`, o en la rama `claude/project-thread-*` que asigna la sesión de Claude Code (así fueron todas las de M1 y M2); commits en inglés, en imperativo, con el número de issue.
5. Correr los tests antes de entregar.
6. En la descripción del PR, cerrar el issue con `Closes #N` (en inglés: GitHub no reconoce "Cierra #N" y el issue queda abierto).

Al cerrar un deliverable: correr `specs/audit-prompt.md`.

## 8. Riesgo, revisión y subagentes

> Viene de `malbeldas/prompts` `base/`. Las guardas de `.claude/` bloquean lo prohibido; esta sección dice cuándo usar cada cosa.

**Al empezar cada issue, declarar en el plan el riesgo y el modo.**

| Riesgo | Qué es | Antes de pedir el merge |
|---|---|---|
| R0 | Textos, docs, estilos, tests | CI en verde |
| R1 | Lógica y pantallas comunes | CI en verde; `revisor-riesgo` si el PR pasa de 800 líneas |
| R2 | Toca un área sensible, aunque sea una línea | CI en verde + `revisor-riesgo` obligatorio |

- **Áreas sensibles de este proyecto:** carrito, checkout, pago (Mercado Pago y su webhook), precios, stock, cálculo de envío, datos de clientas y secretos (propiedades del script, `.clasprc.json`, credenciales de Mercado Pago y de Correo Argentino).
- **Acciones con costo o efecto real (piden confirmación por guarda):** `clasp push` y `clasp deploy`, llamadas a la API de Mercado Pago o de Correo Argentino, `gh workflow run`. Prohibido: pagos reales, mails a clientas reales y tocar la planilla de producción desde un agente.
- **Modo:** por defecto se trabaja sin subagentes. Si el issue toca 2 capas o más y se estima en más de 800 líneas, o en más de 3.000, proponer partirlo antes de empezar. Las líneas generadas por script no cuentan.
- **Encargo al revisor:** issue, riesgo, `base <sha> · rama · head <sha>` y áreas tocadas. Una pasada completa; si hubo correcciones, otra solo sobre el diff. Sin pasadas de rutina.
- **Hallazgos [alta]:** se corrigen, o se decide con el humano, antes del merge.
- **Cupo del plan:** antes de lanzar un subagente, mirar el uso de la cuenta. Si el semanal va más de 10 puntos por encima de lo transcurrido de la semana, o el de 5 horas pasa del 70 %, solo se revisa R2. Por encima del 90 %, no se lanzan subagentes: se deja el trabajo prolijo y lo pendiente anotado en el issue. R2 nunca se saltea por cupo: el PR espera.
- **Descripción del PR:** una línea `Riesgo: R? · Revisor: <veredicto> o no aplica · Cupo semanal: <inicio> → <fin>`. Si la sesión no puede ver el uso de la cuenta (pasó en todo M1), se escribe `Cupo semanal: n/d`; no se inventa el dato.
- **Si una guarda bloquea algo,** no se rodea: se reporta.

---

*Documento vivo. Si encontrás un caso recurrente no cubierto, proponé adición a este archivo antes que improvisar.*
