// Pruebas de lib/propuesta.js (propuesta comercial D02-V2-2026). Uso: npm run verificar:propuesta
import assert from 'assert/strict';
import { armarPropuesta, fechaLarga, nombreArchivoPropuesta, numeroEnLetras, pesosEnLetras, sumarDias } from '../lib/propuesta.js';
import { derivarKit, dimensionarV5, equipoV5, precioOferta, PARAMETROS_V5 } from '../lib/motor-v5.js';
import { wattsDeHp } from '../lib/equipos-tipicos.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};

prueba('valores en letras', () => {
  assert.equal(numeroEnLetras(22010000), 'veintidós millones diez mil');
  assert.equal(numeroEnLetras(45430000), 'cuarenta y cinco millones cuatrocientos treinta mil');
  assert.equal(numeroEnLetras(1000000), 'un millón');
  assert.equal(numeroEnLetras(21000000), 'veintiún millones');
  assert.equal(numeroEnLetras(101500), 'ciento un mil quinientos');
  assert.equal(numeroEnLetras(100000), 'cien mil');
  assert.equal(numeroEnLetras(68970000), 'sesenta y ocho millones novecientos setenta mil');
  assert.equal(numeroEnLetras(1250000000), 'mil doscientos cincuenta millones');
  assert.equal(pesosEnLetras(30000000), 'Treinta millones de pesos');
  assert.equal(pesosEnLetras(28200000), 'Veintiocho millones doscientos mil pesos');
});

prueba('fechas', () => {
  assert.equal(fechaLarga('2026-12-16'), '16 de diciembre de 2026');
  assert.equal(sumarDias('2026-12-20', 15), '2027-01-04');
});

prueba('nombre de archivo sin caracteres raros', () => {
  assert.equal(nombreArchivoPropuesta('José & Hijos S.A.S.', '2026-12-16'), 'Propuesta Sinergy - Jose Hijos SAS - 2026-12-16.pdf');
});

// Kit 08 · Hogar Full 2 (portafolio 2027)
const kits = [
  { codigo: '03', nombre: 'Hogar Básico', paneles: 6, panel_w: 590, inversor: 'FOC Energy 6,4 kW · 48 V', inversor_kw: 6.4, baterias: 1, kwh_bateria: 11.7, precio_contado: 22010000, precio_financiado: 24455556, descuento_max: 0.05, estado: 'Aprobado' },
  { codigo: '08', nombre: 'Hogar Full 2', paneles: 17, panel_w: 590, inversor: 'Híbrido Sosen 10 kW · 48 V', inversor_kw: 10, baterias: 2, kwh_bateria: 11.7, precio_contado: 45430000, precio_financiado: 49380435, descuento_max: 0.05, estado: 'Aprobado' }
].map(k => derivarKit(k, PARAMETROS_V5));
const entrada = { tipoSistema: 'Híbrido (con red)', servicio: 'Bifásico 120/240 V', meses: ['1000', '1000', '1000', '1000', '1000', '1000'], equipos: [equipoV5({ name: 'Nevera', power: 150, qty: 1, hours: 10, motor: 'Sí' })], areaLibre: '', sombras: 'No', distancia: '', consumoFuturo: 0, respaldoW: '', respaldoHoras: '', noches: 1, factura: {} };
const r = dimensionarV5(entrada, kits);
const kit = kits[1];
const formulario = { tipoCliente: 'natural', tratamiento: 'Señora', predio: 'Finca La Esperanza', ciudad: 'Pitalito (Huila)', tipoPredio: 'finca', vigenciaDias: 15, asesor: 'Laura Gómez', celular: '3001234567', correo: 'laura@sinergy.com.co' };
const cliente = { cliente: 'María Pérez', cedula: '12.345.678' };

prueba('propuesta con kit: cifras, equipos y valor', () => {
  const { ok: listo, datos: d, faltan } = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), oferta: { formaPago: 'Contado' }, cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.ok(listo, faltan.join(', '));
  assert.equal(d.solucion, 'Kit 08 · Hogar Full 2');
  assert.equal(d.kwpTexto, '10,03');
  assert.equal(d.almacenamientoTexto, '23,4');
  assert.equal(d.valorTexto, '$45.430.000');
  assert.equal(d.valorLetras, 'Cuarenta y cinco millones cuatrocientos treinta mil pesos');
  assert.equal(d.equipos[0].ref, 'Luxen LNVU-590N 590 W');
  assert.equal(d.equipos[1].componente, 'Inversor híbrido');
  assert.equal(d.equipos[1].garantia, '5 años (fabricante)');
  assert.equal(d.equipos[2].ref, 'FOC Energy 51,2 V, 230 Ah, con BMS');
  assert.equal(d.vigencia, '31 de diciembre de 2026');
  assert.equal(d.tipoPredio, 'predio');
  assert.equal(d.saludo, 'Señora María Pérez');
  assert.equal(d.representante, null);
});

