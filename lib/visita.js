// =========================================================================
// Visita técnica de campo: definición del checklist, cálculos de cargas y
// validaciones. Mismas reglas que el formato OP-FF-SF-002 v2.0 (Excel).
// =========================================================================

export const CHECKLIST = [
  {
    seccion: '1. Radiación solar y sombras',
    items: [
      ['1.1', 'La vivienda recibe luz solar directa sin obstrucción de edificios o construcciones cercanas.'],
      ['1.2', 'No hay árboles, antenas u otros elementos que den sombra sobre el área a instalar.'],
      ['1.3', 'Se revisaron sombras en distintas horas del día (mañana y tarde).'],
      ['1.4', 'La orientación e inclinación del techo permiten buena captación solar.']
    ]
  },
  {
    seccion: '2. Techo y estructura',
    estructural: true,
    items: [
      ['2.1', 'El techo está en buen estado y sin deterioro visible.'],
      ['2.2', 'El material del techo permite anclar estructuras de soporte.'],
      ['2.3', 'Las vigas de soporte son visibles o verificables y están en buen estado.'],
      ['2.4', 'No se identifican riesgos estructurales.']
    ]
  },
  {
    seccion: '3. Instalación eléctrica',
    items: [
      ['3.1', 'Existe caja de distribución principal bien ubicada y accesible.'],
      ['3.2', 'El cableado está en buen estado y con calibre adecuado.'],
      ['3.3', 'Existen breakers funcionales y separados por circuitos.'],
      ['3.4', 'Es posible conectar de forma segura el sistema solar a la instalación interna.'],
      ['3.5', 'Existe puesta a tierra o es viable construirla.'],
      ['3.6', 'La ruta de cableado paneles → inversor → tablero está definida.']
    ]
  },
  {
    seccion: '4. Espacio para equipos',
    items: [
      ['4.1', 'Hay espacio techado, ventilado y seguro para el inversor.'],
      ['4.2', 'Hay espacio suficiente y adecuado para las baterías.'],
      ['4.3', 'El lugar de equipos permite canalizar el cableado sin riesgos.'],
      ['4.4', 'La zona permite acceso fácil para mantenimiento.']
    ]
  }
];

export const CHECKLIST_CODIGOS = CHECKLIST.flatMap(s => s.items.map(([c]) => c));
const CODIGOS_ESTRUCTURA = CHECKLIST.filter(s => s.estructural).flatMap(s => s.items.map(([c]) => c));

export const OPCIONES = {
  voltaje: [110, 120, 220, 240],
  fases: ['Monofásico', 'Bifásico', 'Trifásico'],
  tipoCarga: ['Resistiva', 'Electrónica', 'Motor/Inductiva'],
  fuente: ['Placa del equipo', 'Medido en campo', 'Declarado por cliente'],
  techo: ['Teja de barro', 'Fibrocemento (Eternit)', 'Lámina metálica (zinc)', 'Termoacústica', 'Losa de concreto', 'Suelo / estructura en piso', 'Otro'],
  orientacion: ['Norte', 'Sur', 'Este', 'Oeste', 'Plano / horizontal'],
  acometida: ['Monofásica', 'Bifásica', 'Trifásica', 'Sin red'],
  tipoAdecuacion: ['Eléctrica', 'Estructural / techo', 'Civil / obra', 'Puesta a tierra', 'Otra'],
  responsable: ['Cliente', 'Sinergy'],
  concepto: [
    'Instalación 100% viable',
    'Viable con adecuaciones menores',
    'Viable con adecuaciones considerables',
    'No viable'
  ]
};

export const DATOS_SITIO = [
  { key: 'techo', label: 'Material del techo', tipo: 'select', opciones: OPCIONES.techo },
  { key: 'orientacion', label: 'Orientación de la caída del techo', tipo: 'select', opciones: OPCIONES.orientacion },
  { key: 'inclinacion', label: 'Inclinación aproximada (°)', tipo: 'number' },
  { key: 'area', label: 'Área útil para paneles (m²)', tipo: 'number', requerido: true },
  { key: 'altura', label: 'Altura del techo (m)', tipo: 'number' },
  { key: 'dist_paneles_inversor', label: 'Distancia paneles → inversor (m)', tipo: 'number', requerido: true },
  { key: 'dist_inversor_tablero', label: 'Distancia inversor → tablero (m)', tipo: 'number', requerido: true },
  { key: 'acometida', label: 'Tipo de acometida', tipo: 'select', opciones: OPCIONES.acometida },
  { key: 'tension_red', label: 'Tensión medida en red (V)', tipo: 'number' },
  { key: 'breaker_principal', label: 'Breaker principal (A)', tipo: 'number' },
  { key: 'calibre_acometida', label: 'Calibre de acometida (AWG)', tipo: 'text' },
  { key: 'puesta_tierra', label: '¿Existe puesta a tierra?', tipo: 'select', opciones: ['Si', 'No'] }
];

