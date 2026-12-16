// =========================================================================
// Materiales preliminares (estructura, cable y caja combinadora).
// Reglas de la dimensionadora anterior + piezas de la lista del proveedor.
// Es un PREVIO: Ingeniería lo ajusta con la visita de campo. Funciones puras.
// =========================================================================

import { armadoAutomatico, estructuraArmado } from './armado.js';
import { costoRealUnitario } from './precio-venta.js';

export const PARAMETROS_MATERIALES = {
  techo: 'madera', // 'madera' → hanger wood · 'metal' → hanger bolt
  panelesPorFila: 8, // para el armado automático: máximo de paneles en una fila
  armado: null, // armado físico (lib/armado.js); sin armado se arma automático
  cablePorPanelM: 6, // regla anterior: 6 m de cable por panel (mitad rojo, mitad negro)
  largoRielMm: 2400,
  separacionPanelesMm: 20, // espacio del mid clamp
  sobranteRielMm: 100 // lo que sobresale el riel en cada extremo (en total)
};

// Códigos de la lista de precios del proveedor
export const CODIGOS = {
  riel: 'FO354',
  empalme: 'FO355',
  endClamp: 'FO356',
  midClamp: 'FO357',
  hangerMadera: 'FO359',
  hangerMetal: 'FO360',
  tierra: 'FO361',
  cableRojo: 'FO372',
  cableNegro: 'FO373',
  combinadora: { '1-1': 'FO378', '2-1': 'FO377', '3-1': 'FO376', '4-1': 'FO383', '5-1': 'FO384', '2-2': 'FO380', '3-3': 'FO379' }
};

/** Reparte N paneles en filas parejas de máximo `porFila` (ver lib/armado.js). */
export { repartir as filas } from './armado.js';

/**
 * Caja combinadora con las reglas de la dimensionadora anterior:
 * FOC (una entrada FV): "N a 1" con N = strings en paralelo.
 * Inversor con varios MPPT: "N a N" con N = MPPT usados (1 string por MPPT), o "N a 1" por MPPT si van 2 strings.
 */
export function cajaCombinadora(inversor, config) {
  const inv = inversor?.specs || inversor || {};
  const mppts = (config?.mppts || []).map(m => (m.strings || []).filter(Boolean)).filter(s => s.length);
  if (!mppts.length) return null;
  if (inv.familia === 'foc' || (inv.mppts || 1) === 1) {
    const n = mppts.reduce((a, s) => a + s.length, 0);
    const clave = `${Math.min(n, 5)}-1`;
    return { clave, cantidad: 1, texto: `Caja combinadora ${Math.min(n, 5)} string, 1 salida (${Math.min(n, 5)} a 1)`, nota: n > 5 ? `Hay ${n} strings: la caja más grande es de 5. Revisar.` : null };
  }
  const usados = mppts.length;
  if (mppts.every(s => s.length === 1)) {
    if (usados === 1) return { clave: '1-1', cantidad: 1, texto: 'Caja combinadora 1 string, 1 salida (1 a 1)' };
    return { clave: `${usados}-${usados}`, cantidad: 1, texto: `Caja combinadora ${usados} string, ${usados} salidas (${usados} a ${usados})` };
  }
  // dos strings en algún MPPT: una caja "2 a 1" por cada MPPT con dos strings y "1 a 1" por los de uno
  const dobles = mppts.filter(s => s.length === 2).length;
  const simples = usados - dobles;
  return {
    clave: '2-1',
    cantidad: dobles,
    texto: 'Caja combinadora 2 string, 1 salida (2 a 1)',
    adicional: simples ? { clave: '1-1', cantidad: simples, texto: 'Caja combinadora 1 string, 1 salida (1 a 1)' } : null
  };
}

/**
 * Lista de materiales preliminar (sin precios).
 * @returns {{ lineas: Array<{concepto, codigo, cantidad, unidad}>, filas: number[], notas: string[] }}
 */
