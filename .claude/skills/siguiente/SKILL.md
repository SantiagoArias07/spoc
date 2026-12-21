---
name: siguiente
description: Toma el siguiente milestone pendiente del ROADMAP de SPOC + ARCO, lo explica y propone un plan antes de tocar código. Úsalo al empezar una sesión de trabajo.
disable-model-invocation: true
argument-hint: "[milestone opcional, p. ej. M2]"
---

Milestone pedido (si viene vacío, toma el siguiente pendiente): $ARGUMENTS

1. Lee `docs/ROADMAP.md` y ubica el milestone: el pedido arriba o, si no hay, el primero con casillas sin marcar.
2. Relee las secciones de `docs/ARCHITECTURE.md`, `docs/SECURITY.md` y los ADRs que apliquen. Si `docs/PROMPTS.md` tiene un prompt para ese milestone, úsalo como especificación.
3. Revisa el estado real del código: no asumas que el ROADMAP está al día.
4. Responde con:
   - Qué falta del milestone y su criterio de "hecho".
   - Un plan de máximo 8 pasos, con los archivos a crear o tocar y sus tests.
   - Hasta 3 decisiones que necesitas de mí, cada una con tu recomendación.
   - Riesgos de seguridad si toca herramientas T2/T3, auth, red o datos externos.
5. No edites nada hasta que apruebe el plan. Cuando lo apruebe: crea la rama `m<N>-<slug>` y empieza por los tests.
