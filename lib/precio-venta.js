// =========================================================================
// Precio de venta con el método de los kits 2027 (Excel "Precios KITS
// Fotovoltaicos 2027 - Paneles de 590"):
//   base     = equipos y materiales a precio variable + otros materiales + mano de obra
//   contado  = base / (1 − margen), redondeado hacia arriba a $10.000
//   crédito  = contado / (1 − financiación)
//   comisión = 1,7 % del contado
//   utilidad = contado − base − comisión            (la "UT SIN" del Excel)
// El precio variable ya trae una utilidad sobre el costo del proveedor; el
// margen real se calcula con el costo del proveedor de cada ítem.
// Funciones puras: sin React ni base de datos.
// =========================================================================

export const PARAMETROS_VENTA = {
  comision: 0.017,
  redondeo: 10000,
  otrosMateriales: { foc: 652000, hibrido: 765000 },
  // mano de obra según paneles (kits: 6 y 9 → 1.448.000; 12 a 17 → 2.607.000; 21 y 30 → 3.339.000)
  manoObra: [
    { hasta: 9, valor: 1448000 },
    { hasta: 17, valor: 2607000 },
    { hasta: Infinity, valor: 3339000 }
  ],
  // financiación según paneles (la del kit de ese tamaño)
  financiacion: [
    { hasta: 6, valor: 0.1 },
    { hasta: 9, valor: 0.09 },
    { hasta: 12, valor: 0.085 },
    { hasta: 14, valor: 0.082 },
    { hasta: 17, valor: 0.08 },
    { hasta: 21, valor: 0.079 },
    { hasta: Infinity, valor: 0.078 }
  ],
  // margen de los híbridos: hasta cierta cantidad de paneles por inversor, el más alto
  margenHibrido: [
    { kw: 8, hasta: 9, alto: 0.4, bajo: 0.37 },
    { kw: 10, hasta: 12, alto: 0.4, bajo: 0.37 },
    { kw: 12, hasta: 16, alto: 0.395, bajo: 0.365 },
    { kw: 15, hasta: 20, alto: 0.39, bajo: 0.36 }
  ],
  margenFoc: { hasta: 9, alto: 0.45, bajo: 0.4 }
};

