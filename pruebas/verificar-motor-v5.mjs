// Compara lib/motor-v5.js contra 30 escenarios recalculados con el Excel
// "Calculadora_Fotovoltaica_Sinergy_2027_v5" original (LibreOffice).
// Uso: npm run verificar:motor   → debe terminar en "30/30 casos idénticos al Excel".
// Se corre con las correcciones apagadas, porque el Excel no las tiene.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dimensionarV5 } from '../lib/motor-v5.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const kits = JSON.parse(fs.readFileSync(path.join(dir, 'kits-excel-v5.json')));
const casos = JSON.parse(fs.readFileSync(path.join(dir, 'casos-excel-v5.json')));
const cerca = (a, b) =>
  a === null || a === undefined || a === '' ? b === 0 || b === null || b === '' || b === undefined : Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));

let fallos = 0;
casos.forEach((c, i) => {
  const r = dimensionarV5(c.entrada, kits, undefined, { correcciones: false });
  const x = c.excel;
  const kitJs = r.indices.recomendado === 0 ? 'Ingrese el consumo del cliente' : r.aLaMedida ? 'Proyecto a la medida con Ingeniería' : r.kit.nombre_completo;
  const pares = [
    ['consumoBase', r.consumoBase], ['consumoDisenoMes', r.consumoDisenoMes], ['generacionRequerida', r.generacionRequerida],
    ['energiaBateria', r.energiaBateria], ['potenciaSimultanea', r.potenciaSimultanea], ['inversorMinKw', r.inversorMinKw],
    ['kwpNecesario', r.kwpNecesario], ['panelesNecesarios', r.panelesNecesarios], ['bateriaNominal', r.bateriaNominal],
    ['J1', r.indices.recomendado], ['J2', r.indices.generacion], ['J3', r.indices.inversor], ['J4', r.indices.baterias], ['J6', r.indices.tecnico]
  ];
  const malos = pares.filter(([k, v]) => !cerca(x[k], v)).map(([k, v]) => `${k}: Excel=${x[k]} app=${v}`);
  if (x.kit !== kitJs) malos.push(`kit: Excel="${x.kit}" app="${kitJs}"`);
  if ((x.define || '') !== (r.defineTamano || '')) malos.push(`define: Excel="${x.define}" app="${r.defineTamano}"`);
  const notasApp = r.notas.map(n => n.texto.replace('el listado de equipos: sin él', 'la hoja Equipos: sin ella')).join(' | ');
  if ((x.notas || []).join(' | ') !== notasApp) malos.push(`notas:\n    Excel=${(x.notas || []).join(' | ')}\n    app  =${notasApp}`);
  if (malos.length) {
    fallos++;
    console.log(`Caso ${i}:\n  - ${malos.join('\n  - ')}`);
  }
});
console.log(`${casos.length - fallos}/${casos.length} casos idénticos al Excel`);
process.exit(fallos ? 1 : 0);
