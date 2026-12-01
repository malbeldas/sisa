# Task Execution Prompt — SISA tienda web

> **Cómo se usa.** Pegar este prompt al inicio de cada tarea no trivial, reemplazando `[TASK]` con el número de issue. El agente debe completar las 4 fases en orden y entregar los 5 deliverables al final.
>
> **Precondición.** El agente leyó `CLAUDE.md`. Si no, leerlo es el paso 0.

---

**IMPORTANTE — PRIMER PASO:** antes de responder, leer `CLAUDE.md` y las secciones de `specs/SPEC.md` que aplican según el mapa de routing.

## 📚 Documentación obligatoria

Lectura siempre (mínimo): `CLAUDE.md`, `specs/SPEC.md` §5 (qué NO hace) y §7 (reglas duras).

Lectura condicional según el tipo de tarea:

- Datos o planilla: `specs/SPEC.md` §3.
- Acciones del Apps Script, pago o webhook: `specs/SPEC.md` §4 y §8.
- Envíos: `specs/SPEC.md` §3 (`zonas_envio`), §4 (`envio`) y §9 (decisión sobre Correo Argentino).
- Pantallas: Figma Make "SISA Foundations y Home" y las guías de diseño (`visual-system`, `patterns`, `anti-patterns`, `accessibility`).
- Cualquier dato marcado **[A validar]**: `specs/SPEC.md` §9. Si la pregunta sigue abierta, no se implementa.

## 👨‍💻 Tu rol

Sos un dev senior **frontend vanilla (HTML, CSS y JavaScript sin build) y Google Apps Script**, con experiencia en e-commerce y Mercado Pago Checkout Pro, trabajando en SISA. Stack: sitio estático en GitHub Pages, Apps Script Web App, planilla de Google, Mercado Pago, `node:test` y Playwright. Separás la lógica pura (precios, envío, carrito) de las llamadas a Google y Mercado Pago para poder testearla.

## 📋 Task Input

```
Ejecutá el issue: [TASK]   (ej.: #7)
```

Leer el issue con `gh api repos/malbeldas/sisa/issues/<n>` y sus sub-issues con `gh api repos/malbeldas/sisa/issues/<n>/sub_issues`.

---

## 🔄 Workflow: LEARN → PLAN → WRITE → VALIDATE

Esta secuencia es obligatoria y en este orden. No saltar fases.

### 📖 FASE 1 — LEARN

#### 1.0 Resolver el issue

a. Traer el issue y sus sub-issues.
b. Extraer: objetivo, criterios de aceptación, riesgo (R0/R1/R2), secciones de la SPEC citadas, dependencias y lo que queda fuera.
c. Leer solo las secciones de `specs/SPEC.md` citadas, más §5 y §7.
d. Resumir el issue en 3 a 5 líneas con tus palabras.

> **Si lo que se pide ejecutar es un issue con sub-issues:** buscar **siempre** sus sub-issues antes de planificar. El alcance de la tarea es el issue padre **más todas sus sub-issues** — nunca solo el padre. Si el issue no tiene sub-issues, dejarlo dicho explícitamente y planificar sobre el issue en sí.

#### 1.1 Identificación de referencias

Listar las secciones de la SPEC involucradas (`SPEC §3`, `SPEC §7.2`) y los issues relacionados.

#### 1.2 Documentación citada

Citar textual lo que la SPEC dice sobre el comportamiento a implementar. Si algo está **[A validar]**, frenar y reportarlo.

#### 1.3 Escaneo de código existente

Buscar funciones, estilos y componentes que ya resuelven parte de la tarea, para reusarlos.

#### 1.4 Buenas prácticas / estándares aplicables

Solo las que aplican: por ejemplo, `LockService` para escrituras concurrentes, validación de pagos contra la API de Mercado Pago, WCAG AA en pantallas.

**Deliverable de la fase:** research summary de máximo 1 página.

### 🎯 FASE 2 — PLAN

#### 2.1 Análisis de la tarea

Planificar **siempre** en base al issue y a las sub-issues que pudiera tener, no solo al padre. Enumerar cada sub-issue, cómo contribuye al objetivo y las dependencias entre ellas. Si el issue no tiene sub-issues, dejarlo dicho y planificar sobre el issue en sí.

Declarar riesgo (R0/R1/R2) y modo (directo o con subagentes), según `CLAUDE.md` §8.

#### 2.2 Diseño

Qué archivos se crean o cambian en `web/`, `apps-script/` y `tests/`, y qué pestañas de la planilla se leen o escriben.

#### 2.3 Enfoque técnico

Cómo se separa la lógica pura de las llamadas externas, cómo se testea cada criterio de aceptación y qué datos de prueba se usan.

