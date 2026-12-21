---
name: cerrar
description: Cierra una sesión de trabajo en SPOC + ARCO. Corre tests y lint, actualiza ROADMAP, CHANGELOG y AGENTS.md si hace falta, y propone el commit.
disable-model-invocation: true
---

1. Corre `pnpm test`, `pnpm lint` y `pnpm typecheck` (y lo que aplique al cambio). Si algo falla, dilo y no marques nada como hecho.
2. Marca en `docs/ROADMAP.md` solo las tareas que realmente quedaron terminadas.
3. Agrega una entrada arriba en `CHANGELOG.md`: fecha, milestone y qué cambió, en 3 a 6 viñetas.
4. Si cambiaron comandos, estructura o convenciones, actualiza `AGENTS.md`.
5. Si se tomó una decisión estructural sin ADR, créalo siguiendo `docs/adr/0000-plantilla.md`.
6. Si el cambio tocó políticas, herramientas T2/T3, auth, red o datos externos y no ha pasado por el subagente `revisor-seguridad`, pídele la revisión.
7. Muéstrame `git status`, un resumen de lo hecho y lo que sigue (1 a 3 líneas) y el mensaje de commit propuesto (Conventional Commits, en inglés). Espera mi OK para commitear.
