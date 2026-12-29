# Arquitectura

> Estado: diseño inicial (2026-12-19; stack migrado a TypeScript el 2026-12-20, ver ADR 0002). Este documento manda sobre el código. Si divergen, se corrige uno de los dos y, si es estructural, con un ADR.

## 1. La idea en una frase
ARCO es tu memoria, tus herramientas y tus reglas, expuestos por protocolos abiertos. Todo lo demás (modelos, asistentes, apps, lentes, casa) se conecta a ARCO como cliente y se puede cambiar.

## 2. Vista general

```mermaid
flowchart TB
  subgraph SPOC["SPOC · interfaces propias"]
    TG[Telegram]
    SIRI[Siri / Atajos / app iOS]
    CON[Consola web]
    GL[Lentes Meta]
    HOME[Casa / HomePod]
  end
  subgraph RENT["Asistentes rentados · clientes MCP"]
    CL[Claude: app, Desktop, Code]
    DU[Claude Duet]
    MA[Meta AI]
    OT[El que salga después]
  end
  subgraph ARCO["ARCO · motor"]
    GW[Gateway: API HTTP + servidor MCP]
    POL[Motor de políticas y aprobaciones]
    TOOLS[Registro de herramientas]
    MEM[Memoria: vault + índice]
    RT[Rutinas y scheduler]
    BR[Cerebro: adaptadores de modelos]
    LOG[(Eventos y auditoría)]
  end
  VAULT[(Vault Markdown · repo privado)]
  EXT[Servicios: Google, Canvas, empleo, Home Assistant]
  SPOC --> GW
  RENT --> GW
  GW --> POL
  RT --> BR
  BR --> POL
  RT --> POL
  POL --> TOOLS
  POL --> LOG
  TOOLS --> MEM
  MEM --> VAULT
  TOOLS --> EXT
```

Cómo leerlo:
- Las **interfaces propias** (SPOC) y los **asistentes rentados** (Claude, Duet, Meta AI) entran por el mismo gateway.
- Todo pasa por el **motor de políticas** antes de tocar una herramienta, venga de donde venga.
- La **memoria** es un vault de Markdown en un repo privado. ARCO solo le agrega un índice.
- El **cerebro** (modelos) es un adaptador más. Las rutinas lo usan, pero el núcleo no depende de él.

## 3. ARCO por dentro

| Módulo | Responsabilidad | Llega en |
|---|---|---|
| `core/config` | Configuración desde `.env` (zod + `process.env`) | M0 |
| `core/events` | Registro de eventos append-only (SQLite) | M1 |
| `core/policy` + `approvals` | Tiers, decisiones, aprobaciones pendientes y su expiración | M1 |
| `memory/` | Leer y escribir notas, commits al vault, índice FTS5, push del vault | M1 (push: M2) |
| `jobs/` | Radar de empleo: vacantes, score y resumen | M2 |
| `tools/` | Registro único de herramientas y herramientas propias | M1 a M2 |
| `brain/` | Interfaz de modelos, adaptadores, router, loop de herramientas, costos | M3 |
| `routines/` | Rutinas definidas en el vault, runner y scheduler | M3 a M5 |
| `gateway/` | Servidor MCP (stdio y HTTP) y API HTTP | M1, M4, M5 |
| `evals/` | Casos dorados y de seguridad para comparar modelos | M3 |

Estructura objetivo (monorepo con `pnpm` workspaces):
```
arco/
  package.json          # @spoc/arco, bin: arco
  tsconfig.json
  bin/arco.mjs          # arranca ARCO desde cualquier carpeta (clientes MCP)
  src/
    cli.ts
    core/       config.ts, events.ts, policy.ts, approvals.ts, scheduler.ts
    memory/     vault.ts, index.ts, models.ts, push.ts
    jobs/       models.ts, store.ts, profile.ts, score.ts, summary.ts, source.ts
    tools/      registry.ts y un archivo por herramienta (memory-search.ts, job-add.ts, ...)
    brain/      base.ts, router.ts, loop.ts, costs.ts, providers/
    routines/   loader.ts, runner.ts
    gateway/    mcpServer.ts, api.ts
  tests/        fixtures/vault/ (vault ficticio)
  evals/        casos dorados y de seguridad
packages/
  contract/     src/index.ts  # schemas y tipos compartidos (zod) que SPOC importa
```

## 4. Contrato de herramientas
Cada capacidad de ARCO es una función registrada una sola vez:

```ts
// arco/src/tools/inbox-capture.ts
export const inboxCapture = defineTool(
  { name: "inbox_capture", tier: Tier.T1, input: CaptureIn, output: CaptureOut },
  async (inp) => {
    // Guarda una captura rápida en 00-inbox/ del vault.
  },
);
// CaptureIn y CaptureOut son schemas zod.
```

El registro se encarga de:
1. Exponerla por MCP y por la API HTTP con el mismo schema.
2. Pasarla por el motor de políticas (ejecutar, pedir aprobación o rechazar).
3. Registrar el evento (quién, qué, tier, resultado, duración, costo).
4. Marcar como **no confiable** cualquier contenido externo que regrese (correos, páginas, PDFs, vacantes).

