# 0002 · TypeScript para ARCO y la consola

- **Estado:** Aceptado
- **Fecha:** 2026-12-20

## Contexto
ARCO es automatización, integración con servicios, procesamiento de texto y, más adelante, embeddings locales, voz y domótica. Santiago ya trabaja cómodo en TypeScript y Next.js, y la consola web encaja ahí. Quiere **un solo lenguaje** para todo el sistema (motor, bot y consola) y no repartir su atención entre dos toolchains.

## Decisión
- ARCO en **TypeScript** sobre Node LTS, con **pnpm workspaces** (monorepo: `arco/` ahora, `spoc/*` y un paquete de contrato compartido después).
- Un solo lenguaje para ARCO, el bot de Telegram y la consola web.
- Schemas y validación con **zod**; CLI con **commander**; tests con **vitest**; lint y formato con **Biome**.
- El contrato entre ARCO y sus interfaces es la API HTTP (OpenAPI) y un **paquete de contrato compartido** (`@spoc/contract`, solo schemas y tipos) que SPOC puede importar. SPOC nunca importa módulos internos de `arco/`.
- Home Assistant, embeddings, voz o cualquier capacidad que solo exista bien en Python se integran **por MCP o HTTP**, o como un servicio aparte detrás de una herramienta de ARCO; el lenguaje del núcleo no los limita.

## Consecuencias
- Un solo lenguaje y una sola toolchain: menos fricción para un solo desarrollador que ya domina TS.
- Tipos compartidos de punta a punta (motor ↔ consola ↔ bot) con el paquete de contrato.
- El ecosistema de IA/datos más maduro vive en Python; lo cubrimos vía MCP/HTTP o servicios aislados, con el costo de un salto de proceso cuando haga falta.
- `@modelcontextprotocol/sdk` (TS) y `better-sqlite3` (SQLite con FTS5) cubren MCP y el índice; se confirman al llegar a M1.

## Alternativas consideradas
- **Python 3.12 + uv** (decisión original del kit): mejor ecosistema de IA/embeddings y Home Assistant hecho en Python. Se descartó por preferir un solo lenguaje que Santiago ya domina; lo de Python entra por MCP/HTTP cuando convenga.
- **Python (motor) + TypeScript (consola):** dos toolchains que mantener, en contra del objetivo de simplicidad.

## Revisar cuando
Una capacidad central (p. ej. embeddings de calidad o voz en tiempo real) solo rinda bien en Python y el salto por MCP/HTTP sea un cuello de botella real, o si el proyecto deja de ser de un solo desarrollador.
