// =========================================================================
// Ingeniería a la medida: validación de strings por MPPT y banco de baterías.
// Funciones puras. Datos de equipos: tabla catalogo_equipos (specs).
// Niveles de aviso iguales al cotizador: 'corregir' | 'confirmar' | 'info'.
// =========================================================================

import { costoRealUnitario } from './precio-venta.js';

export const CONDICIONES_DEFECTO = { tMin: 5, tCeldaMax: 70 };
const EFICIENCIA_INVERSOR = 0.9; // para estimar corriente de batería cuando la ficha no la da

const r1 = v => Math.round(v * 10) / 10;
const fmt = (v, d = 1) => Number(v).toLocaleString('es-CO', { maximumFractionDigits: d });

/** Valores eléctricos de UN panel según la temperatura. */
export function panelEnCondiciones(panel, cond = CONDICIONES_DEFECTO) {
  const p = panel.specs || panel;
  const cv = (p.coef_voc ?? -0.3) / 100;
  const cp = (p.coef_pmax ?? -0.35) / 100; // la ficha no da coeficiente de Vmp: se usa el de Pmax (conservador)
  const ci = (p.coef_isc ?? 0.05) / 100;
  return {
    vocFrio: p.voc * (1 + cv * (cond.tMin - 25)), // madrugada fría: voltaje máximo
    vmpFrio: p.vmp * (1 + cp * (cond.tMin - 25)),
    vmpCaliente: p.vmp * (1 + cp * (cond.tCeldaMax - 25)), // mediodía caliente: voltaje mínimo
    iscCaliente: p.isc * (1 + ci * (cond.tCeldaMax - 25)),
    imp: p.imp,
    pmax: p.pmax
  };
}

/** Rango de paneles por string que cumple voltajes (solo inversores con datos de ficha). */
export function rangoSerie(panel, inversor, cond = CONDICIONES_DEFECTO) {
  const inv = inversor.specs || inversor;
  const e = panelEnCondiciones(panel, cond);
  if (inv.familia === 'foc') return { min: inv.serie, max: inv.serie, porRegla: true };
  const max = Math.min(Math.floor(inv.v_dc_max / e.vocFrio), Math.floor(inv.v_mppt_max / e.vmpFrio));
  const min = Math.max(Math.ceil(inv.v_mppt_min / e.vmpCaliente), Math.ceil((inv.v_arranque || 0) / e.vmpCaliente), 1);
  return { min, max, minPotenciaPlena: Math.ceil((inv.v_mppt_plena_min || inv.v_mppt_min) / e.vmpCaliente) };
}

/**
 * Valida una configuración.
 * @param config { mppts: [ { strings: [n, n] }, ... ] }  n = paneles en serie de cada string
 */
