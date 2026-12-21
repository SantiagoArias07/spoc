# 0006 · Rentar vs construir

- **Estado:** Aceptado
- **Fecha:** 2026-12-19

## Contexto
Varios productos ya hacen partes del sueño: Claude Duet (agente proactivo que revisa correo y calendario, manda briefs y trabaja en segundo plano), la app de Claude, Siri AI y Meta AI. Rehacerlos es caro y pierde contra equipos enteros dedicados a eso.

## Decisión
- **Construimos** solo lo que nadie más tiene sobre ti: memoria propia, herramientas propias (Canvas, radar de empleo, casa), reglas y registro.
- **Rentamos** el resto y lo conectamos a ARCO como clientes.
- Hoy el brief matutino lo hace Duet. ARCO no lo rehace hasta que aporte algo que Duet no tiene (tu vault, Canvas, tus prioridades), y aun así Duet puede usar ARCO como conector.

Prueba para cada feature nueva:
1. ¿Ya existe en algo que uso?
2. ¿Lo puedo conectar a ARCO en vez de construirlo?
3. ¿Qué parte es realmente mía?

## Consecuencias
- Valor desde el primer día y menos código que mantener.
- Algunas funciones dependen de productos rentados. Es aceptable porque tu memoria y tus reglas no viven ahí: si uno se va, se cambia la pieza.

## Alternativas consideradas
- Construir todo: meses sin usarlo, que es la forma más común de abandonar un proyecto así.
- Depender todo de un producto: rápido, pero pierdes control y portabilidad.

## Revisar cuando
Un producto rentado cambie de precio, términos o calidad, o deje de soportar MCP.
