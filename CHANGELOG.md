# Changelog

Una entrada por sesión o milestone, lo más reciente arriba.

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
