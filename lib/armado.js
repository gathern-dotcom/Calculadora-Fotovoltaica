// =========================================================================
// Armado físico de paneles sobre el techo.
// Un armado tiene uno o varios grupos (caras del techo); cada grupo es una
// cuadrícula de filas × columnas donde cada celda tiene panel o está vacía.
// Los paneles seguidos en una fila forman un TRAMO: lleva sus 2 líneas de riel.
//
// Reglas de instalación Sinergy (diciembre 2026):
//  - 2 líneas de riel por tramo; rieles de 2400 mm (en vertical alcanzan para 2 paneles).
//  - Empalme (splice) donde se unen dos rieles de la misma línea.
//  - 2 hangers por riel (bolt en estructura metálica, wood en vigas de madera).
//  - 2 mid clamps entre cada par de paneles (uno por riel); el clip de tierra va en el mid clamp.
//  - 4 end clamps por tramo (2 por riel).
// Funciones puras: sin React ni base de datos.
// =========================================================================

export const REGLAS_ARMADO = {
  largoRielMm: 2400,
  separacionPanelesMm: 20, // espacio del mid clamp
  separacionFilasMm: 50, // espacio entre filas (variable por grupo)
  hangersPorRiel: 2,
  midPorUnion: 2,
  endPorTramo: 4,
  tierraPorMid: 1
};

const entero = (v, min = 0) => Math.max(min, Math.round(Number(v) || 0));

/** Largo y ancho del panel en mm (por defecto los LUXEN de 2382 × 1134). */
export function medidasPanel(panel) {
  const s = panel?.specs || panel || {};
  return { largo: Number(s.largo_mm) || 2382, ancho: Number(s.ancho_mm) || 1134 };
}

/** Medida del panel a lo largo del riel y a lo alto de la fila, según la orientación. */
export function medidasEnGrupo(panel, orientacion) {
  const m = medidasPanel(panel);
  return orientacion === 'horizontal' ? { aLoLargo: m.largo, aLoAlto: m.ancho } : { aLoLargo: m.ancho, aLoAlto: m.largo };
}

export function nuevoGrupo({ filas = 1, columnas = 4, orientacion = 'vertical', nombre = 'Arreglo', lleno = true } = {}) {
  const f = entero(filas, 1);
  const c = entero(columnas, 1);
  return { nombre, orientacion, separacionFilasMm: REGLAS_ARMADO.separacionFilasMm, celdas: Array.from({ length: f }, () => Array(c).fill(Boolean(lleno))) };
}

