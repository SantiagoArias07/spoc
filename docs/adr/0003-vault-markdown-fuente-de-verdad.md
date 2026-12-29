# 0003 · Vault en Markdown como fuente de verdad

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
El segundo cerebro debe durar décadas, sobrevivir a cambios de modelo, de app y de empresa, y poder leerse y editarse a mano.

## Decisión
- La memoria vive en Markdown con frontmatter, en un repo git privado (`spoc-vault`), compatible con Obsidian.
- SQLite (FTS5 y, más adelante, vectores) es solo un índice: se puede borrar y reconstruir desde el vault. (El estado operativo de ARCO es otra cosa: ver ADR 0008.)
- Cada escritura de ARCO es un commit.

## Consecuencias
- Legible sin ninguna herramienta, portable entre IAs, con historial y revert gratis por git.
- Editable a mano o con Obsidian.
- Las búsquedas complejas necesitan el índice.
- Si tú y ARCO editan a la vez puede haber conflictos: commits pequeños y `git pull` antes de escribir.

## Alternativas consideradas
- Base de datos como fuente de verdad: opaca, atada a un esquema y a una herramienta.
- La memoria del propio asistente (Claude, ChatGPT): cómoda, pero no la controlas ni la puedes mover completa.
- Notion u otra app: lock-in, API ajena, sin control de versiones real.

## Revisar cuando
El vault pase de decenas de miles de notas, o necesites que otra persona escriba en él.
