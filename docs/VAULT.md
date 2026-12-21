# Vault (tu memoria)

El vault es la memoria de largo plazo de SPOC + ARCO. Es tuyo, se lee como texto normal, está versionado con git y no depende de ninguna IA.

## Dónde vive
- Repo **privado** en GitHub: `spoc-vault`. Copia local en `~/spoc-vault` (`ARCO_VAULT_PATH`).
- **Nunca** dentro del repo `spoc`, porque ese es público.
- No lo pongas en iCloud Drive: git e iCloud se llevan mal. Tu iPhone llega al vault a través de SPOC (Claude, Telegram), no sincronizando archivos.
- Opcional: ábrelo con Obsidian en la Mac para leerlo y editarlo cómodo. Las plantillas usan el formato de su plugin de plantillas.

## Crear el vault
Desde la raíz del repo `spoc`:

```bash
cp -R templates/vault ~/spoc-vault
cd ~/spoc-vault
git init && git add . && git commit -m "vault: initial structure"
gh repo create spoc-vault --private --source=. --push
```

Después corre el prompt V de `docs/PROMPTS.md` (la entrevista) con Claude Code abierto en `~/spoc-vault`.

## Estructura
```
00-inbox/      capturas rápidas; ARCO escribe aquí (T1). Se procesa cada semana
perfil/        yo.md, metas.md, principios.md, habilidades.md
proyectos/     cosas con un final (un archivo por proyecto)
areas/         responsabilidades continuas: escuela, carrera, salud, finanzas...
personas/      gente importante: solo lo útil para la relación o para trabajar juntos
diario/        AAAA/AAAA-MM-DD.md: digest, bitácora y notas del día
decisiones/    decisiones importantes y por qué
recursos/      referencias y aprendizajes
sistema/       reglas-arco.md, rutinas/, plantillas/
```

## Frontmatter
Las llaves van en inglés (las leen el código y Obsidian). El contenido va en español.

```yaml
---
type: project      # profile | goal | project | area | person | journal | decision | resource | note | routine
status: active     # active | paused | done (cuando aplique)
created: 2026-12-19
updated: 2026-12-19
tags: []
aliases: []
---
```

## Reglas de escritura de ARCO

| Dónde | Qué puede hacer ARCO | Tier |
|---|---|---|
| `00-inbox/` | Crear notas | T1 |
| `diario/` | Agregar al día actual | T1 |
| Resúmenes generados (p. ej. `areas/carrera/pipeline.md`) | Regenerarlos | T1 |
| `perfil/`, `proyectos/`, `areas/`, `personas/`, `decisiones/`, `sistema/` | Proponer cambios (diff) | T2 |
| Cualquier nota | Proponer borrarla | T2 |

- Cada escritura de ARCO es un commit con autor `ARCO <arco@localhost>` y un mensaje claro. Todo se revierte con git.
- ARCO nunca guarda contraseñas, tokens ni números de cuentas.
- Cuando captura, ARCO escribe con tus palabras; cuando resume, lo marca como resumen.
- Las notas generadas llevan `generated: true` en el frontmatter y no se editan a mano: se regeneran.
- `sistema/plantillas/` no se indexa ni se trata como memoria: son moldes.

## Hábitos que lo hacen valioso
- Captura sin pensar (Telegram, Siri, chat). Para eso está el inbox.
- Los domingos se procesa el inbox (o la revisión semanal propone a dónde va cada cosa).
- Las metas se revisan al inicio de cada semestre.