prueba('kit FOC: inversor con garantía de 3 años', () => {
  const { datos: d } = armarPropuesta({ resultado: r, kit: kits[0], precio: precioOferta(kits[0], { formaPago: 'Contado', descuento: 0 }), cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.equal(d.equipos[1].componente, 'Inversor');
  assert.equal(d.equipos[1].garantia, '3 años (fabricante)');
  assert.equal(d.equipos[1].espec, '6,4 kW');
});

prueba('financiado: el valor total es el de contado (la financiación va en el Anexo)', () => {
  const { datos: d } = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Financiado', descuento: 0 }), oferta: { formaPago: 'Financiado' }, cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.equal(d.valor, 45430000);
});

prueba('diseño de Ingeniería distinto al kit: a la medida, sus equipos y su precio', () => {
  const ingenieria = { estado: 'aprobado', panel: 'LNDT-625N', inversor: 'SSE-HL12K-P2SA', nPaneles: 20, nInversores: 1, bateria: 'LC300-512-314', nBaterias: 2, resumen: { totalPaneles: 20, kwp: 12.5 }, precio: { contado: 51230000, credito: 55684783 }, kitCodigo: '08' };
  const { ok: listo, datos: d } = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), ingenieria, cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.ok(listo);
  assert.equal(d.solucion, 'Proyecto a la medida');
  assert.equal(d.valor, 51230000);
  assert.equal(d.kwpTexto, '12,50');
  assert.equal(d.equipos[0].cant, 20);
  assert.equal(d.equipos[2].espec, '16,0 kWh c/u; 32,0 kWh en total');
  assert.ok(d.validadaIngenieria);
});

prueba('diseño de Ingeniería igual al kit conserva el nombre del kit', () => {
  const ingenieria = { estado: 'aprobado', panel: 'LNVU-590N', inversor: 'SSE-HL10K-P2SA', nPaneles: 17, nInversores: 1, bateria: 'LC230-512', nBaterias: 2, resumen: { totalPaneles: 17, kwp: 10.03 }, precio: { contado: 45620000, credito: 49586957 } };
  const { datos: d } = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), ingenieria, cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.equal(d.solucion, 'Kit 08 · Hogar Full 2');
  assert.equal(d.valor, 45620000);
});

prueba('empresa: exige representante legal; faltantes claros', () => {
  const res = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), cliente: { cliente: 'Hotel Río', cedula: '' }, entrada, formulario: { ...formulario, tipoCliente: 'empresa', representante: '' }, hoy: '2026-12-16' });
  assert.equal(res.ok, false);
  assert.ok(res.faltan.includes('la cédula o el NIT'));
  assert.ok(res.faltan.includes('el representante legal'));
});

prueba('persona natural: hay que elegir Señor o Señora', () => {
  const res = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), cliente, entrada, formulario: { ...formulario, tratamiento: '' }, hoy: '2026-12-16' });
  assert.ok(res.faltan.includes('el trato en la carta (Señor o Señora)'));
  const ph = armarPropuesta({ resultado: r, kit, precio: precioOferta(kit, { formaPago: 'Contado', descuento: 0 }), cliente, entrada, formulario: { ...formulario, tipoCliente: 'ph', tratamiento: '', representante: 'Carlos Ruiz' }, hoy: '2026-12-16' });
  assert.ok(ph.ok);
  assert.ok(ph.datos.saludo.startsWith('Señores '));
  assert.ok(ph.datos.esPropiedadHorizontal);
});

prueba('a la medida sin precio de Ingeniería no se puede generar', () => {
  const res = armarPropuesta({ resultado: r, kit: null, precio: null, cliente, entrada, formulario, hoy: '2026-12-16' });
  assert.equal(res.ok, false);
  assert.ok(res.faltan.some(t => t.includes('precio')));
});

prueba('Sosen con red monofásica 120 V: aviso para corregir; FOC y bifásico sin aviso', () => {
  const nota = (e, ks) => dimensionarV5(e, ks).notas.find(x => x.texto.includes('necesita 220 V'));
  const mono = { ...entrada, servicio: 'Monofásico 120 V' };
  const n1 = nota(mono, [kits[1]]);
  assert.ok(n1, 'falta el aviso con Sosen monofásico');
  assert.equal(n1.nivel, 'corregir');
  assert.ok(n1.texto.startsWith('Kit 08 · Hogar Full 2 usa inversor Sosen'));
  assert.equal(nota(entrada, [kits[1]]), undefined, 'bifásico no lleva aviso');
  assert.equal(nota(mono, [kits[0]]), undefined, 'FOC trabaja con 120 V');
  assert.equal(nota({ ...mono, tipoSistema: 'Aislado (sin red)' }, [kits[1]]), undefined, 'aislado no usa la red');
  assert.equal(dimensionarV5(mono, [kits[1]], undefined, { correcciones: false }).notas.some(x => x.texto.includes('220 V')), false, 'sin correcciones queda igual al Excel');
});

prueba('motores: HP a vatios como las motobombas típicas', () => {
  assert.equal(wattsDeHp(0.5), 370);
  assert.equal(wattsDeHp(1), 750);
  assert.equal(wattsDeHp(2), 1500);
  assert.equal(wattsDeHp('1,5'), 1100);
  assert.equal(wattsDeHp(0), 0);
});

console.log(`\n${ok} pruebas correctas`);
