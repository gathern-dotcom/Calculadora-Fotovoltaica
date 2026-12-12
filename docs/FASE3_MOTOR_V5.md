# Fase 3 — Motor v5 y portafolio 2027

## Qué cambia

- **Cotizador 2027** (pestaña por defecto): réplica de `Calculadora_Fotovoltaica_Sinergy_2027_v5`. Mismas secciones, mismas fórmulas y mismas notas para el asesor: factura de 12 meses, listado de equipos con horas de noche, días al mes, simultaneidad y motores; kit más pequeño que cumple generación, inversor y baterías; salto al siguiente kit disponible; precio de contado o financiado y descuento autorizado.
- **Portafolio 2027** en Supabase (`portafolio_kits` y `parametros_motor`). Todos los roles lo ven; solo **admin** edita precios, descuento máximo y estado desde la pestaña *Portafolio 2027*. Los precios incluyen instalación.
- **Precio calculado por la base de datos** (trigger `calcular_precio_oferta`): el precio de venta se recalcula con el portafolio; un descuento mayor al tope del kit, un descuento sin autorización o un descuento en venta financiada se rechazan, aunque alguien manipule la app.
- El precio queda **fijado al cotizar**: si Dirección cambia el portafolio, una cotización ya guardada conserva su precio hasta que se cambie su kit, forma de pago o descuento.
- **Costos y márgenes solo para Preventa y admin**: el método anterior (sistema optimizado, costos de compra, instalación y márgenes) queda en las pestañas *Ingeniería (método anterior)* y *Costos e instalación*, ocultas para Comercial.
- Se eliminan el precio referido y el catálogo con precios 2026. La instalación ya no se suma a los kits (va incluida en el precio 2027).

## Correcciones frente al Excel v5

| | Excel v5 | App |
| --- | --- | --- |
| C1. Inversor | La carga continua solo suma los equipos marcados "funciona al mismo tiempo". | Suma además el equipo no simultáneo más grande (plancha, ducha, lavadora), que se prende con el resto encendido. |
| C2. Factura vs. listado | Sin alerta. | Nota si difieren más de 30 %. |
| C3. Aislado sin red | Pide "confirmar con la factura". | Pide confirmar el listado y el consumo de la planta eléctrica (no hay factura). |

Ejemplo del Excel: con C1 el inversor mínimo pasa de 1,77 a 1,93 kW; el kit recomendado sigue siendo el Kit 05.

## Verificación

- `npm run verificar:motor` compara el motor contra **30 escenarios recalculados con el Excel original** (correcciones apagadas). Resultado: **30/30 idénticos** (valores, kit, "lo que define el tamaño" y texto de las notas).
- Migraciones 001–004 ejecutadas dos veces sobre PostgreSQL 16 con un esquema equivalente al de Supabase, y 15 pruebas por rol del trigger y las reglas RLS.
- Prueba de punta a punta en el navegador con la base de datos local: cotización del ejemplo, bloqueo de descuento sin autorización, precio guardado $23.332.000 (5 %) y $26.989.011 (financiado) sobre el mismo proyecto, solicitud de viabilidad, apertura de proyectos anteriores y edición del portafolio por admin.

## Puesta en marcha

1. Fusionar y esperar la publicación en Vercel.
2. En Supabase → SQL Editor, ejecutar `supabase/migrations/004_motor_v5_portafolio.sql`.
3. Revisar en *Portafolio 2027* que los 10 kits y sus precios son los vigentes.

## Proyectos anteriores

- Los guardados con el método anterior **no se modifican** al ejecutar la migración.
- Al abrirlos, Comercial los ve en el cotizador 2027 con sus equipos y el consumo en el Mes 1; al guardarlos quedan recotizados con el portafolio 2027.
- Preventa elige: abrirlos en el cotizador 2027 o sin cambios en *Ingeniería*.

## Pendiente (fase siguiente)

- Los costos de compra y multiplicadores del método anterior todavía viajan en el código de la página (como antes de esta fase), aunque Comercial ya no los vea en pantalla. Moverlos a una ruta del servidor solo para Preventa.
- Los proyectos anteriores guardaron el costo de los equipos en `precio_equipos` y el margen en `resultados`; cualquier rol con acceso a proyectos puede leerlos. Limpiar esos campos o restringirlos.
- Comisiones del asesor (registro de ventas, recaudo y meta anual).

## Fase 3.1 — Cotizador más claro para los asesores

- **Pasos en orden** (1. sistema, 2. factura, 3. equipos, 4. sitio), después los **avisos** y **la propuesta al final**.
- **Resumen en palabras sencillas** de por qué sale ese kit; el cálculo técnico queda plegado "para Ingeniería".
- **Avisos agrupados**: *Corrija antes de cotizar* (rojo), *Confirme con el cliente* (amarillo), *Para tener en cuenta* (gris).
- **Barra inferior** con el kit y el precio mientras se llenan los pasos.
- **Equipos típicos** (`lib/equipos-tipicos.js`): 33 equipos comunes en vivienda rural y fincas con potencia, horas, horas de noche, días, simultaneidad y motor promedio. Se agregan con un toque, quedan marcados "típico" hasta que se cambie la potencia, y pasan a la visita de campo con la nota de confirmar la placa.
- **Celular**: los equipos se muestran como tarjetas en lugar de tabla.

