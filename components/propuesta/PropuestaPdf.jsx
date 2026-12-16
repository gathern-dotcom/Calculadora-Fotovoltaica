// Propuesta comercial (Doc. 02 · D02-V2-2026) en PDF con @react-pdf/renderer.
// Sigue el borrador "Propuesta Comercial Fotovoltaica": mismas secciones, textos,
// colores e imágenes. Los campos variables salen de lib/propuesta.js.
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

const C = {
  azul: '#1F3B5C',
  azulMedio: '#2A5D94',
  naranja: '#D06A0C',
  naranjaClaro: '#F89633',
  fondoAzul: '#EAF1F8',
  fondoNaranja: '#FDF0E3',
  texto: '#000000',
  gris: '#5A6472',
  linea: '#C9D3DF'
};

let registrada = false;
let BASE = '';
// base: dirección de la app (navegador) o carpeta public/ (pruebas en Node)
export function registrarFuentes(base) {
  BASE = base;
  if (registrada) return;
  Font.register({
    family: 'Jost',
    fonts: [
      { src: `${base}/fonts/jost-400.woff`, fontWeight: 400 },
      { src: `${base}/fonts/jost-400-italic.woff`, fontWeight: 400, fontStyle: 'italic' },
      { src: `${base}/fonts/jost-500.woff`, fontWeight: 500 },
      { src: `${base}/fonts/jost-600.woff`, fontWeight: 600 },
      { src: `${base}/fonts/jost-700.woff`, fontWeight: 700 }
    ]
  });
  Font.registerHyphenationCallback(palabra => [palabra]);
  registrada = true;
}