Herramientas planeadas:

| Herramienta | Tier | Milestone |
|---|---|---|
| `memory_search`, `memory_read` | T0 | M1 |
| `inbox_capture`, `journal_append` | T1 | M1 |
| `memory_propose_update` | T2 | M1 |
| `canvas_upcoming` | T0 | M2 (febrero de 2027) |
| `job_add`, `job_update_status` | T1 | M2 |
| `job_score`, `job_pipeline` | T0 | M2 |
| `calendar_today` | T0 | M3 |
| `notify` (mensaje para Santiago por SPOC) | T1 | M4 |
| `email_draft` | T1 | después |
| `email_send`, `submit_*`, `post_*` | T3 | después |
| Hogar: luces, clima | T1 | Fase 3 |
| Hogar: cerraduras, alarmas | ⛔ hasta un ADR con segundo factor | — |

## 5. Memoria
Resumen (el detalle está en `docs/VAULT.md`):
- **Vault:** Markdown con frontmatter en un repo git privado (`spoc-vault`), compatible con Obsidian. Es la fuente de verdad.
- **Índice:** SQLite FTS5 (`better-sqlite3`) en `ARCO_DATA_DIR`. Se reconstruye cuando quieras. Embeddings locales en Fase 3 (búsqueda híbrida).
- **Escritura:** ARCO escribe libre solo en `00-inbox/` y `diario/` (T1), y regenera sus propios resúmenes. Los cambios a notas curadas son propuestas T2. Cada escritura es un commit con autor ARCO, así que todo se puede revertir. Van de una en una, aunque haya varios ARCO abiertos en la misma máquina: un candado en `.git/arco-lock.db` del vault las ordena, se suelta solo si el proceso muere y, tras 15 segundos sin conseguirlo, la herramienta falla y no guarda nada.
- **Respaldo:** después de cada commit, ARCO sube el vault a su remoto en segundo plano. Si falla, solo lo registra (ADR 0009).
- **Estado operativo:** los eventos, las aprobaciones y las vacantes viven en `arco.db`. No son memoria y no se reconstruyen desde el vault (ADR 0008).
- **Rutinas y reglas de ARCO** también viven en el vault (`sistema/`), porque son parte de ti y no del código.

## 6. Motor de políticas
Resumen (el detalle está en `docs/SECURITY.md`):

| Tier | Qué | Qué pasa |
|---|---|---|
| T0 | Leer | Se ejecuta y se registra |
| T1 | Escribir interno y reversible | Se ejecuta, se registra y se commitea |
| T2 | Cambiar memoria curada o configuración | Aprobación |
| T3 | Externo o irreversible | Aprobación con la acción exacta |
| ⛔ | Dinero, credenciales, cerraduras | No existe herramienta |

> En M1–M3, mientras no exista una interfaz de SPOC, la superficie de aprobación autenticada es el CLI local (`arco approvals list|approve|reject`) en la Mac. Desde M4, además, Telegram.

Flujo de una acción T3:

```mermaid
sequenceDiagram
  participant C as Cliente (Duet, Claude, rutina)
  participant A as ARCO (políticas)
  participant S as SPOC (Telegram o consola)
  participant X as Servicio externo
  C->>A: llama email_send
  A->>A: tier T3, crea la aprobación 42
  A-->>C: pendiente, aprobación 42
  A->>S: muestra destinatario y texto exactos con botones Aprobar y Rechazar
  S->>A: aprobar 42
  A->>X: ejecuta
  A->>A: registra el evento
  A-->>S: hecho
```

## 7. Cerebro (modelos)
Dos tipos de adaptador, ambos en `brain/`:
- **Proveedores** (un modelo por API): `anthropic` (API key; se cobra aparte de la suscripción de Claude) y `openai_compat` (cualquier endpoint compatible con OpenAI: OpenAI, OpenRouter, Ollama local, etc.).
- **Runtimes** (agentes completos a los que ARCO delega una tarea): `claude_code` corre `claude -p` con tu suscripción, le pasa el MCP de ARCO con `--mcp-config` y una lista explícita de herramientas permitidas. Más adelante: tareas en la nube de Claude Code disparadas por API, u otros agentes.

El router elige modelo por **tipo de tarea**, no por marca:

```yaml
# config/models.yaml (ejemplo). Los IDs reales se fijan en M3 verificando la doc de cada proveedor.
tasks:
  classify:  { use: "openai_compat:<modelo-local>", fallback: "anthropic:<modelo-rápido>" }
  summarize: { use: "anthropic:<modelo-rápido>" }
  plan:      { use: "anthropic:<modelo-capaz>" }
  agent:     { use: "claude_code" }
```

Cada llamada registra tokens y costo estimado (`arco costs --week`). Cambiar de modelo es cambiar una línea y correr `arco eval`.

