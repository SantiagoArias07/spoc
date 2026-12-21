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

## Alternativas consideradas
- Solo REST: cada asistente necesitaría su propia integración.
- Plugins específicos de cada proveedor: lock-in.

## Revisar cuando
Aparezca un estándar que lo reemplace con adopción real, o MCP rompa compatibilidad.
