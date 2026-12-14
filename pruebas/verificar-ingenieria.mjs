// Pruebas de lib/ingenieria.js con los equipos reales de la migración 005.
// Uso: npm run verificar:ingenieria
import assert from 'assert/strict';
import fs from 'fs';
import { rangoSerie, validarStrings, sugerirStrings, validarBaterias, panelEnCondiciones } from '../lib/ingenieria.js';

// Lee el catálogo directamente del SQL para probar con los mismos datos que van a producción
const sql = fs.readFileSync(new URL('../supabase/migrations/005_catalogo_equipos.sql', import.meta.url), 'utf8');
const cat = {};
for (const m of sql.matchAll(/\('(panel|inversor|bateria)', '[^']+', '([^']+)', '[^']+',\s*'(\{.+?\})'/gs)) {
  cat[m[2]] = { tipo: m[1], modelo: m[2], specs: JSON.parse(m[3]) };
}
const P585 = cat['LNVU-585N'];
const P625 = cat['LNDT-625N'];
const S8 = cat['SSE-HL8K-P2SA'];
const S10 = cat['SSE-HL10K-P2SA'];
const S15 = cat['SSE-HL15K-P2SA'];
const F5 = cat['FOC-5K-48'];
const F64 = cat['FOC-6.4K-48'];
const C5 = { tMin: 5, tCeldaMax: 70 };

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};
const niveles = r => r.avisos.map(a => a.nivel);
const cfg = (...mppts) => ({ mppts: mppts.map(strings => ({ strings })) });

prueba('catálogo leído de la migración (6 paneles, 7 inversores, 7 baterías)', () => {
  const t = Object.values(cat).reduce((a, e) => ({ ...a, [e.tipo]: (a[e.tipo] || 0) + 1 }), {});
  assert.deepEqual(t, { panel: 6, inversor: 7, bateria: 7 });
});

prueba('585 W con Sosen a 5 °C: de 4 a 9 paneles por string', () => {
  const r = rangoSerie(P585, S10, C5);
  assert.equal(r.max, 9);
  assert.equal(r.min, 4);
  assert.equal(rangoSerie(P585, S15, C5).minPotenciaPlena, 6);
});

prueba('625 W con Sosen a 5 °C y a 0 °C: hasta 10 por string', () => {
  assert.equal(rangoSerie(P625, S10, C5).max, 10);
  assert.equal(rangoSerie(P625, S10, { tMin: 0, tCeldaMax: 70 }).max, 10);
});

prueba('10 × 585 W en un string → corregir (543 V > 525 V)', () => {
  const r = validarStrings(P585, S10, cfg([10]), C5);
  assert.equal(r.valido, false);
  assert.match(r.avisos[0].texto, /543 V.*525 V/);
  assert.equal(r.filas[0].vocMax, 542.9);
});

prueba('9 × 585 W en un string → válido; solo avisa que el inversor queda grande', () => {
  const r = validarStrings(P585, S10, cfg([9]), C5);
  assert.equal(r.valido, true);
  assert.deepEqual(niveles(r), ['info']);
  assert.match(r.avisos[0].texto, /inversor queda grande/);
  assert.deepEqual(niveles(validarStrings(P585, S10, cfg([9], [9]), C5)), []);
});

prueba('dos strings de 585 W en el mismo MPPT → recorte (confirmar), no error', () => {
  const r = validarStrings(P585, S10, cfg([8, 8]), C5);
  assert.equal(r.valido, true);
  assert.ok(r.avisos.some(a => a.nivel === 'confirmar' && /recorta/.test(a.texto)));
  assert.equal(r.filas[0].imp, 27.1);
});

prueba('strings distintos en el mismo MPPT → corregir', () => {
  const r = validarStrings(P625, S10, cfg([8, 7]), C5);
  assert.equal(r.valido, false);
});

prueba('3 strings en un MPPT del Sosen → corregir', () => {
  assert.equal(validarStrings(P625, S10, cfg([5, 5, 5]), C5).valido, false);
});

prueba('string de 2 paneles en Sosen → corregir (bajo el arranque)', () => {
  assert.equal(validarStrings(P585, S10, cfg([2]), C5).valido, false);
});

prueba('15 kW con strings de 4 → aviso de potencia plena (info)', () => {
  const r = validarStrings(P585, S15, cfg([4], [4], [4]), C5);
  assert.equal(r.valido, true);
  assert.ok(r.avisos.some(a => a.nivel === 'info' && /195 V/.test(a.texto)));
});

prueba('más paneles de los que admite el inversor → corregir', () => {
  const r = validarStrings(P585, S8, cfg([9, 9], [9], [], ), C5);
  assert.equal(r.totalPaneles, 27);
  assert.ok(r.avisos.some(a => a.nivel === 'corregir' && /kWp/.test(a.texto)));
});

prueba('Kit 08 (17 × 625 W, Sosen 10 kW): sugerencia válida y exacta', () => {
  const s = sugerirStrings(P625, S10, 17, C5);
  assert.ok(s && s.exacto);
  assert.equal(s.resultado.totalPaneles, 17);
  assert.equal(s.resultado.valido, true);
  assert.equal(s.resultado.avisos.filter(a => a.nivel === 'confirmar').length, 0);
});

prueba('Kit 10 (30 × 625 W, Sosen 15 kW): 3 strings de 10', () => {
  const s = sugerirStrings(P625, S15, 30, C5);
  assert.deepEqual(s.config.mppts.map(m => m.strings), [[10], [10], [10]]);
});

prueba('24 × 585 W en Sosen 12 kW: usa 2 strings por MPPT sin pasar de 9', () => {
  const s = sugerirStrings(P585, cat['SSE-HL12K-P2SA'], 24, C5);
  assert.ok(s.resultado.valido);
  assert.ok(s.config.mppts.every(m => m.strings.every(n => n <= 9)));
});

prueba('pocos paneles: se usa el MPPT 1 primero', () => {
  const s = sugerirStrings(cat['LNDT-605N'], S8, 10, C5);
  assert.deepEqual(s.config.mppts.map(m => m.strings), [[10], [], []]);
});

prueba('imposible por potencia (25 × 585 W en 8 kW) → sin sugerencia', () => {
  assert.equal(sugerirStrings(P585, S8, 25, C5), null);
});

prueba('FOC 6,4 kW: regla de 3 en serie; ficha de 150 V queda como info', () => {
  const r = validarStrings(P585, F64, cfg([3, 3, 3, 3]), C5);
  assert.equal(r.valido, true);
  assert.ok(r.avisos.some(a => a.nivel === 'info' && /150 V/.test(a.texto)));
  assert.ok(r.avisos.some(a => a.nivel === 'confirmar' && /kWp/.test(a.texto)), '12 × 585 W = 7,02 kWp > 6,4');
  assert.equal(validarStrings(P585, F64, cfg([2, 2]), C5).valido, false);
  assert.equal(validarStrings(P585, F64, cfg([3, 3, 3, 3, 3]), C5).valido, false, 'más de 12 paneles');
});

prueba('FOC 5 kW: 7 paneles → propone 8 (strings de 2)', () => {
  const s = sugerirStrings(P585, F5, 7, C5);
  assert.equal(s.paneles, 8);
  assert.equal(s.exacto, false);
  assert.deepEqual(s.config.mppts[0].strings, [2, 2, 2, 2]);
});

prueba('temperatura: Voc sube con frío, Vmp baja con calor', () => {
  const e = panelEnCondiciones(P585, C5);
  assert.ok(Math.abs(e.vocFrio - 54.285) < 0.01);
  assert.ok(Math.abs(e.vmpCaliente - 37.6) < 0.1);
});

prueba('baterías: 1 × LC230 en Sosen 15 kW limita potencia; 2 no', () => {
  const b = cat['LC230-512'];
  const uno = validarBaterias(S15, b, 1);
  assert.ok(uno.avisos.some(a => a.nivel === 'confirmar' && /10,2 kW/.test(a.texto)));
  const dos = validarBaterias(S15, b, 2, 20);
  assert.deepEqual(dos.avisos, []);
  assert.equal(dos.kwh, 23.55);
});

prueba('baterías: 24 V en inversor de 48 V → corregir; energía insuficiente → confirmar', () => {
  assert.equal(validarBaterias(S10, cat['LC230-256'], 2).valido, false);
  const r = validarBaterias(S10, cat['LC230-512'], 1, 16);
  assert.ok(r.avisos.some(a => /16 kWh/.test(a.texto)));
});

prueba('baterías con FOC: corriente estimada por potencia', () => {
  const r = validarBaterias(F64, cat['LC100-512'], 1);
  assert.equal(r.iInversor, 148);
  assert.ok(r.avisos.some(a => /estimado/.test(a.texto)));
});

console.log(`\n${ok} pruebas correctas${process.exitCode ? ' — HAY FALLAS' : ''}`);
