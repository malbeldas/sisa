# Audit Prompt — SISA tienda web

> **Cómo se usa.** Correr este prompt al cerrar cada deliverable (cada milestone: ambiente de pruebas del 15/12 y salida del 1/1, o cada ~10 issues si un milestone se alarga), indicando el rango de issues o de commits que cubre. El agente entrega un reporte estructurado — **nunca aplica cambios directamente** sobre código ni sobre documentación.
>
> **Precondición.** El agente leyó `CLAUDE.md`. Si no, leerlo es el paso 0.

---

**IMPORTANTE — PRIMER PASO:** leer `CLAUDE.md` y `specs/SPEC.md` antes de auditar.

## 📋 Alcance de la auditoría

<Rango de issues o de commits — lo completa el usuario al invocar el prompt.>

## 🔍 Qué se audita

### A. Deriva de documentación viva

Comparar lo que `specs/SPEC.md` describe (datos §3, acciones §4, fuera de alcance §5, stack §6, reglas duras §7) contra lo que el código del rango realmente hace. Por cada discrepancia, reportar:

- Sección afectada.
- Qué dice la SPEC vs. qué hace el código.
- Diff propuesto — este prompt **nunca aplica cambios directamente**, queda para que el humano lo revise. (La actualización directa ocurre por tarea, en el TEP; acá solo se reporta lo que quedó desincronizado.)

Recordar que cada tarea del rango debió **aplicar directamente** su actualización de documentación viva (TEP, "Impacto en documentación viva"). El foco de esta sección es detectar dónde esa actualización faltó, quedó incompleta o quedó incorrecta. Revisar también que ninguna pregunta de §9 se haya marcado resuelta sin respuesta de Maxi o del cliente, y que nada **[A validar]** se haya implementado.

### B. Integridad de la descripción de cada issue

Para cada issue del rango, verificar en el historial de ediciones que su descripción no fue cambiada después de aprobada para coincidir con lo implementado. Si se detecta una edición retroactiva, señalarla como violación: el issue debe permanecer tal como fue aprobado; las desviaciones viven en el checklist de validación de esa tarea.

### C. Deuda técnica y violaciones de convención

- Violaciones de las reglas duras de `specs/SPEC.md` §7 / `CLAUDE.md` §4.3: precio, envío o stock calculados en el navegador; stock descontado sin pago confirmado; secretos en el repo, la planilla o el sitio; datos de clientas en URLs, logs o consola; PRs R2 sin `revisor-riesgo`.
- Webhook que confía en el cuerpo de la notificación; opciones de envío "a confirmar".
- TODOs, workarounds o código temporal que se volvió permanente sin issue de seguimiento.
- Cobertura de tests por debajo de la matriz (`CLAUDE.md` §4.4 / TEP §3.7).
- Pantallas sin revisión de accesibilidad a 375 y 1280 px, o con colores, tamaños o componentes fuera de las guías de diseño.
- Lógica duplicada entre el sitio y el Apps Script, o entre issues del rango.

### D. Oportunidades de mejora

- Patrones repetidos en 3 o más issues del rango que podrían extraerse a una convención nueva o a un helper compartido.
- Secciones de la SPEC que quedaron desactualizadas en más de un issue del rango — señal de que la actualización directa por tarea no se está aplicando de forma consistente.

### E. Delegación y calidad

- PRs R2 del rango sin `revisor-riesgo` antes del merge.
- Hallazgos del revisor y cuáles se corrigieron; bugs posteriores que el revisor no vio.
- Rondas de corrección por PR: más de 2 indica decisiones abiertas al planificar.
- Cupo del plan por issue, según la línea de cada PR (`n/d` cuenta como dato faltante, no como violación).
- Guardas que bloquearon algo, y si el bloqueo era correcto.

## 📘 Reporte esperado

Por cada hallazgo: severidad (crítico / importante / menor), ubicación exacta, descripción, acción propuesta. Agrupado por sección (A, B, C, D, E).

**Nunca aplicar cambios directamente** — ni sobre código, ni sobre `specs/SPEC.md`, ni sobre la descripción de ningún issue. El reporte es insumo para que el humano priorice, no una ejecución automática.

---

## 🎯 Reglas de comportamiento

- Fundar todo hallazgo en evidencia concreta (diff, commit, línea de código) — no especular.
- Si una auditoría anterior ya reportó un hallazgo que sigue sin resolverse, referenciarlo en vez de reescribirlo desde cero.
- Español rioplatense profesional sin emojis decorativos, salvo los marcadores canónicos de este template.
