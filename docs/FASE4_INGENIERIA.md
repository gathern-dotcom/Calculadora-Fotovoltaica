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

## Fase 4.2 — Aprobación de Ingeniería y lista de precios (migración 007)

### Flujo
1. El asesor cotiza y guarda el proyecto.
2. Preventa abre el proyecto y entra a **Ingeniería a la medida**. Arranca con un dimensionamiento previo a partir del kit cotizado: equipos, strings sugeridos y baterías con las reglas de Sinergy. Preventa modifica lo que necesite.
3. La sección **5. Cambios frente a la cotización** arma sola la lista de lo que cambió, por ejemplo "Paneles: 21 × 625 W → 22 × 585 W". También muestra los equipos finales y un campo de notas para el asesor y el cliente.
4. La sección **6. Costo de equipos principales** usa la lista de precios, con y sin IVA. Solo la ven Preventa y Admin, y no se guarda en el proyecto.
5. **Guardar borrador** o **✓ Aprobar diseño**. Solo se puede aprobar si no hay avisos en rojo.
6. El asesor, al abrir el proyecto en el cotizador, ve **📐 Revisión de Ingeniería**: el estado, quién aprobó y cuándo, qué cambió, los equipos que se van a instalar, las notas y el historial. No ve precios de compra. En Proyectos y CRM, cada tarjeta muestra el estado de Ingeniería.
7. Si el asesor cambia el kit después de la aprobación, la app lo avisa antes de guardar. Al guardar, la base de datos pasa el diseño a **"Ingeniería debe revisar"** y lo deja en el historial.

### Seguridad (trigger `proteger_ingenieria`)
- Solo Preventa y Admin pueden crear o cambiar `parametros.ingenieria`. Lo que envíe otro rol se descarta.
- Quién aprobó, cuándo y el historial los escribe la base de datos con el usuario de la sesión, así que no se pueden falsear.
- Cada guardado de Ingeniería sube la `version`. Si se guarda la cotización con una copia vieja del diseño, la base de datos no la acepta y el diseño no se pisa.

### Lista de precios (`lista_precios`)
- Viene con los 49 ítems de la lista del proveedor (códigos FO…), con precio sin IVA y con IVA.
- **Administración → Lista de precios de compra:**
  - Buscar y editar ítem por ítem, o agregar uno nuevo.
  - **Pegar desde Excel o subir un CSV.** Se copian las filas tal como vienen del proveedor (código, descripción, precio, precio con IVA). Antes de aplicar, muestra una vista previa: nuevos, cambios (antes → después) y errores. No borra nada; lo que no viene en el archivo se deja igual.
  - **Descargar CSV** con separador ";", para abrirlo en Excel.
- Cada equipo del catálogo técnico se vincula con su **código de precio**. Las baterías de 48 V quedaron vinculadas por capacidad aproximada: confirmar cuál es cuál.
- Se agrega el panel **LUXEN 590 W** (kits 02 y 06) con los datos eléctricos del 585 W mientras llega su ficha.

## Fase 4.3 — Dimensionamiento previo, bandeja y validación obligatoria (migración 008)

### Flujo
1. El asesor cotiza. La propuesta muestra **"Preliminar · sujeta a validación de Ingeniería"**. Puede enviarla al cliente, y la tarjeta PNG y el WhatsApp también dicen que es preliminar.
2. El asesor **solicita la viabilidad**. El proyecto entra a la **📥 Bandeja de Ingeniería**, arriba de la pestaña Ingeniería a la medida, y llega el aviso de Telegram de siempre. El asesor ve "Pendiente de validación".
3. Ingeniería abre el proyecto desde la bandeja y encuentra el **dimensionamiento previo completo**: equipos, strings, baterías, **estructura, cable y caja combinadora**, con costos. Ajusta lo necesario con la visita de campo y aprueba.
4. Con la aprobación, la propuesta pasa a **"✓ Validada por Ingeniería"**. La tarjeta y el WhatsApp lo dicen y muestran los equipos finales.
5. **Un proyecto del cotizador 2027 no se puede marcar "Ganado" sin aprobación.** El CRM lo avisa, y la base de datos lo bloquea aunque alguien se salte la pantalla (trigger `proyectos_zexigir_ingenieria`, que corre después de `proteger_ingenieria`). Los proyectos anteriores no cambian.

### Materiales preliminares (`lib/materiales.js`)

| Material | Regla |
|---|---|
| Filas | Paneles en vertical, en filas parejas de máximo 8 (editable) |
| Rieles | 2 líneas por fila. Largo = paneles × ancho + 20 mm entre paneles + 100 mm. Riel de 2.400 mm (FO354); empalmes = piezas − 1 por línea (FO355) |
| Anclaje | Hanger wood para vigas de madera (FO359) o hanger bolt para estructura metálica (FO360), cada 1.200 mm (editable) + 1 por línea |
| Clamps | 4 end clamps por fila (FO356) y 2 mid clamps por cada unión de paneles (FO357) |
| Tierra | 1 clip por panel (FO361) |
| Cable | 6 m por panel, la mitad rojo y la mitad negro, de 6 mm (FO372/FO373). Es la regla anterior |
| Caja combinadora | FOC: "N a 1" con N = strings en paralelo. Sosen: "N a N" con N = MPPT usados, o "2 a 1" por MPPT con dos strings. Es la regla anterior y coincide en sus 10 kits |