export const FOTOS = [
  { key: 'fachada', label: 'Fachada y acceso al predio' },
  { key: 'techo', label: 'Techo completo (vista general)' },
  { key: 'estructura', label: 'Estructura / vigas' },
  { key: 'sombra_manana', label: 'Sombras en la mañana', opcional: true },
  { key: 'sombra_tarde', label: 'Sombras en la tarde', opcional: true },
  { key: 'tablero', label: 'Tablero / caja de distribución' },
  { key: 'acometida', label: 'Acometida y contador (si hay red)', opcional: true },
  { key: 'espacio_equipos', label: 'Espacio para inversor y baterías' },
  { key: 'placas_motores', label: 'Placas de equipos con motor', opcional: true },
  { key: 'ruta_cableado', label: 'Ruta de cableado' }
];

// Parámetros de cálculo (mismos supuestos del Excel v2.0; se ajustan en la fase 3)
export const PARAM = {
  factorArranqueMotor: 3,
  fpPorTipo: { Resistiva: 1, Electrónica: 0.9, 'Motor/Inductiva': 0.8 }
};

const num = v => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// Carga nueva a partir de un equipo declarado por comercial en el Dimensionador
export function cargaDesdeEquipo(eq) {
  const hp = num(eq?.hp) || 0;
  // Cotizador 2027: el equipo dice si tiene motor ('Sí'/'No') en vez de HP
  const motor = eq?.motor === 'Sí' || eq?.motor === true || hp > 0;
  return {
    equipo: eq?.name || '',
    ubicacion: '',
    cantidad: num(eq?.qty) ?? 1,
    voltaje: hp >= 1 ? 220 : 120,
    fases: 'Monofásico',
    corriente_a: '',
    potencia_w: num(eq?.power) ?? '',
    fp: '',
    tipo_carga: motor ? 'Motor/Inductiva' : '',
    horas_dia: num(eq?.hours) ?? '',
    critica: false,
    fuente: 'Declarado por cliente',
    // Del cotizador 2027: potencia tomada de la lista de equipos típicos
    observacion: eq?.tipicoW != null && num(eq?.power) === num(eq?.tipicoW) ? 'Potencia típica de referencia: confirmar con la placa' : ''
  };
}

export function cargaVacia() {
  return cargaDesdeEquipo({ name: '', qty: 1, power: '', hours: '' });
}

// Cálculo por carga: si falta la potencia se calcula con V × A × FP (× √3 en trifásico),
// si falta la corriente se calcula con P ÷ (V × FP).
export function calcularCarga(c) {
  const V = num(c.voltaje);
  const A = num(c.corriente_a);
  const W = num(c.potencia_w);
  const qty = num(c.cantidad) ?? 0;
  const horas = num(c.horas_dia) ?? 0;
  const fp = num(c.fp) ?? PARAM.fpPorTipo[c.tipo_carga] ?? 1;
  const k = c.fases === 'Trifásico' ? Math.sqrt(3) : 1;

  const potenciaUnit = W ?? (V && A ? V * A * fp * k : 0);
  const corrienteUnit = A ?? (V && potenciaUnit ? potenciaUnit / (V * fp * k) : 0);
  const potenciaTotal = potenciaUnit * qty;
  const corrienteTotal = corrienteUnit * qty;
  const energiaDia = potenciaTotal * horas;
  const picoArranqueExtra = c.tipo_carga === 'Motor/Inductiva' ? potenciaUnit * (PARAM.factorArranqueMotor - 1) : 0;

  const faltantes = [];
  if (!String(c.equipo || '').trim()) faltantes.push('equipo');
  if (!qty) faltantes.push('cantidad');
  if (!V) faltantes.push('voltaje');
  if (A === null && W === null) faltantes.push('corriente o potencia');
  if (!c.tipo_carga) faltantes.push('tipo de carga');
  if (num(c.horas_dia) === null) faltantes.push('horas de uso');
  if (!c.fuente) faltantes.push('fuente del dato');

  return { fp, potenciaUnit, corrienteUnit, potenciaTotal, corrienteTotal, energiaDia, picoArranqueExtra, faltantes, completa: faltantes.length === 0 };
}

