// Pruebas de lib/factura.js (lectura de factura por IA → datos revisados).
// Uso: npm run verificar:factura
import assert from 'assert/strict';
import fs from 'fs';
import { aNumero, normalizarFactura, mesesParaCotizador, resumenFactura, ahorroMensual } from '../lib/factura.js';
import { leerFacturaGemini, validarArchivos, ErrorFactura } from '../lib/gemini-factura.js';

let ok = 0;
const prueba = (nombre, fn) => {
  try { fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};
const niveles = f => f.avisos.map(a => `${a.nivel}:${a.campo}`);

prueba('aNumero entiende formatos colombianos', () => {
  assert.equal(aNumero(352), 352);
  assert.equal(aNumero('352 kWh'), 352);
  assert.equal(aNumero('1.234'), 1234);
  assert.equal(aNumero('1.234,5'), 1234.5);
  assert.equal(aNumero('$ 98.500'), 98500);
  assert.equal(aNumero('$1,234,567'), 1234567);
  assert.equal(aNumero('812,45'), 812.45);
  assert.equal(aNumero('812.45'), 812.45);
  assert.equal(aNumero(''), null);
  assert.equal(aNumero('n/a'), null);
});

const base = {
  es_factura_energia: true, operador: 'Electrohuila', numero_cuenta: '12345678', estrato: 2,
  clase_servicio: 'Residencial', tipo_conexion: 'Monofásico', zona: 'Rural',
  periodo_desde: '2026-10-05', periodo_hasta: '2026-11-04', dias_facturados: 30,
  consumo_kwh: 180, tarifa_kwh: 850, valor_consumo: 153000, valor_total: 171500,
  historico: [
    { periodo: '2026-10', kwh: 172 }, { periodo: '2026-09', kwh: 165 }, { periodo: '2026-08', kwh: 190 },
    { periodo: '2026-07', kwh: 178 }, { periodo: '2026-06', kwh: 160 }
  ],
  lectura_dudosa: [], calidad_imagen: 'buena'
};

prueba('factura limpia: 6 meses, sin avisos, servicio sugerido', () => {
  const f = normalizarFactura(base);
  assert.equal(f.meses.length, 6);
  assert.deepEqual(f.meses.map(m => m.kwh), [180, 172, 165, 190, 178, 160]);
  assert.equal(f.meses[0].etiqueta, 'Nov 2026');
  assert.equal(f.servicioSugerido, 'Monofásico 120 V');
  assert.equal(f.zona, 'Rural');
  assert.deepEqual(f.avisos, []);
});

prueba('35 días facturados → mes actual ajustado a 30', () => {
  const f = normalizarFactura({ ...base, dias_facturados: 35, consumo_kwh: 210, valor_consumo: 178500 });
  assert.equal(f.consumoAjustado, 180);
  assert.equal(f.meses[0].kwh, 180);
  assert.ok(niveles(f).includes('info:dias_facturados'));
});

prueba('días calculados desde las fechas si no vienen', () => {
  const f = normalizarFactura({ ...base, dias_facturados: null, periodo_desde: '2026-10-01', periodo_hasta: '2026-11-06' });
  assert.equal(f.dias, 36);
  assert.equal(f.meses[0].kwh, 150);
});

prueba('pesos en vez de kWh → corregir', () => {
  const f = normalizarFactura({ ...base, consumo_kwh: 85000 });
  assert.ok(niveles(f).includes('corregir:consumo_kwh'));
  assert.equal(f.meses[0].dudoso, true);
  const g = normalizarFactura({ ...base, consumo_kwh: 171500 });
  assert.ok(niveles(g).includes('corregir:consumo_kwh'), 'mayor al máximo se descarta y pide escribirlo');
});

prueba('consumo igual al valor total → corregir', () => {
  const f = normalizarFactura({ ...base, consumo_kwh: 5200, valor_total: 5200 });
  assert.ok(niveles(f).includes('corregir:consumo_kwh'));
});

prueba('tarifa × kWh no cuadra → confirmar', () => {
  const f = normalizarFactura({ ...base, consumo_kwh: 280 });
  assert.ok(niveles(f).includes('confirmar:consumo_kwh'));
});

prueba('tarifa fuera de rango → confirmar', () => {
  const f = normalizarFactura({ ...base, tarifa_kwh: 85, valor_consumo: null });
  assert.ok(niveles(f).includes('confirmar:tarifa_kwh'));
});

prueba('mes actual repetido en el historial se quita', () => {
  const f = normalizarFactura({ ...base, historico: [{ periodo: '2026-11', kwh: 180 }, ...base.historico] });
  assert.equal(f.meses.length, 6);
});

prueba('meses en 0 no se usan y se avisa', () => {
  const f = normalizarFactura({ ...base, historico: [...base.historico, { periodo: '2026-05', kwh: 0 }] });
  assert.equal(f.meses.length, 6);
  assert.ok(niveles(f).includes('info:historico'));
});

prueba('campos dudosos y foto mala → confirmar', () => {
  const f = normalizarFactura({ ...base, lectura_dudosa: ['historico', 'consumo_kwh'], calidad_imagen: 'mala' });
  assert.ok(niveles(f).includes('confirmar:historico'));
  assert.ok(niveles(f).includes('confirmar:consumo_kwh'));
  assert.ok(niveles(f).includes('confirmar:general'));
  assert.ok(f.meses.every(m => m.dudoso));
});

prueba('no es factura → corregir', () => {
  const f = normalizarFactura({ es_factura_energia: false });
  assert.ok(niveles(f).includes('corregir:general'));
  assert.equal(f.meses.length, 0);
});

prueba('trifásico y comercial → avisos informativos', () => {
  const f = normalizarFactura({ ...base, tipo_conexion: 'TRIFASICO', clase_servicio: 'Comercial' });
  assert.equal(f.servicioSugerido, 'Trifásico');
  assert.ok(niveles(f).includes('info:tipo_conexion'));
  assert.ok(niveles(f).includes('info:clase_servicio'));
});

prueba('pocos meses → info; máximo 12', () => {
  const f = normalizarFactura({ ...base, historico: [] });
  assert.ok(niveles(f).includes('info:historico'));
  const muchos = Array.from({ length: 15 }, (_, i) => ({ periodo: `2025-${String((i % 12) + 1).padStart(2, '0')}`, kwh: 150 + i }));
  assert.equal(normalizarFactura({ ...base, historico: muchos }).meses.length, 12);
});

prueba('respuesta vacía o rara no rompe', () => {
  for (const raw of [null, undefined, 'texto', {}, { historico: 'x', lectura_dudosa: 5 }]) {
    const f = normalizarFactura(raw);
    assert.ok(Array.isArray(f.meses) && Array.isArray(f.avisos));
  }
});

prueba('mesesParaCotizador: 12 textos, ignora vacíos', () => {
  const m = mesesParaCotizador(['180', '', '172,5', 0, 'abc', 165]);
  assert.equal(m.length, 12);
  assert.deepEqual(m.slice(0, 4), ['180', '172.5', '165', '']);
});

prueba('resumen no guarda nombre ni dirección', () => {
  const f = normalizarFactura({ ...base, nombre_titular: 'Fulano', direccion: 'Vereda X' });
  const r = resumenFactura(f, 6);
  assert.equal(JSON.stringify(r).includes('Fulano'), false);
  assert.equal(r.tarifa, 850);
  assert.equal(r.mesesLeidos, 6);
});

prueba('ahorro mensual de referencia', () => {
  assert.equal(ahorroMensual(850, 200, 180), 153000); // no ahorra más de lo que consume
  assert.equal(ahorroMensual(850, 150, 180), 127500);
  assert.equal(ahorroMensual(null, 150, 180), null);
});

// ---------- Facturas reales de Electrohuila (transcritas, anonimizadas) ----------
const reales = JSON.parse(fs.readFileSync(new URL('./facturas-electrohuila.json', import.meta.url))).casos;
for (const c of reales) {
  prueba(`Electrohuila: ${c.nombre}`, () => {
    const f = normalizarFactura(c.raw);
    assert.equal(f.periodicidad, c.esperado.periodicidad);
    assert.deepEqual(f.meses.map(m => m.kwh), c.esperado.meses);
    assert.ok(Math.abs(f.tarifa - c.esperado.tarifa) < 0.01, `tarifa ${f.tarifa} ≠ ${c.esperado.tarifa}`);
    assert.deepEqual(niveles(f).sort(), [...c.esperado.avisos].sort());
    assert.equal(JSON.stringify(f).includes('Cédula') || JSON.stringify(f).includes('c.c.'), false);
  });
}

prueba('bimestral detectado aunque la IA no lo diga (historial de dos en dos)', () => {
  const raw = { ...reales[0].raw, periodicidad: null, periodo_desde: null, periodo_hasta: null };
  const f = normalizarFactura(raw);
  assert.equal(f.periodicidad, 'bimestral');
  assert.equal(f.meses[0].kwh, 341);
});

prueba('bimestral detectado por días (58 días)', () => {
  const raw = { ...reales[0].raw, periodicidad: null, historico: [] };
  assert.equal(normalizarFactura(raw).meses[0].kwh, 341);
});

prueba('periodo actual repetido con etiqueta del mes facturado (OCT) se quita', () => {
  const raw = { ...reales[0].raw, historico: [{ periodo: '2026-10', kwh: 682 }, ...reales[0].raw.historico] };
  assert.equal(normalizarFactura(raw).meses.length, 7);
});

prueba('estrato "3-Medio Bajo" → 3', () => {
  assert.equal(normalizarFactura(reales[2].raw).estrato, 3);
});

// ---------- Conexión con Gemini (fetch simulado) ----------
const pruebaAsync = async (nombre, fn) => {
  try { await fn(); ok++; console.log('✓', nombre); } catch (e) { console.error('✗', nombre, '\n ', e.message); process.exitCode = 1; }
};
const respuesta = (status, cuerpo) => ({ ok: status < 300, status, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) });
const archivo = [{ mime: 'image/jpeg', datos: 'data:image/jpeg;base64,QUJDRA==' }];