- **Estructura adicional** (cuando hay que construirla): queda como nota y se cotiza aparte.
- **Pendiente:** breakers, DPS, tubería, canaleta y mano de obra, que aún no están en la lista de precios.
- **Lo que ve el asesor:** la línea de estructura (filas y anclaje) y la estructura adicional, sin precios.

## Fase 4.4 — Dimensionamiento preliminar desde el consumo

Ingeniería nunca arranca de cero:
- **Con kit cotizado:** la base es el kit, igual que antes.
- **Sin kit** (a la medida, trifásico o consumo alto): la base se calcula **desde el consumo**, como la dimensionadora anterior (`dimensionarPreliminar` en `lib/ingenieria.js`):
  1. **Paneles:** kWp requeridos ÷ potencia del panel, redondeado hacia arriba. Se usa el panel activo de mayor potencia que tenga ficha.
  2. **Inversor:** el más pequeño que cubra la potencia que pide la cotización (inversor mínimo o carga continua) y acepte esos paneles con una conexión válida.
     - En FOC se sube al múltiplo de la serie.
     - Si son muy pocos paneles para el inversor, se suben al mínimo que el inversor acepta, con aviso.
  3. **Baterías:** con las reglas de Sinergy (12,8 V en pares para 24 V; 51,2 V por energía y potencia).
  4. **Si un solo inversor no alcanza:** se propone el mayor con lo máximo que acepta, y una nota dice que se requieren varios inversores (ajuste manual).
  5. **Trifásico:** una nota avisa que el catálogo no tiene inversores trifásicos.
- **Botones:**
  - **"↺ Partir del kit cotizado"** y **"⚙ Dimensionar desde el consumo"** sirven para cambiar de base cuando se quiera.
  - Al cambiar de base se conservan el lugar, las temperaturas, las notas y los parámetros de estructura.
  - Un recuadro azul dice de dónde salió la base y qué supuso.
- **Pruebas:** con los 30 casos del Excel, la conexión siempre es válida. Cuando los requisitos caben en un inversor de 15 kW, el previo los cubre con un solo inversor; cuando no, lo avisa.

## Fase 4.5 — Inversores en paralelo y trifásico (migración 009)

**Reglas, según las fichas:**

| Inversor | En paralelo | Trifásico 208/120 V | Fuente |
|---|---|---|---|
| Sosen P2 | Hasta 6 equipos iguales (90 kW), con un banco de baterías común | 3 equipos, uno por fase (o 6) | Manual SSE-HL8~15K-P2US-S, cap. 6.9 |
| Deye SUN-12K-SG02LP2-US | Hasta 16 | Sí (120/208 V) | Ficha oficial |
| FOC Energy | No | No | Regla Sinergy |

- El Deye 12 kW queda **inactivo** en el catálogo hasta verificar su ficha con el proveedor. La del Deye 8 kW (SG05) no estaba clara y no se agregó.
- **Catálogo:** `paralelo_max` y `trifasico` se editan en Administración.

**En Ingeniería:**
- **Cantidad de inversores** y casilla **Trifásico 208/120 V**. Si la cotización es trifásica, viene marcada.
- Cada inversor tiene su propia conexión de strings; en trifásico aparece la fase de cada uno.
- "Sugerir conexión" reparte los paneles parejo entre los equipos.
- **Validación:**
  - Máximo de equipos en paralelo.
  - FOC no hace paralelo.
  - Trifásico exige múltiplos de 3.
  - Aviso si los inversores quedan muy disparejos.
- **Banco de baterías:** es común, y se revisa contra la potencia de todos los inversores juntos.
- **Materiales y costo:** una caja combinadora por inversor, y el costo multiplica por la cantidad de inversores.
- **Para el asesor:** ve, por ejemplo, "3 × Inversor Sosen 8 kW (3 equipos, trifásico 208/120 V)".

**Previo desde el consumo:** como la dimensionadora anterior, busca el arreglo de **menor potencia total de inversores** que cubra la potencia y acepte los paneles. A igualdad, prefiere menos equipos y equipos más pequeños. En trifásico, solo considera 3 o 6 equipos que lo permitan. Si ni 6 × 15 kW alcanza, lo avisa.

**Ejemplos:**
- 49 paneles → 2 × Sosen 12 kW.
- Trifásico de 23,7 kWp → 3 × Sosen 8 kW.
- 32 paneles → 1 × Sosen 15 kW (no hace falta paralelo).

