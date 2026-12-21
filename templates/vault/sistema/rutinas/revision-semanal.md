---
type: routine
enabled: false            # se activa cuando existan las herramientas (M3)
schedule: "0 18 * * 0"    # domingo 18:00, America/Mexico_City
tools: [memory_search, memory_read, canvas_upcoming, job_pipeline]
output: [journal, notify]
model_task: plan
---
Haz mi revisión semanal:

1. Qué avancé esta semana contra mis metas, con evidencia del diario.
2. Qué se quedó pendiente y por qué parece que se atoró.
3. Una propuesta para "Esta semana" de `perfil/metas.md`, como propuesta T2 (no edites directo).
4. Inbox: a dónde propones mover cada nota.
5. Una mejora concreta para ARCO: algo que me costó trabajo esta semana.