export function validarStrings(panel, inversor, config, cond = CONDICIONES_DEFECTO) {
  const inv = inversor.specs || inversor;
  const pan = panel.specs || panel;
  const e = panelEnCondiciones(panel, cond);
  const avisos = [];
  const agregar = (nivel, texto, mppt = null) => avisos.push({ nivel, texto, mppt });
  const mppts = (config?.mppts || []).map(m => ({ strings: (m.strings || []).map(n => Math.max(0, Math.round(Number(n) || 0))).filter(n => n > 0) }));
  const esFoc = inv.familia === 'foc';

  if (mppts.length > (inv.mppts || 1)) agregar('corregir', `El inversor tiene ${inv.mppts || 1} entrada(s) MPPT y la configuración usa ${mppts.length}.`);

  const filas = mppts.map((m, i) => {
    const n = m.strings[0] || 0;
    const s = m.strings.length;
    const totalPaneles = m.strings.reduce((a, b) => a + b, 0);
    return {
      mppt: i + 1,
      strings: m.strings,
      paneles: totalPaneles,
      vocMax: n * e.vocFrio,
      vmpMin: n * e.vmpCaliente,
      vmpMax: n * e.vmpFrio,
      imp: s * e.imp,
      isc: s * e.iscCaliente,
      potencia: totalPaneles * e.pmax
    };
  });

  for (const f of filas) {
    if (!f.strings.length) continue;
    const etiqueta = (inv.mppts || 1) > 1 ? `MPPT ${f.mppt}: ` : '';
    if (new Set(f.strings).size > 1) {
      agregar('corregir', `${etiqueta}los strings en paralelo deben tener la misma cantidad de paneles (${f.strings.join(' y ')}).`, f.mppt);
    }
    if (esFoc) {
      if (f.strings.some(n => n !== inv.serie)) agregar('corregir', `${etiqueta}la regla de Sinergy para este inversor es strings de ${inv.serie} paneles.`, f.mppt);
      continue;
    }
    if (inv.strings_por_mppt && f.strings.length > inv.strings_por_mppt) {
      agregar('corregir', `${etiqueta}${f.strings.length} strings; este inversor admite máximo ${inv.strings_por_mppt} por MPPT.`, f.mppt);
    }
    if (f.vocMax > inv.v_dc_max) {
      agregar('corregir', `${etiqueta}con ${cond.tMin} °C el string llega a ${fmt(f.vocMax, 0)} V y el máximo del inversor es ${inv.v_dc_max} V. Puede dañarlo: quite paneles del string.`, f.mppt);
    }
    if (inv.v_arranque && f.vmpMin < inv.v_arranque) {
      agregar('corregir', `${etiqueta}con calor el string baja a ${fmt(f.vmpMin, 0)} V, por debajo del arranque (${inv.v_arranque} V). Agregue paneles al string.`, f.mppt);
    } else if (f.vmpMin < inv.v_mppt_min) {
      agregar('confirmar', `${etiqueta}en las horas de calor el string baja a ${fmt(f.vmpMin, 0)} V, por debajo del rango MPPT (${inv.v_mppt_min} V): producirá menos.`, f.mppt);
    } else if (inv.v_mppt_plena_min && f.vmpMin < inv.v_mppt_plena_min) {
      agregar('info', `${etiqueta}con calor el string baja a ${fmt(f.vmpMin, 0)} V: este inversor da potencia plena desde ${inv.v_mppt_plena_min} V.`, f.mppt);
    }
    if (f.vmpMax > inv.v_mppt_max && f.vocMax <= inv.v_dc_max) {
      agregar('confirmar', `${etiqueta}en frío el voltaje de trabajo (${fmt(f.vmpMax, 0)} V) supera el rango MPPT (${inv.v_mppt_max} V).`, f.mppt);
    }
    if (inv.isc_mppt_max && f.isc > inv.isc_mppt_max) {
      agregar('corregir', `${etiqueta}corriente de cortocircuito ${fmt(f.isc)} A, mayor a la que admite el MPPT (${inv.isc_mppt_max} A).`, f.mppt);
    }
    if (inv.i_mppt_max && f.imp > inv.i_mppt_max) {
      const perdida = Math.round(((f.imp - inv.i_mppt_max) / f.imp) * 100);
      agregar('confirmar', `${etiqueta}${f.strings.length} strings dan ${fmt(f.imp)} A y el MPPT trabaja hasta ${inv.i_mppt_max} A: en horas pico recorta cerca del ${perdida} % de ese MPPT.`, f.mppt);
    }
  }

  const totalPaneles = filas.reduce((a, f) => a + f.paneles, 0);
  const potenciaDc = totalPaneles * e.pmax;
  if (esFoc) {
    if (totalPaneles > inv.max_paneles) agregar('corregir', `La regla de Sinergy para este inversor es máximo ${inv.max_paneles} paneles (hay ${totalPaneles}).`);
    if (inv.ficha?.v_dc_max) {
      const v = (inv.serie || 1) * e.vocFrio;
      if (v > inv.ficha.v_dc_max) {
        agregar('info', `Según la ficha del fabricante el máximo es ${inv.ficha.v_dc_max} V y ${inv.serie} paneles en serie dan ${fmt(v, 0)} V con ${cond.tMin} °C. Se aplica la regla de experiencia de Sinergy.`);
      }
    }
  }
  if (inv.p_fv_max && potenciaDc > inv.p_fv_max) {
    agregar(esFoc ? 'confirmar' : 'corregir', `Potencia de paneles ${fmt(potenciaDc / 1000, 2)} kWp: el inversor admite hasta ${fmt(inv.p_fv_max / 1000, 2)} kWp.`);
  }
  const relacion = inv.potencia_w ? potenciaDc / inv.potencia_w : null;
  if (relacion !== null && totalPaneles > 0 && relacion < 0.6) {
    agregar('info', `Los paneles (${fmt(potenciaDc / 1000, 2)} kWp) son ${Math.round(relacion * 100)} % de la potencia del inversor: el inversor queda grande para la generación.`);
  }
  if (pan.fusible_serie_a && filas.some(f => f.strings.length >= 3)) {
    agregar('info', `Con 3 o más strings en paralelo cada string necesita fusible (máx. ${pan.fusible_serie_a} A según el panel).`);
  }

  const orden = { corregir: 0, confirmar: 1, info: 2 };
  avisos.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  return {
    filas: filas.map(f => ({ ...f, vocMax: r1(f.vocMax), vmpMin: r1(f.vmpMin), vmpMax: r1(f.vmpMax), imp: r1(f.imp), isc: r1(f.isc) })),
    totalPaneles,
    potenciaDc,
    relacionDcAc: relacion !== null ? Math.round(relacion * 100) / 100 : null,
    valido: !avisos.some(a => a.nivel === 'corregir'),
    avisos
  };
}

/**
 * Propone la mejor forma de conectar N paneles.
 * Prefiere: sin errores, sin recortes, potencia pareja entre MPPT y menos strings.
 * @returns {{config, resultado, paneles, exacto}|null}
 */