prueba('validarArchivos rechaza formato, vacío, exceso y pesados', () => {
  assert.throws(() => validarArchivos([]), ErrorFactura);
  assert.throws(() => validarArchivos([{ mime: 'text/html', datos: 'QQ==' }]), /Formato/);
  assert.throws(() => validarArchivos([{ mime: 'image/png', datos: '<script>' }]), /dañado/);
  assert.throws(() => validarArchivos(Array(4).fill(archivo[0])), /Máximo/);
  assert.throws(() => validarArchivos([{ mime: 'image/png', datos: 'A'.repeat(4_100_000) }]), /pesado/);
  assert.equal(validarArchivos(archivo)[0].datos, 'QUJDRA==');
});

await pruebaAsync('Gemini: envía la imagen y el prompt; salta modelos 404', async () => {
  const llamadas = [];
  const fetchImpl = async (url, opts) => {
    llamadas.push({ url, body: JSON.parse(opts.body) });
    if (llamadas.length === 1) return respuesta(404, { error: 'not found' });
    return respuesta(200, { candidates: [{ content: { parts: [{ text: '```json\n{"consumo_kwh": 180}\n```' }] } }] });
  };
  const r = await leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['m1', 'm2'] });
  assert.equal(r.modelo, 'm2');
  assert.equal(r.factura.consumo_kwh, 180);
  const parts = llamadas[1].body.contents[0].parts;
  assert.match(parts[0].text, /NO incluyas el nombre del titular/);
  assert.deepEqual(parts[1], { inline_data: { mime_type: 'image/jpeg', data: 'QUJDRA==' } });
  assert.match(llamadas[1].url, /models\/m2:generateContent/);
});

