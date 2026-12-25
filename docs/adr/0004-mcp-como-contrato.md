# 0004 · MCP como contrato de herramientas

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
Queremos que cualquier asistente (Claude, Duet, Meta AI, lo que salga) use la memoria y las herramientas de ARCO sin integraciones a la medida, y que ARCO pueda usar herramientas de terceros (Home Assistant, etc.).

## Decisión
- Todas las herramientas de ARCO se exponen como **servidor MCP**: stdio en local y Streamable HTTP con OAuth en remoto.
- ARCO también es **cliente MCP** para usar servidores de terceros, siempre detrás del motor de políticas.
- Las interfaces propias (Telegram, consola, Atajos) usan la API HTTP, generada del mismo registro de herramientas.

## Por qué MCP
- Es un estándar abierto que desde diciembre de 2025 gobierna la Agentic AI Foundation, dentro de la Linux Foundation.
- Ya lo hablan los clientes que nos importan: Claude (app, Desktop, Code y Duet vía conectores de la cuenta), Home Assistant (integración oficial MCP Server) y los Meta AI connectors (API o MCP, en acceso anticipado).

## Consecuencias
- Un registro, muchos clientes. Cambiar de asistente no toca ARCO.
- MCP evoluciona: fijar la versión del SDK y tener tests de contrato.
- El MCP remoto exige OAuth bien hecho (Claude se conecta desde la nube de Anthropic, así que el endpoint tiene que ser público).

## Implementación (M1)
- **SDK:** línea v2, `@modelcontextprotocol/server` y `@modelcontextprotocol/client` fijados en `2.6.0` (sin caret). `@modelcontextprotocol/sdk` (v1) queda como *devDependency* solo para el test de contrato.
- **Transporte:** stdio con `serveStdio(() => buildServer(ctx))`. `serveStdio` negocia la era por conexión, así que un solo servidor atiende a clientes v1 y v2.
- **Contrato:** `arco/tests/mcp.test.ts` arranca el servidor como subproceso y lo prueba con un cliente v2 **y** uno v1 (`listTools` + `callTool`); también comprueba que aprobar/rechazar no se exponen por MCP.
- **Arranque:** `node …/arco/bin/arco.mjs mcp` (desde M2; dentro de este repo también sirve `node --import tsx arco/src/cli.ts mcp`), nunca `pnpm` (imprime en stdout y rompe el JSON-RPC). stdout es solo para MCP; los logs van a stderr. Guía en `docs/MCP.md`.
- Solo se exponen las herramientas registradas (5 en M1; la lista exacta la fija el test de contrato). Las aprobaciones se deciden en el CLI local.

## Alternativas consideradas
- Solo REST: cada asistente necesitaría su propia integración.
- Plugins específicos de cada proveedor: lock-in.
- SDK v1 (`@modelcontextprotocol/sdk`): estable y de API más simple, pero la línea v2 (paquetes `server`/`client` divididos) es la activa y `serveStdio` nos da compatibilidad dual v1/v2 con un solo servidor.

## Revisar cuando
Aparezca un estándar que lo reemplace con adopción real, o MCP rompa compatibilidad.
