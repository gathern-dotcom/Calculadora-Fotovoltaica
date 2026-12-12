// =========================================================================
// Factura de energía leída por IA → datos revisados para el cotizador.
// Funciones puras (cliente y servidor). La IA solo propone: aquí se valida,
// se normaliza y se marcan las dudas para que el asesor confirme.
// =========================================================================

export const LIMITES_FACTURA = {
  kwhMax: 100000, // por encima no es un mes real de un cliente de kits
  kwhPesos: 10000, // ≥ esto casi siempre es el valor en pesos (igual que C6)
  diasMin: 27,
  diasMax: 33,
  tarifaMin: 200, // $/kWh: por fuera de este rango, confirmar
  tarifaMax: 2000,
  toleranciaValor: 0.15, // costo unitario × kWh vs valor del consumo
  diasBimestral: 45, // un periodo de 45 días o más es facturación cada dos meses
  mesesMax: 12
};

const SERVICIO_POR_CONEXION = {
  monofasico: 'Monofásico 120 V',
  bifasico: 'Bifásico 120/240 V',
  trifasico: 'Trifásico'
};

const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Convierte números como 1234, "1.234", "1.234,5", "$ 98.500", "352 kWh" → número
export function aNumero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d.,-]/g, '');
  if (!s || s === '-' ) return null;
  const tienePunto = s.includes('.');
  const tieneComa = s.includes(',');
  if (tienePunto && tieneComa) {
    // el separador que aparece de último es el decimal
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (tienePunto) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.234.567 = miles
  } else if (tieneComa) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const fechaISO = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null);