export function resumenCargas(cargas) {
  const r = {
    potencia_instalada_w: 0,
    energia_dia_kwh: 0,
    energia_mes_kwh: 0,
    corriente_120_a: 0,
    corriente_240_a: 0,
    mayor_pico_arranque_w: 0,
    potencia_critica_w: 0,
    energia_critica_kwh: 0,
    cargas_incompletas: 0
  };
  for (const c of cargas || []) {
    const x = calcularCarga(c);
    r.potencia_instalada_w += x.potenciaTotal;
    r.energia_dia_kwh += x.energiaDia / 1000;
    if ((num(c.voltaje) ?? 0) <= 120) r.corriente_120_a += x.corrienteTotal;
    else r.corriente_240_a += x.corrienteTotal;
    r.mayor_pico_arranque_w = Math.max(r.mayor_pico_arranque_w, x.picoArranqueExtra);
    if (c.critica) {
      r.potencia_critica_w += x.potenciaTotal;
      r.energia_critica_kwh += x.energiaDia / 1000;
    }
    if (!x.completa) r.cargas_incompletas += 1;
  }
  r.energia_mes_kwh = r.energia_dia_kwh * 30;
  for (const k of Object.keys(r)) r[k] = Math.round(r[k] * 100) / 100;
  return r;
}

// Regla del Excel: 0 "No" = viable; algún "No" en techo/estructura o 4+ "No" =
// adecuaciones considerables; el resto = adecuaciones menores.
export function resultadoSugerido(checklist) {
  const valores = CHECKLIST_CODIGOS.map(c => checklist?.[c]?.cumple);
  if (valores.some(v => !v)) return 'Checklist incompleto';
  const nos = CHECKLIST_CODIGOS.filter(c => checklist[c].cumple === 'No');
  if (nos.length === 0) return 'Instalación 100% viable';
  if (nos.some(c => CODIGOS_ESTRUCTURA.includes(c)) || nos.length >= 4) return 'Viable con adecuaciones considerables';
  return 'Viable con adecuaciones menores';
}

export function requiereFirma(v) {
  return (v.adecuaciones || []).some(a => String(a.descripcion || '').trim());
}

// Lista de lo que falta para poder enviar la visita a Preventa
export function pendientesParaEnviar(v) {
  const p = [];
  if (!v.fecha_visita) p.push('Fecha de la visita');

  const sinResponder = CHECKLIST_CODIGOS.filter(c => !v.checklist?.[c]?.cumple);
  if (sinResponder.length) p.push(`Checklist: ${sinResponder.length} ítem(s) sin responder`);
  const noSinObs = CHECKLIST_CODIGOS.filter(c => v.checklist?.[c]?.cumple === 'No' && !String(v.checklist[c].obs || '').trim());
  if (noSinObs.length) p.push(`Checklist: explica por qué no cumple ${noSinObs.join(', ')}`);

  if (!v.cargas?.length) p.push('Cargas: registra al menos un equipo');
  const incompletas = (v.cargas || []).filter(c => !calcularCarga(c).completa).length;
  if (incompletas) p.push(`Cargas: ${incompletas} equipo(s) con datos incompletos`);

  for (const d of DATOS_SITIO.filter(d => d.requerido)) {
    if (num(v.datos_sitio?.[d.key]) === null) p.push(`Sitio: ${d.label}`);
  }

  (v.adecuaciones || []).forEach((a, i) => {
    if (!String(a.descripcion || '').trim()) return;
    if (!a.ejecuta || !a.asume_costo) p.push(`Adecuación ${i + 1}: falta quién ejecuta o quién paga`);
    if (!a.aceptada_cliente) p.push(`Adecuación ${i + 1}: falta la aceptación del cliente`);
  });

  const faltanFotos = FOTOS.filter(f => !f.opcional && !(v.fotos || []).some(x => x.categoria === f.key));
  if (faltanFotos.length) p.push(`Fotos obligatorias: ${faltanFotos.map(f => f.label).join(', ')}`);

  // Si hay adecuaciones, el cliente firma en pantalla que las conoce y acepta
  if (requiereFirma(v)) {
    if (!String(v.firma?.nombre || '').trim()) p.push('Firma: nombre de quien firma');
    if (!(v.fotos || []).some(x => x.categoria === 'firma_cliente')) p.push('Firma del cliente en pantalla');
  }

  if (!v.concepto) p.push('Concepto de Infraestructura');
  return p;
}
