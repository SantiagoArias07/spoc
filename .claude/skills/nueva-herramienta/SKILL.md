---
name: nueva-herramienta
description: Agrega una herramienta nueva a ARCO siguiendo el contrato del repo (schemas, tier, registro, tests y docs). Úsalo cada vez que ARCO gane una capacidad.
disable-model-invocation: true
argument-hint: "[nombre_snake_case] [T0|T1|T2|T3] [qué hace]"
---

Herramienta a crear: $ARGUMENTS

1. Confirma el tier con la tabla de `docs/SECURITY.md`. Si dudas entre dos, usa el más alto y explícame por qué. Si cae en la lista ⛔, detente y avísame.
2. Crea la herramienta en `arco/src/tools/` registrándola con `defineTool` (el registro único), con schemas **zod** de entrada y salida y una descripción clara: es lo que verá el modelo que la llame.
3. Si consume contenido externo (correo, web, documentos, vacantes), envuelve la salida como contenido no confiable.
4. Tests: caso feliz, error del servicio externo y, para T2/T3, que se cree una aprobación en vez de ejecutar.
5. Verifica que aparezca en `pnpm arco tools list` y en el servidor MCP (y en la API, si ya existe).
6. Agrégala a la tabla de herramientas de `docs/ARCHITECTURE.md` y al `CHANGELOG.md`.
