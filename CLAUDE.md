@AGENTS.md

## Solo para Claude Code
- Empieza cada milestone en plan mode y espera mi OK antes de editar.
- Skills del repo: `/siguiente` (toma el próximo milestone), `/cerrar` (cierra la sesión), `/adr` (registra una decisión), `/nueva-herramienta` (agrega una capacidad a ARCO).
- Antes de cerrar un milestone que toque políticas, herramientas T2/T3, auth, red o datos externos, pídele una revisión al subagente `revisor-seguridad`.
- Si algo necesita un secreto, pídeme que lo ponga en `.env`. Nunca lo pidas por el chat.
- Desde M1, el servidor MCP local de ARCO está declarado en `.mcp.json`.