await pruebaAsync('Gemini: 429 en todos los modelos → mensaje de límite', async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return respuesta(429, {}); };
  await assert.rejects(leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['a', 'b'] }), e => e.status === 429 && /límite/.test(e.message));
  assert.equal(n, 2, 'prueba el segundo modelo (cada modelo tiene su propio cupo)');
});

await pruebaAsync('Gemini: saturado (503) o JSON dañado → siguiente modelo', async () => {
  const usados = [];
  const fetchImpl = async url => {
    usados.push(url.match(/models\/([^:]+)/)[1]);
    if (usados.length === 1) return respuesta(503, { error: 'overloaded' });
    if (usados.length === 2) return respuesta(200, { candidates: [{ content: { parts: [{ text: 'no es json' }] } }] });
    return respuesta(200, { candidates: [{ content: { parts: [{ text: 'pensando…', thought: true }, { text: '{"consumo_kwh": 682}' }] } }] });
  };
  const r = await leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['a', 'b', 'c'] });
  assert.deepEqual(usados, ['a', 'b', 'c']);
  assert.equal(r.factura.consumo_kwh, 682);
  assert.equal(r.intentos, 3);
});

await pruebaAsync('Gemini: pide alta resolución y, si el modelo no la acepta, repite sin ella', async () => {
  const cuerpos = [];
  const fetchImpl = async (url, opts) => {
    const b = JSON.parse(opts.body); cuerpos.push(b.generationConfig);
    if (b.generationConfig.mediaResolution) return respuesta(400, { error: { message: 'Unknown name "mediaResolution"' } });
    return respuesta(200, { candidates: [{ content: { parts: [{ text: '{"consumo_kwh": 1}' }] } }] });
  };
  const r = await leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['a'] });
  assert.equal(cuerpos[0].mediaResolution, 'MEDIA_RESOLUTION_HIGH');
  assert.equal(cuerpos[1].mediaResolution, undefined);
  assert.equal(r.factura.consumo_kwh, 1);
});

await pruebaAsync('Gemini: clave inválida (403) no reintenta', async () => {
  let n = 0;
  const fetchImpl = async () => { n++; return respuesta(403, {}); };
  await assert.rejects(leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['a', 'b'] }), /GEMINI_API_KEY/);
  assert.equal(n, 1);
});

await pruebaAsync('Gemini: no se pasa del tiempo total de la función', async () => {
  let reloj = 0;
  const fetchImpl = async () => { reloj += 30000; return respuesta(503, {}); };
  await assert.rejects(leerFacturaGemini({ archivos: validarArchivos(archivo), apiKey: 'k', fetchImpl, modelos: ['a', 'b', 'c', 'd'], ahora: () => reloj }), /saturado/);
  assert.ok(reloj <= 60000, `usó ${reloj} ms`);
});

await pruebaAsync('Gemini: sin clave → error de configuración', async () => {
  await assert.rejects(leerFacturaGemini({ archivos: [], apiKey: '' }), /GEMINI_API_KEY/);
});

console.log(`\n${ok} pruebas correctas${process.exitCode ? ' — HAY FALLAS' : ''}`);
