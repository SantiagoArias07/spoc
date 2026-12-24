# Changelog

Una entrada por sesión o milestone, lo más reciente arriba.

## 2026-12-24 · M1 · Memoria + MCP local
- **Memoria:** parser de frontmatter (zod sobre `yaml`), lectura/escritura al vault con un commit por escritura (autor `ARCO <arco@localhost>`), e índice SQLite FTS5 reconstruible (`arco index [--rebuild]`), incremental por mtime/hash, versionado por `user_version` y que indexa el texto del frontmatter a cualquier profundidad. Notas inválidas se indexan marcadas, no desaparecen de la búsqueda.
- **Motor:** registro de eventos, `core/policy.ts` (T0–T3, lista ⛔, `ARCO_READ_ONLY`) y aprobaciones en SQLite con expiración 24 h; aprobar/rechazar dejan evento y exigen terminal interactiva.
- **Herramientas:** `defineTool` (toda llamada pasa por política + eventos), `memory_search` (sincroniza antes y cae a OR), `memory_read` (devuelve la nota envuelta como no confiable), `inbox_capture` (nunca sobrescribe; fecha/nombre por `ARCO_TIMEZONE`), `journal_append`, `memory_propose_update` (T2, diff unificado real con control-chars escapados). CLI: `arco tools list|call`, `arco approvals list|approve|reject`.
- **MCP:** servidor v2 por stdio (`arco mcp`), `.mcp.json` (vault de prueba) y `docs/MCP.md` para Claude Desktop; las aprobaciones no se exponen por MCP. Test de contrato con cliente v1 y v2.
- **Doctor:** valida el frontmatter de todo el vault y nombra el campo que falla; `routine` no exige `created`.
- **Seguridad:** `docs/SECURITY.md` documenta el límite del candado TTY; tests de políticas e inyección; doble revisión del subagente `revisor-seguridad`.
- Deps: `@modelcontextprotocol/server`/`client@2.6.0`, `better-sqlite3`, `yaml` (+ `@modelcontextprotocol/sdk` v1 como devDependency para el test de contrato).

## 2026-12-20 · Fase 0 + M0 · Cimientos
- Kit del starter integrado al repo (primer commit); `.gitignore` corregido para versionar la plantilla del vault (`templates/vault/`).
- Stack de ARCO cambiado a **TypeScript** (ADR 0002 reescrito). Docs migrados de Python a TS: AGENTS, ARCHITECTURE, ROADMAP, PROMPTS, `.claude/settings.json` y skills.
- **M0:** monorepo pnpm (`arco/`, `packages/contract/`), TypeScript estricto, config con zod, CLI `arco` (`--version`, `doctor` con OK/WARN/FAIL) y esqueleto de módulos (`core`, `memory`, `tools`, `brain`, `routines`, `gateway`).
- Vault ficticio en `arco/tests/fixtures/vault/`; tests con vitest (config, doctor, imports) — 6/6 en verde.
- Calidad: Biome (lint + formato, Markdown excluido), husky + lint-staged + escaneo opcional de gitleaks, y CI en GitHub Actions (typecheck, lint, test, gitleaks).

## 2026-12-19 · Fase 0
- Kit inicial de documentación: AGENTS.md, CLAUDE.md, visión, arquitectura, roadmap, seguridad, especificación del vault y prompts para Claude Code.
- ADRs 0001 a 0007.
- Configuración de Claude Code: permisos, skills (`/siguiente`, `/cerrar`, `/adr`, `/nueva-herramienta`) y subagente `revisor-seguridad`.
- Plantilla del vault en `templates/vault/`.
