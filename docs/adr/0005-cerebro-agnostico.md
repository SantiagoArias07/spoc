# 0005 · Cerebro agnóstico de proveedor

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
Los modelos mejoran y cambian de precio cada pocos meses. Queremos usar el mejor en cada momento, aprovechar la suscripción de Claude cuando convenga y poder correr modelos locales para lo privado o barato.

## Decisión
- ARCO define su propia interfaz de modelos con dos tipos de adaptador:
  - **Proveedores** (un modelo por API): `anthropic`, `openai_compat` (OpenAI, OpenRouter, Ollama local y cualquier endpoint compatible).
  - **Runtimes** (agentes completos): `claude_code`, que corre `claude -p` con tu suscripción y el MCP de ARCO.
- Un router elige modelo por tipo de tarea (`config/models.yaml`), con fallback.
- `core/`, `memory/`, `tools/` y `routines/` nunca importan SDKs de proveedores.
- Los cambios de modelo se deciden con `arco eval`, no por intuición.

## Consecuencias
- Cambiar de modelo es cambiar una línea.
- Puedes repartir costo: local para clasificar, barato para resumir, el más capaz para planear.
- Mantener adaptadores cuesta algo. Las funciones exclusivas de un proveedor se permiten como extensión opcional dentro de su adaptador.
- Costos: la API de Anthropic se cobra aparte de la suscripción de Claude. El runtime `claude_code` usa la suscripción, respeta sus límites de uso y es para uso personal.

## Alternativas consideradas
- Usar directo el SDK de un proveedor: rápido, pero te casa con él.
- Un framework grande de agentes en el núcleo: mucha superficie y cambia rápido. Se puede usar una librería dentro de un adaptador, nunca en el núcleo.

## Revisar cuando
Un estándar de inferencia multi-proveedor se vuelva tan sólido que el adaptador propio sobre.