/** Reparte N paneles en filas parejas de máximo `porFila`. */
export function repartir(n, porFila) {
  const k = entero(porFila, 1);
  const total = entero(n);
  const cantidad = Math.ceil(total / k);
  if (!cantidad) return [];
  const base = Math.floor(total / cantidad);
  const extra = total % cantidad;
  return Array.from({ length: cantidad }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Armado de partida: un grupo en vertical con filas parejas de máximo `porFila`. */
export function armadoAutomatico(n, porFila = 8, orientacion = 'vertical') {
  const reparto = repartir(n, porFila);
  if (!reparto.length) return { grupos: [nuevoGrupo({ filas: 1, columnas: entero(porFila, 1), orientacion, nombre: 'Techo principal', lleno: false })] };
  const columnas = Math.max(...reparto);
  const g = nuevoGrupo({ filas: reparto.length, columnas, orientacion, nombre: 'Techo principal', lleno: false });
  g.celdas = reparto.map(k => Array.from({ length: columnas }, (_, i) => i < k));
  return { grupos: [g] };
}

/** Normaliza un armado guardado (celdas rectangulares, valores booleanos). */
export function normalizarArmado(armado) {
  const grupos = (armado?.grupos || []).filter(g => Array.isArray(g?.celdas) && g.celdas.length);
  return {
    grupos: grupos.map(g => {
      const columnas = Math.max(1, ...g.celdas.map(f => f.length));
      return {
        nombre: g.nombre || 'Arreglo',
        orientacion: g.orientacion === 'horizontal' ? 'horizontal' : 'vertical',
        separacionFilasMm: Number.isFinite(Number(g.separacionFilasMm)) ? Math.max(0, Number(g.separacionFilasMm)) : REGLAS_ARMADO.separacionFilasMm,
        celdas: g.celdas.map(f => Array.from({ length: columnas }, (_, i) => Boolean(f[i])))
      };
    })
  };
}

export function contarPaneles(armado) {
  return (armado?.grupos || []).reduce((a, g) => a + g.celdas.reduce((b, f) => b + f.filter(Boolean).length, 0), 0);
}

/** Tramos de una fila: paneles seguidos (un hueco parte la fila). */
export function tramosDeFila(fila) {
  const tramos = [];
  let desde = null;
  fila.forEach((hay, i) => {
    if (hay && desde === null) desde = i;
    if (!hay && desde !== null) {
      tramos.push({ desde, paneles: i - desde });
      desde = null;
    }
  });
  if (desde !== null) tramos.push({ desde, paneles: fila.length - desde });
  return tramos;
}

/** Rieles de 2400 mm que necesita UNA línea de riel de un tramo. */
export function rielesPorLinea(paneles, aLoLargoMm, reglas = REGLAS_ARMADO) {
  if (!paneles) return 0;
  const largo = paneles * aLoLargoMm + (paneles - 1) * reglas.separacionPanelesMm;
  return Math.ceil(largo / reglas.largoRielMm);
}

/**
 * Estructura del armado: tramos con sus rieles, y totales de cada pieza.
 * @returns {{ grupos: Array, tramos: Array, totales: {paneles, rieles, empalmes, hangers, endClamps, midClamps, tierra}, areaM2: number }}
 */
export function estructuraArmado(armado, panel, reglas = REGLAS_ARMADO) {
  const r = { ...REGLAS_ARMADO, ...reglas };
  const totales = { paneles: 0, rieles: 0, empalmes: 0, hangers: 0, endClamps: 0, midClamps: 0, tierra: 0 };
  const tramos = [];
  let areaM2 = 0;
  const grupos = normalizarArmado(armado).grupos.map((g, gi) => {
    const { aLoLargo, aLoAlto } = medidasEnGrupo(panel, g.orientacion);
    const columnas = g.celdas[0].length;
    const anchoMm = columnas * aLoLargo + (columnas - 1) * r.separacionPanelesMm;
    const altoMm = g.celdas.length * aLoAlto + (g.celdas.length - 1) * g.separacionFilasMm;
    const propios = [];
    g.celdas.forEach((fila, fi) => {
      for (const t of tramosDeFila(fila)) {
        const porLinea = rielesPorLinea(t.paneles, aLoLargo, r);
        const tramo = {
          grupo: gi,
          fila: fi,
          desde: t.desde,
          paneles: t.paneles,
          largoMm: t.paneles * aLoLargo + (t.paneles - 1) * r.separacionPanelesMm,
          rielesPorLinea: porLinea,
          rieles: 2 * porLinea,
          empalmes: 2 * (porLinea - 1),
          hangers: 2 * porLinea * r.hangersPorRiel,
          endClamps: r.endPorTramo,
          midClamps: r.midPorUnion * (t.paneles - 1)
        };
        tramo.tierra = tramo.midClamps * r.tierraPorMid;
        propios.push(tramo);
        tramos.push(tramo);
        totales.paneles += t.paneles;
        for (const k of ['rieles', 'empalmes', 'hangers', 'endClamps', 'midClamps', 'tierra']) totales[k] += tramo[k];
      }
    });
    const paneles = propios.reduce((a, t) => a + t.paneles, 0);
    areaM2 += (paneles * aLoLargo * aLoAlto) / 1e6;
    return { ...g, aLoLargo, aLoAlto, anchoMm, altoMm, paneles, tramos: propios };
  });
  return { grupos, tramos, totales, areaM2: Math.round(areaM2 * 10) / 10 };
}

/** Texto corto del armado para el asesor. */
export function resumenArmado(est) {
  if (!est?.tramos.length) return 'Sin paneles en el armado';
  return est.grupos
    .filter(g => g.paneles)
    .map(g => `${g.nombre}: ${g.tramos.map(t => t.paneles).join(' + ')} paneles en ${g.orientacion}, ${(g.anchoMm / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} × ${(g.altoMm / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} m`)
    .join('; ');
}
