# AGENTS.md · SPOC + ARCO

Instrucciones para cualquier agente de código que trabaje en este repo (Claude Code, Codex, Cursor, Copilot...). `CLAUDE.md` importa este archivo.

## Qué estamos construyendo
El sistema personal de Santiago: segundo cerebro y centro de operaciones, diseñado para durar años y sobrevivir a cualquier proveedor de IA.

- **SPOC** (*System for Personal Operations & Control*): las interfaces. Por donde Santiago habla, supervisa y aprueba (Telegram, Siri, consola web, lentes, casa).
- **ARCO** (*Autonomous Routine & Context Orchestrator*): el motor. Memoria, herramientas, rutinas, políticas y registro de todo lo que pasa.

Antes de un cambio estructural lee `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/VAULT.md` y `docs/adr/`. El orden de trabajo está en `docs/ROADMAP.md`.

## Reglas de arquitectura (no se rompen sin un ADR)
1. **El vault es la fuente de verdad.** La memoria vive en Markdown, en un repo privado aparte (`ARCO_VAULT_PATH`). Índices y caches se pueden borrar y reconstruir; el estado operativo de ARCO (`arco.db`: eventos, aprobaciones y vacantes) no (ADR 0008).
2. **El núcleo no conoce marcas.** `core/`, `memory/`, `jobs/`, `tools/` y `routines/` no importan SDKs de proveedores de IA. Los modelos entran solo por adaptadores en `brain/`.
3. **Toda capacidad es una herramienta con contrato:** nombre, descripción, schemas zod de entrada y salida, tier de riesgo y tests. Un solo registro la expone por MCP y por la API HTTP.
4. **El freno vive en ARCO, no en el prompt.** Toda llamada pasa por el motor de políticas: T0 y T1 se ejecutan y se registran; T2 y T3 crean una aprobación que Santiago decide desde SPOC. Ningún contenido externo (correo, web, documento) puede subir permisos. Única salida sin aprobación: el push del vault a su propio remoto (ADR 0009).
5. **SPOC solo habla con ARCO por su API o por MCP.** Puede importar el paquete de contrato compartido (`packages/contract`: schemas y tipos), nunca módulos internos de `arco/`. Ninguna interfaz lee el vault ni la base de datos directo.
6. **Cero datos personales en este repo: es público.** Tests y ejemplos usan el vault ficticio de `arco/tests/fixtures/vault/`. Secretos solo en `.env` (ignorado). Los datos de ARCO viven fuera del repo (`ARCO_DATA_DIR`).
7. **Todo queda registrado.** Cada acción escribe un evento: quién la pidió, herramienta, tier, resultado, duración y costo.

## Stack
- **ARCO:** TypeScript (estricto) sobre Node LTS, `pnpm` (workspaces), zod, commander, SDK oficial de MCP para TypeScript, SQLite con FTS5 (`better-sqlite3`), vitest, Biome. API HTTP con Hono (M4).
- **SPOC:** bot de Telegram (TypeScript, paquete aparte), Atajos de iOS, consola web (Next.js + TypeScript), app iOS (SwiftUI + App Intents), lentes y casa más adelante.
- **Infra:** Docker Compose, un servidor pequeño, Tailscale.

## Mapa del repo
Monorepo con `pnpm` workspaces.
```
arco/              motor (TypeScript): src/{core,memory,jobs,tools,brain,routines,gateway}, tests, evals
packages/contract/ schemas y tipos compartidos (zod) que SPOC puede importar
spoc/              interfaces: telegram, shortcuts, console, ios, glasses (se crean por milestone)
infra/             docker y despliegue
config/            configuración sin secretos (p. ej. models.yaml)
templates/         plantilla del vault (sin datos personales)
docs/              visión, arquitectura, roadmap, seguridad, vault, prompts y ADRs
```

## Comandos
> M0 los deja funcionando. Corren desde la raíz del repo. Actualiza esta sección cuando cambien.
- `corepack enable pnpm`: activa pnpm (una sola vez; viene con Node)
- `pnpm install`: instala dependencias
- `pnpm test`: tests (vitest)
- `pnpm lint` y `pnpm format`: lint y formato (Biome)
- `pnpm typecheck`: chequeo de tipos (tsc)
- `pnpm arco doctor`: revisa configuración, vault, push del vault (a dónde sube y qué falta) y directorio de datos
- `pnpm arco index [--rebuild]`: reconstruye o sincroniza el índice del vault (M1)
- `pnpm arco tools list|call`: lista las herramientas o invoca una (pasa por el motor de políticas) (M1)
- `pnpm arco approvals list|approve|reject`: revisa y decide aprobaciones T2/T3; approve/reject exigen terminal interactiva (M1)
- `pnpm arco mcp`: servidor MCP por stdio para pruebas manuales (M1). Los clientes de fuera del repo (Claude Desktop) lo arrancan con `node …/arco/bin/arco.mjs mcp`, y `.mcp.json` con `node --import tsx arco/src/cli.ts mcp`; nunca con `pnpm` (imprime en stdout y rompe el protocolo). Ver `docs/MCP.md`.

## Cómo trabajamos
- **Un milestone a la vez**, en el orden de `docs/ROADMAP.md`. Para cualquier cambio de más de un archivo: plan corto primero y espera aprobación.
- **Rama por milestone** (`m1-memoria`) y commits pequeños con Conventional Commits en inglés (`feat(memory): add FTS index`).
- **Tests primero en lo crítico:** políticas, escritura al vault y parsers de fuentes externas. Nada se marca como hecho con tests en rojo.
- **Decisión estructural = ADR** en `docs/adr/`.
- **Al cerrar sesión:** actualiza las casillas del ROADMAP, `CHANGELOG.md` y la sección Comandos si cambió algo.
- Si estos docs están mal o se contradicen, dilo y propón el arreglo; no lo ignores en silencio.
- Si una librería o API pudo haber cambiado (MCP, proveedores de IA, Canvas, Telegram), consulta su documentación actual antes de implementar.

## Convenciones
- Código, identificadores, commits y comentarios en inglés. Docs y mensajes para Santiago en español.
- **TypeScript estricto** en todo, funciones pequeñas, nada de dependencias nuevas sin decir por qué.
- Zona horaria por defecto: `America/Mexico_City`.
- Una herramienta que falla nunca tumba el proceso: regresa un error claro y lo registra.

## Nunca
- Leer, imprimir o commitear `.env`, tokens o contenido real del vault.
- Crear caminos que se salten el motor de políticas, o herramientas T2/T3 que se ejecuten sin aprobación.
- Hacer scraping que viole términos de servicio. Usa APIs, RSS o conectores oficiales.
- Reescribir el historial de git del vault.
