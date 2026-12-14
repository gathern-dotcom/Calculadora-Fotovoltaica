// =========================================================================
// Ingeniería a la medida: validación de strings por MPPT y banco de baterías.
// Funciones puras. Datos de equipos: tabla catalogo_equipos (specs).
// Niveles de aviso iguales al cotizador: 'corregir' | 'confirmar' | 'info'.
// =========================================================================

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
export function sugerirStrings(panel, inversor, nPaneles, cond = CONDICIONES_DEFECTO) {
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
  for (let d = 1; d <= 3; d++) {
    for (const objetivo of [n - d, n + d]) {
      if (objetivo < 1) continue;
      const alt = buscar(objetivo);
      if (alt) return { config: alt.config, resultado: alt.resultado, paneles: objetivo, exacto: false };
    }
  }
  return null;
}

/** Revisa el banco de baterías contra el inversor y la energía requerida. */
export function validarBaterias(inversor, bateria, cantidad, energiaRequeridaKwh = null) {
  const inv = inversor.specs || inversor;
  const b = bateria.specs || bateria;
  const c = Math.max(0, Math.round(Number(cantidad) || 0));
  const avisos = [];
  const agregar = (nivel, texto) => avisos.push({ nivel, texto });
  const kwh = c * (b.kwh_util || 0);
  const iDescarga = c * (b.i_descarga_max || 0);
  const iInversor = inv.i_bateria_max || (inv.potencia_w && inv.v_bateria ? Math.round(inv.potencia_w / (inv.v_bateria * EFICIENCIA_INVERSOR)) : null);
  const vReal = b.v_nominal === 48 ? 51.2 : b.v_nominal === 24 ? 25.6 : b.v_nominal;

  if (c === 0) agregar('info', 'Sin baterías: el sistema no tendrá respaldo cuando se vaya la red.');
  if (c > 0 && inv.v_bateria && b.v_nominal !== inv.v_bateria) {
    agregar('corregir', `La batería es de ${b.v_nominal} V y el inversor trabaja a ${inv.v_bateria} V.`);
  }
  if (b.max_paralelo && c > b.max_paralelo) agregar('corregir', `Máximo ${b.max_paralelo} baterías en paralelo (hay ${c}).`);
  if (c > 0 && iInversor && iDescarga < iInversor) {
    const kwLimite = (iDescarga * vReal) / 1000;
    agregar('confirmar', `${c} batería(s) entregan hasta ${iDescarga} A y el inversor puede pedir ${iInversor} A${inv.i_bateria_max ? '' : ' (estimado)'}: sin sol ni red, la potencia queda limitada a unos ${fmt(kwLimite)} kW.`);
  }
  if (energiaRequeridaKwh && c > 0 && kwh < energiaRequeridaKwh * 0.95) {
    agregar('confirmar', `El banco tiene ${fmt(kwh, 2)} kWh útiles y la cotización pide ${fmt(energiaRequeridaKwh, 2)} kWh.`);
  }
  return { cantidad: c, kwh: Math.round(kwh * 100) / 100, iDescarga, iInversor, valido: !avisos.some(a => a.nivel === 'corregir'), avisos };
}
