# Vault (tu memoria)

El vault es la memoria de largo plazo de SPOC + ARCO. Es tuyo, se lee como texto normal, está versionado con git y no depende de ninguna IA.

## Dónde vive
- Repo **privado** en GitHub: `spoc-vault`. Copia local en `~/spoc-vault` (`ARCO_VAULT_PATH`).
- **Nunca** dentro del repo `spoc`, porque ese es público.
- No lo pongas en iCloud Drive: git e iCloud se llevan mal. Tu iPhone llega al vault a través de SPOC (Claude, Telegram), no sincronizando archivos.
- Opcional: ábrelo con Obsidian en la Mac para leerlo y editarlo cómodo. Las plantillas usan el formato de su plugin de plantillas.
- Cada commit de ARCO sube solo a ese repo (ADR 0009). `pnpm arco doctor` dice a dónde sube y si falta algo por subir. Si editaste en otro lado (por ejemplo, en github.com) y el push se rechaza, haz `git pull --no-rebase` en el vault: ARCO no fusiona por ti. El siguiente commit sube todo lo pendiente.

## Crear el vault
Desde la raíz del repo `spoc`:

```bash
cp -R templates/vault ~/spoc-vault
cd ~/spoc-vault
git init && git add . && git commit -m "vault: initial structure"
gh repo create spoc-vault --private --source=. --push
```

ARCO sube al upstream de tu rama. Si `pnpm arco doctor` dice que falta, corre una vez `git push -u origin main` en el vault.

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

### Lo que lee el radar de empleo
`job_score` compara cada vacante con dos notas tuyas:
- **`perfil/habilidades.md`** (70 % del score): la lista `skills`, con nivel de 1 a 5 (1 básico, 2 lo uso, 3 sólido, 4 avanzado, 5 experto). Desde 3 cuenta completo. Lo que está en `learning` suma un poco. Puedes juntar varias en un renglón, separadas por `/`, `,`, ` + `, ` y `, ` o `, ` and `, ` or ` o entre paréntesis (`Node + Express`); si una también tiene su propio renglón, manda ese nivel. Un requisito como `JavaScript/TypeScript` cuenta con que tengas una.
- **`perfil/metas.md`** (30 %): un bloque opcional en el frontmatter. Sin él, el score mide solo habilidades y te lo dice.

```yaml
job_search:
  roles: [frontend, full stack]     # palabras que buscas en el puesto
  modalities: [remoto, híbrido]     # remoto | híbrido | presencial
  locations: [Mérida]               # no cuenta si la vacante es remota
  seniority: [practicante, junior]  # practicante | junior | semi-senior | senior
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
- Las notas generadas llevan `generated: true` en el frontmatter y no se editan a mano: se regeneran. Si en esa ruta hay una nota sin esa marca, es tuya y ARCO no la toca.
- `sistema/plantillas/` no se indexa ni se trata como memoria: son moldes.

## Hábitos que lo hacen valioso
- Captura sin pensar (Telegram, Siri, chat). Para eso está el inbox.
- Los domingos se procesa el inbox (o la revisión semanal propone a dónde va cada cosa).
- Las metas se revisan al inicio de cada semestre.
