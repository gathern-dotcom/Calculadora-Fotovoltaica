# Fase 4 — Ingeniería a la medida (etapa 1: strings y baterías)

## Puesta en marcha

1. En Supabase → SQL Editor, correr `supabase/migrations/005_catalogo_equipos.sql`. Se puede correr más de una vez.
2. Hacer merge del PR. No hay variables nuevas en Vercel.

## Qué hace

Pestaña **📐 Ingeniería a la medida** (solo Preventa y Admin). La pestaña anterior sigue disponible como "Ingeniería (método anterior)" mientras se completa esta.

1. **Condiciones del sitio:** lugar, temperatura mínima (por defecto 5 °C) y temperatura máxima de celda (por defecto 70 °C). Ambas se pueden cambiar en cada proyecto según el lugar; los valores por defecto se cambian en Administración.
2. **Equipos:** panel, inversor y cantidad de paneles. Arranca con el kit de la cotización abierta: panel por potencia, inversor por kW y marca, batería por kWh.
3. **Conexión de strings:**
   - Cada MPPT tiene sus casillas de strings, y el botón "Sugerir conexión" propone la mejor.
   - La tabla muestra por MPPT el Voc con frío, el Vmp con calor, la corriente, la Isc y los kWp.
4. **Banco de baterías:** modelo y cantidad. Muestra los kWh útiles y compara la corriente que entregan las baterías con la que pide el inversor.
5. **Avisos** (rojo para corregir, amarillo para confirmar, gris de información) y **Guardar diseño en el proyecto**. El diseño se guarda en `proyectos.parametros.ingenieria` y se conserva cuando alguien vuelve a guardar la cotización.

### Cálculos (`lib/ingenieria.js`)

| Revisión | Fórmula | Nivel si falla |
|---|---|---|
| Voltaje máximo | n × Voc × (1 + coefVoc × (Tmín − 25)) ≤ V DC máx. | Corregir |
| Arranque | n × Vmp × (1 + coefPmax × (Tcelda − 25)) ≥ arranque | Corregir |
| Rango MPPT con calor | ídem ≥ MPPT mín. (y ≥ "potencia plena" en el 15 kW) | Confirmar / info |
| Rango MPPT con frío | n × Vmp(Tmín) ≤ MPPT máx. | Confirmar |
| Strings del mismo MPPT | misma cantidad de paneles; máx. strings por MPPT | Corregir |
| Corriente | strings × Imp ≤ I máx. por MPPT (el inversor recorta) | Confirmar, con % de recorte |
| Cortocircuito | strings × Isc(Tcelda) ≤ Isc máx. por MPPT | Corregir |
| Potencia de paneles | kWp ≤ máximo del inversor | Corregir (Confirmar en FOC) |
| Baterías | mismo voltaje; máx. en paralelo; corriente de descarga vs. inversor; kWh vs. cotización | Corregir / Confirmar |

La ficha no da el coeficiente de Vmp, así que se usa el de Pmax, que es conservador.

**FOC Energy:** su ficha no es confiable, así que se aplican las **reglas de experiencia de Sinergy** de la dimensionadora anterior:

| Inversor | Strings de | Máximo de paneles |
|---|---|---|
| 3 kW | 2 | 5 |
| 5 kW | 2 | 10 |
| 6,4 kW | 3 | 12 |

El límite de 150 V que da la ficha se muestra solo como información.

### Hallazgos con las fichas

- **Panel LUXEN 585 W con Sosen: máximo 9 por string.** Con 10 paneles se llega a 530 V a 15 °C y a 543 V a 5 °C; el límite del Sosen P2SA es 525 V. La dimensionadora anterior permitía 10.
- **Paneles de 605–625 W:** caben 10 por string (511 V a 5 °C).
- **Dos strings en el mismo MPPT:** dan 27–30 A, y el Sosen trabaja hasta 26 A, así que recorta en horas pico. Lo mejor es un string por MPPT cuando alcance.
- **Sosen 15 kW con 2 baterías LC230:** necesita al menos 2 para entregar su potencia completa (250 A); con una sola queda en unos 10 kW.

## Catálogo técnico (`catalogo_equipos`)

- **Contenido inicial:** 6 paneles LUXEN, Sosen P2SA de 8, 10, 12 y 15 kW, FOC Energy de 3, 5 y 6,4 kW (con las reglas de Sinergy) y 7 baterías LiFePO4 serie LC.
- **Permisos:** Preventa y Admin pueden leerlo, Comercial e Infraestructura no lo ven, y solo Admin lo edita (en Administración → Catálogo técnico de equipos).
- **Precio de compra:** es opcional y se llena cuando el proveedor lo entregue.
- **Equipos que ya no se usan:** no se borran, se desactivan.
- **Validación del editor:**
  - Cada dato tiene un rango razonable; por ejemplo, un coeficiente de Isc de 45 se rechaza.
  - Vmp debe ser menor que Voc e Imp menor que Isc.
  - El máximo del MPPT no puede superar el voltaje DC máximo.

## Pruebas

- `npm run verificar:ingenieria`: 22 casos con los datos del SQL. Incluye 10 × 585 W = 543 V, el Kit 08 (17 × 625 W), el Kit 10 (30 × 625 W), las reglas FOC y las baterías.
- Base de datos local con roles: Comercial, Infraestructura y usuarios sin rol no ven nada; Preventa lee pero no edita; Admin edita y queda registrado quién.
- Navegador:
  - Preventa cotiza, guarda, diseña y guarda el diseño, y el diseño se conserva al volver a guardar la cotización y al reabrir el proyecto.
  - Admin edita el catálogo; guardar sin cambios deja los datos iguales, y los rangos atajan errores de digitación.
  - Comercial no ve la pestaña ni consulta el catálogo.
  - Celular de 390 px sin desbordes.

## Fase 4.1 — Baterías con las reglas de Sinergy (migración 006)

Son las reglas de la dimensionadora anterior:

- **24 V** (inversor FOC de 3 kW): **siempre 2 baterías de 12,8 V en serie**, de 2,56 kWh (200 Ah, conocida como "2,9 kWh") o de 3,84 kWh (300 Ah, "4 kWh").
  - Una cantidad impar se marca para corregir.
  - Una cantidad distinta de 2 se marca para confirmar.
- **48 V** (5 kW o más): baterías de 51,2 V de 11,78 kWh ("11 kWh") y 16,08 kWh ("16 kWh").
  - Baterías de 12 V en un sistema de 48 V se marcan para corregir.
  - **Potencia recomendada por batería:** 5,1 kW la de 11 kWh y 7,5 kW la de 16 kWh. Se compara con la carga continua de la cotización.
- **"Sugerir baterías":**
  - En 24 V, siempre 2 de 12 V: la menor que cubra la energía, o la mayor si ninguna alcanza.
  - En 48 V, la cantidad es la mayor entre la que pide la energía y la que pide la potencia. Gana la opción con menos baterías y menos sobrante.
- **Inactivas:** las LC de 25,6 V y las de 5 kWh y 14,3 kWh, porque no se usan. El administrador puede activarlas.
- **Equipos ya editados:** la migración no pisa la potencia recomendada si ya se cambió en Administración.

## Próximas etapas

1. **Cableado y protecciones:** calibre por caída de tensión, fusibles de string, breakers DC/AC, DPS y caja combinadora.
2. **Lista de materiales y costos:** precios desde el catálogo; sacar `PRICE_LIST` del código público.
3. **Distribución física:** techo, rieles y anclajes.