export function sugerirStrings(panel, inversor, nPaneles, cond = CONDICIONES_DEFECTO, { soloExacto = false } = {}) {
  const inv = inversor.specs || inversor;
  const n = Math.round(Number(nPaneles) || 0);
  if (n < 1) return null;

  if (inv.familia === 'foc') {
    const s = inv.serie || 1;
    const paneles = Math.min(Math.max(s, Math.round(n / s) * s), Math.floor((inv.max_paneles || n) / s) * s);
    const config = { mppts: [{ strings: Array(paneles / s).fill(s) }] };
    return { config, resultado: validarStrings(panel, inversor, config, cond), paneles, exacto: paneles === n };
  }

  const { min, max } = rangoSerie(panel, inversor, cond);
  if (max < min) return null;
  const opcionesMppt = [[]];
  for (let L = min; L <= max; L++) {
    opcionesMppt.push([L]);
    if ((inv.strings_por_mppt || 1) >= 2) opcionesMppt.push([L, L]);
  }
  const k = Math.min(inv.mppts || 1, 4);

  const buscar = objetivo => {
    let mejor = null;
    const recorrer = (i, acc, suma) => {
      if (suma > objetivo) return;
      if (i === k) {
        if (suma !== objetivo) return;
        const config = { mppts: acc.map(strings => ({ strings })) };
        const resultado = validarStrings(panel, inversor, config, cond);
        if (!resultado.valido) return;
        const confirmar = resultado.avisos.filter(a => a.nivel === 'confirmar').length;
        const usados = acc.filter(a => a.length).map(a => a.reduce((x, y) => x + y, 0));
        const desbalance = usados.length ? Math.max(...usados) - Math.min(...usados) : 0;
        const strings = acc.reduce((a, b) => a + b.length, 0);
        // se llenan primero los MPPT 1, 2…: penaliza dejar vacía una entrada antes de una usada
        const huecos = acc.reduce((h, a, i) => h + (a.length === 0 && acc.slice(i + 1).some(x => x.length) ? 1 : 0), 0);
        const puntaje = confirmar * 1000 + desbalance * 10 + strings + huecos * 0.5;
        if (!mejor || puntaje < mejor.puntaje) mejor = { config, resultado, puntaje };
        return;
      }
      for (const op of opcionesMppt) recorrer(i + 1, [...acc, op], suma + op.reduce((a, b) => a + b, 0));
    };
    recorrer(0, [], 0);
    return mejor;
  };

  const exacta = buscar(n);
  if (exacta) return { config: exacta.config, resultado: exacta.resultado, paneles: n, exacto: true };
  if (soloExacto) return null;
  for (let d = 1; d <= 3; d++) {
    for (const objetivo of [n - d, n + d]) {
      if (objetivo < 1) continue;
      const alt = buscar(objetivo);
      if (alt) return { config: alt.config, resultado: alt.resultado, paneles: objetivo, exacto: false };
    }
  }
  return null;
}

/**
 * Revisa el banco de baterías contra el inversor y la cotización.
 * Reglas Sinergy (dimensionadora anterior): 24 V = siempre 2 baterías de 12,8 V en serie;
 * 48 V = baterías de 51,2 V; potencia recomendada por batería (p_recomendada_w, por grupo en serie).
 * @param req { energiaKwh, potenciaW } lo que pide la cotización (opcional). Acepta un número = energiaKwh.
 */