**Rendimiento:** las conexiones válidas por inversor se calculan una vez y se guardan en memoria. Las 46 pruebas corren en menos de 0,5 s.

## Fase 4.6 — Sosen 15 kW según la placa del equipo (migración 010)

Placa del SSE-HL15K-P2SA-S instalado (lote oct-2025, RETIE/UL1741):
- **Coincide con el catálogo:** 26 A y 39 A por MPPT.
- **Se actualiza:**
  - Rango operativo FV **120–520 V** (antes 480).
  - Corriente de batería **275 A** (antes 250).
- **Sirve para trifásico:** trabaja a **120/240 V y 208 V**.
- **Decisión de Sinergy:** el voltaje máximo de diseño **se mantiene en 525 V** (manual), aunque la placa dice 550 V, para dejar margen de seguridad. Con el panel de 585 W siguen siendo **máximo 9 por string**.
- Solo cambia el de 15 kW. Los demás P2SA quedan igual hasta ver sus placas.

## Próximas etapas

1. **Cableado y protecciones:** calibre por caída de tensión, fusibles de string, breakers DC/AC, DPS y caja combinadora.
2. **Lista de materiales y costos:** precios desde el catálogo; sacar `PRICE_LIST` del código público.
3. **Distribución física:** techo, rieles y anclajes.

## 4.7 Armado de paneles en el techo

En el paso 5 de Ingeniería a la medida, los paneles se arman como van a quedar: uno o varios arreglos (caras del techo), cada uno con su orientación (vertical u horizontal), filas, columnas y separación entre filas. Se toca una celda para poner o quitar un panel; un hueco parte la fila en dos tramos.

Reglas de los instaladores (lib/armado.js):

| Pieza | Regla |
|---|---|
| Riel 2400 mm (FO354) | 2 líneas por tramo; rieles por línea = largo del tramo / 2400, redondeado hacia arriba. En vertical un riel alcanza para 2 paneles; en horizontal, para 1. |
| Empalme (FO355) | Donde se unen dos rieles de la misma línea. |
| Hanger (FO359 madera / FO360 metal) | 2 por riel. |
| Mid clamp (FO357) | 2 entre cada par de paneles (uno por riel). |
| Clip de tierra (FO361) | Uno en cada mid clamp. |
| End clamp (FO356) | 4 por tramo. |

Si el armado no tiene los mismos paneles que el diseño, no se deja aprobar: se usa la cantidad del armado o se arma de nuevo. Sin armado propio, se arma automático con filas parejas ("Paneles por fila"). El armado aprobado lo ve el asesor (solo lectura) en la revisión de Ingeniería.

## 4.8 Precios 2027 y precio de venta de Ingeniería

Fuente: Excel "Precios KITS Fotovoltaicos 2027 - Paneles de 590" (migración 011).

- **Lista de precios:** cada ítem guarda el costo del proveedor, la utilidad que trae y si lleva IVA. El precio variable se calcula como costo ÷ (1 − utilidad), más IVA si aplica, más el adicional.
  - Utilidad del 20 %: paneles, estructura, cable, cajas e inversores FOC.
  - Utilidad del 15 %: Sosen y baterías de 12 V.
  - Utilidad del 10 %: baterías de 51,2 V.
  - Los códigos FO que no están en el Excel quedan inactivos.
- **Precio de venta** (lib/precio-venta.js):

| Concepto | Cálculo |
|---|---|
| Base | equipos y materiales a precio variable + otros materiales + mano de obra |
| Contado | base ÷ (1 − margen), hacia arriba a $10.000 |
| Crédito | contado ÷ (1 − financiación) |
| Comisión | 1,7 % del contado |
| Utilidad (como el Excel) | contado − base − comisión |
| Margen bruto real | contado − costo del proveedor − otros − mano de obra |

- **Valores de partida (los de los kits):**
  - Margen: FOC 45 % hasta 9 paneles y 40 % con más. Híbridos de 8 kW: 40 % hasta 9 paneles por inversor, 37 % con más. De 10 kW: 40 % hasta 12, 37 % con más. De 12 kW: 39,5 % hasta 16, 36,5 % con más. De 15 kW: 39 % hasta 20, 36 % con más.
  - Otros materiales: $652.000 con FOC y $765.000 con híbridos.
  - Mano de obra: $1.448.000 hasta 9 paneles, $2.607.000 hasta 17 y $3.339.000 con más.
  - Financiación: del 10 % al 7,8 % según el tamaño.
- **Guardado:** Ingeniería puede cambiar estos valores. Quedan en `ingenieria_precios`, que solo leen Preventa y Admin. El asesor solo ve el precio (`parametros.ingenieria.precio`).
- **Portafolio:** los kits 03 y 05 a 10 quedan iguales a los 7 kits del Excel.
- **Pruebas:** `npm run verificar:venta` reproduce los 7 kits del Excel: contado, crédito y utilidad.
