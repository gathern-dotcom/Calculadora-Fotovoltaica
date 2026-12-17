// Pruebas de lib/material-pedido.js y del precio con kit + extras. Uso: npm run verificar:material
import assert from 'assert/strict';
import { clave, parsearMaterial, reconocer, tokens, valorarMaterial } from '../lib/material-pedido.js';
import { precioVenta } from '../lib/precio-venta.js';
import { disenoIgualAlKit } from '../lib/propuesta.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

// Mensaje real del grupo de viabilidades (diciembre 2026)
const GRUPO = `Material

90m... fotovoltaico rojo
90m... fotovoltaico negro

45m...... de cable ac #8 blanco
90m.... Cable ac #8 rojo
90m... Cable ac #8 negro
70m....cable ac #10 verde
Tranferencia 63amp
Caja de 4 circuitos
2.... breaker de 40 amp 2 polos
Caja metálica 20*20*15
4.... canaleta de 60 *40
5.... angulos de 60*40
10.... Terminal de ojo #8
Cable batería depende cuántas van se van a instalar
Terminal de cobre depende baterías
7 tubos .....1¹/⁴ sch 40
3 curvas ....1¹/⁴ sch 40
12 tubos ....1¹/² sch 40
4 curvas ....1¹/² sch 40
1.. barraje de neutro #8
Mc 4`;

prueba('lee las 21 líneas del grupo con cantidad y unidad', () => {
  const l = parsearMaterial(GRUPO);
  assert.equal(l.length, 21);
  assert.deepEqual([l[0].cantidad, l[0].unidad, l[0].descripcion], [90, 'm', 'fotovoltaico rojo']);
  assert.deepEqual([l[2].cantidad, l[2].unidad, l[2].descripcion], [45, 'm', 'cable ac #8 blanco']);
  assert.deepEqual([l[6].cantidad, l[6].descripcion, l[6].nota], [1, 'Tranferencia 63amp', 'Sin cantidad: se toma 1']);
  assert.deepEqual([l[8].cantidad, l[8].unidad, l[8].descripcion], [2, 'und', 'breaker de 40 amp 2 polos']);
  assert.equal(l[9].descripcion, 'Caja metálica 20*20*15');
  assert.deepEqual([l[12].cantidad, l[12].descripcion], [10, 'Terminal de ojo #8']);
  assert.deepEqual([l[13].cantidad, l[13].nota], [null, 'Cantidad por definir']);
  assert.deepEqual([l[15].cantidad, l[15].descripcion], [7, 'tubos 1 1/4 sch 40']);
  assert.deepEqual([l[17].cantidad, l[17].descripcion], [12, 'tubos 1 1/2 sch 40']);
  assert.deepEqual([l[19].cantidad, l[19].descripcion], [1, 'barraje de neutro #8']);
  assert.equal(l[20].descripcion, 'Mc 4');
});

prueba('normaliza calibres, amperios y fracciones', () => {
  assert.deepEqual(tokens('Cable ac #8 rojo'), ['cable', 'ac', 'awg8', 'rojo']);
  assert.deepEqual(tokens('breaker de 40 amp 2 polos'), ['breaker', '40a', '2', 'polos']);
  assert.deepEqual(tokens('Tranferencia 63amp'), ['transferencia', '63a']);
  assert.equal(clave('7 tubos 1 1/4 sch 40'), '7 tubo 1 1_4 sch 40');
  assert.deepEqual(tokens('Mc 4'), ['mc4']);
});

const precios = [
  { codigo: 'FO372', descripcion: 'Cable fotovoltaico 6 mm rojo', categoria: 'Cable', precio_iva: 4779.34, activo: true },
  { codigo: 'FO373', descripcion: 'Cable fotovoltaico 6 mm negro', categoria: 'Cable', precio_iva: 4779.34, activo: true },
  { codigo: 'FO374', descripcion: 'Cable fotovoltaico 10 mm rojo', categoria: 'Cable', precio_iva: 9850.23, activo: true },
  { codigo: 'FO393', descripcion: 'Cable fotovoltaico 4 mm rojo', categoria: 'Cable', precio_iva: 3227.88, activo: true },
  { codigo: 'SG102', descripcion: 'Cable de batería 200 A', categoria: 'Cable', precio_iva: 45764.43, activo: true },
  { codigo: 'SG201', descripcion: 'Cable AC #8 THHN', categoria: 'Cable', precio_iva: 6200, activo: true },
  { codigo: 'SG202', descripcion: 'Breaker 2 polos 40 A', categoria: 'Protecciones', precio_iva: 38000, activo: true },
  { codigo: 'FO999', descripcion: 'Viejo', categoria: 'Otros', precio_iva: 1, activo: false }
];

