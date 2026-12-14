// Pruebas de lib/lista-precios.js (pegar desde Excel / CSV).
// Uso: npm run verificar:precios
import assert from 'assert/strict';
import fs from 'fs';
import { parsearLista, compararLista, exportarCSV, categoriaDe } from '../lib/lista-precios.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

// Lista sembrada en la migración 007
const sql = fs.readFileSync(new URL('../supabase/migrations/007_precios_y_aprobacion_ingenieria.sql', import.meta.url), 'utf8');
const semilla = [...sql.matchAll(/\('(FO\d+)', '([^']+)', '([^']+)', (null|\d+), (null|\d+)\)/g)].map(m => ({
  codigo: m[1], descripcion: m[2], categoria: m[3], precio: m[4] === 'null' ? null : Number(m[4]), precio_iva: m[5] === 'null' ? null : Number(m[5]), activo: true
}));

prueba('la migración trae los 49 ítems de la lista del proveedor', () => {
  assert.equal(semilla.length, 49);
  assert.equal(semilla.filter(s => s.precio === null).length, 3);
  assert.deepEqual(semilla.find(s => s.codigo === 'FO338'), { codigo: 'FO338', descripcion: 'Panel solar Luxen LNVU-585N, 585 W', categoria: 'Paneles', precio: 429000, precio_iva: 510510, activo: true });
});

prueba('la categoría automática coincide con la de la migración', () => {
  for (const s of semilla) assert.equal(categoriaDe(s.descripcion), s.categoria, s.codigo);
});

prueba('pegado desde Excel como la lista del proveedor ($ en celda aparte, título, sin precio)', () => {
  const pegado = [
    '\tPaneles Solares / Baterias / Estructuras de montaje\t\t\t\t',
    'FO334\tBateria Smart-BCT-V-48-300\t$\t6.759.000\t$\t8.043.210',
    'FO338\tPanel Solar Marca Luxen, Referencia LNVU-585N, Capacidad 585W\t$ 429.000 \t$ 510.510 ',
    'FO347\tInversor tipo off-grid 5KW\t\t\t\t',
    'FO361\tClip de conexión a tierra - GROUDING CLIP\t$\t300\t$\t357'
  ].join('\n');
  const { filas, errores } = parsearLista(pegado);
  assert.deepEqual(errores, []);
  assert.equal(filas.length, 4);
  assert.deepEqual(filas[0], { codigo: 'FO334', descripcion: 'Bateria Smart-BCT-V-48-300', categoria: 'Baterías', precio: 6759000, precio_iva: 8043210 });
  assert.equal(filas[1].precio, 429000);
  assert.equal(filas[1].descripcion, 'Panel Solar Marca Luxen, Referencia LNVU-585N, Capacidad 585W');
  assert.deepEqual([filas[2].precio, filas[2].precio_iva], [null, null]);
  assert.deepEqual([filas[3].precio, filas[3].precio_iva], [300, 357]);
});

prueba('exportar y volver a importar: sin cambios', () => {
  const csv = exportarCSV(semilla);
  assert.ok(csv.startsWith('﻿codigo;descripcion;categoria;precio_sin_iva;precio_con_iva'));
  const { filas, errores } = parsearLista(csv);
  assert.deepEqual(errores, []);
  assert.equal(filas.length, 49);
  const c = compararLista(filas, semilla);
  assert.deepEqual([c.nuevos.length, c.cambiados.length, c.iguales, c.noVienen.length], [0, 0, 49, 0]);
});

prueba('CSV con comas y comillas ("6,759,000")', () => {
  const { filas } = parsearLista('Código,Descripción,Precio,Precio con IVA\nFO334,"Batería 48 V, 300 Ah","6,759,000","8,043,210"');
  assert.deepEqual([filas[0].descripcion, filas[0].precio, filas[0].precio_iva], ['Batería 48 V, 300 Ah', 6759000, 8043210]);
});

prueba('errores: código repetido, con IVA menor que sin IVA, código raro', () => {
  const { filas, errores } = parsearLista('codigo;descripcion;precio;precio con iva\nFO1;A;100;119\nFO1;A;100;119\nFO2;B;200;150\nX X;C;1;1');
  assert.equal(filas.length, 1);
  assert.equal(errores.length, 3);
  assert.match(errores[1], /invertidas/);
});

prueba('comparar: nuevos, cambiados (antes → después) y los que no vienen', () => {
  const { filas } = parsearLista('FO338\tPanel solar Luxen LNVU-585N, 585 W\t$ 440.000\t$ 523.600\nFO999\tBreaker DC 32 A\t$ 45.000\t$ 53.550\nFO998\t\t$ 1.000\t');
  const c = compararLista(filas, semilla);
  assert.equal(c.nuevos.length, 1);
  assert.equal(c.nuevos[0].categoria, 'Protecciones');
  assert.deepEqual(c.cambiados, [{ codigo: 'FO338', cambios: { precio: [429000, 440000], precio_iva: [510510, 523600] } }]);
  assert.equal(c.noVienen.length, 48);
  assert.deepEqual(c.sinDescripcion, ['FO998']);
});

prueba('una celda vacía no borra el precio que ya existe', () => {
  const { filas } = parsearLista('FO338\tPanel solar Luxen LNVU-585N, 585 W\t\t');
  assert.equal(compararLista(filas, semilla).cambiados.length, 0);
});

console.log(`\n${ok} pruebas correctas${process.exitCode ? ' — HAY FALLAS' : ''}`);
