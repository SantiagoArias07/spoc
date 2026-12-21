# 0001 · Monorepo SPOC + ARCO; vault en repo privado aparte

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
Un solo desarrollador. SPOC (interfaces) y ARCO (motor) van a evolucionar juntos y Claude Code trabaja mejor cuando ve todo el sistema. El repo `spoc` es público porque también sirve de portafolio. La memoria personal no puede vivir en un repo público.

## Decisión
- Un monorepo `spoc` con `arco/` (motor), `spoc/` (interfaces), `infra/`, `config/`, `templates/` y `docs/`.
- El vault vive en un repo **privado** aparte, `spoc-vault`, clonado en `~/spoc-vault`.
- Los datos de ARCO (SQLite, caches, logs) viven fuera de ambos repos, en `ARCO_DATA_DIR`.

## Consecuencias
- Cambios atómicos entre la API y sus clientes, y un solo lugar para docs y ADRs.
- El repo público queda limpio por construcción: el código no puede filtrar lo que no tiene.
- El límite entre SPOC y ARCO se protege con una regla (SPOC solo usa la API o MCP), no con repos separados.
- Habrá varias toolchains en un repo (uv ahora, npm y Xcode después).

## Alternativas consideradas
- Dos repos (SPOC y ARCO): más fricción para una sola persona y más difícil mantener la API sincronizada.
- Vault dentro de este repo: imposible, el repo es público.
- Repo privado para todo: pierde el valor de portafolio.

## Revisar cuando
Alguien más contribuya, o alguna interfaz (por ejemplo la app iOS) crezca tanto que estorbe al resto.
