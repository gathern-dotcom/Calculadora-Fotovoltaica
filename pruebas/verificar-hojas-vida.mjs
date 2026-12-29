// Pruebas de lib/hoja-vida.js. Uso: npm run verificar:hojas
// Datos ficticios (sin clientes reales).
import assert from 'assert/strict';
import {
  describirCambio,
  diffHoja,
  equiposDesdeProyecto,
  estadoHoja,
  faltantes,
  fallasRepetidas,
  garantias,
  proximoPreventivo,
  resumenSemanal,
  sumarMeses
} from '../lib/hoja-vida.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

const HOY = '2026-12-28';
const base = over => ({
  cliente: 'Cliente Prueba',
  ubicacion: 'Tarqui',
  estado_instalacion: 'cerrada',
  fecha_instalacion: '2026-12-03',
  paneles: { marca: 'Luxen', modelo: 'LNVU-585N', potencia_w: 585, cantidad: 12, garantia_anos: 15 },
  strings: [
    { id: 's1', n: 1, paneles: 6, tension_v: 259.2, corriente_a: 9 },
    { id: 's2', n: 2, paneles: 6, tension_v: 259.2, corriente_a: 9 }
  ],
  seriales: [],
  inversores: [{ id: 'i1', marca: 'Sosen', serial: '8303009525102300004' }],
  baterias: [
    { id: 'b1', marca: 'FOC Energy', serial: '10A01704' },
    { id: 'b2', marca: 'FOC Energy', serial: '10A01709' }
  ],
  ...over
});

prueba('sumarMeses respeta fin de mes', () => {
  assert.equal(sumarMeses('2026-08-31', 6), '2027-02-28');
  assert.equal(sumarMeses('2026-12-03', 6), '2027-06-03');
  assert.equal(sumarMeses('2026-12-28', -12), '2025-12-28');
});

prueba('equipos desde el diseño aprobado (Sosen 10 kW, 17 paneles, 2 baterías)', () => {
  const e = equiposDesdeProyecto({
    parametros: {
      ingenieria: {
        estado: 'aprobado', panel: 'LNVU-590N', inversor: 'SSE-HL10K-P2SA', nInversores: 1, bateria: 'LC230-512', nBaterias: 2,
        resumen: { totalPaneles: 17, strings: [[[8], [9], []]] }
      }
    }
  });
  assert.equal(e.paneles.marca, 'Luxen');
  assert.equal(e.paneles.cantidad, 17);
  assert.equal(e.paneles.garantia_anos, 15);
  assert.deepEqual(e.strings.map(s => [s.n, s.mppt, s.paneles]), [[1, 1, 8], [2, 2, 9]]);
  assert.equal(e.seriales.length, 17);
  assert.equal(e.seriales.filter(s => s.string === 2).length, 9);
  assert.equal(e.inversores.length, 1);
  assert.equal(e.inversores[0].garantia_anos, 5);
  assert.equal(e.baterias.length, 2);
  assert.equal(e.baterias[0].tension_v, 51.2);
  assert.equal(e.baterias[0].ah, 230);
  assert.equal(e.baterias[0].kwh, 11.7);
  assert.equal(e.baterias[0].garantia_anos, 5);
  assert.ok(new Set([...e.seriales, ...e.strings].map(x => x.id)).size === 17 + 2, 'ids únicos');
});

prueba('equipos desde el kit cuando no hay diseño (FOC 6,4 kW: garantía 3 años)', () => {
  const e = equiposDesdeProyecto({ parametros: {} }, { panel_w: 590, paneles: 6, inversor: 'FOC Energy 6,4 kW · 48 V', inversor_kw: 6.4, baterias: 1, kwh_bateria: 11.7 });
  assert.equal(e.inversores[0].marca, 'FOC Energy');
  assert.equal(e.inversores[0].garantia_anos, 3);
  assert.equal(e.strings[0].paneles, 6);
  assert.equal(e.baterias.length, 1);
  assert.equal(equiposDesdeProyecto({ parametros: {} }), null);
});

prueba('Falla repetida: baterías descargadas dos veces', () => {
  const iv = [
    { fecha: '2026-12-03', tipo: 'instalacion', observacion: 'Puesta en marcha' },
    { fecha: '2026-12-05', tipo: 'correctivo', observacion: 'Baterías descargadas', fallo: true, que_fallo: ['baterias'], resuelta: true },
    { fecha: '2026-12-20', tipo: 'correctivo', observacion: 'Baterías descargadas', fallo: true, que_fallo: ['baterias'], resuelta: true }
  ];
  const r = fallasRepetidas(iv, HOY);
  assert.equal(r.length, 1);
  assert.equal(r[0].veces, 2);
  const e = estadoHoja(base(), iv, HOY);
  assert.equal(e.nivel, 'falla');
  assert.equal(e.etiqueta, 'Falla repetida');
});

prueba('Falla abierta con sistema apagado manda sobre todo', () => {
  const iv = [{ fecha: '2026-12-20', tipo: 'correctivo', observacion: 'No enciende', fallo: true, que_fallo: ['inversor'], sistema_apagado: true, resuelta: false }];
  const e = estadoHoja(base(), iv, HOY);
  assert.equal(e.etiqueta, 'Sistema apagado');
  assert.equal(e.abiertas.length, 1);
});

prueba('Una intervención anulada no cuenta', () => {
  const iv = [{ fecha: '2026-12-20', tipo: 'correctivo', observacion: 'Error de registro', fallo: true, que_fallo: ['inversor'], resuelta: false, anulada: true }];
  assert.equal(estadoHoja(base(), iv, HOY).nivel, 'ok');
});

