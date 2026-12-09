# Fase 2 — Visita técnica de campo (Infraestructura)

## Qué hace

- **/visitas**: lista de proyectos con viabilidad solicitada, del más antiguo al más reciente, con su estado (sin iniciar, en curso, enviada). Los usuarios de Infraestructura entran directo aquí; los demás tienen el botón **Visitas de campo** en el encabezado.
- **/visitas/[proyecto]**: formulario para celular con seis secciones:
  1. **Checklist** de 18 ítems (Sí / No / N.A.). Un "No" exige explicar por qué.
  2. **Equipos a conectar**: vienen precargados los que declaró Comercial. Por cada uno: cantidad, voltaje, corriente, potencia, fases, tipo de carga, horas de uso, fuente del dato, ubicación y si es crítica. Si falta la potencia se calcula con V × A × FP (y al revés). Muestra totales: potencia instalada, kWh/día y kWh/mes, corriente por nivel de voltaje, pico de arranque y cargas críticas.
  3. **Datos técnicos del sitio**: techo, orientación, área útil, distancias, acometida, breaker, puesta a tierra.
  4. **Adecuaciones**: qué hay que hacer, quién la ejecuta, quién la paga, costo y si el cliente la aceptó.
  5. **Fotos** por categoría, tomadas con la cámara del celular. Se reducen antes de subir (~0,5 MB cada una) y se guardan en un bucket privado de Supabase Storage.
  6. **Concepto de Infraestructura**, con el resultado sugerido por el checklist (misma regla del formato Excel v2.0).
- **Guardado**: automático a los 4 segundos de cada cambio, más el botón Guardar. Cada cambio queda también en el celular; si se cae la señal, al volver a abrir la visita ofrece recuperar esos cambios.
- **Enviar a Preventa**: solo se habilita cuando no falta nada (la lista de pendientes se muestra arriba del botón). El servidor vuelve a validar, marca la visita como enviada y publica un resumen en Telegram.
- Una visita enviada queda de solo lectura para Infraestructura; Preventa y admin pueden editarla.

## Puesta en marcha

1. Fusionar el PR y esperar la publicación en Vercel.
2. En Supabase → SQL Editor, ejecutar `supabase/migrations/002_visitas_campo.sql`. Crea la tabla `visitas`, sus reglas de acceso y el bucket privado `visitas` para las fotos.
3. Verificar en Supabase → Storage que aparece el bucket **visitas** (privado).

## Cómo probar

1. Como comercial: solicitar la viabilidad de un proyecto de prueba.
2. Como infraestructura (desde el celular): entrar a la app → aparece en la lista → abrirlo.
3. Llenar el checklist, confirmar los equipos, tomar las fotos obligatorias y elegir el concepto.
4. Pulsar **Enviar a Preventa** → debe llegar el aviso a Telegram con el resumen de la visita.

## Pendiente para la fase 3

- Vista de Preventa con el prediseño junto a lo levantado en campo y el cálculo mixto.
- Mostrar el estado de la visita en el tablero de Proyectos.
