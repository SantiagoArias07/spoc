# Conectar ARCO por MCP

ARCO expone sus herramientas como un servidor MCP por **stdio**. Un cliente (Claude Code o Claude Desktop) arranca el proceso y habla con él por la entrada/salida estándar.

Reglas que no se rompen:
- **Arranca con `node`, no con `pnpm`.** `pnpm` imprime su encabezado (`> spoc@ arco …`) en stdout y eso corrompe el protocolo JSON-RPC. El servidor usa stdout solo para MCP; todo lo demás (incluido `arco: MCP server listening on stdio`) va a stderr.
- **Solo se exponen las herramientas del registro** (`pnpm arco tools list`; hoy son 9). Aprobar y rechazar NO están en MCP: se deciden en tu terminal con `arco approvals approve|reject` (ver `docs/SECURITY.md`). El push del vault tampoco: es automático.
- **El `ARCO_VAULT_PATH`/`ARCO_DATA_DIR` explícitos mandan** sobre el `.env` (precedencia de Node), así que el cliente decide a qué vault apunta. El `.env` que cuenta es el de la raíz del checkout de ARCO, nunca el de la carpeta donde arranca.
- **Fuera de este repo, arranca con `arco/bin/arco.mjs`.** Con `node --import tsx …/cli.ts`, `tsx` obedece el `tsconfig.json` de la carpeta donde arranca, y el de un proyecto ajeno puede ejecutar su código dentro de ARCO, con tu vault a la mano. El lanzador siempre usa el de ARCO. (El `.mcp.json` de este repo no lo necesita: solo arranca en la raíz.)

## Claude Code (este repo)

El `.mcp.json` de la raíz ya deja a ARCO listo para Claude Code. Apunta a un **vault de prueba** (`arco/tests/fixtures/vault`, ficticio) y escribe su índice/estado en `.dev/arco` (ignorado por git), para que trabajar en el repo nunca toque tu vault real. No necesitas hacer nada más que `pnpm install`.

Para probar escrituras (T1/T2) necesitas un vault que sea repo git; el de fixtures es de solo lectura. Para eso, mejor usa Claude Desktop apuntando a tu vault real, abajo.

## Claude Desktop (vault real)

Claude Desktop no tiene “directorio del proyecto”, así que **todo va con rutas absolutas**. Edita `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "arco": {
      "command": "/RUTA/ABSOLUTA/A/node",
      "args": ["/RUTA/ABSOLUTA/A/spoc-stable/arco/bin/arco.mjs", "mcp"],
      "env": {
        "ARCO_VAULT_PATH": "/Users/tu-usuario/spoc-vault",
        "ARCO_DATA_DIR": "/Users/tu-usuario/.arco"
      }
    }
  }
}
```

- La ruta de `node`: `which node` (o la de tu versión LTS).
- **¿Lo configuraste en M1?** El comando de entonces (`--import …/tsx/dist/loader.mjs …/cli.ts`) sigue funcionando en Claude Desktop, que arranca desde `/`. Cámbialo por el lanzador cuando puedas, y no lo copies a un cliente que arranque dentro de tus proyectos.
- **Usa un checkout estable en `main`, no tu repo de trabajo.** Si Claude Desktop apunta a la carpeta donde desarrollas, cuando estés a medias de un milestone usará código a medio hacer. Mantén una copia aparte fija en `main` (p. ej. `spoc-stable`, un `git worktree` o un clon) y apunta ahí; actualízala a propósito cuando una versión esté lista.
- `ARCO_VAULT_PATH` y `ARCO_DATA_DIR` **absolutos** y explícitos: ese es el único lugar donde apunta al vault real.
- **El push del vault usa las credenciales de git de tu Mac**, y ARCO nunca pide contraseñas. Con un remoto HTTPS bastan las de `gh` o el llavero. Con SSH, un servidor MCP no recibe tu agente de llaves: si tu llave tiene contraseña, agrega `UseKeychain yes` en `~/.ssh/config`. Para apagar el push, agrega `"ARCO_VAULT_PUSH": "false"` en `env`.

## Verificar

1. `pnpm arco doctor` (con `ARCO_VAULT_PATH`/`ARCO_DATA_DIR` de ese vault) debe salir OK.
2. Reinicia Claude Desktop y confirma que aparece el servidor `arco` con sus herramientas.
3. Pregunta por tus metas: responde desde el vault. Pide “anota: …”: crea una nota en `00-inbox/` con su commit. Propón un cambio a `perfil/metas.md`: queda como aprobación pendiente hasta que la apruebes desde tu terminal.
4. Vuelve a correr `pnpm arco doctor`: la línea `vault push` debe mostrar tu repo privado y decir `up to date`. Si algo quedó sin subir, ahí sale el último error.
5. Pega una vacante y pide “agrega y puntúa esta vacante”: responde con score, coincidencias y brechas según tu perfil, y aparece en `areas/carrera/pipeline.md`.
