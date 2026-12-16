// Pruebas de lib/precio-venta.js: deben reproducir los 7 kits del Excel
// "Precios KITS Fotovoltaicos 2027 - Paneles de 590" con la lista de la migración 011.
// Uso: npm run verificar:venta
import assert from 'assert/strict';
import fs from 'fs';
import { PARAMETROS_VENTA, costoRealUnitario, precioVenta, valoresKit } from '../lib/precio-venta.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

const leer = f => fs.readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8');
// Ítems de la 011: (codigo, descripcion, categoria, costo, utilidad, iva, adicional, nota, fijo)
const lista = {};
for (const m of leer('011_precios_kits_2027.sql').matchAll(/\('((?:FO|SG)\d+)', '[^']+', '[^']+', (null|\d+)(?:::numeric)?, ([\d.]+), (true|false), (\d+)(?:::numeric)?, (?:null|'[^']*')(?:::text)?, (null|\d+)(?:::numeric)?\)/g)) {
  const [, codigo, costo, utilidad, iva, adicional, fijo] = m;
  const item = { codigo, costo_proveedor: costo === 'null' ? null : Number(costo), utilidad: Number(utilidad), lleva_iva: iva === 'true', adicional: Number(adicional) };
  item.precio_iva = item.costo_proveedor === null ? Number(fijo) : item.costo_proveedor / (1 - item.utilidad) * (item.lleva_iva ? 1.19 : 1) + item.adicional;
  lista[codigo] = item;
}
const cat = {};
for (const f of ['005_catalogo_equipos.sql']) {
  for (const m of leer(f).matchAll(/\('(panel|inversor|bateria)', '[^']+', '([^']+)', '[^']+',\s*'(\{.+?\})'/gs)) cat[m[2]] = { modelo: m[2], specs: JSON.parse(m[3]) };
}
const linea = (codigo, cantidad) => ({ codigo, cantidad, unitarioIva: lista[codigo].precio_iva, costoReal: costoRealUnitario(lista[codigo]) });

// Kits del Excel (Hoja4): paneles, inversor, batería × n, caja, soportes de 2 paneles, metros de cable; precio y utilidad del Excel
const kits = [
  ['Hogar Básico', 6, 'FO399', 'FOC-6.4K-48', 'FO366', 1, 'FO384', 3, 70, 22010000, 9533814.772222, 'FO377'],
  ['Hogar Básico 2', 9, 'FO399', 'FOC-6.4K-48', 'FO366', 1, null, 5, 80, 24550000, 10631976.422222, 'FO376'],
  ['Hogar Max', 12, 'FO399', 'FOC-6.4K-48', 'FO334', 1, null, 6, 100, 28200000, 10803214.338889, 'FO376'],
  ['Hogar Full', 14, 'FO385', 'SSE-HL8K-P2SA', 'FO366', 2, null, 7, 80, 42030000, 14837933.666503, 'FO380'],
  ['Hogar Full 2', 17, 'FO400', 'SSE-HL10K-P2SA', 'FO366', 2, null, 8.5, 90, 45430000, 16041830.879739, 'FO380'],
  ['Hogar Full +', 21, 'FO386', 'SSE-HL12K-P2SA', 'FO334', 2, null, 10.5, 110, 53010000, 18449636.674101, 'FO379'],
  ['Hogar Full ++', 30, 'FO387', 'SSE-HL15K-P2SA', 'FO334', 3, null, 15, 120, 68970000, 23661917.482108, 'FO379']
];
const credito = [24455555.555556, 26978021.978022, 30819672.131148, 45784313.72549, 49380434.782609, 57557003.257329, 74804772.234273];

kits.forEach(([nombre, paneles, codInv, modInv, codBat, nBat, , soportes, cable, precio, utilidad, caja], i) => {
  prueba(`${nombre}: precio, crédito y utilidad iguales al Excel`, () => {
    const v = valoresKit({ inversor: cat[modInv], nPaneles: paneles });
    const r = precioVenta({
      lineas: [linea('FO363', paneles), linea(codInv, 1), linea(codBat, nBat), linea(caja, 1), linea('SG101', soportes), linea('FO372', cable)],
      ...v
    });
    assert.equal(r.contado, precio);
    assert.ok(Math.abs(r.credito - credito[i]) < 0.01, `crédito ${r.credito}`);
    assert.ok(Math.abs(r.utilidad - utilidad) < 0.01, `utilidad ${r.utilidad}`);
    assert.ok(r.pctBrutoReal > r.pctUtilidad, 'el margen real (sobre costo del proveedor) es mayor que el del Excel');
    assert.deepEqual(r.sinCosto, []);
  });
});

prueba('reglas de margen por tamaño (como las fórmulas del Excel)', () => {
  assert.equal(valoresKit({ inversor: cat['FOC-6.4K-48'], nPaneles: 9 }).margen, 0.45);
  assert.equal(valoresKit({ inversor: cat['FOC-6.4K-48'], nPaneles: 12 }).margen, 0.4);
  assert.equal(valoresKit({ inversor: cat['SSE-HL8K-P2SA'], nPaneles: 9 }).margen, 0.4);
  assert.equal(valoresKit({ inversor: cat['SSE-HL8K-P2SA'], nPaneles: 14 }).margen, 0.37);
  assert.equal(valoresKit({ inversor: cat['SSE-HL12K-P2SA'], nPaneles: 16 }).margen, 0.395);
  assert.equal(valoresKit({ inversor: cat['SSE-HL15K-P2SA'], nPaneles: 30 }).margen, 0.36);
  // 2 Sosen de 12 kW con 30 paneles: 15 por inversor → margen alto
  assert.equal(valoresKit({ inversor: cat['SSE-HL12K-P2SA'], nInversores: 2, nPaneles: 30 }).margen, 0.395);
});

prueba('mano de obra, otros materiales y financiación por tamaño', () => {
  const v = valoresKit({ inversor: cat['SSE-HL10K-P2SA'], nPaneles: 25 });
  assert.equal(v.manoObra, 3339000);
  assert.equal(v.otrosMateriales, PARAMETROS_VENTA.otrosMateriales.hibrido);
  assert.equal(v.financiacion, 0.078);
  assert.equal(valoresKit({ inversor: cat['FOC-5K-48'], nPaneles: 8 }).manoObra, 1448000);
});

prueba('sin costo del proveedor (Deye) el margen real usa el precio y lo avisa', () => {
  const r = precioVenta({ lineas: [{ concepto: 'Deye 12 kW', cantidad: 1, unitarioIva: 9700000, costoReal: null }], margen: 0.4 });
  assert.deepEqual(r.sinCosto, ['Deye 12 kW']);
  assert.equal(r.costoReal, 9700000);
  assert.equal(r.contado, Math.ceil(9700000 / 0.6 / 10000) * 10000);
});

console.log(`\n${ok} pruebas correctas`);