prueba('Preventivo cada 6 meses desde el último preventivo o la instalación', () => {
  const h = base({ fecha_instalacion: '2026-03-10' });
  assert.equal(proximoPreventivo(h, []), '2026-09-10');
  assert.equal(proximoPreventivo(h, [{ fecha: '2026-09-15', tipo: 'preventivo' }]), '2027-03-15');
  // un correctivo no reinicia el conteo
  assert.equal(proximoPreventivo(h, [{ fecha: '2026-11-01', tipo: 'correctivo' }]), '2026-09-10');
  const e = estadoHoja(h, [], HOY);
  assert.equal(e.nivel, 'alerta');
  assert.equal(e.etiqueta, 'Preventivo vencido');
  const p = estadoHoja(base({ fecha_instalacion: '2026-07-05' }), [], HOY);
  assert.equal(p.etiqueta, 'Preventivo próximo');
  assert.equal(p.diasPreventivo, 8);
});

prueba('Garantías: FOC 3 años por vencer, Luxen 15', () => {
  const h = base({ fecha_instalacion: '2024-01-20', inversores: [{ id: 'i1', marca: 'FOC Energy', serial: 'X' }] });
  const g = garantias(h, HOY);
  const inv = g.find(x => x.equipo.startsWith('Inversor'));
  assert.equal(inv.vence, '2027-01-20');
  assert.equal(inv.dias, 23);
  assert.equal(g.find(x => x.equipo.startsWith('Paneles')).vence, '2039-01-20');
  assert.equal(g.find(x => x.equipo.startsWith('2 baterías')).anos, 5);
  const e = estadoHoja(h, [{ fecha: '2026-12-01', tipo: 'preventivo' }], HOY);
  assert.equal(e.etiqueta, 'Garantía por vencer');
});

prueba('Faltantes: seriales y medidas', () => {
  const h = base({
    strings: [{ id: 's1', n: 1, paneles: 6 }, { id: 's2', n: 2, paneles: 6, tension_v: 250, corriente_a: 9 }],
    inversores: [{ id: 'i1', serial: '1' }, { id: 'i2', serial: '' }],
    seriales: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, serial: i < 2 ? 'A' : '' }))
  });
  const f = faltantes(h).map(x => x.texto);
  assert.deepEqual(f, ['el serial de 1 inversor', '10 seriales de paneles', 'las medidas de 1 string']);
  assert.deepEqual(estadoHoja(base({ estado_instalacion: 'por_instalar', inversores: [{ id: 'x' }] }), [], HOY).faltantes, []);
});

prueba('Diferencias y texto del historial (igual que la base de datos)', () => {
  const a = base();
  const b = { ...a, baterias: [a.baterias[0], { ...a.baterias[1], serial: '10A02241' }, { id: 'b3', marca: 'FOC Energy', serial: 'N1' }], notas: 'Revisar BMS' };
  const d = diffHoja(a, b);
  assert.equal(d.length, 3);
  const textos = d.map(describirCambio);
  assert.ok(textos.includes('Notas: (vacío) → Revisar BMS'), textos.join(' | '));
  assert.ok(textos.includes('Batería 2 · N° de serie: 10A01709 → 10A02241'), textos.join(' | '));
  assert.ok(textos.includes('Se agregó batería: serial N1'), textos.join(' | '));
  assert.deepEqual(diffHoja(a, { ...a }), []);
  assert.equal(
    describirCambio({ seccion: 'intervenciones', tipo: 'cambio', campo: 'resuelta', antes: false, despues: true, fecha_intervencion: '2026-12-05' }),
    'Intervención del 5 dic 2026 · Resuelta: No → Sí'
  );
});

prueba('Resumen del lunes: secciones, orden y nombres seguros para Telegram', () => {
  assert.equal(resumenSemanal([{ ...base(), intervenciones: [{ fecha: '2026-12-03', tipo: 'instalacion' }] }], HOY, 'https://x'), null);
  const hojas = [
    { ...base({ cliente: 'Finca <El Roble>' }), intervenciones: [{ fecha: '2026-12-20', tipo: 'correctivo', observacion: 'Baterías descargadas', fallo: true, que_fallo: ['baterias'], sistema_apagado: true, resuelta: false }] },
    { ...base({ cliente: 'Ana Prueba', ubicacion: 'La Plata', fecha_instalacion: '2026-05-12' }), intervenciones: [] },
    { ...base({ cliente: 'Luis Prueba', estado_instalacion: 'en_instalacion', seriales: [{ id: 'p', serial: '' }] }), intervenciones: [] }
  ];
  const l = resumenSemanal(hojas, '2027-01-04', 'https://app/hojas').join('\n');
  assert.ok(l.startsWith('🔧 <b>Hojas de vida · lunes 4 de enero</b>'), l);
  assert.ok(l.includes('⚠️ <b>Fallas abiertas (1)</b>\n• Finca &lt;El Roble&gt; (Tarqui): Baterías descargadas, sistema apagado, desde el 20 dic'), l);
  assert.ok(l.includes('📅 <b>Preventivos vencidos (1)</b>\n• Ana Prueba (La Plata): venció el 12 nov'), l);
  assert.ok(l.includes('📝 <b>Instalaciones sin completar (1)</b>\n• Luis Prueba (Tarqui): falta 1 serial de paneles'), l);
  assert.ok(l.indexOf('Fallas abiertas') < l.indexOf('Preventivos vencidos'));
  assert.ok(l.endsWith('Ver todo: https://app/hojas'));
  assert.ok(!l.includes('Garantías'), 'sección vacía no aparece');
});

console.log(`\n${ok} pruebas correctas`);
