// =========================================================================
// Material pedido en campo: lee la lista como la escriben los técnicos en el
// grupo de viabilidades, reconoce cada material en la lista de precios y la
// compara con lo que el precio ya considera ("otros materiales" del Excel de
// kits: $652.000 con FOC, $765.000 con híbridos).
//   90m... fotovoltaico rojo        → 90 m de cable fotovoltaico rojo
//   2.... breaker de 40 amp 2 polos → 2 und
//   7 tubos .....1¹/⁴ sch 40        → 7 und de tubo 1 1/4 sch 40
//   Tranferencia 63amp              → 1 und (sin cantidad se toma 1)
//   Cable batería depende cuántas…  → cantidad por definir
// Funciones puras: sin React ni base de datos.
// =========================================================================

const SUPER = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const FRACCIONES = { '¼': '1/4', '½': '1/2', '¾': '3/4' };

/** Arregla fracciones escritas con superíndices: "1¹/⁴" → "1 1/4", "½" → "1/2". */
function fracciones(t) {
  let s = String(t);
  s = s.replace(/(\d)?([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\s*\/\s*([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, ent, a, b) => `${ent ? `${ent} ` : ''}${[...a].map(c => SUPER[c]).join('')}/${[...b].map(c => SUPER[c]).join('')}`);
  s = s.replace(/(\d)?([¼½¾])/g, (_, ent, f) => `${ent ? `${ent} ` : ''}${FRACCIONES[f]}`);
  return s;
}

/** Texto limpio de una línea (sin puntos guía ni espacios de más). */
const limpiar = t => fracciones(t).replace(/[.…·]{2,}|…/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Lee la lista. Ignora líneas vacías y el título ("Material", "Materiales").
 * @returns {Array<{ linea: string, cantidad: number|null, unidad: 'm'|'und', descripcion: string, nota: string|null }>}
 */
export function parsearMaterial(texto) {
  const salida = [];
  for (const cruda of String(texto || '').split(/\r?\n/)) {
    const linea = cruda.trim();
    if (!linea) continue;
    const t = limpiar(linea);
    if (/^(material(es)?|material pedido|pedido de material(es)?):?$/i.test(t)) continue;
    let cantidad = null;
    let unidad = 'und';
    let descripcion = t;
    // cantidad al inicio: "90m", "90 m", "2", "1,5 m", "7 tubos"
    const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(m|mts?|metros?)?(?=[\s.]|$)\s*\.*\s*(.*)$/i);
    if (m) {
      cantidad = Number(m[1].replace(',', '.'));
      if (m[2]) unidad = 'm';
      descripcion = m[3].trim();
    }
    descripcion = descripcion.replace(/^(de|del)\s+/i, '').trim();
    let nota = null;
    if (/\bdepende\b|\bseg[uú]n\b|\bpor definir\b/i.test(descripcion)) {
      cantidad = null;
      nota = 'Cantidad por definir';
    } else if (cantidad === null) {
      cantidad = 1;
      nota = 'Sin cantidad: se toma 1';
    }
    // si la descripción dice "metros", también es por metro
    if (/\b(metros?|mts?)\b/i.test(descripcion)) unidad = 'm';
    salida.push({ linea, cantidad, unidad, descripcion: descripcion || t, nota });
  }
  return salida;
}

// ------------------------------------------------------------- reconocimiento
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'y', 'en', 'x', 'por', 'un', 'una', 'und', 'unidad', 'unidades', 'm', 'mts', 'metro', 'metros', 'c', 'u']);
const DEBILES = new Set(['cable', 'caja', 'rojo', 'negro', 'blanco', 'verde', 'azul', 'amarillo', 'gris', 'tipo']);
const COLORES = new Set(['rojo', 'negro', 'blanco', 'verde', 'azul', 'amarillo', 'gris']);
const SINONIMOS = {
  tranferencia: 'transferencia',
  transferencias: 'transferencia',
  breakers: 'breaker',
  interruptor: 'breaker',
  breake: 'breaker',
  taco: 'breaker',
  tacos: 'breaker',
  solar: 'fotovoltaico',
  pv: 'fotovoltaico',
  fotovoltaica: 'fotovoltaico',
  tubos: 'tubo',
  curvas: 'curva',
  canaletas: 'canaleta',
  angulos: 'angulo',
  terminales: 'terminal',
  conectores: 'conector',
  baterias: 'bateria',
  metalica: 'metalica',
  barras: 'barraje',
  barra: 'barraje'
};

/** Palabras normalizadas: "#8" → "awg8", "40 amp" → "40a", "6 mm" → "6mm", "mc 4" → "mc4". */
export function tokens(texto) {
  let s = sinTildes(fracciones(texto));
  s = s.replace(/#\s*(\d+)/g, ' awg$1 ');
  s = s.replace(/\bmc\s*4\b/g, ' mc4 ');
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(amp|amperios|amperes|a)\b/g, (_, n) => ` ${n.replace(',', '.')}a `);
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*mm2?\b/g, (_, n) => ` ${n.replace(',', '.')}mm `);
  s = s.replace(/(\d+)\s*\/\s*(\d+)/g, '$1_$2');
  s = s.replace(/(\d)\s*\*\s*(\d)/g, '$1x$2');
  return s
    .split(/[^a-z0-9_x.]+/)
    .map(t => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)
    .map(t => SINONIMOS[t] || t)
    .filter(t => !VACIAS.has(t));
}

