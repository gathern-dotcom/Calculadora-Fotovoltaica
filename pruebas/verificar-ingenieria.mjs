// Pruebas de lib/ingenieria.js con los equipos reales de la migración 005.
// Uso: npm run verificar:ingenieria
import assert from 'assert/strict';
import fs from 'fs';
import { rangoSerie, validarStrings, sugerirStrings, validarBaterias, sugerirBaterias, panelEnCondiciones, equiposDelKit, cambiosFrenteAKit, costoEquipos, dimensionarPreliminar } from '../lib/ingenieria.js';
import { dimensionarV5 } from '../lib/motor-v5.js';

// Arma el catálogo con las migraciones 005 y 006, igual que queda en producción
const leer = f => fs.readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
const cat = {};
for (const f of ['005_catalogo_equipos.sql', '006_baterias_reglas_sinergy.sql']) {
  const sql = leer(f);
  for (const m of sql.matchAll(/\('(panel|inversor|bateria)', '[^']+', '([^']+)', '[^']+',\s*'(\{.+?\})'/gs)) {
    cat[m[2]] = { tipo: m[1], modelo: m[2], specs: JSON.parse(m[3]), activo: true };
  }
  for (const m of sql.matchAll(/specs = specs \|\| '(\{[^']+\})'::jsonb[\s\S]*?modelo = '([^']+)'/g)) Object.assign(cat[m[2]].specs, JSON.parse(m[1]));
  for (const m of sql.matchAll(/set activo = false\s+where tipo = 'bateria' and modelo in \(([^)]+)\)/g)) {
    for (const mod of m[1].match(/'[^']+'/g)) cat[mod.slice(1, -1)].activo = false;
  }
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

prueba('catálogo de las migraciones (6 paneles, 7 inversores, 9 baterías; 5 inactivas)', () => {
  const t = Object.values(cat).reduce((a, e) => ({ ...a, [e.tipo]: (a[e.tipo] || 0) + 1 }), {});
  assert.deepEqual(t, { panel: 6, inversor: 7, bateria: 9 });
  assert.deepEqual(Object.values(cat).filter(e => !e.activo).map(e => e.modelo).sort(), ['LC100-256', 'LC100-512', 'LC230-256', 'LC300-256', 'LC300-512-280']);
  assert.equal(cat['LC230-512'].specs.p_recomendada_w, 5100);
  assert.equal(cat['LC300-512-314'].specs.p_recomendada_w, 7500);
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

const F3 = cat['FOC-3K-24'];
const B12 = cat['FOC-12V-200AH'];
const B12g = cat['FOC-12V-300AH'];
const B11 = cat['LC230-512'];
const B16 = cat['LC300-512-314'];

prueba('24 V: 2 baterías de 12,8 V en serie → un grupo, 5,12 kWh, válido', () => {
  const r = validarBaterias(F3, B12, 2);
  assert.equal(r.valido, true);
  assert.equal(r.serie, 2);
  assert.equal(r.grupos, 1);
  assert.equal(r.kwh, 5.12);
  assert.ok(!r.avisos.some(a => a.nivel !== 'info'));
});

prueba('24 V: 3 baterías de 12 V → corregir (van de a 2); 4 → confirmar (regla: siempre 2)', () => {
  assert.equal(validarBaterias(F3, B12, 3).valido, false);
  const r = validarBaterias(F3, B12, 4);
  assert.equal(r.valido, true);
  assert.ok(r.avisos.some(a => a.nivel === 'confirmar' && /siempre 2/.test(a.texto)));
});

prueba('48 V con baterías de 12 V → corregir (regla Sinergy)', () => {
  const r = validarBaterias(S10, B12, 4);
  assert.equal(r.valido, false);
  assert.match(r.avisos[0].texto, /51,2 V/);
});

prueba('LC de 25,6 V en 48 V → corregir (no se pueden poner en serie)', () => {
  assert.equal(validarBaterias(S10, cat['LC230-256'], 2).valido, false);
});

prueba('48 V: potencia recomendada por batería (5,1 / 7,5 kW) contra la cotización', () => {
  const ok2 = validarBaterias(cat['SSE-HL12K-P2SA'], B16, 2, { potenciaW: 12000 });
  assert.equal(ok2.pBanco, 15000);
  assert.ok(!ok2.avisos.some(a => a.nivel === 'confirmar'));
  const poco = validarBaterias(cat['SSE-HL12K-P2SA'], B16, 2, { potenciaW: 16000 });
  assert.ok(poco.avisos.some(a => a.nivel === 'confirmar' && /agregue baterías/.test(a.texto)));
  const info = validarBaterias(S15, B11, 1);
  assert.ok(info.avisos.some(a => a.nivel === 'info' && /5,1 kW.*15 kW/.test(a.texto)));
});

prueba('energía del banco menor a la cotizada → confirmar', () => {
  const r = validarBaterias(S10, B11, 1, { energiaKwh: 16 });
  assert.ok(r.avisos.some(a => a.nivel === 'confirmar' && /16 kWh/.test(a.texto)));
  assert.ok(validarBaterias(S10, B11, 1, 16).avisos.some(a => /16 kWh/.test(a.texto)), 'acepta el número directo');
});

prueba('sin regla de potencia: se compara la corriente (estimada en FOC)', () => {
  const r = validarBaterias(F64, { specs: { kwh_util: 5, v_nominal: 48, i_descarga_max: 100 } }, 1);
  assert.equal(r.iInversor, 148);
  assert.ok(r.avisos.some(a => /estimado/.test(a.texto)));
});

const activas = Object.values(cat).filter(e => e.tipo === 'bateria');
const soloActivas = activas.filter(e => e.activo);
prueba('sugerir 24 V: siempre 2 de 12 V, la menor que cubra la energía', () => {
  assert.deepEqual(((s) => [s.bateria.modelo, s.cantidad])(sugerirBaterias(F3, activas, { energiaKwh: 4 })), ['FOC-12V-200AH', 2]);
  assert.deepEqual(((s) => [s.bateria.modelo, s.cantidad])(sugerirBaterias(F3, activas, { energiaKwh: 6 })), ['FOC-12V-300AH', 2]);
  assert.deepEqual(((s) => [s.bateria.modelo, s.cantidad])(sugerirBaterias(F3, activas, { energiaKwh: 12 })), ['FOC-12V-300AH', 2]);
});

prueba('sugerir 48 V: máx(energía, potencia), menos baterías y menos sobrante', () => {
  const s = sugerirBaterias(S10, activas, { energiaKwh: 20, potenciaW: 9000 });
  assert.deepEqual([s.bateria.modelo, s.cantidad], ['LC230-512', 2]);
  const p = sugerirBaterias(S15, soloActivas, { energiaKwh: 10, potenciaW: 14000 });
  assert.deepEqual([p.bateria.modelo, p.cantidad], ['LC300-512-314', 2]);
  assert.ok(!activas.filter(b => !b.activo).some(b => b.modelo === s.bateria.modelo));
});

// ---------- Los 10 kits del Excel v5 contra el catálogo ----------
const kitsExcel = JSON.parse(fs.readFileSync(new URL('./kits-excel-v5.json', import.meta.url)));
const conMarca = Object.values(cat).map(e => ({ ...e, marca: e.modelo.startsWith('FOC') ? 'FOC Energy' : e.modelo.startsWith('SSE') ? 'Sosen' : e.modelo.startsWith('L') && e.tipo === 'panel' ? 'LUXEN' : 'LC' }));
prueba('cada kit del Excel encuentra panel, inversor y batería en el catálogo', () => {
  for (const k of kitsExcel) {
    const e = equiposDelKit(k, conMarca);
    assert.ok(e.panel && e.inversor && e.bateria, `Kit ${k.codigo}`);
    assert.equal(e.inversor.specs.potencia_w, Math.round(k.inversor_kw * 1000), `Kit ${k.codigo} inversor`);
    assert.ok(Math.abs(e.bateria.specs.kwh_util - k.kwh_bateria) < 0.5, `Kit ${k.codigo} batería ${e.bateria.modelo}`);
    assert.ok(validarBaterias(e.inversor, e.bateria, k.baterias).valido, `Kit ${k.codigo} banco válido`);
  }
});
prueba('kits de 590 W usan el panel de 585 W y lo avisan', () => {
  const e = equiposDelKit(kitsExcel.find(k => k.codigo === '06'), conMarca);
  assert.equal(e.panel.modelo, 'LNVU-585N');
  assert.deepEqual(e.panelAproximado, { cotizado: 590, usado: 585 });
});
prueba('kits aprobados (03–10) tienen una conexión de strings válida', () => {
  for (const k of kitsExcel.filter(k => Number(k.codigo) >= 3)) {
    const e = equiposDelKit(k, conMarca);
    const s = sugerirStrings(e.panel, e.inversor, k.paneles, C5);
    assert.ok(s && s.exacto && s.resultado.valido, `Kit ${k.codigo}`);
  }
});

// ---------- Cambios frente a la cotización y costos ----------
const k08 = kitsExcel.find(k => k.codigo === '08');
const eq08 = { ...equiposDelKit(k08, conMarca), config: { mppts: [{ strings: [9] }, { strings: [8] }] } };
eq08.panel = { ...eq08.panel, nombre: 'LUXEN 625 W' };
eq08.inversor = { ...eq08.inversor, nombre: 'Sosen híbrido 10 kW', marca: 'Sosen' };
eq08.bateria = { ...eq08.bateria, nombre: 'LFP 51,2 V 11,78 kWh' };

prueba('sin cambios frente al kit → lo dice; equipos finales legibles', () => {
  const r = cambiosFrenteAKit(k08, eq08);
  assert.deepEqual(r.cambios, ['Sin cambios de equipos frente al Kit 08.']);
  assert.equal(r.equipos[0], '17 paneles LUXEN 625 W (10,63 kWp)');
  assert.equal(r.equipos[3], 'Conexión: MPPT 1: 9 · MPPT 2: 8');
});

prueba('cambios de paneles, inversor y baterías', () => {
  const otro = { ...eq08, panel: { nombre: 'LUXEN 585 W', specs: P585.specs }, nPaneles: 18,
    inversor: { nombre: 'Sosen híbrido 12 kW', marca: 'Sosen', specs: cat['SSE-HL12K-P2SA'].specs },
    bateria: { nombre: 'LFP 16 kWh', specs: B16.specs }, nBaterias: 2 };
  const r = cambiosFrenteAKit(k08, otro);
  assert.equal(r.cambios.length, 3);
  assert.equal(r.cambios[0], 'Paneles: 17 × 625 W (10,63 kWp) → 18 × 585 W (10,53 kWp)');
  assert.match(r.cambios[1], /Inversor: Híbrido Sosen 10 kW · 48 V → Sosen híbrido 12 kW/);
  assert.equal(r.cambios[2], 'Baterías: 2 × 11,7 kWh (23,4 kWh) → 2 × 16,08 kWh (32,15 kWh)');
  assert.equal(JSON.stringify(r).includes('$'), false, 'sin precios');
});

prueba('cotización a la medida → Ingeniería define los equipos', () => {
  assert.match(cambiosFrenteAKit(null, eq08).cambios[0], /a la medida/);
});

prueba('costo de equipos con la lista de precios; avisa lo que no tiene precio', () => {
  const precios = [{ codigo: 'FO390', precio: 390900, precio_iva: 390900 }, { codigo: 'FO400', precio: 7485500, precio_iva: 7485500 }, { codigo: 'FO366', precio: 5284000, precio_iva: 6287960 }];
  const eq = { panel: { nombre: 'P', codigo_precio: 'FO390' }, nPaneles: 17, inversor: { nombre: 'I', codigo_precio: 'FO400' }, bateria: { nombre: 'B', codigo_precio: 'FO366' }, nBaterias: 2 };
  const c = costoEquipos(eq, precios);
  assert.equal(c.total, 17 * 390900 + 7485500 + 2 * 5284000);
  assert.equal(c.totalIva, 17 * 390900 + 7485500 + 2 * 6287960);
  assert.deepEqual(c.sinPrecio, []);
  const sin = costoEquipos({ ...eq, inversor: { nombre: 'Sin código' } }, precios);
  assert.deepEqual(sin.sinPrecio, ['Sin código']);
});

// ---------- Dimensionamiento preliminar desde el consumo ----------
const catalogo = Object.values(cat).map(e => ({ ...e, nombre: e.modelo, fuente: e.modelo === 'LNVU-590N' ? 'experiencia' : 'ficha' }));
const casos = JSON.parse(fs.readFileSync(new URL('./casos-excel-v5.json', import.meta.url)));
prueba('preliminar para los 30 casos del Excel: conexión válida, paneles e inversor suficientes', () => {
  let unoSolo = 0;
  for (const [i, c] of casos.entries()) {
    const r = dimensionarV5(c.entrada, kitsExcel);
    const d = dimensionarPreliminar(r, catalogo, C5);
    assert.ok(d && d.panel && d.inversor && d.nPaneles > 0, `caso ${i}`);
    const v = validarStrings(d.panel, d.inversor, d.config, C5);
    assert.ok(v.valido, `caso ${i}: ${v.avisos.map(a => a.texto).join(' | ')}`);
    assert.equal(v.totalPaneles, d.nPaneles, `caso ${i}`);
    const necesarios = Math.ceil((r.kwpNecesario * 1000) / d.panel.specs.pmax - 1e-9);
    const alcanza = !d.notas.some(n => /no alcanza/.test(n));
    const pReq = Math.max(r.inversorMinKw * 1000, r.cargaContinua);
    const cabeEnUno = pReq <= 15000 && necesarios * 625 <= 22500;
    assert.equal(alcanza, cabeEnUno, `caso ${i}: requiere ${pReq} W y ${necesarios} paneles`);
    if (alcanza) {
      unoSolo++;
      assert.ok(d.nPaneles >= necesarios, `caso ${i}: ${d.nPaneles} < ${necesarios}`);
      assert.ok(d.inversor.specs.potencia_w >= Math.max(r.inversorMinKw * 1000, r.cargaContinua), `caso ${i} inversor`);
    }
    if (d.bateria) assert.ok(validarBaterias(d.inversor, d.bateria, d.nBaterias).valido, `caso ${i} baterías`);
  }
  assert.ok(unoSolo > 0);
});

prueba('preliminar: consumo del Kit 08 da 625 W y un Sosen; uno chico da FOC con 2 de 12 V o 48 V', () => {
  const r = dimensionarV5({ ...casos[0].entrada, meses: [600, 620, 580, 610, 600, 590], equipos: [] }, kitsExcel);
  const d = dimensionarPreliminar(r, catalogo, C5);
  assert.equal(d.panel.modelo, 'LNDT-625N', 'el de mayor potencia con ficha');
  assert.ok(d.nPaneles >= Math.ceil(r.kwpNecesario * 1000 / 625 - 1e-9));
  const chico = dimensionarPreliminar({ kwpNecesario: 1.5, inversorMinKw: 1, cargaContinua: 800, bateriaNominal: 4 }, catalogo, C5);
  assert.equal(chico.inversor.modelo, 'FOC-3K-24');
  assert.deepEqual([chico.bateria.modelo, chico.nBaterias], ['FOC-12V-200AH', 2]);
  assert.equal(chico.nPaneles, 4, '3 paneles con strings de 2 → 4');
});

prueba('preliminar: consumo enorme → el inversor mayor y nota de varios inversores; trifásico avisa', () => {
  const d = dimensionarPreliminar({ kwpNecesario: 40, inversorMinKw: 20, cargaContinua: 20000, bateriaNominal: 60 }, catalogo, C5, { trifasico: true });
  assert.equal(d.inversor.modelo, 'SSE-HL15K-P2SA');
  assert.ok(validarStrings(d.panel, d.inversor, d.config, C5).valido);
  assert.ok(d.notas.some(n => /varios inversores/.test(n)));
  assert.ok(d.notas.some(n => /trifásico/.test(n)));
});

console.log(`\n${ok} pruebas correctas${process.exitCode ? ' — HAY FALLAS' : ''}`);