const s = StyleSheet.create({
  pagina: { fontFamily: 'Jost', fontSize: 8.8, color: C.texto, paddingTop: 76, paddingBottom: 62, paddingHorizontal: 54, lineHeight: 1.3 },
  encabezado: { position: 'absolute', top: 22, left: 54, right: 54, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  logo: { width: 62, height: 34.6 },
  encDerecha: { alignItems: 'flex-end', marginTop: 6 },
  encEtiqueta: { fontSize: 7, fontWeight: 700, color: C.naranja, letterSpacing: 1.4 },
  encCliente: { fontSize: 7.5, color: C.azul, marginTop: 1 },
  pie: { position: 'absolute', bottom: 20, left: 54, right: 54, alignItems: 'center' },
  pieTexto: { fontSize: 6.5, color: C.gris, textAlign: 'center' },
  piePagina: { fontSize: 6.5, color: C.naranja, marginTop: 2 },
  ceja: { fontSize: 7.5, fontWeight: 700, color: C.naranja, letterSpacing: 1.6, marginBottom: 1 },
  titulo: { fontSize: 14, fontWeight: 700, color: C.azul, marginBottom: 5, lineHeight: 1.2 },
  tituloPortada: { fontSize: 21, fontWeight: 700, color: C.azul, lineHeight: 1.2 },
  subPortada: { fontSize: 10.5, color: C.naranja, fontWeight: 500, marginTop: 4, marginBottom: 8 },
  parrafo: { marginBottom: 5, textAlign: 'justify' },
  nota: { fontSize: 7.3, fontStyle: 'italic', color: C.gris, textAlign: 'justify', marginTop: 4, marginBottom: 6 },
  negrita: { fontWeight: 700 },
  bloque: { marginTop: 11 },
  imagenCaja: { position: 'relative', marginBottom: 10 },
  etiquetaImagen: { position: 'absolute', right: 6, bottom: 6, backgroundColor: 'rgba(0,0,0,0.55)', color: '#FFFFFF', fontSize: 6.5, paddingVertical: 2, paddingHorizontal: 5 },
  kpis: { flexDirection: 'row', marginTop: 2, marginBottom: 12 },
  kpi: { flex: 1, backgroundColor: C.fondoNaranja, paddingVertical: 6, paddingHorizontal: 6, marginRight: 4, alignItems: 'center' },
  kpiEtiqueta: { fontSize: 6.3, fontWeight: 700, color: C.naranja, letterSpacing: 0.8, textAlign: 'center' },
  kpiValor: { fontSize: 12.5, fontWeight: 700, color: C.azul, marginTop: 2, textAlign: 'center' },
  tabla: { borderWidth: 0.6, borderColor: C.linea },
  fila: { flexDirection: 'row', borderBottomWidth: 0.6, borderBottomColor: C.linea },
  celdaEtiqueta: { width: '36%', backgroundColor: C.fondoAzul, padding: 3.6, fontWeight: 700, color: C.azul },
  celda: { flex: 1, padding: 3.6 },
  pad: { padding: 3.6 },
  cabecera: { flexDirection: 'row', backgroundColor: C.azul },
  cabTexto: { color: '#FFFFFF', fontWeight: 700, padding: 3.8, fontSize: 8 },
  rejilla: { flexDirection: 'row', flexWrap: 'wrap' },
  beneficio: { width: '33.33%', paddingRight: 8, marginBottom: 8 },
  numero: { fontSize: 14, fontWeight: 700, color: C.naranja, lineHeight: 1.15, marginBottom: 1 },
  beneficioTitulo: { fontWeight: 700, color: C.azul, marginBottom: 1 },
  etapa: { flex: 1, backgroundColor: C.fondoAzul, padding: 6, marginRight: 4 },
  etapaNum: { fontSize: 6.5, fontWeight: 700, color: C.naranja, letterSpacing: 1 },
  caja: { backgroundColor: C.fondoNaranja, borderLeftWidth: 3, borderLeftColor: C.naranja, padding: 8, marginTop: 6 },
  cajaTitulo: { fontWeight: 700, color: C.azul, marginBottom: 3 },
  lista: { marginBottom: 6 },
  item: { flexDirection: 'row', marginBottom: 2.5 },
  vineta: { width: 12 },
  opcion: { fontSize: 10, fontWeight: 700, color: C.azul, marginTop: 7, marginBottom: 3 },
  opcionNum: { color: C.naranja }
});

function Encabezado({ cliente }) {
  return (
    <View style={s.encabezado} fixed>
      <Image style={s.logo} src={`${BASE}/propuesta/logo.jpg`} />
      <View style={s.encDerecha}>
        <Text style={s.encEtiqueta}>PROPUESTA COMERCIAL</Text>
        <Text style={s.encCliente}>{cliente}</Text>
      </View>
    </View>
  );
}

function Pie() {
  return (
    <View style={s.pie} fixed>
      <Text style={s.pieTexto}>Sinergy Soluciones Integrales S.A.S. · NIT 900.103.793-1 · Calle 4 N.° 2-28, Pitalito (Huila)</Text>
      <Text style={s.pieTexto}>Línea de atención y WhatsApp 320 423 0843 · reclamacionesyrequerimientos@sinergy.com.co · sinergy.com.co</Text>
      <Text style={s.piePagina} render={({ pageNumber, totalPages }) => `D02-V2-2026 · Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

const Ceja = ({ children }) => <Text style={s.ceja} minPresenceAhead={60}>{children}</Text>;
const Titulo = ({ children }) => <Text style={s.titulo} minPresenceAhead={50}>{children}</Text>;
const B = ({ children }) => <Text style={s.negrita}>{children}</Text>;

function Imagen({ src, alto }) {
  return (
    <View style={s.imagenCaja} wrap={false}>
      <Image src={src} style={{ width: '100%', height: alto, objectFit: 'cover' }} />
      <Text style={s.etiquetaImagen}>Imagen ilustrativa</Text>
    </View>
  );
}

function FilaDato({ etiqueta, children }) {
  return (
    <View style={s.fila} wrap={false}>
      <Text style={s.celdaEtiqueta}>{etiqueta}</Text>
      <Text style={s.celda}>{children}</Text>
    </View>
  );
}

function Check() {
  return (
    <Svg width={8} height={8} viewBox="0 0 24 24" style={{ marginTop: 2.5 }}>
      <Path d="M3 12.5l6 6L21 6" stroke="#2E7D32" strokeWidth={3.4} fill="none" />
    </Svg>
  );
}

function Item({ marca, children }) {
  return (
    <View style={s.item} wrap={false}>
      <View style={s.vineta}>{marca === 'check' ? <Check /> : <Text style={{ color: C.naranja, fontWeight: 700 }}>{marca}</Text>}</View>
      <Text style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

function TablaOpcion({ filas }) {
  return (
    <View style={s.tabla}>
      {filas.map(([k, v]) => (
        <FilaDato key={k} etiqueta={k}>{v}</FilaDato>
      ))}
    </View>
  );
}

export default function PropuestaPdf({ d }) {
  const condiciones = [
    <>
      <B>Naturaleza del documento.</B> Esta es una propuesta comercial y no requiere firma. Si decide aceptarla, la aceptación se formaliza con la firma de la Orden de Servicio (Doc. 03) dentro de la vigencia, en la que se fijan el precio, los equipos y la forma de pago elegida. El negocio se perfecciona con la firma del Contrato Marco y de la Orden de Servicio.
    </>,
    ...(d.esPropiedadHorizontal
      ? [
          <>
            <B>Contratación por la copropiedad.</B> Por tratarse de bienes comunes, el Contrato Marco y la Orden de Servicio los suscribe el administrador como representante legal de la persona jurídica de propiedad horizontal (artículo 50 de la Ley 675 de 2001), acompañados del acta del órgano que, según el reglamento de propiedad horizontal, deba aprobar la inversión y la instalación en zonas comunes. Con la Orden de Servicio se entregan el certificado de existencia y representación legal de la copropiedad expedido por la alcaldía y el RUT.
          </>
        ]
      : []),
    <>
      <B>Visita técnica de verificación.</B> Antes de la Orden de Servicio, Sinergy verifica en el predio la cubierta, las distancias y las condiciones eléctricas. Si se requiere algún ajuste, se le informa por escrito con su valor; usted decide si lo acepta. Si no lo acepta, podrá desistir del negocio y Sinergy le reintegrará las sumas recibidas en los términos del Contrato Marco.
    </>,
    <>
      <B>Disponibilidad de equipos.</B> Los equipos están sujetos a la disponibilidad de inventario al momento de la aceptación. Si alguno no está disponible, Sinergy podrá ofrecerle uno de igual o superior especificación, sin costo adicional y con su aceptación previa.
    </>,
    <>
      <B>Datos personales.</B> Sus datos se tratan conforme a la Ley 1581 de 2012 y a la Política de Tratamiento de Datos Personales de Sinergy, disponible en sinergy.com.co, con la autorización otorgada en el Formulario de Solicitud (Doc. 01).
    </>,
    <>
      <B>Confidencialidad.</B> Las partes tratarán como confidencial la información de esta propuesta y la que se intercambien con ocasión de ella, y no la divulgarán a terceros ni la usarán con fines distintos a la evaluación y ejecución del negocio. Quien incumpla esta obligación responderá por los perjuicios debidamente probados.
    </>
  ];

  const beneficios = [
    d.sinRed
      ? ['Energía donde no llega la red', 'Lleva energía al predio sin pagar la extensión de la red eléctrica ni combustible para una planta.']
      : ['Ahorro en energía', 'Reduce o elimina el pago a la empresa de energía por las cargas que quedan conectadas al sistema.'],
    ['Energía limpia', 'Generación sin emisiones, sin ruido y sin combustible.'],
    ['Autonomía', 'Su predio produce y almacena la energía que consume, dentro de la capacidad diseñada.'],
    d.sinRed
      ? ['Energía también de noche', 'Las baterías guardan la energía del día para usarla en la noche, según la energía almacenada.']
      : ['Respaldo ante cortes', 'Las baterías mantienen funcionando las cargas conectadas cuando falla la red, según la energía almacenada.'],
    ['Valor para el inmueble', 'Incorpora un activo de larga vida útil.'],
    ['Baterías de litio inteligentes', 'Su sistema de gestión (BMS) protege las celdas y muestra el nivel de carga.']
  ];

  return (
    <Document title={`Propuesta comercial - ${d.cliente}`} author="Sinergy Soluciones Integrales S.A.S." subject="Propuesta comercial fotovoltaica" language="es">
      <Page size="LETTER" style={s.pagina}>
        <Encabezado cliente={d.cliente} />
        <Pie />

        {/* ---------- Portada ---------- */}
        <Ceja>PROPUESTA COMERCIAL</Ceja>
        <Text style={s.tituloPortada}>Sistema solar fotovoltaico aislado con almacenamiento</Text>
        <Text style={s.subPortada}>{d.solucion} · {d.predio}</Text>
        <Imagen src={`${BASE}/propuesta/portada.jpg`} alto={205} />
        <View style={s.kpis} wrap={false}>
          {[
            ['POTENCIA INSTALADA', `${d.kwpTexto} kWp`],
            ['GENERACIÓN ESTIMADA', `${d.generacionTexto} kWh/mes`],
            ['ALMACENAMIENTO', `${d.almacenamientoTexto} kWh`],
            ['VALOR TOTAL', d.valorTexto]
          ].map(([k, v], i) => (
            <View key={k} style={[s.kpi, i === 3 ? { marginRight: 0 } : {}]}>
              <Text style={s.kpiEtiqueta}>{k}</Text>
              <Text style={s.kpiValor}>{v}</Text>
            </View>
          ))}
        </View>
        <Ceja>PREPARADA PARA</Ceja>
        <View style={[s.tabla, { marginTop: 3 }]}>
          <FilaDato etiqueta="Cliente">{d.cliente}</FilaDato>
          <FilaDato etiqueta="Cédula de ciudadanía o NIT">{d.documento}</FilaDato>
          {d.representante && <FilaDato etiqueta="Representante legal">{d.representante}</FilaDato>}
          <FilaDato etiqueta="Predio">{d.predio}</FilaDato>
          <FilaDato etiqueta="Ciudad y departamento">{d.ciudad}</FilaDato>
          <FilaDato etiqueta="Fecha de expedición">{d.fecha}</FilaDato>
          <FilaDato etiqueta="Vigencia">Hasta el {d.vigencia}</FilaDato>
          <FilaDato etiqueta="Solución propuesta">{d.solucion}</FilaDato>
        </View>

        {/* ---------- Carta ---------- */}
        <View break>
          <Ceja>CARTA DE PRESENTACIÓN</Ceja>
          <Text style={[s.parrafo, s.negrita, { color: C.azul }]}>{d.saludo}</Text>
          <Text style={s.parrafo}>Reciba un cordial saludo.</Text>
          <Text style={s.parrafo}>
            Gracias por permitirnos conocer su predio y sus necesidades de energía. Con base en el diagnóstico de consumo realizado, le presentamos la solución solar fotovoltaica que recomendamos: los equipos que se instalan, lo que incluye y lo que no incluye el precio, las formas de pago disponibles y las condiciones en que se ejecutaría la instalación.
          </Text>
          <Text style={s.parrafo}>
            Preparamos este documento para que usted sepa con exactitud qué contrata, cuánto cuesta y qué sigue en cada paso. Si alguna parte no le resulta clara, su asesor comercial se la explicará antes de la firma. Nuestro compromiso es que usted decida con información clara, completa y transparente.
          </Text>
          <Text style={s.parrafo}>
            Sinergy lleva casi dos décadas prestando servicios de conectividad en la región y hoy pone esa experiencia técnica al servicio de la energía solar: diseñamos, instalamos y respondemos con equipo técnico propio.
          </Text>
          <Text>Cordialmente,</Text>
          <Text style={[s.negrita, { marginTop: 2 }]}>Sinergy Soluciones Integrales S.A.S.</Text>
        </View>

        <View style={s.bloque}>
          <Ceja>BENEFICIOS</Ceja>
          <Titulo>Lo que gana con su sistema solar</Titulo>
          <View style={s.rejilla}>
            {beneficios.map(([t, x], i) => (
              <View key={t} style={s.beneficio} wrap={false}>
                <Text style={s.numero}>{String(i + 1).padStart(2, '0')}</Text>
                <Text style={s.beneficioTitulo}>{t}</Text>
                <Text>{x}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={s.bloque} wrap={false}>
          <Ceja>FUNCIONAMIENTO</Ceja>
          <Titulo>¿Cómo funciona el sistema?</Titulo>
          <Text style={s.parrafo}>
            El sistema produce, transforma, almacena y entrega energía al {d.tipoPredio}, dentro de la capacidad para la que fue dimensionado. Funciona en cuatro etapas:
          </Text>
          <View style={{ flexDirection: 'row' }}>
            {[
              ['Captación', 'Los paneles convierten la radiación solar en energía eléctrica.'],
              ['Conversión', 'El inversor transforma esa energía en corriente apta para los equipos del predio.'],
              ['Almacenamiento', 'Las baterías de litio guardan la energía para la noche y los días nublados.'],
              ['Distribución', 'La energía alimenta las cargas conectadas de forma estable y segura.']
            ].map(([t, x], i) => (
              <View key={t} style={[s.etapa, i === 3 ? { marginRight: 0 } : {}]}>
                <Text style={s.etapaNum}>ETAPA {i + 1}</Text>
                <Text style={s.beneficioTitulo}>{t}</Text>
                <Text style={{ fontSize: 8.2 }}>{x}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ---------- Estudio previo ---------- */}
        <View break>
          <Ceja>ESTUDIO PREVIO</Ceja>
          <Titulo>Su consumo, medido antes de diseñar</Titulo>
          <Text style={s.parrafo}>
            Estas cifras provienen del diagnóstico realizado en su predio y registrado en el Formulario de Solicitud y Estudio Previo (Doc. 01). Son la base del dimensionamiento propuesto.
          </Text>
          <View style={s.tabla}>
            <View style={s.cabecera}>
              <Text style={[s.cabTexto, { width: '55%' }]}>Concepto</Text>
              <Text style={[s.cabTexto, { flex: 1 }]}>Resultado</Text>
            </View>
            {[
              ['Consumo diario diagnosticado', `${d.consumoDiaTexto} kWh por día`],
              ['Consumo mensual diagnosticado', `${d.consumoMesTexto} kWh por mes`],
              ['Generación mensual estimada del sistema', `${d.generacionTexto} kWh por mes`],
              ['Cobertura estimada del consumo', `${d.coberturaTexto} %`],
              ['Potencia instalada', `${d.kwpTexto} kWp`],
              ['Capacidad de almacenamiento', d.capacidadTexto],
              ['Área requerida para los paneles', `Aproximadamente ${d.areaTexto} metros cuadrados`]
            ].map(([k, v], i) => (
              <View key={k} style={[s.fila, i % 2 ? { backgroundColor: '#F6F9FC' } : {}]} wrap={false}>
                <Text style={[s.pad, { width: '55%' }]}>{k}</Text>
                <Text style={s.celda}>{v}</Text>
              </View>
            ))}
          </View>
          <Text style={s.nota}>
            La potencia instalada es la capacidad máxima de generación en condiciones ideales de radiación. La generación estimada se calcula con la radiación de referencia de Pitalito (Huila); la real depende de la radiación, la temperatura, la orientación, las sombras y los hábitos de consumo, por lo que no constituye garantía de producción.
          </Text>
          {d.notaGeneracion && <Text style={s.parrafo}>{d.notaGeneracion}</Text>}
          <View style={s.caja} wrap={false}>
            <Text style={s.cajaTitulo}>Este es un dimensionamiento inicial</Text>
            <Text style={[s.parrafo, { marginBottom: 4 }]}>
              El diseño se elaboró con la información de consumo y de equipos que usted nos suministró en el diagnóstico. Si actualmente usa, o tiene previsto conectar, otros equipos eléctricos (por ejemplo motores, bombas, aires acondicionados, electrodomésticos de alto consumo o cargadores de vehículos), el sistema puede requerir más paneles, más baterías o un inversor de mayor capacidad, y el precio cambiaría.
            </Text>
            <Text style={[s.parrafo, { marginBottom: 0 }]}>
              Por eso es muy importante que nos cuente con detalle <B>todos los equipos que usa hoy, cuántas horas al día los usa y los que proyecta adquirir</B>. El dimensionamiento se confirma en la visita técnica de verificación y queda definitivo en la Orden de Servicio.
            </Text>
          </View>
        </View>

        <View style={s.bloque}>
          <View wrap={false}>
            <Ceja>EQUIPOS Y GARANTÍAS</Ceja>
            <Titulo>Lo que se instala en su predio</Titulo>
          </View>
          <View style={s.tabla}>
            <View style={s.cabecera}>
              {[['Componente', '20%'], ['Marca y referencia', '27%'], ['Cant.', '8%'], ['Especificación', '24%'], ['Garantía', '21%']].map(([t, w]) => (
                <Text key={t} style={[s.cabTexto, { width: w }]}>{t}</Text>
              ))}
            </View>
            {d.equipos.map(e => (
              <View key={e.componente} style={s.fila} wrap={false}>
                <Text style={[s.pad, { width: '20%', fontWeight: 600, color: C.azul }]}>{e.componente}</Text>
                <Text style={[s.pad, { width: '27%' }]}>{e.ref}</Text>
                <Text style={[s.pad, { width: '8%', textAlign: 'center' }]}>{e.cant}</Text>
                <Text style={[s.pad, { width: '24%' }]}>{e.espec}</Text>
                <Text style={[s.pad, { width: '21%' }]}>{e.garantia}</Text>
              </View>
            ))}
          </View>
          <Text style={s.nota}>
            Las garantías de fabricante se rigen por los plazos y condiciones de cada fabricante y la garantía de instalación la otorga Sinergy. Todas se cuentan desde la firma del Acta de Entrega y Puesta en Funcionamiento (Doc. 06). El procedimiento para reclamarlas y lo que no cubren (uso indebido, sobrecargas por encima de la capacidad diseñada, intervención de terceros no autorizados, fenómenos naturales y falta de limpieza) se detalla en el Anexo de Garantías (Doc. 05), sin perjuicio de la garantía legal prevista en la Ley 1480 de 2011.
          </Text>
        </View>

        {/* ---------- Alcance ---------- */}
        <View style={s.bloque}>
          <View wrap={false}>
            <Imagen src={`${BASE}/propuesta/equipos.jpg`} alto={140} />
            <Ceja>ALCANCE</Ceja>
            <Titulo>Qué incluye y qué no incluye el precio</Titulo>
            <Text style={s.parrafo}>A continuación precisamos qué asume Sinergy y qué queda a cargo del cliente, para evitar sobrecostos inesperados y discusiones posteriores.</Text>
          </View>
          <View style={s.tabla} wrap={false}>
            <View style={s.cabecera}>
              <Text style={[s.cabTexto, { width: '50%' }]}>Incluido en el valor de la propuesta</Text>
              <Text style={[s.cabTexto, { width: '50%' }]}>A cargo del cliente, si se requiere</Text>
            </View>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ width: '50%', padding: 6, borderRightWidth: 0.6, borderRightColor: C.linea }}>
                {[
                  'Paneles solares, inversor y baterías descritos en esta propuesta.',
                  'Estructura de montaje en aluminio para la cubierta.',
                  'Cableado solar (DC) y de corriente alterna (AC) en las distancias definidas en el diseño.',
                  'Caja combinadora y protecciones eléctricas DC y AC.',
                  'Mano de obra de instalación, conexión al tablero del predio, puesta en marcha y pruebas.',
                  'Capacitación de uso y entrega del Acta de Entrega y Puesta en Funcionamiento.'
                ].map(t => <Item key={t} marca="check">{t}</Item>)}
              </View>
              <View style={{ width: '50%', padding: 6 }}>
                {[
                  'Refuerzos de techos o cubiertas que necesiten mayor capacidad de soporte.',
                  'Adecuaciones de la red eléctrica interna del predio.',
                  'Cableado adicional por distancias mayores a las del diseño, o soportes especiales.',
                  'Punto de internet para el monitoreo remoto del inversor, si lo desea.',
                  'Obra civil y permisos de propiedad horizontal o de terceros.',
                  'Limpieza periódica de los paneles y mantenimientos posteriores no cubiertos por garantía.'
                ].map(t => <Item key={t} marca="•">{t}</Item>)}
              </View>
            </View>
          </View>
          <Text style={[s.parrafo, { marginTop: 6 }]}>
            Si en la visita técnica se identifica alguna de las necesidades a cargo del cliente, Sinergy se la informará por escrito, con su costo, antes de ejecutarla. Ningún trabajo adicional se realiza ni se cobra sin su aprobación escrita.
          </Text>
        </View>

        <View style={s.bloque}>
          <Ceja>CONSIDERACIONES TÉCNICAS</Ceja>
          <Titulo>Lo que debe saber sobre el sistema</Titulo>
          {[
            ['Tipo de sistema.', ' Es un sistema aislado con almacenamiento: opera de forma independiente de la red eléctrica y no entrega excedentes a ella, por lo que no requiere trámite de conexión ante el operador de red. Si el predio cuenta con red, esta puede mantenerse como respaldo, según la configuración que quede definida en la Orden de Servicio.'],
            ['Capacidad diseñada.', ' El sistema atiende los consumos y equipos informados en el estudio previo. Conectar equipos no informados o aumentar el consumo puede agotar las baterías antes de lo previsto o superar la capacidad del inversor; cualquier equipo adicional o ampliación se evalúa técnicamente antes de conectarlo.'],
            ['Respaldo y días nublados.', ' La autonomía depende de la energía almacenada y del consumo en cada momento. Varios días seguidos de baja radiación reducen la energía disponible.'],
            ['Vida útil.', ' Los paneles tienen una vida útil de 25 años o más; al cumplirlos conservan alrededor del 80 % de su capacidad, según la garantía de rendimiento del fabricante.'],
            ['Mantenimiento.', ' La limpieza periódica de los paneles corresponde al cliente; en la capacitación le indicamos cómo y con qué frecuencia hacerla. El mantenimiento preventivo posterior a la entrega no está incluido en el precio y puede contratarse con Sinergy.']
          ].map(([t, x], i) => (
            <Item key={t} marca={`${i + 1}.`}><B>{t}</B>{x}</Item>
          ))}
        </View>

        {/* ---------- Propuesta económica ---------- */}
        <View style={s.bloque}>
          <View wrap={false}>
            <Imagen src={`${BASE}/propuesta/instalacion.jpg`} alto={140} />
            <Ceja>PROPUESTA ECONÓMICA</Ceja>
            <Titulo>Su inversión</Titulo>
          </View>
          <View style={s.tabla} wrap={false}>
            <View style={s.cabecera}>
              <Text style={[s.cabTexto, { width: '62%' }]}>Elementos del sistema</Text>
              <Text style={[s.cabTexto, { width: '13%', textAlign: 'center' }]}>Cantidad</Text>
              <Text style={[s.cabTexto, { width: '25%', textAlign: 'right' }]}>Valor (COP)</Text>
            </View>
            {d.inversion.map(e => (
              <View key={e.texto} style={s.fila}>
                <Text style={[s.pad, { width: '62%' }]}>{e.texto}</Text>
                <Text style={[s.pad, { width: '13%', textAlign: 'center' }]}>{e.cant}</Text>
                <Text style={[s.pad, { width: '25%', textAlign: 'right', color: C.gris }]}>Incluido</Text>
              </View>
            ))}
            <View style={[s.fila, { backgroundColor: C.azul, borderBottomWidth: 0 }]}>
              <Text style={[s.cabTexto, { width: '75%', fontSize: 9.5 }]}>VALOR TOTAL DEL SISTEMA, IVA INCLUIDO</Text>
              <Text style={[s.cabTexto, { width: '25%', textAlign: 'right', fontSize: 10.5 }]}>{d.valorTexto}</Text>
            </View>
          </View>
          <Text style={[s.parrafo, { marginTop: 5 }]}>
            <B>Son:</B> {d.valorLetras} M/CTE, IVA incluido.
          </Text>
          <View style={s.caja} wrap={false}>
            <Text style={s.cajaTitulo}>Vigencia de la propuesta</Text>
            <Text style={[s.parrafo, { marginBottom: 0 }]}>
              Esta propuesta es válida hasta el <B>{d.vigencia}</B>. Si la acepta dentro de ese plazo, el precio, los equipos y las formas de pago aquí descritos quedan reservados para usted. Vencido el plazo, Sinergy podrá actualizarlos según precios e inventario vigentes.
            </Text>
          </View>
        </View>

        <View style={s.bloque}>
          <Ceja>FORMAS DE PAGO</Ceja>
          <Titulo>Tres maneras de pagar</Titulo>
          <View wrap={false}>
            <Text style={s.opcion}><Text style={s.opcionNum}>OPCIÓN 1 </Text>Pago de contado</Text>
            <TablaOpcion filas={[
              ['Cómo funciona', 'Paga el 100 % del valor al firmar la Orden de Servicio.'],
              ['Cuándo se instala', 'Confirmado el pago, se programa la instalación según la sección siguiente.'],
              ['Ventaja', 'Es la opción más ágil y sin costo financiero.']
            ]} />
          </View>
          <View wrap={false}>
            <Text style={s.opcion}><Text style={s.opcionNum}>OPCIÓN 2 </Text>Abono inicial y cuotas antes de la instalación</Text>
            <TablaOpcion filas={[
              ['Cómo funciona', 'Paga un abono inicial al firmar la Orden de Servicio y el saldo en cuotas fijas, sin intereses, en el número y las fechas que se acuerden en la Orden de Servicio.'],
              ['Precio', 'El mismo. No hay intereses porque el sistema se paga antes de instalarse.'],
              ['Cuándo se instala', 'Cuando se haya pagado el 100 % del valor.']
            ]} />
          </View>
          <View wrap={false}>
            <Text style={s.opcion}><Text style={s.opcionNum}>OPCIÓN 3 </Text>Financiación directa Sinergy</Text>
            <TablaOpcion filas={[
              ['Cómo funciona', 'Paga como mínimo el 50 % del valor al firmar la Orden de Servicio y Sinergy le financia el saldo, hasta el 50 %, sin intermediación de entidades financieras y previo estudio y aprobación de crédito.'],
              ['Tasa de interés', 'La vigente al momento del estudio de crédito, que le será informada previamente, sin superar en ningún caso la tasa máxima legal vigente.'],
              ['Plazo y cuotas', 'Según la aprobación del crédito. El valor de cada cuota, su fecha y la tabla de amortización se entregan en el Anexo de Financiación (Doc. 07) antes de firmar.'],
              ['Respaldo del crédito', 'Pagaré con carta de instrucciones (Doc. 08) y reserva de dominio: el sistema sigue siendo propiedad de Sinergy hasta el pago total del crédito. Según el estudio, puede requerirse codeudor.'],
              ['Cuándo se instala', 'Una vez pagado el anticipo, aprobado el crédito y firmados el Anexo de Financiación y el Pagaré.']
            ]} />
          </View>
        </View>

        <View style={s.bloque}>
          <Ceja>EN CASO DE ACEPTACIÓN</Ceja>
          <Titulo>Programación de la instalación según sus pagos</Titulo>
          <Text style={s.parrafo}>
            Si decide aceptar esta propuesta, el asesor comercial confirma la disponibilidad de los equipos en inventario y agenda la visita técnica de verificación. La fecha de instalación se fija en la Orden de Servicio y depende de la forma de pago elegida:
          </Text>
          <View style={s.lista}>
            <Item marca="•"><B>Opción 1:</B> desde la confirmación del pago total.</Item>
            <Item marca="•"><B>Opción 2:</B> desde la confirmación del pago de la última cuota.</Item>
            <Item marca="•"><B>Opción 3:</B> desde que se cumplan el pago del anticipo, la aprobación del crédito y la firma del Anexo de Financiación y del Pagaré y, cuando aplique, vencido el término de retracto.</Item>
          </View>
          <Text style={s.parrafo}>
            La instalación se programa con usted dentro de los <B>treinta (30) días calendario</B> siguientes a la fecha en que se cumplan las condiciones de pago. Si se requieren obras o adecuaciones a cargo del cliente, el plazo corre desde que el cliente las entregue terminadas. Las fechas se acuerdan con usted y se consignan en la Orden de Servicio.
          </Text>
        </View>

        <View style={s.bloque}>
          <Ceja>CONDICIONES DE LA PROPUESTA</Ceja>
          <Titulo>Lo que rige su negocio</Titulo>
          {condiciones.map((c, i) => (
            <Item key={i} marca={`${i + 1}.`}>{c}</Item>
          ))}
        </View>

        {/* ---------- Documentos ---------- */}
        <View break>
          <Titulo>Documentos que formalizan el negocio</Titulo>
          <Text style={s.parrafo}>
            Todos hacen parte de un mismo sistema contractual y se interpretan en conjunto. La instalación inicia una vez se realice el pago pactado y se cumplan las condiciones previas señaladas en la Orden de Servicio.
          </Text>
          <View style={s.tabla}>
            <View style={s.cabecera}>
              <Text style={[s.cabTexto, { width: '52%' }]}>Documento y qué regula</Text>
              <Text style={[s.cabTexto, { width: '22%' }]}>Cuándo se firma</Text>
              <Text style={[s.cabTexto, { width: '26%' }]}>Quién firma</Text>
            </View>
            {[
              ['Doc. 01 · Formulario de Solicitud y Estudio Previo.', ' Datos del cliente y del predio, consumo de energía base del diseño y autorización de tratamiento de datos personales.', 'Antes de la propuesta', 'Cliente y asesor de Sinergy'],
              ['Doc. 02 · Propuesta Comercial.', ' Este documento: equipos, alcance, precio, vigencia y formas de pago.', 'No se firma; se acepta con la Orden de Servicio', 'La proyecta y presenta el asesor de Sinergy'],
              ['Contrato Marco.', ' Reglas generales de la relación: obligaciones de las partes, precio y pagos, garantías, mora, terminación, protección de datos y, cuando se pacten, pólizas.', 'Al formalizar el negocio', 'Cliente y representante legal de Sinergy'],
              ['Doc. 03 · Orden de Servicio.', ' Formaliza la aceptación: equipos y marcas definitivos, valor final, forma de pago elegida, fechas de instalación y condiciones particulares.', 'Al formalizar el negocio', 'Cliente y Sinergy'],
              ['Doc. 04 · Anexo Técnico y ANS.', ' Alcance de la instalación, condiciones del sitio, pruebas, entregables, uso adecuado, mantenimiento y visitas técnicas.', 'Con la Orden de Servicio', 'Cliente y Sinergy'],
              ['Doc. 05 · Anexo de Garantías.', ' Garantía legal, de fabricante y de instalación, cómo reclamarlas y qué no cubren.', 'Se acepta con la Orden de Servicio', 'No requiere firma propia; el formato de reclamación lo firma el cliente solo si la reclama'],
              ['Doc. 06 · Acta de Entrega y Puesta en Funcionamiento.', ' Constancia de la instalación, las pruebas y la capacitación. Desde su firma corren las garantías.', 'Al terminar la instalación', 'Cliente y Sinergy'],
              ['Doc. 07 y Doc. 08 · Anexo de Financiación, Pagaré y Carta de Instrucciones.', ' Solo con financiación directa: valor financiado, cuotas, tasa y respaldo del crédito.', 'Solo con financiación', 'Cliente y, si se exige, codeudor']
            ].map(([t, x, cuando, quien], i) => (
              <View key={t} style={[s.fila, i % 2 ? { backgroundColor: '#F6F9FC' } : {}]} wrap={false}>
                <Text style={[s.pad, { width: '52%', fontSize: 8 }]}><Text style={{ fontWeight: 700, color: C.azul }}>{t}</Text>{x}</Text>
                <Text style={[s.pad, { width: '22%', fontSize: 8 }]}>{cuando}</Text>
                <Text style={[s.pad, { width: '26%', fontSize: 8 }]}>{quien}</Text>
              </View>
            ))}
          </View>

          <View wrap={false} style={{ marginTop: 14 }}>
            <Text style={s.parrafo}>
              Quedamos súper atentos a sus comentarios, preguntas o ajustes que quiera hacer a esta propuesta. Será un gusto acompañarle en este paso hacia una energía más autónoma, limpia y confiable.
            </Text>
            <Text style={{ marginBottom: 26 }}>Cordialmente,</Text>
            <Text style={s.negrita}>{d.asesor}</Text>
            <Text>Asesor comercial</Text>
            <Text>Sinergy Soluciones Integrales S.A.S.</Text>
            <Text>Celular y WhatsApp: {d.celular}</Text>
            {d.correo ? <Text>Correo electrónico: {d.correo}</Text> : null}
          </View>
        </View>
      </Page>
    </Document>
  );
}
