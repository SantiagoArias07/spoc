# Roadmap

Regla de oro: **cada milestone te tiene que servir a diario en una semana o menos.** Si algo no se usa, no se construye lo siguiente encima.

Leyenda: `[ ]` pendiente · `[x]` hecho · **Hecho cuando** = criterio de aceptación.

---

## Fase 0 · Despegue (hoy, sin código)
- [x] Kit de docs en el repo (primer commit).
- [x] Vault privado creado desde `templates/vault/` y clonado en `~/spoc-vault` (ver `docs/VAULT.md`).
- [x] Entrevista del vault hecha (prompt V de `docs/PROMPTS.md`).
- [ ] Claude Duet activo con Gmail y Google Calendar, con su brief matutino. *Rentado: ARCO no rehace esto.*
- [ ] En Duet, reglas claras: que pregunte antes de enviar, borrar o pagar. Ojo: sus rutinas pueden actuar sin pedir aprobación, así que dale rutinas de lectura y borradores.

**Hecho cuando:** Duet ya te manda el brief, tu vault tiene perfil, metas y proyectos, y el repo tiene los docs.

## Fase 1 · Cimientos

### M0 · Repo listo (1 a 2 días)
- [x] Proyecto TypeScript en `arco/` con pnpm (workspace), layout `src/`, CLI `arco` (`--version`, `doctor`).
- [x] Configuración por `.env` (vault, directorio de datos, zona horaria, solo lectura).
- [x] Esqueleto de módulos según `docs/ARCHITECTURE.md`.
- [x] Vault ficticio para tests en `arco/tests/fixtures/vault/`.
- [x] Biome, vitest, husky + lint-staged (Biome + gitleaks) y GitHub Actions.
- [x] AGENTS.md (Comandos) y README (Quickstart) actualizados.

**Hecho cuando:** `pnpm arco doctor` pasa contra una copia del vault de fixtures y CI está en verde.

### M1 · Memoria + MCP local (semana 1)
- [x] Lectura y escritura de notas con frontmatter; commits automáticos en el vault.
- [x] Esquema zod del frontmatter (`type`, `status`, fechas `created`/`updated` ISO) que `arco doctor` valida en todas las notas del vault.
- [x] Índice SQLite FTS5 reconstruible (`arco index --rebuild`).
- [x] Registro de eventos.
- [x] Motor de políticas (T0 a T3, ⛔, `ARCO_READ_ONLY`) y aprobaciones (`arco approvals ...`).
- [x] Registro único de herramientas (`defineTool`) y `arco tools list`.
- [x] Herramientas: `memory_search`, `memory_read`, `inbox_capture`, `journal_append`, `memory_propose_update`.
- [x] Servidor MCP por stdio (`arco mcp`), `.mcp.json` y guía para Claude Desktop.
- [x] Tests de políticas y de inyección.

**Hecho cuando:** en Claude Desktop preguntas por tus metas y responde desde tu vault; "anota: ..." crea una nota con commit; un cambio a `perfil/metas.md` queda pendiente hasta que lo apruebas.

### M2 · Lo que ningún asistente sabe de ti (semana 2)
- [ ] `canvas_upcoming`: el feed iCal del calendario de Canvas o la API con token personal. *Febrero de 2027, cuando aparezcan los cursos. Recomendado empezar por iCal: desde julio de 2026 los tokens de alumno caducan en 30 días como máximo.*
- [x] Radar de empleo: `job_add`, `job_score`, `job_pipeline`, `job_update_status`, con resumen regenerado en el vault.
- [x] `perfil/habilidades.md` alimenta el score, y el bloque opcional `job_search` de `perfil/metas.md` también.
- [x] Push automático del vault a GitHub después de cada commit; si falla, queda registrado y `arco doctor` lo muestra.

**Hecho cuando:** desde Claude preguntas "¿qué entregas tengo esta semana?" y "agrega y puntúa esta vacante" y responde con datos reales.

## Fase 2 · Útil todos los días

### M3 · Cerebro propio + primera rutina (semana 3)
- [ ] Interfaz de modelos con adaptadores `anthropic`, `openai_compat` y runtime `claude_code`.
- [ ] Router por tarea (`config/models.yaml`) y registro de costos.
- [ ] Loop de herramientas que pasa por el motor de políticas.
- [ ] Rutinas cargadas desde el vault y `arco run <rutina>`.
- [ ] `calendar_today` y rutina `digest-diario`.
- [ ] Evals: 5 casos dorados y 3 de inyección.

**Hecho cuando:** `arco run digest-diario` funciona con dos proveedores distintos cambiando una línea, y los evals corren.

### M4 · SPOC v1 en Telegram (semana 4)
- [ ] API HTTP mínima (`/v1/command`, `/v1/tools/{name}`, `/v1/approvals`, `/v1/health`) con token.
- [ ] Bot con allowlist: `/hoy`, `/nota`, `/buscar`, texto libre y notas de voz.
- [ ] Aprobaciones con botones (expiran a las 24 h) y push del digest.

**Hecho cuando:** recibes el digest en Telegram, capturas una nota de voz y apruebas una acción T2 desde el teléfono.

### M5 · Siempre encendido (semanas 5 y 6)
- [ ] Docker Compose, servidor, scheduler con `arco pause` y `arco resume`, healthcheck y backups de `ARCO_DATA_DIR` (ahí viven las vacantes; el vault ya se sube solo desde M2).
- [ ] Tailscale entre Mac, iPhone y servidor.
- [ ] MCP remoto con OAuth (solo tu identidad), agregado como conector personalizado en Claude (iPhone y Duet).
- [ ] Atajo "SPOC" para Siri y Apple Watch.
- [ ] `docs/DEPLOY.md`.
- [ ] Pendientes menores de la revisión de seguridad de M2:
  - [ ] El bloqueo de `.git/` en `Vault.resolve` no sigue symlinks: resolver la ruta real antes de leer o escribir.
  - [ ] Al cerrar, el servidor MCP no espera a las herramientas en curso: esperarlas, con límite de tiempo, antes de cerrar las bases.
  - [ ] `redactCredentials` no oculta tokens en la ruta ni después de `#` en la URL del remoto.

**Hecho cuando:** con la Mac apagada te llega el digest a las 7:00, y desde el iPhone (Claude o "Oye Siri, SPOC") consultas tu vault.

## Fase 3 · Expansión (meses 2 a 6, en el orden que más uses)
- [ ] **M6 · Consola web** (Next.js): aprobaciones, memoria, rutinas, logs y costos. PWA en el iPhone.
- [ ] **M7 · Voz:** app iOS con App Intents para Siri AI; pipeline de voz en tiempo real como adaptador.
- [ ] **M8 · Lentes Meta:** ARCO como Meta AI connector, luego Device Access Toolkit en la app iOS (cámara y micrófono), luego HUD web para Ray-Ban Display.
- [ ] **M9 · Casa:** Home Assistant + Matter; ARCO y Home Assistant por MCP; HomePod y Siri vía HomeKit Bridge.
- [ ] **M10 · Memoria semántica:** embeddings locales, búsqueda híbrida y consolidación semanal (como propuestas T2).

## Rituales permanentes
- **Domingo:** rutina `revision-semanal` (metas, pendientes, qué mejorar de ARCO).
- **Cuando sale un modelo:** `arco eval` contra el actual; si gana, ADR y cambio.
- **Cada mes:** revisar permisos de herramientas, dependencias, costos y backups, y correr `/doctor prompt-audit` en Claude Code.
