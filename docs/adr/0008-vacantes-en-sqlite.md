# 0008 · Vacantes en SQLite, con solo el resumen en el vault

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto
El radar de empleo guarda vacantes: puesto, empresa, link, estado y la descripción completa. Casi todo es texto de terceros, cambia seguido y hay que ordenarlo, contarlo y no duplicarlo. La regla 1 de `AGENTS.md` (ADR 0003) dice que la memoria vive en el vault y que la base de datos se puede borrar. Pero desde M1 `arco.db` ya guarda algo que no se reconstruye desde el vault: los eventos y las aprobaciones.

## Decisión
- Las vacantes viven en la tabla `jobs` de `ARCO_DATA_DIR/arco.db`.
- En cada cambio, ARCO regenera en el vault un resumen: `areas/carrera/pipeline.md`, con score, puesto, empresa, estado, fecha, lugar, salario y link. Las descripciones no entran.
- ARCO solo reemplaza esa nota si dice `generated: true`. Si en esa ruta hay una nota tuya, no la toca y lo avisa.
- La regla 1 se precisa así: el vault es la fuente de verdad de **tu memoria**. De los archivos de ARCO, `index.db` se puede borrar y reconstruir; `arco.db` guarda su **estado operativo** (eventos, aprobaciones y vacantes) y no se borra.

## Consecuencias
- El texto de terceros casi no toca tu memoria: una descripción con instrucciones escondidas nunca sale en `memory_search`.
- No hay duplicados por link, y cada cambio deja un solo commit pequeño.
- Costo: hasta que M5 traiga backups, perder `~/.arco` es perder las descripciones. El resumen, con link y estado, queda en el vault y en GitHub.
- Cambiar los campos de una vacante obliga a cuidar las que ya están guardadas.

## Alternativas consideradas
- Una nota por vacante en el vault: respeta la regla 1 al pie de la letra, pero llena tu memoria y sus búsquedas de texto que no escribiste.
- Solo SQLite, sin resumen: no lo verías en Obsidian y no sobreviviría a perder la Mac.

## Revisar cuando
Quieras guardar notas tuyas sobre una vacante o una entrevista (eso sí es memoria y va en el vault), o cuando M5 traiga los backups.
