// Pruebas de lib/materiales.js (estructura, cable y caja combinadora preliminares).
// Uso: npm run verificar:materiales
import assert from 'assert/strict';
import fs from 'fs';
import { filas, cajaCombinadora, calcularMateriales, costearLineas, CODIGOS } from '../lib/materiales.js';
import { armadoAutomatico, contarPaneles, estructuraArmado, nuevoGrupo, rielesPorLinea, tramosDeFila } from '../lib/armado.js';
import { sugerirStrings } from '../lib/ingenieria.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

// Catálogo y precios desde las migraciones
const leer = f => fs.readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
const cat = {};
for (const f of ['005_catalogo_equipos.sql', '006_baterias_reglas_sinergy.sql', '007_precios_y_aprobacion_ingenieria.sql']) {
  for (const m of leer(f).matchAll(/\('(panel|inversor|bateria)', '[^']+', '([^']+)', '[^']+',\s*'(\{.+?\})'/gs)) cat[m[2]] = { modelo: m[2], specs: JSON.parse(m[3]) };
}
const precios = [...leer('007_precios_y_aprobacion_ingenieria.sql').matchAll(/\('(FO\d+)', '[^']+', '[^']+', (null|\d+), (null|\d+)\)/g)]
  .map(m => ({ codigo: m[1], precio: m[2] === 'null' ? null : Number(m[2]), precio_iva: m[3] === 'null' ? null : Number(m[3]) }));
const C5 = { tMin: 5, tCeldaMax: 70 };

prueba('filas parejas de máximo 8 paneles', () => {
  assert.deepEqual(filas(17, 8), [6, 6, 5]);
  assert.deepEqual(filas(8, 8), [8]);
  assert.deepEqual(filas(30, 8), [8, 8, 7, 7]);
  assert.deepEqual(filas(0, 8), []);
});

// Kits de la dimensionadora anterior (lib/constants.js): paneles, inversor y su caja combinadora
const anteriores = [
  [4, 'FOC-3K-24', '2-1'], [6, 'FOC-3K-24', '3-1'], [6, 'FOC-5K-48', '3-1'], [8, 'FOC-5K-48', '4-1'], [9, 'FOC-6.4K-48', '3-1'],
  [12, 'FOC-6.4K-48', '4-1'], [14, 'SSE-HL8K-P2SA', '2-2'], [17, 'SSE-HL10K-P2SA', '2-2'], [21, 'SSE-HL12K-P2SA', '3-3'], [27, 'SSE-HL15K-P2SA', '3-3']
];
prueba('caja combinadora igual a la de la dimensionadora anterior en sus 10 kits', () => {
  for (const [n, inv, esperada] of anteriores) {
    const i = cat[inv].specs;
    // FOC: strings de la regla (como los armaba la dimensionadora anterior, aunque pase del máximo); Sosen: sugerencia
    const config = i.familia === 'foc' ? { mppts: [{ strings: Array(n / i.serie).fill(i.serie) }] } : sugerirStrings(cat['LNDT-625N'], cat[inv], n, C5).config;
    assert.equal(cajaCombinadora(cat[inv], config).clave, esperada, `${n} paneles ${inv}: ${JSON.stringify(config.mppts.map(m => m.strings))}`);
  }
});

prueba('dos strings en un MPPT del Sosen → cajas 2 a 1 y 1 a 1', () => {
  const c = cajaCombinadora(cat['SSE-HL12K-P2SA'], { mppts: [{ strings: [8, 8] }, { strings: [8] }, { strings: [] }] });
  assert.deepEqual([c.clave, c.cantidad, c.adicional.clave, c.adicional.cantidad], ['2-1', 1, '1-1', 1]);
});

prueba('Kit 08 (17 × 625 W, techo de madera): estructura, cable y caja', () => {
  const s = sugerirStrings(cat['LNDT-625N'], cat['SSE-HL10K-P2SA'], 17, C5);
  const m = calcularMateriales({ panel: cat['LNDT-625N'], inversor: cat['SSE-HL10K-P2SA'], nPaneles: 17, config: s.config });
  const q = Object.fromEntries(m.lineas.map(l => [l.codigo, l.cantidad]));
  assert.deepEqual(m.filas, [6, 6, 5]);
  assert.equal(q[CODIGOS.riel], 18);
  assert.equal(q[CODIGOS.empalme], 12);
  assert.equal(q[CODIGOS.hangerMadera], 36); // 2 por riel
  assert.equal(q[CODIGOS.hangerMetal], undefined);
  assert.equal(q[CODIGOS.endClamp], 12);
  assert.equal(q[CODIGOS.midClamp], 28);
  assert.equal(q[CODIGOS.tierra], 28); // uno en cada mid clamp
  assert.equal(q[CODIGOS.cableRojo], 51);
  assert.equal(q[CODIGOS.cableNegro], 51);
  assert.equal(q[CODIGOS.combinadora['2-2']], 1);
});

prueba('techo metálico usa hanger bolt; estructura adicional queda como nota', () => {
  const m = calcularMateriales({ panel: cat['LNDT-625N'], inversor: cat['FOC-5K-48'], nPaneles: 6, config: { mppts: [{ strings: [2, 2, 2] }] }, parametros: { techo: 'metal', estructuraAdicional: 'pérgola en el patio' } });
  assert.ok(m.lineas.some(l => l.codigo === CODIGOS.hangerMetal));
  assert.ok(!m.lineas.some(l => l.codigo === CODIGOS.hangerMadera));
  assert.ok(m.notas.some(n => /pérgola/.test(n)));
  assert.ok(m.lineas.some(l => l.codigo === CODIGOS.combinadora['3-1']));
});

prueba('dos inversores: una caja por inversor (2 × "2 a 2")', () => {
  const cfg = { mppts: [{ strings: [10] }, { strings: [10] }, { strings: [] }] };
  const m = calcularMateriales({ panel: cat['LNDT-625N'], inversor: cat['SSE-HL10K-P2SA'], nPaneles: 40, configs: [cfg, cfg] });
  const caja = m.lineas.find(l => l.codigo === CODIGOS.combinadora['2-2']);
  assert.equal(caja.cantidad, 2);
  assert.equal(m.lineas.find(l => l.codigo === CODIGOS.tierra).cantidad, 70); // 5 filas de 8: 14 mid clamps cada una
});

prueba('todos los códigos de materiales existen en la lista de precios y tienen precio', () => {
  const codigos = [CODIGOS.riel, CODIGOS.empalme, CODIGOS.endClamp, CODIGOS.midClamp, CODIGOS.hangerMadera, CODIGOS.hangerMetal, CODIGOS.tierra, CODIGOS.cableRojo, CODIGOS.cableNegro, ...Object.values(CODIGOS.combinadora)];
  for (const c of codigos) assert.ok(precios.find(p => p.codigo === c && p.precio !== null), c);
});

prueba('costeo con la lista: Kit 08 en madera', () => {
  const s = sugerirStrings(cat['LNDT-625N'], cat['SSE-HL10K-P2SA'], 17, C5);
  const m = calcularMateriales({ panel: cat['LNDT-625N'], inversor: cat['SSE-HL10K-P2SA'], nPaneles: 17, config: s.config });
  const c = costearLineas(m.lineas, precios);
  const esperado = 18 * 59000 + 12 * 8200 + 36 * 8200 + 12 * 2200 + 28 * 2100 + 28 * 300 + 102 * 5400 + 586900;
  assert.equal(c.total, esperado);
  assert.deepEqual(c.sinPrecio, []);
});

// ===== Armado físico (reglas de los instaladores, diciembre 2026) =====
const P625 = cat['LNDT-625N'];
const armado = (filasCeldas, orientacion = 'vertical') => ({ grupos: [{ ...nuevoGrupo({ orientacion }), celdas: filasCeldas }] });

prueba('vertical: un riel de 2400 mm alcanza para 2 paneles', () => {
  assert.equal(rielesPorLinea(1, 1134), 1);
  assert.equal(rielesPorLinea(2, 1134), 1);
  assert.equal(rielesPorLinea(3, 1134), 2);
  assert.equal(rielesPorLinea(4, 1134), 2);
});

prueba('horizontal: un riel por panel (3 paneles = 7.186 mm caben en 3 rieles)', () => {
  assert.equal(rielesPorLinea(1, 2382), 1);
  assert.equal(rielesPorLinea(2, 2382), 2);
  assert.equal(rielesPorLinea(3, 2382), 3);
  assert.equal(rielesPorLinea(4, 2278), 4);
});

prueba('2 paneles en vertical: 2 rieles, 4 hangers, 2 mid, 2 tierra, 4 end, sin empalmes', () => {
  const e = estructuraArmado(armado([[true, true]]), P625);
  assert.deepEqual(e.totales, { paneles: 2, rieles: 2, empalmes: 0, hangers: 4, endClamps: 4, midClamps: 2, tierra: 2 });
});

prueba('fila de 6 en vertical: 3 rieles por línea, 4 empalmes, 12 hangers, 10 mid', () => {
  const e = estructuraArmado(armado([Array(6).fill(true)]), P625);
  assert.deepEqual(e.totales, { paneles: 6, rieles: 6, empalmes: 4, hangers: 12, endClamps: 4, midClamps: 10, tierra: 10 });
});

prueba('un hueco parte la fila en dos tramos (cada uno con sus end clamps)', () => {
  assert.deepEqual(tramosDeFila([true, true, false, true, true, true]), [{ desde: 0, paneles: 2 }, { desde: 3, paneles: 3 }]);
  const e = estructuraArmado(armado([[true, true, false, true, true, true]]), P625);
  assert.equal(e.tramos.length, 2);
  assert.equal(e.totales.endClamps, 8);
  assert.equal(e.totales.midClamps, 2 + 4);
  assert.equal(e.totales.rieles, 2 * 1 + 2 * 2);
});

prueba('dos grupos con distinta orientación se suman', () => {
  const a = { grupos: [{ ...nuevoGrupo({ orientacion: 'vertical' }), celdas: [[true, true, true, true]] }, { ...nuevoGrupo({ orientacion: 'horizontal' }), celdas: [[true, true], [true, true]] }] };
  const e = estructuraArmado(a, P625);
  assert.equal(contarPaneles(a), 8);
  assert.equal(e.totales.rieles, 2 * 2 + 2 * (2 * 2)); // vertical 4 → 2/línea; horizontal 2 filas de 2 → 2/línea
  assert.equal(e.totales.hangers, 2 * e.totales.rieles);
  assert.equal(e.grupos[1].anchoMm, 2 * 2382 + 20);
});

prueba('armado automático: filas parejas y el material sale del armado guardado', () => {
  const a = armadoAutomatico(17, 8);
  assert.equal(contarPaneles(a), 17);
  assert.deepEqual(a.grupos[0].celdas.map(f => f.filter(Boolean).length), [6, 6, 5]);
  const propio = armado([Array(9).fill(true), Array(8).fill(true)]);
  const m = calcularMateriales({ panel: P625, inversor: cat['SSE-HL10K-P2SA'], nPaneles: 17, config: { mppts: [{ strings: [9] }, { strings: [8] }] }, parametros: { armado: propio } });
  assert.deepEqual(m.filas, [9, 8]);
  assert.equal(m.lineas.find(l => l.codigo === CODIGOS.riel).cantidad, 2 * 5 + 2 * 4);
});

prueba('armado con paneles distintos al diseño deja una nota', () => {
  const m = calcularMateriales({ panel: P625, inversor: cat['SSE-HL10K-P2SA'], nPaneles: 17, config: { mppts: [{ strings: [8] }] }, parametros: { armado: armado([Array(8).fill(true)]) } });
  assert.ok(/armado tiene 8 paneles y el diseño 17/.test(m.notas[0]));
});

console.log(`\n${ok} pruebas correctas${process.exitCode ? ' — HAY FALLAS' : ''}`);
