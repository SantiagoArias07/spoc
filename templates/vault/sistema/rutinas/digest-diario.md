---
type: routine
enabled: false            # se activa en M3
schedule: "0 7 * * 1-5"   # cron en America/Mexico_City: lunes a viernes 07:00
tools: [calendar_today, canvas_upcoming, memory_search]
output: [journal, notify]
model_task: summarize
---
Arma mi digest de hoy en español, en máximo 15 líneas:

1. Lo urgente: entregas o eventos de hoy y mañana.
2. Mi agenda de hoy.
3. Las 3 cosas en las que más conviene enfocarme según `perfil/metas.md` y mis proyectos activos, con una razón corta para cada una.
4. Algo del inbox que no debería olvidar.

Si algo requiere una acción hacia afuera (mandar, entregar, publicar), no la hagas: déjala como sugerencia o crea una aprobación.