export function validarBaterias(inversor, bateria, cantidad, req = {}) {
  const { energiaKwh = null, potenciaW = null } = typeof req === 'number' || req === null ? { energiaKwh: req } : req;
  const inv = inversor.specs || inversor;
  const b = bateria.specs || bateria;
  const c = Math.max(0, Math.round(Number(cantidad) || 0));
  const avisos = [];
  const agregar = (nivel, texto) => avisos.push({ nivel, texto });
  const kwh = c * (b.kwh_util || 0);
  const vInv = inv.v_bateria || b.v_nominal;
  const serie = vInv / b.v_nominal;
  const serieValida = Number.isInteger(serie) && serie >= 1 && (serie === 1 || b.permite_serie);
  const grupos = serieValida ? c / serie : 0;
  const vReal = b.v_nominal * (b.v_nominal % 12 === 0 ? 16 / 15 : 1); // 12 → 12,8 · 24 → 25,6 · 48 → 51,2

  if (c === 0) agregar('info', 'Sin baterías: el sistema no tendrá respaldo cuando se vaya la red.');
  if (c > 0) {
    if (b.v_nominal === 12 && vInv === 48) {
      agregar('corregir', 'Regla Sinergy: los sistemas de 48 V usan baterías de 51,2 V, no de 12 V.');
    } else if (!serieValida) {
      agregar('corregir', `La batería es de ${fmt(vReal)} V y el inversor trabaja a ${vInv} V${serie > 1 ? ': estas baterías no se pueden conectar en serie' : ''}.`);
    } else if (!Number.isInteger(grupos)) {
      agregar('corregir', `Las baterías de ${fmt(vReal)} V van de a ${serie} en serie para ${vInv} V: la cantidad debe ser múltiplo de ${serie}.`);
    } else if (b.v_nominal === 12 && c !== 2) {
      agregar('confirmar', `Regla Sinergy: en 24 V se usan siempre 2 baterías de 12,8 V en serie (hay ${c}).`);
    }
    if (serieValida && Number.isInteger(grupos) && b.max_paralelo && grupos > b.max_paralelo && b.v_nominal !== 12) {
      agregar('corregir', `Máximo ${b.max_paralelo} baterías en paralelo (hay ${grupos}).`);
    }
  }

  const gruposOk = serieValida && Number.isInteger(grupos) ? grupos : 0;
  let pBanco = null;
  let iDescarga = null;
  const iInversor = inv.i_bateria_max || (inv.potencia_w && inv.v_bateria ? Math.round(inv.potencia_w / (inv.v_bateria * EFICIENCIA_INVERSOR)) : null);
  if (gruposOk > 0 && b.p_recomendada_w) {
    pBanco = gruposOk * b.p_recomendada_w;
    if (potenciaW && pBanco < potenciaW) {
      agregar('confirmar', `El banco sostiene unos ${fmt(pBanco / 1000)} kW recomendados (${fmt(b.p_recomendada_w / 1000)} kW por ${serie > 1 ? 'grupo' : 'batería'}) y la cotización pide ${fmt(potenciaW / 1000)} kW continuos: agregue baterías.`);
    } else if (inv.potencia_w && pBanco < inv.potencia_w) {
      agregar('info', `Sin red ni sol, el banco sostiene unos ${fmt(pBanco / 1000)} kW recomendados de los ${fmt(inv.potencia_w / 1000)} kW del inversor.`);
    }
  } else if (gruposOk > 0 && b.i_descarga_max) {
    iDescarga = gruposOk * b.i_descarga_max;
    if (iInversor && iDescarga < iInversor) {
      agregar('confirmar', `${gruposOk} batería(s) entregan hasta ${iDescarga} A y el inversor puede pedir ${iInversor} A${inv.i_bateria_max ? '' : ' (estimado)'}: sin sol ni red, la potencia queda limitada a unos ${fmt((iDescarga * vReal) / 1000)} kW.`);
    }
  }
  if (energiaKwh && c > 0 && kwh < energiaKwh * 0.95) {
    agregar('confirmar', `El banco tiene ${fmt(kwh, 2)} kWh útiles y la cotización pide ${fmt(energiaKwh, 2)} kWh.`);
  }
  return { cantidad: c, serie: serieValida ? serie : null, grupos: gruposOk, kwh: Math.round(kwh * 100) / 100, pBanco, iDescarga, iInversor, valido: !avisos.some(a => a.nivel === 'corregir'), avisos };
}

/**
 * Propone el banco con las reglas de la dimensionadora anterior.
 * 24 V: 2 baterías de 12,8 V (la menor que cubra la energía; si ninguna, la mayor).
 * 48 V: por cada batería de 51,2 V, cantidad = máx(energía, potencia); gana la de menos baterías y menos sobrante.
 */
export function sugerirBaterias(inversor, baterias, { energiaKwh = 0, potenciaW = 0 } = {}) {
  const inv = inversor.specs || inversor;
  const vInv = inv.v_bateria || 48;
  const activas = baterias.filter(b => b.activo !== false && b.tipo !== 'panel' && b.tipo !== 'inversor');
  if (vInv === 24) {
    const de12 = activas.filter(b => (b.specs || b).v_nominal === 12).sort((a, b) => (a.specs || a).kwh_util - (b.specs || b).kwh_util);
    if (!de12.length) return null;
    const elegida = de12.find(b => 2 * (b.specs || b).kwh_util >= energiaKwh * 0.95) || de12[de12.length - 1];
    return { bateria: elegida, cantidad: 2 };
  }
  let mejor = null;
  for (const b of activas.filter(x => (x.specs || x).v_nominal === vInv)) {
    const s = b.specs || b;
    const porEnergia = Math.max(1, Math.ceil((energiaKwh * 0.95) / s.kwh_util));
    const porPotencia = s.p_recomendada_w && potenciaW ? Math.ceil(potenciaW / s.p_recomendada_w) : 1;
    const cantidad = Math.max(porEnergia, porPotencia);
    const sobrante = cantidad * s.kwh_util - energiaKwh;
    if (!mejor || cantidad < mejor.cantidad || (cantidad === mejor.cantidad && sobrante < mejor.sobrante)) mejor = { bateria: b, cantidad, sobrante };
  }
  return mejor ? { bateria: mejor.bateria, cantidad: mejor.cantidad } : null;
}