export function calcularMateriales({ panel, inversor, nPaneles, config, configs, parametros = {} }) {
  const p = { ...PARAMETROS_MATERIALES, ...parametros };
  const pan = panel?.specs || panel || {};
  const n = Math.max(0, Math.round(Number(nPaneles) || 0));
  const lineas = [];
  const notas = [];
  const agregar = (concepto, codigo, cantidad, unidad = 'und') => {
    if (cantidad > 0) lineas.push({ concepto, codigo, cantidad, unidad });
  };
  if (!n) return { lineas, filas: [], notas };

  // Estructura desde el armado físico (o uno automático con filas parejas)
  const armado = p.armado?.grupos?.length ? p.armado : armadoAutomatico(n, p.panelesPorFila);
  const est = estructuraArmado(armado, pan, { largoRielMm: p.largoRielMm, separacionPanelesMm: p.separacionPanelesMm });
  const { rieles, empalmes, hangers: anclajes, endClamps: end, midClamps: mid, tierra } = est.totales;
  const reparto = est.tramos.map(t => t.paneles);
  if (est.totales.paneles !== n) notas.unshift(`El armado tiene ${est.totales.paneles} paneles y el diseño ${n}: cuádrelos antes de aprobar.`);
  const madera = p.techo !== 'metal';
  agregar('Riel metálico de 2400 mm', CODIGOS.riel, rieles);
  agregar('Empalme de riel', CODIGOS.empalme, empalmes);
  agregar(madera ? 'Hanger wood (viga de madera) + tornillo' : 'Hanger bolt (estructura metálica) + tornillo', madera ? CODIGOS.hangerMadera : CODIGOS.hangerMetal, anclajes);
  agregar('End clamp 35 mm', CODIGOS.endClamp, end);
  agregar('Mid clamp 35 mm', CODIGOS.midClamp, mid);
  agregar('Clip de conexión a tierra (en el mid clamp)', CODIGOS.tierra, tierra);

  const metros = Math.ceil(n * p.cablePorPanelM);
  agregar('Cable fotovoltaico 6 mm rojo', CODIGOS.cableRojo, Math.ceil(metros / 2), 'm');
  agregar('Cable fotovoltaico 6 mm negro', CODIGOS.cableNegro, Math.ceil(metros / 2), 'm');

  // una caja (o juego de cajas) por inversor; se suman las iguales
  const cajas = new Map();
  const sumar = (clave, texto, cantidad) => {
    const c = cajas.get(clave) || { texto, cantidad: 0 };
    c.cantidad += cantidad;
    cajas.set(clave, c);
  };
  for (const cfg of Array.isArray(configs) && configs.length ? configs : [config]) {
    const caja = cajaCombinadora(inversor, cfg);
    if (!caja) continue;
    sumar(caja.clave, caja.texto, caja.cantidad);
    if (caja.adicional) sumar(caja.adicional.clave, caja.adicional.texto, caja.adicional.cantidad);
    if (caja.nota && !notas.includes(caja.nota)) notas.push(caja.nota);
  }
  for (const [clave, c] of cajas) agregar(c.texto, CODIGOS.combinadora[clave], c.cantidad);
  if (p.estructuraAdicional) notas.push(`Requiere construir estructura: ${p.estructuraAdicional}. Se cotiza aparte.`);
  notas.push('Breakers, DPS, tubería y canaleta: aún no están en la lista de precios.');
  return { lineas, filas: reparto, notas, estructura: est };
}

/** Pone precio a líneas con código (lista de precios). */
export function costearLineas(lineas, precios) {
  const porCodigo = new Map((precios || []).filter(x => x.activo !== false).map(x => [x.codigo, x]));
  const salida = lineas.map(l => {
    const pr = l.codigo ? porCodigo.get(l.codigo) : null;
    const unit = pr?.precio ?? null;
    const unitIva = pr?.precio_iva ?? null;
    return { ...l, unitario: unit, unitarioIva: unitIva, total: unit !== null ? unit * l.cantidad : null, totalIva: unitIva !== null ? unitIva * l.cantidad : null, costoReal: costoRealUnitario(pr) };
  });
  return {
    lineas: salida,
    total: salida.reduce((a, l) => a + (l.total || 0), 0),
    totalIva: salida.reduce((a, l) => a + (l.totalIva ?? l.total ?? 0), 0),
    sinPrecio: salida.filter(l => l.total === null).map(l => l.concepto)
  };
}