function diasEntre(desde, hasta) {
  if (!desde || !hasta) return null;
  const d = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
  return Number.isFinite(d) && d > 0 && d < 100 ? Math.round(d) : null;
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const mesIndice = p => {
  const m = String(p || '').match(/^(\d{4})-(\d{2})/);
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null;
};

// Historial con meses separados de a dos (OCT, AGO, JUN…) = facturación bimestral
function historialBimestral(historico) {
  const idx = historico.map(h => mesIndice(h?.periodo)).filter(v => v !== null);
  if (idx.length < 3) return false;
  const pasos = idx.slice(1).map((v, i) => Math.abs(idx[i] - v));
  return pasos.filter(d => d === 2).length >= Math.ceil(pasos.length * 0.6);
}

function etiquetaPeriodo(p) {
  const s = String(p || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${MESES_CORTOS[Number(m[2]) - 1]} ${m[1]}`;
  return s.slice(0, 20);
}

/**
 * Normaliza la respuesta de la IA.
 * @param {object} raw  JSON devuelto por /api/analizar-factura (campo "factura")
 * @returns {{ esFactura, operador, cuenta, estrato, clase, zona, conexion, servicioSugerido,
 *   periodo:{desde,hasta}, dias, consumoLeido, consumoAjustado, meses:[{etiqueta,kwh,fuente,dudoso}],
 *   tarifa, valorConsumo, valorTotal, calidad, avisos:[{nivel,campo,texto}] }}
 */
export function normalizarFactura(raw) {
  const L = LIMITES_FACTURA;
  const r = raw && typeof raw === 'object' ? raw : {};
  const avisos = [];
  const agregar = (nivel, campo, texto) => avisos.push({ nivel, campo, texto });
  const dudosos = new Set((Array.isArray(r.lectura_dudosa) ? r.lectura_dudosa : []).map(sinTildes));
  const esDudoso = campo => dudosos.has(sinTildes(campo));

  const esFactura = r.es_factura_energia !== false;
  if (!esFactura) {
    agregar('corregir', 'general', 'La imagen no parece una factura de energía. Tome la foto de la factura del operador de red.');
  }

  const calidad = ['buena', 'regular', 'mala'].includes(sinTildes(r.calidad_imagen)) ? sinTildes(r.calidad_imagen) : 'regular';
  if (calidad === 'mala') agregar('confirmar', 'general', 'La foto se ve borrosa o incompleta: compare cada valor con la factura o tome otra foto con buena luz.');

  // --- Periodo, días facturados y periodicidad
  const desde = fechaISO(r.periodo_desde);
  const hasta = fechaISO(r.periodo_hasta);
  let dias = aNumero(r.dias_facturados);
  if (!(dias > 0 && dias < 100)) dias = diasEntre(desde, hasta);
  const historicoRaw = Array.isArray(r.historico) ? r.historico : [];
  const bimestral = sinTildes(r.periodicidad) === 'bimestral' || (dias !== null && dias >= L.diasBimestral) || historialBimestral(historicoRaw);
  const divisor = bimestral ? 2 : 1;
  const mesFactura = /^\d{4}-\d{2}$/.test(String(r.periodo_mes || '').trim()) ? String(r.periodo_mes).trim() : hasta ? hasta.slice(0, 7) : null;
  const redondear = v => Math.round(v * 10) / 10;

  // --- Consumo del periodo
  const valorTotal = aNumero(r.valor_total);
  let consumoLeido = aNumero(r.consumo_kwh);
  if (consumoLeido !== null && (consumoLeido <= 0 || consumoLeido > L.kwhMax)) consumoLeido = null;

  let consumoAjustado = consumoLeido;
  const pareceP = v => v !== null && (v >= L.kwhPesos || (valorTotal && v === valorTotal));
  if (consumoLeido === null) {
    agregar('corregir', 'consumo_kwh', 'No se pudo leer el consumo en kWh del mes. Escríbalo a mano.');
  } else if (pareceP(consumoLeido)) {
    agregar('corregir', 'consumo_kwh', `El consumo leído (${consumoLeido.toLocaleString('es-CO')}) parece el valor en pesos, no los kWh. Corríjalo.`);
  } else if (bimestral) {
    consumoAjustado = redondear(consumoLeido / 2);
  } else if (dias && (dias < L.diasMin || dias > L.diasMax)) {
    consumoAjustado = Math.round((consumoLeido * 30) / dias);
    agregar('info', 'dias_facturados', `La factura cubre ${dias} días: el mes actual se ajustó a 30 días (${consumoLeido.toLocaleString('es-CO')} → ${consumoAjustado.toLocaleString('es-CO')} kWh).`);
  }
  if (consumoLeido !== null && esDudoso('consumo_kwh')) agregar('confirmar', 'consumo_kwh', 'Confirme el consumo del mes: la IA no lo leyó con claridad.');

  // --- Histórico (sin repetir el periodo actual)
  const historico = [];
  const ceros = [];
  for (const h of historicoRaw) {
    const kwh = aNumero(h?.kwh);
    if (kwh === null) continue;
    const etiqueta = etiquetaPeriodo(h?.periodo);
    if (kwh === 0) { ceros.push(etiqueta || 'un mes'); continue; }
    if (kwh < 0 || kwh > L.kwhMax) continue;
    historico.push({ etiqueta, kwh: pareceP(kwh) ? kwh : redondear(kwh / divisor), leido: kwh, periodo: h?.periodo, fuente: 'historico', dudoso: esDudoso('historico') || pareceP(kwh) });
  }
  // la IA a veces repite el periodo actual como primer valor del historial
  const etiquetaActual = mesFactura ? etiquetaPeriodo(mesFactura) : '';
  if (historico.length && consumoLeido !== null && historico[0].leido === consumoLeido) {
    const i0 = mesIndice(historico[0].periodo);
    const iA = mesIndice(mesFactura);
    if (i0 === null || iA === null || Math.abs(i0 - iA) <= 1) historico.shift();
  }
  historico.forEach(h => { delete h.leido; delete h.periodo; });

  const meses = [];
  if (consumoAjustado !== null) {
    meses.push({ etiqueta: etiquetaActual || 'Mes de la factura', kwh: consumoAjustado, fuente: 'actual', dudoso: esDudoso('consumo_kwh') || pareceP(consumoLeido) });
  }
  if (bimestral) {
    agregar('info', 'periodicidad', `Factura bimestral (cada dos meses): cada valor se dividió entre 2 para tener el consumo mensual${consumoLeido !== null && !pareceP(consumoLeido) ? ` (${consumoLeido.toLocaleString('es-CO')} kWh → ${consumoAjustado.toLocaleString('es-CO')} kWh/mes)` : ''}. Ojo: el mes más alto real puede ser algo mayor que el promedio de su bimestre.`);
  }
  meses.push(...historico);
  meses.splice(L.mesesMax);

  if (ceros.length) agregar('info', 'historico', `${ceros.length === 1 ? 'Un mes' : `${ceros.length} meses`} del historial en 0 kWh (${ceros.join(', ')}): no se usaron porque bajan el promedio. Si el predio estuvo desocupado, está bien así.`);
  if (historico.some(h => pareceP(h.kwh))) agregar('corregir', 'historico', 'Algún mes del historial supera 10.000: probablemente es un valor en pesos. Corríjalo.');
  if (esDudoso('historico') && historico.length) agregar('confirmar', 'historico', 'Las barras del historial no se leyeron con claridad: compárelas con la gráfica de la factura.');
  if (meses.length > 0 && meses.length < 6) {
    agregar('info', 'historico', `Se leyeron ${meses.length} mes(es). Si la factura trae más historial, revíselo; si no, pida otra factura anterior.`);
  }

  // --- Tarifa y valores
  // costo unitario (CU) = precio del kWh antes de subsidio o contribución
  const positivo = v => { const n = aNumero(v); return n !== null && n > 0 ? n : null; };
  const costoUnitario = positivo(r.costo_unitario) ?? positivo(r.tarifa_kwh);
  const valorConsumo = positivo(r.valor_consumo); // energía del periodo antes de subsidio/contribución
  const subsidio = Math.abs(aNumero(r.subsidio) || 0);
  const contribucion = Math.abs(aNumero(r.contribucion) || 0);
  const consumoValido = consumoLeido !== null && !pareceP(consumoLeido);
  // tarifa efectiva = lo que el cliente paga de verdad por kWh (con subsidio o contribución)
  let tarifa = null;
  if (valorConsumo && consumoValido) tarifa = (valorConsumo - subsidio + contribucion) / consumoLeido;
  else if (costoUnitario) tarifa = costoUnitario;
  if (tarifa !== null && tarifa <= 0) tarifa = null;

  if (costoUnitario && valorConsumo && consumoValido) {
    const esperado = costoUnitario * consumoLeido;
    if (Math.abs(esperado - valorConsumo) / valorConsumo > L.toleranciaValor) {
      agregar('confirmar', 'consumo_kwh', `Las cuentas no cuadran: ${consumoLeido.toLocaleString('es-CO')} kWh × $${Math.round(costoUnitario).toLocaleString('es-CO')} no da el valor del consumo ($${Math.round(valorConsumo).toLocaleString('es-CO')}). Revise el consumo y el costo unitario.`);
    }
  }
  if (tarifa !== null && (tarifa < L.tarifaMin || tarifa > L.tarifaMax)) {
    agregar('confirmar', 'tarifa_kwh', `La tarifa resultante ($${Math.round(tarifa).toLocaleString('es-CO')}/kWh) es inusual. Confirme el valor del consumo y el costo unitario en la factura.`);
  } else if (tarifa !== null && (esDudoso('tarifa_kwh') || esDudoso('costo_unitario') || esDudoso('valor_consumo'))) {
    agregar('confirmar', 'tarifa_kwh', 'Confirme el costo unitario y el valor del consumo: la IA no los leyó con claridad.');
  }

  // Meta de consumo (Res. CREG 101 120 de 2026) y cobro por superarla
  const metaKwh = positivo(r.meta_kwh);
  const cargoMeta = positivo(r.cargo_meta);
  if (metaKwh) {
    agregar('info', 'meta_kwh', cargoMeta
      ? `La factura fija una meta de consumo de ${Math.round(metaKwh).toLocaleString('es-CO')} kWh (Res. CREG 101 120 de 2026) y cobra $${Math.round(cargoMeta).toLocaleString('es-CO')} por pasarse. Generar con solar baja el consumo de la red y puede reducir ese cobro.`
      : `La factura fija una meta de consumo de ${Math.round(metaKwh).toLocaleString('es-CO')} kWh${bimestral ? ' en el periodo' : ' al mes'} (Res. CREG 101 120 de 2026).`);
  }

  // --- Servicio / conexión
  const conexion = SERVICIO_POR_CONEXION[sinTildes(r.tipo_conexion).replace(/[^a-z]/g, '')] ? sinTildes(r.tipo_conexion).replace(/[^a-z]/g, '') : null;
  const servicioSugerido = conexion ? SERVICIO_POR_CONEXION[conexion] : null;
  if (conexion === 'trifasico') agregar('info', 'tipo_conexion', 'La factura indica servicio trifásico: el proyecto va a la medida con Ingeniería.');

  const estrato = (() => { const m = String(r.estrato ?? '').match(/\d+/); return m ? Number(m[0]) : null; })();
  const clase = String(r.clase_servicio || '').trim().slice(0, 40) || null;
  if (clase && /comercial|industrial|oficial/i.test(clase)) {
    agregar('info', 'clase_servicio', `Clase de servicio: ${clase}. Revise si aplica contribución y horarios de uso distintos a una vivienda.`);
  }

  return {
    esFactura,
    operador: String(r.operador || '').trim().slice(0, 60) || null,
    cuenta: String(r.numero_cuenta || '').trim().slice(0, 30) || null,
    estrato: estrato >= 1 && estrato <= 6 ? Math.round(estrato) : null,
    clase,
    zona: ['urbana', 'rural'].includes(sinTildes(r.zona)) ? (sinTildes(r.zona) === 'rural' ? 'Rural' : 'Urbana') : null,
    conexion,
    servicioSugerido,
    periodo: { desde, hasta, mes: mesFactura },
    periodicidad: bimestral ? 'bimestral' : 'mensual',
    dias: dias || null,
    consumoLeido,
    consumoAjustado,
    meses,
    tarifa: tarifa ? Math.round(tarifa * 100) / 100 : null,
    costoUnitario,
    subsidio: subsidio || null,
    contribucion: contribucion || null,
    metaKwh,
    cargoMeta,
    valorConsumo,
    valorTotal,
    calidad,
    observaciones: String(r.observaciones || '').trim().slice(0, 300) || null,
    avisos
  };
}

// Meses (editados por el asesor) → arreglo de 12 textos para entrada.meses
export function mesesParaCotizador(valores) {
  const limpios = (valores || [])
    .map(v => aNumero(v))
    .filter(v => v !== null && v > 0)
    .slice(0, LIMITES_FACTURA.mesesMax)
    .map(v => String(Math.round(v * 10) / 10));
  return [...limpios, ...Array(LIMITES_FACTURA.mesesMax).fill('')].slice(0, LIMITES_FACTURA.mesesMax);
}

// Lo que se guarda con el proyecto (sin nombre ni dirección del titular)
export function resumenFactura(f, mesesUsados) {
  return {
    operador: f.operador,
    cuenta: f.cuenta,
    estrato: f.estrato,
    clase: f.clase,
    zona: f.zona,
    servicio: f.servicioSugerido,
    periodo: f.periodo,
    periodicidad: f.periodicidad,
    dias: f.dias,
    tarifa: f.tarifa,
    costoUnitario: f.costoUnitario,
    metaKwh: f.metaKwh,
    cargoMeta: f.cargoMeta,
    valorTotal: f.valorTotal,
    mesesLeidos: mesesUsados,
    leidaEn: new Date().toISOString()
  };
}

// Ahorro de referencia: la energía del kit que reemplaza consumo de la red, a la tarifa de la factura
export function ahorroMensual(tarifa, generacionMes, consumoMes) {
  const t = aNumero(tarifa);
  const g = aNumero(generacionMes);
  const c = aNumero(consumoMes);
  if (!t || !g || !c) return null;
  return Math.round(Math.min(g, c) * t);
}