// Equipos del catálogo que corresponden al kit cotizado (punto de partida del diseño)
export function equiposDelKit(kit, equipos) {
  const activos = equipos.filter(e => e.activo);
  const de = t => activos.filter(e => e.tipo === t);
  if (!kit) return {};
  // Panel de la misma potencia; si no hay ficha (p. ej. 590 W), el más cercano dentro de 15 W
  const w = Number(kit.panel_w);
  const paneles = de('panel');
  const exacto = paneles.find(p => Number(p.specs.pmax) === w);
  const cercano = paneles.reduce((m, p) => (!m || Math.abs(p.specs.pmax - w) < Math.abs(m.specs.pmax - w) ? p : m), null);
  const panel = exacto || (cercano && Math.abs(cercano.specs.pmax - w) <= 15 ? cercano : null);
  const panelAproximado = !exacto && panel ? { cotizado: w, usado: panel.specs.pmax } : null;
  const kw = Number(kit.inversor_kw);
  const nombreInv = String(kit.inversor || '').toLowerCase();
  const inversores = de('inversor').filter(i => Number(i.specs.potencia_w) === Math.round(kw * 1000));
  const inversor =
    inversores.find(i => nombreInv.includes(String(i.marca).toLowerCase().split(' ')[0])) || inversores[0] || null;
  const vBat = inversor?.specs?.v_bateria || 48;
  // Baterías que sirven para el voltaje del inversor: del mismo voltaje o en serie (12,8 V de a 2 para 24 V)
  const baterias = de('bateria').filter(b => b.specs.v_nominal === vBat || (b.specs.permite_serie && vBat % b.specs.v_nominal === 0));
  const objetivo = Number(kit.kwh_bateria) || 0;
  const bateria = objetivo
    ? baterias.reduce((mejor, b) => (!mejor || Math.abs(b.specs.kwh_util - objetivo) < Math.abs(mejor.specs.kwh_util - objetivo) ? b : mejor), null)
    : null;
  return { panel, panelAproximado, inversor, bateria, nPaneles: Number(kit.paneles) || 0, nBaterias: Number(kit.baterias) || 0 };
}

// ------------------------------------------------------------------------
// Cambios de Ingeniería frente a la cotización (lo que ve el asesor)
// ------------------------------------------------------------------------
const kwhTxt = v => fmt(v, 2).replace(/,00$/, '');

/**
 * @param kit  kit cotizado (portafolio) o null si la cotización es a la medida
 * @param eq   { panel, inversor, bateria, nPaneles, nBaterias, config } con equipos del catálogo
 * @returns {{ cambios: string[], equipos: string[] }}  textos sin precios
 */
export function cambiosFrenteAKit(kit, eq) {
  const cambios = [];
  const pan = eq.panel?.specs || {};
  const inv = eq.inversor?.specs || {};
  const bat = eq.bateria?.specs || null;
  const nP = Math.round(Number(eq.nPaneles) || 0);
  const nB = Math.round(Number(eq.nBaterias) || 0);
  const kwp = (nP * (pan.pmax || 0)) / 1000;
  const q = Math.max(1, Math.round(Number(eq.nInversores) || 1));
  const configs = Array.isArray(eq.configs) && eq.configs.length ? eq.configs : [eq.config || { mppts: [] }];
  const textoConexion = config => {
    const strings = (config?.mppts || []).map(m => (m.strings || []).filter(Boolean)).filter(s => s.length);
    if (!strings.length) return 'sin definir';
    return inv.familia === 'foc'
      ? `${strings[0].length} string(s) de ${strings[0][0]} paneles en paralelo`
      : strings.map((s, i) => `MPPT ${i + 1}: ${s.join(' + ')}`).join(' · ');
  };
  const conexion = configs.length > 1 ? configs.map((c, i) => `Inv. ${i + 1} → ${textoConexion(c)}`).join(' | ') : textoConexion(configs[0]);
  const arreglo = q > 1 ? (eq.trifasico ? ` (${q} equipos, trifásico 208/120 V)` : ` (${q} equipos en paralelo)`) : '';

  const equipos = [
    `${nP} paneles ${eq.panel?.nombre || ''} (${fmt(kwp, 2)} kWp)`.trim(),
    `${q > 1 ? `${q} × ` : ''}Inversor ${eq.inversor?.nombre || ''}${arreglo}`.trim(),
    bat && nB > 0 ? `${nB} × ${eq.bateria.nombre} (${kwhTxt(nB * bat.kwh_util)} kWh)` : 'Sin baterías',
    `Conexión: ${conexion}`
  ];

  if (!kit) {
    cambios.push('La cotización es a la medida: Ingeniería definió los equipos.');
    return { cambios, equipos };
  }
  const kwpKit = (Number(kit.paneles) * Number(kit.panel_w)) / 1000;
  if (Number(kit.paneles) !== nP || Number(kit.panel_w) !== Number(pan.pmax)) {
    cambios.push(`Paneles: ${kit.paneles} × ${kit.panel_w} W (${fmt(kwpKit, 2)} kWp) → ${nP} × ${pan.pmax} W (${fmt(kwp, 2)} kWp)`);
  }
  const kwKit = Number(kit.inversor_kw);
  const kwDis = (inv.potencia_w || 0) / 1000;
  const marcaKit = String(kit.inversor || '').toLowerCase();
  const mismaMarca = marcaKit.includes(String(eq.inversor?.marca || '').toLowerCase().split(' ')[0]);
  if (kwKit !== kwDis || !mismaMarca || q > 1) cambios.push(`Inversor: ${kit.inversor} → ${q > 1 ? `${q} × ` : ''}${eq.inversor?.nombre}${arreglo}`);
  const kwhKit = Number(kit.baterias) * Number(kit.kwh_bateria);
  const kwhDis = bat ? nB * bat.kwh_util : 0;
  if (Number(kit.baterias) !== nB || Math.abs(Number(kit.kwh_bateria) - (bat?.kwh_util || 0)) > 0.5) {
    cambios.push(`Baterías: ${kit.baterias} × ${kwhTxt(kit.kwh_bateria)} kWh (${kwhTxt(kwhKit)} kWh) → ${bat && nB ? `${nB} × ${kwhTxt(bat.kwh_util)} kWh (${kwhTxt(kwhDis)} kWh)` : 'sin baterías'}`);
  }
  if (!cambios.length) cambios.push(`Sin cambios de equipos frente al Kit ${kit.codigo}.`);
  return { cambios, equipos };
}