const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const porTramo = (tabla, x) => (tabla.find(t => x <= t.hasta) || tabla[tabla.length - 1]).valor;
const pct = v => `${(v * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;

/** ¿El inversor es de la familia FOC (sin paralelo)? */
const esFoc = inversor => (inversor?.specs?.familia || inversor?.familia) === 'foc';
const kwDe = inversor => n(inversor?.specs?.potencia_w ?? inversor?.potencia_w) / 1000;

/**
 * Valores de partida (los de los kits) para un diseño.
 * @returns {{ margen, otrosMateriales, manoObra, financiacion, regla: string }}
 */
export function valoresKit({ inversor, nInversores = 1, nPaneles }, P = PARAMETROS_VENTA) {
  const paneles = Math.max(0, Math.round(n(nPaneles)));
  const unidades = Math.max(1, Math.round(n(nInversores)) || 1);
  let margen;
  let regla;
  if (esFoc(inversor)) {
    margen = paneles <= P.margenFoc.hasta ? P.margenFoc.alto : P.margenFoc.bajo;
    regla = `FOC con ${paneles <= P.margenFoc.hasta ? `hasta ${P.margenFoc.hasta}` : `más de ${P.margenFoc.hasta}`} paneles: ${pct(margen)}`;
  } else {
    const kw = kwDe(inversor) || 8;
    const fila = P.margenHibrido.find(f => kw <= f.kw) || P.margenHibrido[P.margenHibrido.length - 1];
    const porInversor = paneles / unidades;
    margen = porInversor <= fila.hasta ? fila.alto : fila.bajo;
    regla = `Híbrido de ${kw.toLocaleString('es-CO')} kW con ${porInversor <= fila.hasta ? `hasta ${fila.hasta}` : `más de ${fila.hasta}`} paneles por inversor: ${pct(margen)}`;
  }
  return {
    margen,
    otrosMateriales: esFoc(inversor) ? P.otrosMateriales.foc : P.otrosMateriales.hibrido,
    manoObra: porTramo(P.manoObra, paneles),
    financiacion: porTramo(P.financiacion, paneles),
    regla
  };
}

/** Costo real unitario (proveedor + IVA + adicional) de un ítem de la lista; null si no se conoce. */
export function costoRealUnitario(item) {
  if (!item || item.costo_proveedor === null || item.costo_proveedor === undefined) return null;
  return n(item.costo_proveedor) * (item.lleva_iva ? 1.19 : 1) + n(item.adicional);
}

/**
 * Precio de venta y márgenes.
 * @param {{ lineas: Array<{cantidad, unitarioIva?, unitario?, costoReal?}>, otrosMateriales, manoObra, margen, financiacion }} d
 *   unitarioIva = precio variable (con IVA si lo lleva); costoReal = costo del proveedor por unidad (null si no se conoce).
 */
/**
 * Con `kit` ({ precio, otrosIncluidos }) el diseño es el mismo kit del portafolio: el precio es
 * el del kit y solo sube por los extras (material medido por encima de lo incluido, con el margen,
 * y desplazamiento). Sin `kit`, se calcula con el método de los kits.
 * `desplazamiento` se suma tal cual (sin margen).
 */
export function precioVenta({ lineas = [], otrosMateriales = 0, manoObra = 0, margen = 0.4, financiacion = 0.08, desplazamiento = 0, kit = null }, P = PARAMETROS_VENTA) {
  const m = Math.min(0.85, Math.max(0, n(margen)));
  const f = Math.min(0.45, Math.max(0, n(financiacion)));
  let equipos = 0;
  let real = 0;
  const sinCosto = [];
  for (const l of lineas) {
    const cant = n(l.cantidad);
    const pv = l.unitarioIva ?? l.unitario;
    if (pv === null || pv === undefined) continue;
    equipos += cant * n(pv);
    if (l.costoReal === null || l.costoReal === undefined) {
      real += cant * n(pv);
      sinCosto.push(l.concepto || l.equipo || l.codigo);
    } else real += cant * n(l.costoReal);
  }
  const otros = n(otrosMateriales);
  const mo = n(manoObra);
  const despl = Math.max(0, n(desplazamiento));
  const base = equipos + otros + mo;
  const arriba = v => Math.ceil(v / P.redondeo) * P.redondeo;
  let contado;
  let extraMaterial = 0;
  if (kit && n(kit.precio) > 0) {
    extraMaterial = Math.max(0, otros - n(kit.otrosIncluidos)) / (1 - m);
    contado = extraMaterial > 0 || despl > 0 ? arriba(n(kit.precio) + extraMaterial + despl) : n(kit.precio);
  } else {
    contado = base > 0 ? arriba(base / (1 - m) + despl) : 0;
  }
  const comision = contado * P.comision;
  const utilidad = contado - base - comision - despl;
  const brutoReal = contado - real - otros - mo - despl;
  return {
    equipos,
    otros,
    manoObra: mo,
    base,
    margen: m,
    desplazamiento: despl,
    extraMaterial,
    precioKit: kit && n(kit.precio) > 0 ? n(kit.precio) : null,
    contado,
    credito: f < 1 ? contado / (1 - f) : contado,
    financiacion: f,
    comision,
    utilidad,
    pctUtilidad: contado ? utilidad / contado : 0,
    costoReal: real,
    utilidadEquipos: equipos - real,
    brutoReal,
    pctBrutoReal: contado ? brutoReal / contado : 0,
    netoReal: brutoReal - comision,
    pctNetoReal: contado ? (brutoReal - comision) / contado : 0,
    sinCosto
  };
}
