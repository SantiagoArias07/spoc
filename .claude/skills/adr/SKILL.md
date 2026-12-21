---
name: adr
description: Crea un Architecture Decision Record nuevo en docs/adr/ con la plantilla del repo y lo agrega al índice.
disable-model-invocation: true
argument-hint: "[título de la decisión]"
---

Título de la decisión: $ARGUMENTS

1. Busca el número más alto en `docs/adr/` y usa el siguiente, con 4 dígitos.
2. Copia `docs/adr/0000-plantilla.md` a `docs/adr/NNNN-<slug>.md` con ese título y la fecha de hoy.
3. Llénalo con lo que sabemos de la conversación: contexto, decisión, consecuencias, alternativas y cuándo revisarla. Si falta algo, déjalo como TODO; no inventes.
4. Si reemplaza a otro ADR, cambia el estado del viejo a "Reemplazado por NNNN".
5. Agrega la fila al índice en `docs/adr/README.md`.
