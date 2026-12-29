# 0009 · Push automático del vault después de cada commit

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto
Cada escritura de ARCO es un commit, pero se quedaba en la Mac: perderla era perder lo que no hubieras subido a mano. Subirlo es lo primero que ARCO manda hacia afuera sin pedir aprobación, y `docs/SECURITY.md` dice que todo lo externo es T3. Por eso la excepción queda acotada y por escrito.

## Decisión
- Después de cada commit, ARCO hace `git push` del vault en segundo plano. La captura no espera a GitHub.
- **Un solo destino:** la rama actual, a su upstream, que configuraste tú con `git push -u`. Las herramientas de ARCO no pueden tocar `.git/`, así que no pueden cambiarlo.
- **No es una herramienta:** ningún cliente ni texto puede pedir un push o elegir a dónde va.
- **Un proyecto ajeno no lo cambia,** aunque ARCO arranque en su carpeta: solo cuentan el `.env` y, con el lanzador `arco/bin/arco.mjs`, el `tsconfig.json` del checkout de ARCO, y git corre sin las variables `GIT_*` heredadas. Cualquiera de las tres podría mandar el vault a otro repo.
- **Nunca** `--force`, borrados, etiquetas, `pull` ni `merge`. Si GitHub tiene commits que la Mac no, el push se rechaza y lo resuelves tú con `git pull --no-rebase`.
- Uno a la vez, con límite de 30 segundos y sin pedir contraseñas. Los commits que llegan mientras tanto se suben juntos en el siguiente.
- **Si falla, solo se registra:** la nota y el commit quedan intactos, el evento `vault_push` guarda el error (sin credenciales) y el siguiente push sube todo lo pendiente. `arco doctor` dice a dónde sube, cuántos commits faltan y cuál fue el último error.
- `ARCO_VAULT_PUSH=false` lo apaga. Con `ARCO_READ_ONLY=true` no hay commits, así que tampoco hay push.

## Consecuencias
- Tu memoria sobrevive a la Mac con segundos de atraso.
- El push sube todo lo pendiente de la rama, también los commits que hiciste a mano.
- Lo que ARCO escribe llega a GitHub enseguida, y borrarlo de ahí exigiría reescribir el historial, que está prohibido. Razón de más para no guardar secretos en el vault.
- ARCO no puede saber si el remoto es privado. Si fuera público, publicaría tu memoria: confirma el destino en `arco doctor`.
- Los comandos de terminal que escriben esperan a que termine el push antes de cerrar.
- Si ARCO muere a medio push, ese intento no se registra. No se pierde nada: git sigue por su cuenta y, si no lo logra, el siguiente push sube lo pendiente.
- Lo que hoy configures con variables como `GIT_SSH_COMMAND` va en `git config` (`core.sshCommand`).

## Alternativas consideradas
- Esperar a M5: semanas con la única copia en la Mac.
- Una aprobación por push: sería una por cada captura, y terminarías aprobando sin leer.
- Una herramienta `vault_push`: el modelo tendría que acordarse, y sería una acción externa que un texto malicioso podría pedir.
- Un hook de git o una tarea del sistema: otra pieza que instalar en cada máquina, y no quedaría en el registro de ARCO.
- `git pull --rebase` automático: reescribe commits y puede dejar un conflicto a medias sin que nadie lo vea.

## Revisar cuando
ARCO corra en el servidor (M5): con dos copias escribiendo en el mismo vault, habrá que traer cambios antes de escribir.