Correcciones nuevas del motor (con las correcciones apagadas sigue 30/30 idéntico al Excel):

| | Qué hace |
| --- | --- |
| C4 | Aviso cuando el kit genera más de 3 veces lo que el cliente necesita. |
| C5 | Servicio trifásico: no se muestra kit ni precio (proyecto a la medida). |
| C6 | Meses de 10.000 kWh o más: aviso de que probablemente se escribió el valor en pesos. |
| C7 | Aviso con los equipos que conservan el consumo típico, para confirmarlos. |

## Administración (solo admin)

Pestaña **Administración**, visible solo para el rol admin (las reglas de Supabase también impiden que otro rol escriba):

- **Portafolio de kits**: editar nombre, composición (paneles, W por panel, inversor y sus kW, baterías y sus kWh), precios de contado y financiado, descuento máximo y estado; **agregar kits nuevos**. Precio de contado vacío = no disponible. Los kits no se borran (pueden estar en cotizaciones guardadas): se marcan "No disponible".
- Validaciones: números positivos, financiado no menor que contado, descuento entre 0 y 49 %, un kit disponible necesita precio.
- **Parámetros de cálculo** (los de la hoja Admin del Excel), con el valor original del Excel a la vista cuando se cambian.
- *Portafolio 2027* queda como consulta para todos los roles.

El motor ordena los kits por potencia y elige el primero que cumple generación, inversor y baterías a la vez, así un kit agregado o editado no altera la recomendación (con el portafolio actual el resultado es idéntico al Excel).

## Fase 3.2 — Escanear la factura con IA

En el **Paso 2** del cotizador (cuando el predio tiene red) hay dos botones: **📷 Escanear factura** (abre la cámara del celular) y **Subir foto o PDF** (hasta 3 fotos de la misma factura, o un PDF de máx. 3 MB).

1. La foto se reduce en el celular (máx. 2.000 px, JPEG) para que suba rápido con datos móviles.
2. `/api/analizar-factura` (solo comercial, preventa y admin con sesión) la envía a **Gemini** con la misma `GEMINI_API_KEY` del análisis de equipos. No se configura nada nuevo.
3. La IA devuelve consumo del mes, historial, días facturados, tarifa por kWh, valores, estrato, clase, zona, tipo de conexión, operador y número de cuenta. **No** se le piden ni se guardan nombre, dirección, cédula ni teléfono del titular. La imagen **no se guarda**.
4. `lib/factura.js` revisa lo que leyó y el asesor ve un panel de revisión **antes** de usar los datos:
   - Mes de más o menos días (fuera de 27–33) → el mes actual se ajusta a 30 días.
   - Valores de 10.000 o más, o iguales al total a pagar → **rojo**: casi siempre son pesos.
   - kWh × tarifa que no da el valor del consumo (±15 %) o tarifa fuera de $200–2.000/kWh → **amarillo**.
   - Lo que la IA marcó como dudoso (p. ej. barras del historial sin números) → **amarillo**.
   - Meses en 0 kWh no se usan (bajan el promedio) y se avisa. El mes actual repetido en el historial se quita.
   - Si la factura dice otro tipo de conexión, ofrece cambiar el servicio del predio.
5. **Usar estos datos** llena los meses (reemplaza los escritos) y guarda con el proyecto un resumen: operador, cuenta, estrato, clase, zona, periodo, días, tarifa y total.
6. Con la tarifa real, la propuesta muestra el **ahorro mensual de referencia** = mín(generación del kit, consumo) × tarifa.

Necesita internet. Sin señal, el asesor escribe los kWh a mano.

### Ajustes con facturas reales de Electrohuila

Probado con 5 facturas reales (transcritas sin datos personales en `pruebas/facturas-electrohuila.json`):

- **Tirilla rural = facturación bimestral.** El historial va de dos en dos meses (OCT, AGO, JUN…) y Electrohuila liquida el consumo en dos mitades. La app lo detecta (por lo que diga la IA, por los ~60 días del periodo o por el historial de dos en dos) y **divide cada valor entre 2**. Sin esto, el cliente rural se dimensionaba al doble.
- **Hoja carta urbana/comercial**: historial en dos columnas Año/Mes/Consumo, hasta 12 meses.
- **Tarifa real del cliente** = (Consumo Periodo − Subsidio + Contribución) ÷ kWh. Así un estrato 3 paga ~$890/kWh, aunque el costo unitario sea ~$1.018, y un comercial paga ~$1.187 con la contribución del 20 %. Se verifica que costo unitario × kWh cuadre con el Consumo Periodo.
- **Meta de consumo (Res. CREG 101 120 de 2026)** y el cobro "CA creg 101 120" por superarla: se muestran como dato para el asesor.
- Estrato escrito como "3-Medio Bajo" → 3. La "Zona" de Electrohuila (CENTRO, SUR) es una región: no indica urbana o rural.

Pruebas: `npm run verificar:factura` (31 casos, con Gemini simulado).