// ------------------------------------------------------------------------
// Costo de los equipos principales con la lista de precios (solo Preventa/Admin)
// ------------------------------------------------------------------------
export function costoEquipos(eq, precios) {
  const porCodigo = new Map((precios || []).filter(p => p.activo !== false).map(p => [p.codigo, p]));
  const lineas = [];
  const agregar = (equipo, cantidad) => {
    if (!equipo || !(cantidad > 0)) return;
    const p = equipo.codigo_precio ? porCodigo.get(equipo.codigo_precio) : null;
    const unit = p?.precio ?? null;
    const unitIva = p?.precio_iva ?? null;
    lineas.push({
      equipo: equipo.nombre,
      codigo: equipo.codigo_precio || null,
      cantidad,
      unitario: unit,
      unitarioIva: unitIva,
      total: unit !== null ? unit * cantidad : null,
      totalIva: unitIva !== null ? unitIva * cantidad : null,
      costoReal: costoRealUnitario(p)
    });
  };
  agregar(eq.panel, Math.round(Number(eq.nPaneles) || 0));
  agregar(eq.inversor, Math.max(1, Math.round(Number(eq.nInversores) || 1)));
  agregar(eq.bateria, Math.round(Number(eq.nBaterias) || 0));
  const sinPrecio = lineas.filter(l => l.total === null).map(l => l.equipo);
  return {
    lineas,
    total: lineas.reduce((a, l) => a + (l.total || 0), 0),
    totalIva: lineas.reduce((a, l) => a + (l.totalIva ?? l.total ?? 0), 0),
    sinPrecio
  };
}