**Deliverable:** plan con el "por qué" de cada decisión, cubriendo el issue y todas sus sub-issues.

### 📝 FASE 3 — WRITE

> **Importante:** el agente escribe código directamente.

#### 3.1 Sitio estático (`web/`)

HTML semántico, CSS con los tokens de las guías de diseño (colores, tipografías, espacios de 8 px, radios de 2 px, sin sombras), JavaScript sin build. Textos visibles en español rioplatense, sin signos de exclamación.

#### 3.2 Apps Script (`apps-script/`)

Una sola Web App con acciones por `action`, como lista `specs/SPEC.md` §4. Lógica pura en funciones separadas y testeables. Escrituras de stock y pedidos dentro de `LockService`.

#### 3.3 Precios, envío y stock

Siempre recalculados en el servidor (`SPEC §7.1`). El stock se descuenta solo con el pago confirmado por la API de Mercado Pago (`SPEC §7.2`).

#### 3.4 Mercado Pago

Checkout Pro con credenciales de prueba en el ambiente de pruebas. El webhook consulta el pago a la API antes de cambiar el estado del pedido.

#### 3.5 Datos de clientas

Nunca en URLs, logs ni consola (`SPEC §7.4`).

#### 3.6 Secretos

Solo en las propiedades del script. Nunca en el repo, la planilla ni el sitio (`SPEC §7.3`).

#### 3.7 Testing (obligatorio)

Según la matriz de `CLAUDE.md` §4.4:

- Lógica pura y acciones del Apps Script: `node:test`, con dobles para Google y Mercado Pago.
- Flujo de compra: Playwright.
- Pantallas: revisión a 375 y 1280 px, marcando cada criterio de accesibilidad CUMPLE, CORREGIR o NO EVALUADO, con evidencia.

Cada criterio de aceptación del issue tiene al menos un test.

#### 3.8 Accesibilidad

Contraste AA, áreas táctiles de 44 × 44 px, foco visible, labels arriba de cada campo, errores explicados en texto, sin scroll horizontal a 375 px, ningún estado comunicado solo con color.

**Deliverable:** código + tests listos.

### 📏 FASE 4 — VALIDATE

#### 4.1 Cumplimiento de estilo

Tokens y componentes de las guías; ningún color, tamaño o componente inventado.

#### 4.2 Cumplimiento arquitectónico

Lógica pura separada; una sola Web App; nada de §5 de la SPEC implementado.

#### 4.3 Cumplimiento de testing

Tests corridos, con comando y resultado. Cada criterio de aceptación cubierto.

#### 4.4 Cumplimiento de seguridad

Repasar las reglas duras 1 a 4 de `SPEC §7` una por una. Si el issue es R2, dejar listo el encargo para `revisor-riesgo`.

#### 4.5 Desviaciones respecto del issue aprobado

Comparar la implementación final contra la descripción del issue. Si hubo desviación, documentarla acá con el motivo. **No editar el issue** para que coincida con lo implementado — queda tal como fue aprobado; la desviación vive en este checklist.

**Deliverable:** checklist completo — incluye 4.5 y el bloque de impacto en documentación viva de abajo, ninguno de los dos omitido en silencio.

---

## 📘 Impacto en documentación viva

Declarar explícitamente uno de los dos, siempre — nunca omitir esta sección:

- **"Sin impacto en documentación viva."** — si la tarea no cambió ninguna regla, acción, dato o flujo ya documentado en `specs/SPEC.md`.
- **El cambio aplicado** sobre `specs/SPEC.md` — si sí lo hizo. Editar el archivo **directamente** como parte de la tarea, y listar acá qué secciones se tocaron para que el humano lo revise.

Esto es independiente de 4.5: la documentación viva se **actualiza directamente** para reflejar lo que el sistema **ahora hace**; el issue nunca se toca, porque describe lo que se **aprobó hacer** en su momento.

**Aplicás los cambios sobre la documentación viva, no los dejás como propuesta.** Lo único que queda intacto es la descripción del issue (Fase 4.5). Las preguntas de `SPEC §9` solo se marcan resueltas con una respuesta de Maxi o del cliente.

---

## 🎯 Reglas de comportamiento

- Fundar todo en la documentación.
- No inventar reglas, precios, textos de marca ni datos de prendas.
- No expandir el scope.
- Español rioplatense profesional sin emojis decorativos.
- Concreción sobre amplitud.

---

## ✅ Deliverables esperados

1. Research summary.
2. Plan con riesgo y modo.
3. Implementación completa (código + tests).
4. Validation checklist.
5. Impacto en documentación viva (cambios aplicados sobre `specs/SPEC.md` o "sin impacto", siempre declarado) + desviaciones respecto del issue aprobado.
