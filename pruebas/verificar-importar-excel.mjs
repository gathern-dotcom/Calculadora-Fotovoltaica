// Pruebas del importador de hojas de vida en Excel (v1.2). Uso: npm run verificar:importar
// El archivo de prueba tiene el formato real con datos ficticios.
import assert from 'assert/strict';
import { readFileSync } from 'fs';
import { aplicarMarcas, erroresPendientes, fechaExcel, leerHojaVidaExcel } from '../lib/importar-hoja-excel.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

const buf = readFileSync(new URL('./fixtures/hoja-vida-v1.2-ficticia.xlsx', import.meta.url));
const d = leerHojaVidaExcel(buf, { archivo: 'prueba.xlsx', clientesExistentes: ['CLIENTE ficticio uno'] });
const textos = d.avisos.map(a => `${a.nivel}: ${a.texto}`);

prueba('Fechas de Excel: número de serie y texto dd/mm/aaaa', () => {
  assert.equal(fechaExcel(46359).fecha, '2026-12-03');
  assert.deepEqual(fechaExcel('14/05/2026'), { fecha: '2026-05-14', eraTexto: true });
  assert.equal(fechaExcel('31/02/2026').fecha, null);
  assert.equal(fechaExcel('').fecha, null);
});

prueba('Información general', () => {
  assert.equal(d.cliente, 'Cliente Ficticio Uno');
  assert.equal(d.ubicacion, 'Municipio Prueba');
  assert.equal(d.fecha_instalacion, '2026-12-03');
  assert.equal(d.paneles.cantidad, 12);
  assert.equal(d.paneles.potencia_w, 585);
  assert.equal(d.tipo_sistema, 'Híbrido (con red)');
  assert.ok(textos.some(t => t.includes('Ya existe una hoja de vida para "Cliente Ficticio Uno"')), 'aviso de duplicado');
});

prueba('Strings: medidas tomadas de las entradas DC del inversor', () => {
  assert.equal(d.strings.length, 2);
  assert.deepEqual(d.strings.map(s => [s.n, s.paneles, s.tension_v, s.corriente_a, s.radiacion, s.temperatura, s.condicion]), [
    [1, 6, 259.2, 9, 288, 24, 'nuevo'],
    [2, 6, 259.2, 9, 288, 24, 'nuevo']
  ]);
  assert.ok(textos.some(t => t.includes('se tomaron de las entradas DC del inversor (2 strings)')));
});

prueba('Inversor: la fila sin N° ni serial es otra entrada, no otro inversor', () => {
  assert.equal(d.inversores.length, 1);
  const i = d.inversores[0];
  assert.equal(i.serial, 'INV-PRUEBA-0001');
  assert.deepEqual([i.dc_v, i.dc_a, i.ac_in_v, i.ac_in_a, i.ac_out_v, i.ac_out_a], [259.2, 9, 220, 9, 220, 12]);
  assert.ok(textos.some(t => t.includes('La fila 51 de inversores no tiene N° ni serial')));
});

prueba('Baterías', () => {
  assert.equal(d.baterias.length, 2);
  assert.deepEqual(d.baterias.map(b => [b.tension_v, b.ah, b.kwh, b.ciclos, b.tecnologia, b.serial, b.vida_util]), [
    [48, 300, 15, 0, 'LiFePO4', 'BAT-PRUEBA-01', 15],
    [48, 300, 15, 0, 'LiFePO4', 'BAT-PRUEBA-02', 15]
  ]);
});

prueba('Estructura: sin las filas vacías del formato', () => {
  assert.deepEqual(d.estructura.map(e => [e.tipo, e.cantidad]), [
    ['Riel', 12], ['Hanger Bolt', 24], ['End Clamp', 8], ['Mid Clamp', 20], ['Splice Rail', 8], ['Clip', 20]
  ]);
});

prueba('Cableado y protecciones', () => {
  assert.deepEqual(d.cableado.map(c => [c.tipo, c.calibre, c.capacidad, c.longitud, c.cantidad]), [
    ['PV Rojo', '10', null, 30, null],
    ['PV Negro', '10', null, 30, null],
    ['Cableado', '8', null, 73, null],
    ['Cableado', '10', null, 24, null],
    ['Caja DC', '2 a 2', null, null, null],
    ['Breaker', null, '63A', null, null],
    ['Cable Batt', '1', null, 2, null],
    ['Term. Cobre', null, null, null, 4]
  ]);
});

prueba('Intervenciones: falla, apagado y fecha anterior a la instalación', () => {
  assert.equal(d.intervenciones.length, 2);
  const [a, b] = d.intervenciones;
  assert.equal(a.fecha, '2026-05-14');
  assert.match(a.problema, /anterior a la instalación/);
  assert.equal(b.fecha, '2026-12-05');
  assert.equal(b.problema, null);
  assert.deepEqual([b.tipo, b.fallo, b.que_fallo, b.sistema_apagado, b.observacion], ['correctivo', true, ['baterias'], true, 'Baterias Descargadas']);
  assert.ok(textos.some(t => t.startsWith('error: Intervención de la fila 81')));
  assert.deepEqual(erroresPendientes(d), ['Intervención "Baterias Descargadas": fecha anterior a la instalación.']);
  // Corregir la fecha o no importarla deja el archivo listo
  assert.deepEqual(erroresPendientes({ ...d, intervenciones: [{ ...a, fecha: '2026-12-14' }, b] }), []);
  assert.deepEqual(erroresPendientes({ ...d, intervenciones: [{ ...a, importar: false }, b] }), []);
});

prueba('Seriales de paneles (hoja "Seriales")', () => {
  assert.deepEqual(d.seriales.map(s => [s.string, s.serial, s.proveedor, s.rayones, s.condicion]), [
    [1, 'PAN-PRUEBA-001', 'Proveedor X', false, 'nuevo'],
    [1, 'PAN-PRUEBA-002', 'Proveedor X', true, 'usado']
  ]);
});

prueba('Evidencias: la imagen bajo "Evidencias" entra; el logo del encabezado no', () => {
  assert.equal(d.imagenes.length, 1);
  assert.equal(d.imagenes[0].descripcion, 'Tablero general');
  assert.equal(d.imagenes[0].tipo, 'image/png');
  assert.ok(d.imagenes[0].datos.length > 50);
});

prueba('Marcas elegidas en la revisión → garantías de Sinergy', () => {
  const m = aplicarMarcas(d, { panel: 'Luxen', inversor: 'FOC Energy', bateria: 'FOC Energy', modeloInversor: 'FOC 6,4 kW' });
  assert.equal(m.paneles.garantia_anos, 15);
  assert.equal(m.inversores[0].garantia_anos, 3);
  assert.equal(m.inversores[0].modelo, 'FOC 6,4 kW');
  assert.equal(m.baterias[1].garantia_anos, 5);
  assert.equal(d.inversores[0].marca, null, 'no cambia el original');
  assert.equal(aplicarMarcas(d, { inversor: 'Otra marca' }).inversores[0].garantia_anos, null);
});

prueba('Un archivo que no es del formato se rechaza con un mensaje claro', () => {
  assert.throws(() => leerHojaVidaExcel(new Uint8Array([1, 2, 3])), /./);
});

console.log(`\n${ok} pruebas correctas`);
