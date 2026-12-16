// =========================================================================
// MOTOR DE DIMENSIONAMIENTO v5 — Portafolio 2027
// Réplica de "Calculadora_Fotovoltaica_Sinergy_2027_v5" (hojas Dimensionamiento,
// Equipos y Admin). Cada cálculo indica la celda del Excel de la que sale.
//
// Correcciones frente al Excel (activas por defecto; se pueden apagar para
// comparar contra el Excel original con { correcciones: false }):
//   C1. Inversor: la carga continua suma los equipos simultáneos MÁS el equipo
//       no simultáneo de mayor potencia (en el Excel los equipos marcados "No"
//       no entraban en la verificación continua).
//   C2. Nota cuando la factura y el listado de equipos difieren más de 30 %.
//   C3. En aislado sin red no se pide "confirmar con la factura" (no existe):
//       se pide confirmar el listado y el consumo de la planta eléctrica.
//   C4. Aviso cuando el kit recomendado genera más de 3 veces lo que el cliente
//       necesita (pasa con clientes pequeños si los kits menores no están disponibles).
//   C5. Servicio trifásico: no se recomienda kit ni precio (los kits son
//       120/240 V); el Excel lo advertía pero igual mostraba un kit con precio.
//   C6. Meses de factura de 10.000 kWh o más: casi siempre es el valor en pesos.
//   C7. Aviso con los equipos que conservan el consumo típico (promedio) de la
//       lista de referencia, para confirmarlos con la placa en la visita.
//
// Cada nota trae un nivel para ordenarla en pantalla: 'corregir' (no se puede
// cotizar así), 'confirmar' (revisar con el cliente) e 'info'.
// =========================================================================

export const TIPO_AISLADO = 'Aislado (sin red)';
export const TIPO_HIBRIDO = 'Híbrido (con red)';
export const SERVICIOS = ['Sin red', 'Monofásico 120 V', 'Bifásico 120/240 V', 'Trifásico'];

// Valores de Admin!B20:B32 del Excel v5. La app los lee de Supabase
// (tabla parametros_motor); estos son solo el respaldo y la referencia.
export const PARAMETROS_V5 = {
  generacion_kwp_mes: 105.6, // B20
  area_panel_m2: 3, // B21
  dod: 0.9, // B22
  eficiencia: 0.92, // B23
  margen_aislado: 0.2, // B24
  carga_continua: 0.8, // B25
  capacidad_arranque: 2, // B26
  arranque_motores: 3, // B27
  fraccion_nocturna: 0.5, // B31
  distancia_max_m: 25 // B32
};