// ------------------------------------------------------------------------
// Dimensionamiento preliminar desde el consumo (como la dimensionadora anterior):
// paneles por la generación requerida; el inversor más pequeño que cubra la
// potencia y acepte esos paneles con conexión válida; baterías por energía y potencia.
// Es una BASE: Ingeniería la ajusta y la aprueba.
// ------------------------------------------------------------------------
export function dimensionarPreliminar(resultado, equipos, cond = CONDICIONES_DEFECTO, { trifasico = false } = {}) {
  const notas = [];
  const activos = (equipos || []).filter(e => e.activo !== false);
  const panel = activos.filter(e => e.tipo === 'panel' && e.fuente !== 'experiencia').sort((a, b) => b.specs.pmax - a.specs.pmax)[0]
    || activos.filter(e => e.tipo === 'panel').sort((a, b) => b.specs.pmax - a.specs.pmax)[0];
  const inversores = activos.filter(e => e.tipo === 'inversor').sort((a, b) => a.specs.potencia_w - b.specs.potencia_w);
  if (!panel || !inversores.length) return null;

  const kwp = Number(resultado?.kwpNecesario) || 0;
  const n = Math.max(1, Math.ceil((kwp * 1000) / panel.specs.pmax - 1e-9));
  const pReq = Math.max((Number(resultado?.inversorMinKw) || 0) * 1000, Number(resultado?.cargaContinua) || 0);
  if (!kwp) notas.push('La cotización no tiene consumo: se arranca con 1 panel. Escriba el consumo en el cotizador.');

  // N equipos de un modelo, con al menos n paneles; si son pocos para el inversor, se sube al mínimo que acepta
  const repartir = (inv, total, q) => {
    const base = Math.floor(total / q);
    const extra = total % q;
    const configs = [];
    for (let i = 0; i < q; i++) {
      const c = conexionExacta(panel, inv, base + (i < extra ? 1 : 0), cond);
      if (!c) return null;
      configs.push(c);
    }
    return { configs, paneles: total };
  };
  const armar = (inv, q) => {
    const tope = maxPanelesPorInversor(panel, inv) * q;
    for (let k = n; k <= Math.min(tope, n + 20 * q); k++) {
      const a = repartir(inv, k, q);
      if (a) return a;
    }
    return null;
  };

  // Como la dimensionadora anterior: menor potencia total de inversores; a igualdad, equipos más pequeños… y menos equipos
  const candidatos = [];
  for (const inv of inversores) {
    for (const q of cantidadesPermitidas(inv, trifasico)) {
      if (inv.specs.potencia_w * q < pReq) continue;
      const a = armar(inv, q);
      if (a) { candidatos.push({ inv, q, a, totalW: inv.specs.potencia_w * q }); break; }
    }
  }
  candidatos.sort((x, y) => x.totalW - y.totalW || x.q - y.q || x.inv.specs.potencia_w - y.inv.specs.potencia_w);
  let elegido = candidatos[0];

  if (!elegido) {
    // nada alcanza: el arreglo más grande posible, con aviso
    const capaces = inversores.filter(i => cantidadesPermitidas(i, trifasico).length);
    const inv = (capaces.length ? capaces : inversores)[(capaces.length ? capaces : inversores).length - 1];
    const qs = cantidadesPermitidas(inv, trifasico);
    const q = qs.length ? qs[qs.length - 1] : 1;
    let a = null;
    for (let k = Math.min(n, maxPanelesPorInversor(panel, inv) * q); k >= q && !a; k--) a = repartir(inv, k, q);
    elegido = { inv, q, a: a || { configs: [{ mppts: [{ strings: [] }] }], paneles: 0 }, totalW: inv.specs.potencia_w * q };
    if (trifasico && !capaces.length) notas.push('El servicio es trifásico y no hay inversores activos que armen trifásico (Sosen o Deye): active uno en Administración.');
    notas.push(`Se necesitan unos ${n} paneles (${fmt(kwp, 2)} kWp)${pReq ? ` y ${fmt(pReq / 1000)} kW de inversor` : ''}: ni el arreglo más grande del catálogo alcanza. Se propone ${q > 1 ? `${q} × ` : ''}${inv.nombre} con ${elegido.a.paneles} paneles; revise con el proveedor.`);
  }

  const { inv: inversor, q, a } = elegido;
  if (a.paneles > n) {
    notas.push(inversor.specs.familia === 'foc'
      ? `Se necesitan ${n} paneles; con strings de ${inversor.specs.serie} quedan ${a.paneles}.`
      : `Se necesitan ${n} paneles, pero ${q > 1 ? 'estos inversores necesitan' : 'este inversor necesita'} al menos ${a.paneles} para trabajar en su rango: se suben a ${a.paneles}.`);
  }
  if (q > 1) notas.push(`${q} inversores ${trifasico ? 'en trifásico 208/120 V (uno por fase' + (q > 3 ? ', en paralelo por fase' : '') + ')' : 'en paralelo'}: ${Math.ceil(a.paneles / q)} paneles aprox. por inversor y un banco de baterías común.`);

  const bats = activos.filter(e => e.tipo === 'bateria');
  const sb = sugerirBaterias(inversorEquivalente(inversor, q), bats, { energiaKwh: Number(resultado?.bateriaNominal) || 0, potenciaW: Number(resultado?.cargaContinua) || 0 });
  notas.unshift(`Base calculada desde el consumo: ${fmt(kwp, 2)} kWp requeridos → ${a.paneles} × ${panel.specs.pmax} W; ${q > 1 ? `${q} × ` : ''}${inversor.nombre}${pReq ? ` (pide ≥ ${fmt(pReq / 1000)} kW)` : ''}.`);
  return {
    panel,
    inversor,
    nInversores: q,
    trifasico,
    nPaneles: a.paneles,
    configs: a.configs,
    config: a.configs[0],
    bateria: sb?.bateria ?? null,
    nBaterias: sb?.cantidad ?? 0,
    notas
  };
}

// ------------------------------------------------------------------------
// Varios inversores: paralelo y trifásico (solo Sosen y Deye)
// Sosen (manual P2US-S): hasta 6 en paralelo, banco de baterías común, trifásico 208/120 V con 3 equipos.
// Deye SG02LP2-US (ficha oficial): hasta 16 en paralelo, 120/240 y 120/208 V.
// FOC Energy: sin paralelo (regla Sinergy).
// ------------------------------------------------------------------------
export function capacidadArreglo(inversor) {
  const s = inversor?.specs || inversor || {};
  return { maxUnidades: Math.max(1, Number(s.paralelo_max) || 1), trifasico: Number(s.trifasico) === 1 || s.trifasico === true };
}

/** Inversor "equivalente" para revisar el banco común de baterías de N equipos. */
export function inversorEquivalente(inversor, cantidad) {
  const s = inversor?.specs || inversor || {};
  const n = Math.max(1, Math.round(Number(cantidad) || 1));
  return { ...inversor, specs: { ...s, potencia_w: (s.potencia_w || 0) * n, i_bateria_max: s.i_bateria_max ? s.i_bateria_max * n : undefined } };
}

/** Cantidades de equipos permitidas: trifásico = múltiplos de 3. */
export function cantidadesPermitidas(inversor, trifasico) {
  const { maxUnidades, trifasico: puede3f } = capacidadArreglo(inversor);
  if (trifasico) return puede3f ? Array.from({ length: Math.floor(maxUnidades / 3) }, (_, i) => 3 * (i + 1)) : [];
  return Array.from({ length: maxUnidades }, (_, i) => i + 1);
}

/**
 * Valida N inversores iguales, cada uno con su propia conexión de strings.
 * @param configs [{ mppts: [...] }, ...] una por inversor
 */
