# 0002 · Python para ARCO, TypeScript para la consola

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
ARCO es automatización, integración con servicios, procesamiento de texto y, más adelante, embeddings locales, voz y domótica. Ya trabajas cómodo en TypeScript y Next.js, y la consola web encaja ahí.

## Decisión
- ARCO en Python 3.12+ con `uv`.
- Consola web en Next.js + TypeScript.
- El contrato entre ambos es la API HTTP de ARCO (OpenAPI), con un cliente TypeScript generado.

## Consecuencias
- El ecosistema de IA y datos más amplio: SDK oficial de MCP, librerías de embeddings y transcripción locales, y Home Assistant está hecho en Python.
- `uv` hace rápido instalar, fijar versiones y correr.
- Dos toolchains que mantener.
- Un repo políglota con un contrato tipado entre lenguajes también suma como portafolio.

## Alternativas consideradas
- Todo en TypeScript (Node, SDK de MCP para TypeScript, una librería de IA multi-proveedor): viable y más cómodo al principio. Se descartó por el ecosistema de IA y datos y por Home Assistant. Si prefieres TypeScript, la arquitectura no cambia: solo este ADR.

## Revisar cuando
Si en M0 a M2 el lenguaje se vuelve el cuello de botella.
