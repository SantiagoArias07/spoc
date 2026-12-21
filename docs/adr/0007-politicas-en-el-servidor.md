# 0007 · Motor de políticas en el servidor

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
ARCO tendrá muchos clientes (Claude, Duet, Meta AI, Telegram, rutinas) y cada uno tiene sus propias reglas de aprobación; algunos, como las rutinas de Duet, pueden actuar sin preguntar. Además, el contenido externo puede traer instrucciones maliciosas.

## Decisión
- El motor de políticas vive en ARCO y envuelve cada herramienta.
- Cada herramienta tiene un tier fijo (T0 a T3); la lista ⛔ no tiene herramientas.
- T2 y T3 generan aprobaciones con la acción exacta, que expiran a las 24 horas y solo Santiago puede decidir desde SPOC.
- El contenido externo regresa etiquetado como no confiable y nunca cambia permisos.
- Todo queda en el registro de eventos.

## Consecuencias
- La seguridad no depende del modelo ni del cliente de turno.
- Auditoría completa de qué se hizo, quién lo pidió y cuánto costó.
- Más fricción (aprobar cosas). Se compensa con tiers bien puestos y aprobaciones de un toque en Telegram.

## Alternativas consideradas
- Confiar en las instrucciones del prompt: frágil ante inyección.
- Confiar en las aprobaciones de cada cliente: inconsistente entre clientes.

## Revisar cuando
Haya fatiga de aprobaciones (muchas aprobaciones iguales): ajustar tiers o crear reglas permanentes, siempre con ADR.