prueba('reconoce el cable fotovoltaico (prefiere el del diseño) y no lo confunde con el AC', () => {
  const r = reconocer(parsearMaterial(GRUPO), precios, [], ['FO372', 'FO373']);
  assert.equal(r[0].codigo, 'FO372');
  assert.equal(r[1].codigo, 'FO373');
  assert.equal(r[3].codigo, 'SG201'); // cable ac #8 rojo → AC #8, nunca fotovoltaico rojo
  assert.equal(r[5].codigo, null); // #10 verde: no hay en la lista
  assert.equal(r[8].codigo, 'SG202');
  assert.equal(r[6].codigo, null); // transferencia: sin precio todavía
});

prueba('los nombres aprendidos ganan', () => {
  const alias = [{ texto: clave('Tranferencia 63amp'), codigo: 'SG202' }];
  const r = reconocer(parsearMaterial('Tranferencia 63amp'), precios, alias);
  assert.equal(r[0].codigo, 'SG202');
  assert.equal(r[0].como, 'aprendido');
});

prueba('valora: cable FV solo lo que pase del diseño; el resto contra lo considerado', () => {
  const r = reconocer(parsearMaterial('90m... fotovoltaico rojo\n90m... fotovoltaico negro\n90m Cable ac #8 rojo\n2 breaker 40 amp 2 polos\nTranferencia 63amp'), precios, [], ['FO372', 'FO373']);
  const v = valorarMaterial(r, { cableIncluido: { FO372: 51, FO373: 51 }, considerado: 765000 });
  assert.equal(Math.round(v.cableExtra), Math.round(2 * 39 * 4779.34));
  assert.equal(Math.round(v.otros), 90 * 6200 + 2 * 38000);
  assert.equal(Math.round(v.medido), Math.round(2 * 39 * 4779.34 + 90 * 6200 + 2 * 38000));
  assert.equal(Math.round(v.extra), Math.round(v.medido - 765000));
});

prueba('kit sin cambios: precio del kit; con extras sube con el margen y desplazamiento', () => {
  const lineas = [{ cantidad: 1, unitarioIva: 25000000, costoReal: 20000000 }];
  const base = { lineas, otrosMateriales: 765000, manoObra: 2607000, margen: 0.37, financiacion: 0.08 };
  const sinExtras = precioVenta({ ...base, kit: { precio: 45430000, otrosIncluidos: 765000 } });
  assert.equal(sinExtras.contado, 45430000);
  const conMaterial = precioVenta({ ...base, otrosMateriales: 1065000, kit: { precio: 45430000, otrosIncluidos: 765000 } });
  assert.equal(conMaterial.contado, Math.ceil((45430000 + 300000 / 0.63) / 10000) * 10000); // 45.910.000
  const conViaje = precioVenta({ ...base, desplazamiento: 250000, kit: { precio: 45430000, otrosIncluidos: 765000 } });
  assert.equal(conViaje.contado, 45680000);
  assert.ok(Math.abs(conViaje.utilidad - (sinExtras.utilidad + 250000 - 250000 * 0.017 - 0)) < 260000);
  // material medido por debajo de lo incluido: el precio no baja
  assert.equal(precioVenta({ ...base, otrosMateriales: 500000, kit: { precio: 45430000, otrosIncluidos: 765000 } }).contado, 45430000);
});

prueba('a la medida: el desplazamiento se suma sin margen', () => {
  const lineas = [{ cantidad: 1, unitarioIva: 10000000, costoReal: 8000000 }];
  const a = precioVenta({ lineas, otrosMateriales: 0, manoObra: 0, margen: 0.4 });
  const b = precioVenta({ lineas, otrosMateriales: 0, manoObra: 0, margen: 0.4, desplazamiento: 300000 });
  assert.equal(b.contado, Math.ceil((10000000 / 0.6 + 300000) / 10000) * 10000);
  assert.equal(b.desplazamiento, 300000);
});

prueba('diseño igual al kit', () => {
  const kit = { paneles: 17, panel_w: 590, inversor: 'Híbrido Sosen 10 kW · 48 V', inversor_kw: 10, baterias: 2, kwh_bateria: 11.7 };
  assert.ok(disenoIgualAlKit({ panel: 'LNVU-590N', inversor: 'SSE-HL10K-P2SA', nPaneles: 17, nInversores: 1, bateria: 'LC230-512', nBaterias: 2 }, kit));
  assert.ok(!disenoIgualAlKit({ panel: 'LNVU-590N', inversor: 'SSE-HL10K-P2SA', nPaneles: 18, nInversores: 1, bateria: 'LC230-512', nBaterias: 2 }, kit));
  assert.ok(!disenoIgualAlKit({ panel: 'LNVU-590N', inversor: 'SSE-HL12K-P2SA', nPaneles: 17, nInversores: 1, bateria: 'LC230-512', nBaterias: 2 }, kit));
});

console.log(`\n${ok} pruebas correctas`);