const n = v => {
  if (v === '' || v === null || v === undefined) return null;
  const x = Number(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
};
const n0 = v => n(v) ?? 0;
const esSi = v => v === true || v === 'Sí' || v === 'Si' || v === 'si' || v === 'sí';

// Kit con sus valores derivados (Admin!M:S)
export function derivarKit(k, p = PARAMETROS_V5) {
  const kwp = (n0(k.paneles) * n0(k.panel_w)) / 1000; // M
  const bateriaTotal = n0(k.baterias) * n0(k.kwh_bateria); // O
  return {
    ...k,
    kwp,
    generacion_mes: kwp * p.generacion_kwp_mes, // N
    bateria_total_kwh: bateriaTotal,
    area_m2: n0(k.paneles) * p.area_panel_m2, // P
    bateria_util_kwh: bateriaTotal * p.dod * p.eficiencia, // Q
    nombre_completo: `Kit ${k.codigo} · ${k.nombre}`, // R
    disponible: n(k.precio_contado) !== null // S (precio vacío = no disponible)
  };
}

// Hoja Equipos: I40..I44 (más la corrección C1)
export function resumenEquipos(equipos = []) {
  let consumoMes = 0;
  let nocturnoDia = 0;
  let simultanea = 0;
  let mayorMotor = 0;
  let hayMotor = false;
  let mayorNoSimultaneo = 0;
  for (const e of equipos) {
    const w = n0(e.power);
    const c = n0(e.qty);
    const h = n0(e.hours);
    const noche = n0(e.nightHours);
    const dias = n(e.days) ?? 30;
    consumoMes += (w * c * h * dias) / 1000; // I9:I38
    nocturnoDia += (w * c * noche) / 1000; // I41
    if (esSi(e.simultaneous ?? 'Sí')) simultanea += w * c; // I42
    else mayorNoSimultaneo = Math.max(mayorNoSimultaneo, w * c); // C1
    if (esSi(e.motor) && c > 0) {
      hayMotor = true; // I44
      mayorMotor = Math.max(mayorMotor, w); // I43
    }
  }
  return { consumoMes, nocturnoDia, simultanea, mayorMotor, hayMotor, mayorNoSimultaneo };
}

// Índice (desde 1) del primer kit cuyo valor alcanza el requerido; kits+1 si
// ninguno. Con kits ordenados de menor a mayor es lo mismo que el Excel
// (SUMPRODUCT(--(rango<requerido))+1), pero no se equivoca si un kit editado
// en Administración rompe ese orden.
function indicePorRequerido(valores, requerido) {
  const i = valores.findIndex(v => v >= requerido);
  return i === -1 ? valores.length + 1 : i + 1;
}

export function dimensionarV5(entrada, kitsBase, parametros = PARAMETROS_V5, { correcciones = true } = {}) {
  const p = { ...PARAMETROS_V5, ...(parametros || {}) };
  // Kits de menor a mayor potencia instalada (en el Excel ya vienen así). Si
  // Administración agrega o cambia un kit, el orden se mantiene por tamaño.
  const kits = [...kitsBase]
    .map(k => derivarKit(k, p))
    .sort((a, b) => a.kwp - b.kwp || String(a.codigo).localeCompare(String(b.codigo)));
  const tipo = entrada.tipoSistema || TIPO_AISLADO;
  const aislado = tipo === TIPO_AISLADO;

  // 3. Factura (B16:B30)
  const meses = (entrada.meses || []).map(n).filter(v => v !== null);
  const mesesIngresados = meses.length; // B28
  const promedio = mesesIngresados ? meses.reduce((a, b) => a + b, 0) / mesesIngresados : 0; // B29
  const mesMayor = mesesIngresados ? Math.max(...meses) : 0; // B30

  const eq = resumenEquipos(entrada.equipos);
  const consumoListado = eq.consumoMes; // B31

  // 5. Resultado técnico
  const consumoBase = mesesIngresados > 0 ? (aislado ? mesMayor : promedio) : consumoListado; // B41
  const consumoDisenoMes = consumoBase + n0(entrada.consumoFuturo); // B42
  const consumoDisenoDia = consumoDisenoMes / 30; // B43
  const generacionRequerida = consumoDisenoMes * (1 + (aislado ? p.margen_aislado : 0)); // B44

  const noches = Math.max(1, n0(entrada.noches) || 1);
  let energiaBateria; // B45
  if (aislado) {
    const nocturna =
      eq.nocturnoDia > 0
        ? (eq.nocturnoDia * consumoDisenoDia) / Math.max(0.001, eq.consumoMes / 30)
        : consumoDisenoDia * p.fraccion_nocturna;
    energiaBateria = nocturna * noches;
  } else {
    const w = n(entrada.respaldoW);
    const h = n(entrada.respaldoHoras);
    energiaBateria = w !== null && h !== null ? (w * h) / 1000 : 0;
  }

  const potenciaSimultanea = eq.simultanea; // B46
  const cargaContinua = correcciones ? eq.simultanea + eq.mayorNoSimultaneo : eq.simultanea; // C1
  const inversorMinKw =
    Math.max(cargaContinua / p.carga_continua, (eq.simultanea + eq.mayorMotor * p.arranque_motores) / p.capacidad_arranque) / 1000; // B47

  const kwpNecesario = generacionRequerida > 0 ? generacionRequerida / p.generacion_kwp_mes : 0; // B49
  const panelesNecesarios = kwpNecesario > 0 ? Math.ceil(kwpNecesario / 0.625 - 1e-9) : 0; // B50
  const areaNecesaria = panelesNecesarios * p.area_panel_m2; // B51
  const bateriaNominal = energiaBateria > 0 ? energiaBateria / (p.dod * p.eficiencia) : 0; // B52

  // 6. Selección de kit (J1..J6)
  const conConsumo = generacionRequerida > 0;
  const iGen = conConsumo ? indicePorRequerido(kits.map(k => k.generacion_mes), generacionRequerida) : 0; // J2
  const iInv = conConsumo ? indicePorRequerido(kits.map(k => n0(k.inversor_kw)), inversorMinKw) : 0; // J3
  const iBat = conConsumo ? indicePorRequerido(kits.map(k => k.bateria_util_kwh), energiaBateria) : 0; // J4
  // J6: primer kit que cumple los tres criterios a la vez (con kits ordenados
  // es el mayor de los tres mínimos, como en el Excel)
  const iMaxCriterio = Math.max(iGen, iInv, iBat);
  let iTecnico = 0;
  if (conConsumo) {
    const j = kits.findIndex(k => k.generacion_mes >= generacionRequerida && n0(k.inversor_kw) >= inversorMinKw && k.bateria_util_kwh >= energiaBateria);
    iTecnico = j === -1 ? kits.length + 1 : Math.max(j + 1, iMaxCriterio);
  }
  // J1: el primer kit disponible desde el mínimo técnico (columna T)
  let iRecomendado = 0;
  if (iTecnico > 0) {
    if (iTecnico > kits.length) iRecomendado = kits.length + 1;
    else {
      const j = kits.findIndex((k, idx) => idx >= iTecnico - 1 && k.disponible);
      iRecomendado = j === -1 ? kits.length + 1 : j + 1;
    }
  }
  const kitDe = i => (i >= 1 && i <= kits.length ? kits[i - 1] : null);
  const trifasico = correcciones && entrada.servicio === 'Trifásico' && iTecnico > 0; // C5
  const kit = trifasico ? null : kitDe(iRecomendado);
  const aLaMedida = trifasico || iRecomendado > kits.length;
  const defineTamano = // B58
    iTecnico === 0
      ? null
      : trifasico
        ? 'El servicio trifásico: los kits son 120/240 V'
      : (iMaxCriterio === iGen ? 'La generación de energía' : iMaxCriterio === iInv ? 'La potencia del inversor' : 'Las baterías') +
        (iTecnico > kits.length
          ? ': supera el kit más grande. Abajo, el kit más grande como referencia técnica'
          : iRecomendado > iTecnico
            ? '. El kit mínimo no está disponible: se recomienda el siguiente disponible'
            : '');

  // Notas para el asesor (A70:A85, mismo texto y orden que el Excel)
  const notas = [];
  const agregar = (cond, texto, nivel = 'confirmar') => cond && notas.push({ nivel, texto });
  const sinRedSoloListado = correcciones && aislado && entrada.servicio === 'Sin red';
  agregar(mesesIngresados > 0 && mesesIngresados < 6, 'Faltan meses de factura: con menos de 6 el diseño no es confiable. Pida el historial de la factura.'); // A70
  agregar(mesesIngresados === 0 && consumoListado > 0, sinRedSoloListado // A71 (C3)
    ? 'Diseño con el listado de equipos (predio sin red, no hay factura): confirme cantidades y horas de uso con el cliente y, si tiene planta eléctrica, su consumo de combustible.'
    : 'Diseño solo con listado de equipos: confirme con la factura antes de cotizar.');
  agregar(potenciaSimultanea === 0 && generacionRequerida > 0, 'Diligencie el listado de equipos: sin él no se puede verificar el inversor.'); // A72
  agregar(eq.hayMotor, 'Hay motores o compresores: el experto técnico valida el arranque con la ficha del inversor.', 'info'); // A73
  agregar(entrada.servicio === 'Trifásico', 'Servicio trifásico: los kits son 120/240 V. Proyecto a la medida con Ingeniería.', 'corregir'); // A74
  agregar(tipo === TIPO_HIBRIDO && entrada.servicio === 'Sin red', 'Indicó híbrido pero el predio no tiene red: revise el tipo de sistema.'); // A75
  agregar(tipo === TIPO_AISLADO && entrada.servicio !== 'Sin red', 'El predio tiene red: si el sistema queda conectado es híbrido y requiere trámite ante el Operador de Red.'); // A76
  // C6: los Sosen solo trabajan con la red si les llega 220 V (bifásico 120/240 V); los FOC Energy sí trabajan con 120 V
  agregar(correcciones && sosenSin220(kit, entrada), avisoSosen220(kit), 'corregir');
  const areaLibre = n(entrada.areaLibre);
  const kitReferencia = kitDe(Math.min(iRecomendado, kits.length)); // J5
  const areaReq = iRecomendado > kits.length ? areaNecesaria : kitReferencia?.area_m2;
  agregar(areaLibre !== null && kitReferencia && areaLibre < areaReq, // A77
    `El área libre no alcanza: se necesitan cerca de ${Math.round(areaReq).toLocaleString('es-CO')} m². Revisar en la visita.`);
  agregar(entrada.sombras === 'Sí', 'Hay sombras en horas de sol: la generación real será menor. El experto las evalúa en la visita.'); // A78
  const distancia = n(entrada.distancia);
  agregar(distancia !== null && distancia > p.distancia_max_m, `Distancia mayor a ${p.distancia_max_m} m: Ingeniería calcula el calibre por caída de tensión.`); // A79
  agregar(tipo === TIPO_HIBRIDO && (n(entrada.respaldoW) === null || n(entrada.respaldoHoras) === null), 'Híbrido: indique equipos y horas de respaldo para verificar las baterías.'); // A80
  agregar(iTecnico >= 1 && iTecnico <= kits.length && iRecomendado > iTecnico, // A81
    `El kit técnico mínimo (${kitDe(iTecnico)?.nombre_completo}) no está disponible: se recomienda el siguiente kit disponible.`, 'info');
  agregar(aLaMedida && !trifasico, // A82
    `Proyecto a la medida: el cliente necesita cerca de ${kwpNecesario.toFixed(1)} kWp (${panelesNecesarios} paneles) y el kit más grande tiene ${kits[kits.length - 1].kwp.toFixed(1)} kWp. Envíe el caso a Ingeniería con este requerimiento.`, 'corregir');
  agregar(mesesIngresados > 0 && promedio > 2000, 'Consumo superior a 2.000 kWh al mes: es un cliente comercial o productivo. Verifique que los datos de la factura estén en kWh y no en pesos.'); // A83
  agregar(kit && kit.estado !== 'Aprobado', 'El precio de este kit no está aprobado: no lo dé en firme hasta que la Dirección lo publique.'); // A84
  agregar(tipo === TIPO_HIBRIDO, 'Híbrido: no prometa fecha de conexión, aprobación del Operador de Red, excedentes ni ahorro.', 'info'); // A85
  if (correcciones && mesesIngresados > 0 && consumoListado > 0) { // C2
    const base = aislado ? mesMayor : promedio;
    const dif = consumoListado / base - 1;
    agregar(Math.abs(dif) > 0.3,
      `La factura (${Math.round(base)} kWh/mes) y el listado de equipos (${Math.round(consumoListado)} kWh/mes) difieren ${Math.round(Math.abs(dif) * 100)} %: probablemente faltan o sobran equipos en el listado, y el listado define el inversor.`);
  }
  if (correcciones) {
    // C6: valor en pesos
    agregar(meses.some(m => m >= 10000),
      'Uno o más meses de factura superan 10.000 kWh: casi siempre es el valor en pesos. Escriba los kWh que aparecen en la factura.', 'corregir');
    // C4: kit muy sobrado
    const veces = kit ? r_cobertura(kit, consumoDisenoMes) : 0;
    agregar(veces > 3,
      `El kit recomendado genera ${Math.round(veces)} veces lo que el cliente necesita: es el más pequeño disponible. Antes de ofrecerlo, consulte con Dirección si hay una opción menor.`);
    // C7: equipos con consumo típico sin confirmar
    const tipicos = (entrada.equipos || []).filter(e => e.tipicoW != null && n(e.power) === n(e.tipicoW) && n0(e.qty) > 0);
    agregar(tipicos.length > 0,
      `${tipicos.length} equipo(s) con consumo típico (promedio de referencia): ${tipicos.slice(0, 4).map(e => e.name).join(', ')}${tipicos.length > 4 ? '…' : ''}. Confirme la potencia con la placa en la visita.`);
  }

  return {
    tipo,
    aislado,
    margenAislado: p.margen_aislado,
    factura: { mesesIngresados, promedio, mesMayor },
    equipos: eq,
    consumoListado,
    consumoBase,
    consumoDisenoMes,
    consumoDisenoDia,
    generacionRequerida,
    energiaBateria,
    potenciaSimultanea,
    cargaContinua,
    inversorMinKw,
    kwpNecesario,
    panelesNecesarios,
    areaNecesaria,
    bateriaNominal,
    indices: { generacion: iGen, inversor: iInv, baterias: iBat, tecnico: iTecnico, recomendado: iRecomendado },
    kitPorGeneracion: kitDe(iGen),
    kitPorInversor: kitDe(iInv),
    kitPorBaterias: kitDe(iBat),
    kit,
    aLaMedida,
    defineTamano,
    cobertura: kit && consumoDisenoMes > 0 ? kit.generacion_mes / consumoDisenoMes : null,
    notas,
    kits
  };
}

function r_cobertura(kit, consumoMes) {
  return consumoMes > 0 ? kit.generacion_mes / consumoMes : 0;
}

// Hoja Descuentos: tabla en pasos de 0,5 % hasta el máximo autorizado del kit
export function precioOferta(kit, { formaPago = 'Contado', descuento = 0 } = {}) {
  if (!kit) return null;
  const contado = n(kit.precio_contado);
  const financiado = n(kit.precio_financiado);
  const max = n0(kit.descuento_max);
  if (formaPago === 'Financiado') {
    return { formaPago, lista: contado, financiado, descuentoAplicado: 0, precioVenta: financiado, valorDescuento: 0, max };
  }
  if (contado === null) return { formaPago, lista: null, financiado, descuentoAplicado: 0, precioVenta: null, valorDescuento: 0, max };
  const d = Math.min(Math.max(0, n0(descuento)), max); // B54
  const precioVenta = Math.round((contado * (1 - d)) / 1000) * 1000; // B55 (ROUND(...,-3))
  return {
    formaPago,
    lista: contado,
    financiado,
    descuentoPedido: n0(descuento),
    descuentoAplicado: d,
    precioVenta,
    valorDescuento: contado - precioVenta,
    precioMinimo: Math.round((contado * (1 - max)) / 1000) * 1000, // B14
    max
  };
}

export function pasosDescuento(max) {
  const pasos = [];
  for (let i = 0; i <= Math.round(n0(max) * 1000); i += 5) pasos.push(i / 1000);
  return pasos;
}

// ¿Un kit Sosen en un predio híbrido con servicio monofásico 120 V? (el Sosen necesita 220 V para usar la red)
export function sosenSin220(kit, entrada = {}) {
  return Boolean(kit && /sosen/i.test(String(kit.inversor || '')) && entrada.tipoSistema === TIPO_HIBRIDO && entrada.servicio === 'Monofásico 120 V');
}
export function avisoSosen220(kit) {
  return `${kit?.nombre_completo || 'El kit'} usa inversor Sosen, que necesita 220 V (bifásico 120/240 V) para trabajar con la red, y el predio es monofásico 120 V. Cotice un kit FOC Energy (trabaja con 120 V), pida al operador de red pasar el servicio a bifásico, o déjelo sin conexión a la red.`;
}

// Equipo nuevo con los campos del Excel v5 (compatibles con los guardados antes)
export function equipoV5(e = {}) {
  const hp = n0(e.hp);
  return {
    name: e.name || '',
    power: e.power ?? '',
    qty: e.qty ?? 1,
    hours: e.hours ?? '',
    nightHours: e.nightHours ?? 0,
    days: e.days ?? 30,
    simultaneous: e.simultaneous ?? 'Sí',
    motor: e.motor ?? (hp > 0 ? 'Sí' : 'No'),
    hp: e.hp ?? 0,
    ...(e.tipicoW != null ? { tipicoW: e.tipicoW } : {})
  };
}
