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

## Trabajo sin señal (fase 2.1)

La app se instala en el celular y funciona en veredas sin internet:

| Escenario | Qué pasa |
| --- | --- |
| Señal intermitente | Cada cambio y cada foto se guardan primero en el celular y se suben solos cuando hay conexión. El encabezado muestra "Sin señal · en el celular", "Cambios sin subir" o "Todo guardado". |
| Vereda sin señal | En la oficina, con señal: **Visitas de campo → Preparar para trabajar sin señal**. Quedan guardadas en el celular la app y las visitas pendientes. En campo se abren y se llenan completas (fotos y firma incluidas) sin internet. |
| Enviar sin señal | "Enviar a Preventa" deja la visita **Por enviar**; se envía sola cuando el celular recupera internet (no hace falta abrir la app en ese momento si sigue abierta; si se cerró, al abrirla con señal). |
| Acceso vencido sin señal | Si el celular ya inició sesión antes, entra en modo sin señal con el perfil guardado. Al volver la señal se renueva el acceso. |

Condiciones:
- El técnico debe haber iniciado sesión **con señal** al menos una vez en ese celular.
- Instalar la app: en el navegador del celular, menú (⋮ en Android, Compartir en iPhone) → **Agregar a pantalla de inicio**.
- No borrar los datos del navegador ni desinstalar la app mientras haya algo "Por subir" (la lista de visitas muestra el contador).

Fotos: botones **Cámara** y **Galería** (permite elegir varias). Se comprimen en el celular antes de guardarse.

Firma del cliente en pantalla: el cliente firma con el dedo; quedan su nombre, cédula, fecha y la imagen. Es **obligatoria si hay adecuaciones** (el texto que firma las lista con quién las hace y quién las paga) y opcional si no las hay.

## Puesta en marcha

1. Fusionar el PR y esperar la publicación en Vercel.
2. En Supabase → SQL Editor, ejecutar en orden:
   - `supabase/migrations/002_visitas_campo.sql`: tabla `visitas`, reglas de acceso y bucket privado `visitas` para las fotos.
   - `supabase/migrations/003_firma_cliente.sql`: columna de la firma.
3. Verificar en Supabase → Storage que aparece el bucket **visitas** (privado).

## Cómo probar

1. Como comercial: solicitar la viabilidad de un proyecto de prueba.
2. Como infraestructura (desde el celular): entrar a la app → aparece en la lista → abrirlo.
3. Llenar el checklist, confirmar los equipos, tomar las fotos obligatorias y elegir el concepto.
4. Pulsar **Enviar a Preventa** → debe llegar el aviso a Telegram con el resumen de la visita.

Prueba sin señal:
1. Con señal, en la lista de visitas: **Preparar para trabajar sin señal**.
2. Activar el modo avión, abrir la app instalada y la visita: debe aparecer "Estás trabajando sin señal".
3. Llenar, tomar fotos, firmar y pulsar **Enviar a Preventa** → queda "Por enviar".
4. Quitar el modo avión → en unos segundos se sube todo y llega el aviso a Telegram.

## Pendiente para la fase 3

- Vista de Preventa con el prediseño junto a lo levantado en campo y el cálculo mixto.
- Mostrar el estado de la visita en el tablero de Proyectos.