## 8. Rutinas
- Se definen en el vault, en `sistema/rutinas/*.md`: el frontmatter trae `schedule` (cron), `tools` permitidas, `output` y `model_task`; el cuerpo es el prompt.
- El runner arma el contexto solo con las herramientas listadas, llama al cerebro, escribe el resultado (T1) y avisa por SPOC.
- Una rutina nunca ejecuta T2 ni T3: si lo necesita, crea una aprobación.
- Ejemplos incluidos en la plantilla del vault: `digest-diario` (lunes a viernes 7:00) y `revision-semanal` (domingo).

## 9. SPOC: interfaces

| Interfaz | Cómo se conecta | Llega en |
|---|---|---|
| Claude Code y Claude Desktop | MCP local por stdio | M1 |
| Telegram | Bot por long polling hacia la API de ARCO. Push, capturas, voz y aprobaciones con botones | M4 |
| Claude en el iPhone y Duet | MCP remoto con OAuth, agregado como conector personalizado de tu cuenta | M5 |
| Siri y Apple Watch | Atajo "SPOC" hacia la API de ARCO por Tailscale | M5 |
| Consola web | Next.js hacia la API (cliente TypeScript generado del OpenAPI). Aprobaciones, memoria, rutinas, costos | Fase 3 |
| App iOS con Siri AI | SwiftUI + App Intents (Siri AI acepta App Intents de cualquier app desde iOS 27.3) | Fase 3 |
| Lentes Meta | (a) Meta AI connectors (API o MCP, acceso anticipado) hacia ARCO; (b) Wearables Device Access Toolkit 1.0: cámara, micrófono y bocina en la app iOS; (c) web app para Meta Ray-Ban Display | Fase 3 |
| Casa | Home Assistant (integración oficial MCP Server) con ARCO como cliente MCP; Matter; HomePod y Siri vía HomeKit Bridge de Home Assistant | Fase 3 |

Regla: si mañana sale otro asistente o aparato, se conecta a ARCO por MCP o HTTP. ARCO no cambia.

## 10. Despliegue
- **M0 a M4:** local en la Mac (`pnpm ...`). El bot de Telegram funciona sin URL pública.
- **M5:** servidor pequeño siempre encendido con Docker Compose (imágenes basadas en Node). Tailscale une Mac, iPhone y servidor en una red privada. El único endpoint público es el MCP remoto (Claude se conecta desde la nube de Anthropic, no desde tu teléfono), siempre con OAuth y HTTPS.
- **Futuro:** servidor en casa (mini PC) con Home Assistant y ARCO.
- **Datos:** `ARCO_DATA_DIR` (SQLite con eventos, aprobaciones, vacantes, índice y caches) vive fuera del repo; desde M5 tiene backup diario. El vault hace push a su repo privado después de cada commit (desde M2).

## 11. Cómo integrar tecnología nueva sin romper nada
1. **¿Modelo nuevo?** Entrada en `config/models.yaml`, `arco eval` contra el actual y, si gana, ADR y cambio de default.
2. **¿Interfaz o aparato nuevo?** Cliente nuevo en `spoc/` que habla con el gateway.
3. **¿Servicio o fuente nueva?** Herramienta nueva (`/nueva-herramienta`) con tier y tests, o un servidor MCP existente conectado detrás del motor de políticas.
4. **¿Asistente nuevo (otra IA)?** Se conecta a ARCO como cliente MCP. Tu memoria viaja contigo.
5. **¿Algo propio quedó obsoleto?** Se borra sin culpa y su ADR se marca como reemplazado.
6. **¿Algo que solo existe bien en Python** (embeddings, voz, una librería concreta)? Va como servicio aparte detrás de una herramienta de ARCO, por MCP o HTTP; el núcleo sigue en TypeScript.

## 12. Referencias (verificadas el 2026-12-19)
- MCP bajo la Linux Foundation (Agentic AI Foundation): https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation
- Agent Skills como estándar abierto: https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
- Conectores personalizados (MCP remoto) en Claude: https://support.claude.com/en/articles/11175166 · autenticación: https://claude.com/docs/connectors/building/authentication
- Claude Code: AGENTS.md y CLAUDE.md https://code.claude.com/docs/en/memory · headless https://code.claude.com/docs/en/headless · tareas programadas en la nube https://code.claude.com/docs/en/routines · channels https://code.claude.com/docs/en/channels
- Claude Duet: https://support.claude.com/en/articles/17631495
- Meta: Device Access Toolkit https://wearables.developer.meta.com/docs/develop/dat · Meta AI connectors (Connect 2026) https://developers.meta.com/blog/meta-connect-recap-ai-glasses/
- Siri AI y App Intents (iOS 27.3): https://9to5mac.com/2026/11/03/developers-can-now-create-advanced-app-skills-for-siri-ai
- Home Assistant MCP Server: https://www.home-assistant.io/integrations/mcp_server/
- SDK de MCP para TypeScript: https://github.com/modelcontextprotocol/typescript-sdk