/** Texto normalizado para recordar el nombre que usan los técnicos. */
export const clave = texto => tokens(texto).join(' ');

const esCalibre = t => /^awg\d+$/.test(t) || /^\d+(\.\d+)?mm$/.test(t);
const esNumero = t => /\d/.test(t);

function puntaje(tl, ti) {
  const setI = new Set(ti);
  let p = 0;
  let fuerte = 0;
  for (const t of new Set(tl)) {
    if (!setI.has(t)) continue;
    if (esNumero(t)) {
      p += 2;
      fuerte++;
    } else if (DEBILES.has(t)) p += 1;
    else {
      p += 1.5;
      fuerte++;
    }
  }
  // conflictos: color distinto, calibre distinto, AC contra fotovoltaico
  const colL = tl.filter(t => COLORES.has(t));
  const colI = ti.filter(t => COLORES.has(t));
  if (colL.length && colI.length && !colL.some(c => colI.includes(c))) return 0;
  const calL = tl.filter(esCalibre);
  const calI = ti.filter(esCalibre);
  if (calL.length && calI.length && !calL.some(c => calI.includes(c))) return 0;
  // cable AC nunca es el fotovoltaico, y lo fotovoltaico solo es fotovoltaico
  if (tl.includes('ac') && ti.includes('fotovoltaico')) return 0;
  if (tl.includes('fotovoltaico') && !ti.includes('fotovoltaico')) return 0;
  return fuerte ? p : 0;
}

/**
 * Busca cada línea en la lista de precios (primero los nombres aprendidos).
 * @param lineas    salida de parsearMaterial
 * @param precios   lista_precios (se ignoran los inactivos)
 * @param alias     [{ texto, codigo }] de material_alias
 * @param preferidos códigos que ganan los empates (p. ej. el cable que usa el diseño)
 */
export function reconocer(lineas, precios = [], alias = [], preferidos = []) {
  const activos = (precios || []).filter(p => p.activo !== false);
  const porCodigo = new Map(activos.map(p => [p.codigo, p]));
  const aprendidos = new Map((alias || []).map(a => [a.texto, a.codigo]));
  const tokItems = activos.map(p => ({ p, t: tokens(`${p.descripcion} ${p.categoria || ''}`) }));
  return lineas.map(l => {
    if (l.codigo !== undefined) return { ...l, item: l.codigo ? porCodigo.get(l.codigo) || null : null };
    const k = clave(l.descripcion);
    const porAlias = aprendidos.get(k);
    if (porAlias && porCodigo.has(porAlias)) return { ...l, clave: k, codigo: porAlias, item: porCodigo.get(porAlias), como: 'aprendido' };
    const tl = tokens(l.descripcion);
    let mejor = null;
    for (const { p, t } of tokItems) {
      const s = puntaje(tl, t);
      if (s < 2.5) continue;
      const pref = preferidos.includes(p.codigo) ? 0.5 : 0;
      if (!mejor || s + pref > mejor.s) mejor = { s: s + pref, p };
    }
    return mejor ? { ...l, clave: k, codigo: mejor.p.codigo, item: mejor.p, como: 'parecido' } : { ...l, clave: k, codigo: null, item: null, como: null };
  });
}

/** Códigos del cable fotovoltaico (ya va en los materiales del diseño). */
export const CABLE_FV = new Set(['FO372', 'FO373', 'FO374', 'FO375', 'FO392', 'FO393']);

/**
 * Valor del material pedido frente a lo que el precio ya considera.
 * @param lineas      salida de reconocer (con item)
 * @param cableIncluido { FO372: metros, FO373: metros } del diseño (solo se cobra lo que pase)
 * @param considerado  "otros materiales" del precio ($652.000 FOC / $765.000 híbridos)
 */
export function valorarMaterial(lineas, { cableIncluido = {}, considerado = 0 } = {}) {
  let otros = 0;
  let cableExtra = 0;
  const pendientes = [];
  const cableFv = {};
  const detalle = lineas.map(l => {
    const unit = l.item ? Number(l.item.precio_iva ?? l.item.precio) : null;
    const total = unit !== null && Number.isFinite(unit) && l.cantidad !== null ? unit * l.cantidad : null;
    if (total === null) pendientes.push(l.linea);
    else if (CABLE_FV.has(l.codigo)) cableFv[l.codigo] = { cant: (cableFv[l.codigo]?.cant || 0) + l.cantidad, unit };
    else otros += total;
    return { ...l, unitario: unit, total, esCableFv: CABLE_FV.has(l.codigo) };
  });
  for (const [codigo, { cant, unit }] of Object.entries(cableFv)) {
    const incluido = Number(cableIncluido[codigo]) || 0;
    cableExtra += Math.max(0, cant - incluido) * unit;
  }
  const medido = otros + cableExtra;
  return { detalle, otros, cableExtra, medido, considerado, extra: Math.max(0, medido - considerado), pendientes };
}