export function validarArreglo(panel, inversor, configs, cond = CONDICIONES_DEFECTO, { trifasico = false } = {}) {
  const inv = inversor.specs || inversor;
  const lista = Array.isArray(configs) && configs.length ? configs : [{ mppts: [] }];
  const n = lista.length;
  const { maxUnidades, trifasico: puede3f } = capacidadArreglo(inversor);
  const avisos = [];
  const porInversor = lista.map(c => validarStrings(panel, inversor, c, cond));
  porInversor.forEach((r, i) => r.avisos.forEach(a => avisos.push({ ...a, inversor: i + 1, texto: n > 1 ? `Inversor ${i + 1}: ${a.texto}` : a.texto })));

  if (n > maxUnidades) {
    avisos.push({ nivel: 'corregir', texto: maxUnidades === 1
      ? `${inversor.nombre || 'Este inversor'} no se conecta en paralelo (solo Sosen o Deye). Use un inversor que lo permita.`
      : `Máximo ${maxUnidades} inversores de este modelo en paralelo (hay ${n}).` });
  }
  if (trifasico) {
    if (!puede3f) avisos.push({ nivel: 'corregir', texto: `${inversor.nombre || 'Este inversor'} no arma sistemas trifásicos. Use Sosen o Deye (3 equipos, uno por fase).` });
    else if (n % 3 !== 0) avisos.push({ nivel: 'corregir', texto: `El servicio es trifásico: se necesitan 3 inversores (uno por fase) o múltiplos de 3; hay ${n}.` });
    else avisos.push({ nivel: 'info', texto: `Trifásico 208/120 V: ${n / 3} inversor(es) por fase. Reparta las cargas entre las tres fases.` });
  }
  if (n > 1 && n <= maxUnidades) {
    avisos.push({ nivel: 'info', texto: `${n} inversores en paralelo: mismo modelo y versión de software, cable de comunicación entre equipos y UN SOLO banco de baterías compartido.` });
    const kw = porInversor.map(r => r.potenciaDc);
    if (Math.max(...kw) - Math.min(...kw) > (panel.specs || panel).pmax * 2) {
      avisos.push({ nivel: 'confirmar', texto: 'Los inversores quedaron con cantidades de paneles muy distintas: conviene repartirlos parejo.' });
    }
  }
  const orden = { corregir: 0, confirmar: 1, info: 2 };
  avisos.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  const totalPaneles = porInversor.reduce((a, r) => a + r.totalPaneles, 0);
  const potenciaDc = porInversor.reduce((a, r) => a + r.potenciaDc, 0);
  const potenciaAc = (inv.potencia_w || 0) * n;
  return {
    cantidad: n,
    trifasico,
    porInversor,
    filas: porInversor.flatMap((r, i) => r.filas.map(f => ({ ...f, inversor: i + 1 }))),
    totalPaneles,
    potenciaDc,
    potenciaAc,
    relacionDcAc: potenciaAc ? Math.round((potenciaDc / potenciaAc) * 100) / 100 : null,
    valido: !avisos.some(a => a.nivel === 'corregir'),
    avisos
  };
}

// Memoria: conexión exacta y válida para k paneles en un inversor (mismas fichas y temperaturas → mismo resultado)
const memoriaConexion = new Map();
function conexionExacta(panel, inversor, k, cond) {
  const clave = `${JSON.stringify(panel.specs || panel)}|${JSON.stringify(inversor.specs || inversor)}|${cond.tMin}|${cond.tCeldaMax}|${k}`;
  if (!memoriaConexion.has(clave)) {
    const s = k > 0 ? sugerirStrings(panel, inversor, k, cond, { soloExacto: true }) : null;
    memoriaConexion.set(clave, s && s.exacto && s.resultado.valido ? s.config : null);
    if (memoriaConexion.size > 5000) memoriaConexion.delete(memoriaConexion.keys().next().value);
  }
  return memoriaConexion.get(clave);
}

/** Máximo de paneles que puede llevar un inversor (por potencia o por la regla Sinergy). */
function maxPanelesPorInversor(panel, inversor) {
  const s = inversor.specs || inversor;
  const pmax = (panel.specs || panel).pmax;
  if (s.familia === 'foc') return s.max_paneles || 0;
  return Math.floor((s.p_fv_max || 0) / pmax) || 0;
}

/** Reparte N paneles parejo entre `cantidad` inversores y propone la conexión de cada uno. */
export function sugerirArreglo(panel, inversor, nPaneles, cantidad, cond = CONDICIONES_DEFECTO) {
  const q = Math.max(1, Math.round(Number(cantidad) || 1));
  const intentar = total => {
    if (total < q) return null;
    const base = Math.floor(total / q);
    const extra = total % q;
    const configs = [];
    for (let i = 0; i < q; i++) {
      const c = conexionExacta(panel, inversor, base + (i < extra ? 1 : 0), cond);
      if (!c) return null;
      configs.push(c);
    }
    return configs;
  };
  const n = Math.round(Number(nPaneles) || 0);
  const exacta = intentar(n);
  if (exacta) return { configs: exacta, paneles: n, exacto: true };
  for (let d = 1; d <= 3 * q; d++) {
    for (const objetivo of [n + d, n - d]) {
      const alt = intentar(objetivo);
      if (alt) return { configs: alt, paneles: objetivo, exacto: false };
    }
  }
  return null;
}
