// =========================================================================
// Lectura de facturas de energía con Google Gemini (imagen o PDF).
// Solo servidor: usa GEMINI_API_KEY. La IA propone; lib/factura.js valida.
// =========================================================================

export const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
export const MAX_ARCHIVOS = 3;
export const MAX_BASE64_TOTAL = 4_000_000; // ~3 MB de archivo: Vercel corta el cuerpo en 4,5 MB

const MODELOS = ['gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'];
const TIEMPO_POR_INTENTO = 25000;

export const PROMPT_FACTURA = `Eres un asistente de Sinergy Soluciones Integrales (Huila, Colombia) que lee facturas de energía eléctrica de clientes para dimensionar sistemas solares.

Lee la(s) imagen(es) o el PDF adjunto (pueden venir girados, arrugados o con sombras) y devuelve EXCLUSIVAMENTE un JSON con esta estructura:
{
  "es_factura_energia": true,
  "operador": "nombre del operador de red (ej. Electrohuila)",
  "numero_cuenta": "código de cuenta / NIU",
  "estrato": null,
  "clase_servicio": "Residencial | Comercial | Industrial | Oficial | Otro | null",
  "tipo_conexion": "Monofásico | Bifásico | Trifásico | null",
  "zona": "Urbana | Rural | null",
  "periodicidad": "mensual | bimestral",
  "periodo_mes": "AAAA-MM",
  "periodo_desde": "AAAA-MM-DD",
  "periodo_hasta": "AAAA-MM-DD",
  "dias_facturados": null,
  "consumo_kwh": 0,
  "historico": [ { "periodo": "AAAA-MM", "kwh": 0 } ],
  "costo_unitario": null,
  "valor_consumo": null,
  "subsidio": null,
  "contribucion": null,
  "meta_kwh": null,
  "cargo_meta": null,
  "valor_total": null,
  "lectura_dudosa": [],
  "calidad_imagen": "buena | regular | mala",
  "observaciones": ""
}

QUÉ VA EN CADA CAMPO:
- "consumo_kwh": la energía ACTIVA consumida en el periodo facturado, en kWh (lectura actual − anterior × factor). NUNCA un valor en pesos. Si la liquidación parte el consumo en dos líneas, "consumo_kwh" es el TOTAL del periodo.
- "periodicidad": "bimestral" si el periodo cubre unos dos meses o el historial va de dos en dos meses (OCT, AGO, JUN, ABR…); si no, "mensual".
- "periodo_mes": el mes con que la factura nombra el periodo actual (ej. "Periodo 11/2026" → "2026-11"; en la tirilla, el primer mes de ÚLTIMOS CONSUMOS).
- "periodo_desde"/"periodo_hasta": fechas del periodo facturado o de las lecturas anterior y actual.
- "historico": consumos en kWh de los periodos ANTERIORES, del más reciente al más antiguo, SIN repetir el periodo actual, tal como aparecen (sin dividir ni ajustar). Si la tabla tiene dos columnas, lee cada fila con SU año y SU mes. Si solo hay barras sin números, estima con la escala y agrega "historico" a "lectura_dudosa".
- "costo_unitario": el costo unitario de prestación del servicio en $/kWh (CU), antes de subsidios o contribuciones.
- "valor_consumo": el valor en pesos de la energía consumida en el periodo ANTES de subsidio o contribución (concepto "Consumo Periodo").
- "subsidio": valor del subsidio en pesos, como número positivo (en Electrohuila aparece como "Subsidio", a veces entre < > o con signo menos). "contribucion": valor de la contribución en pesos (clientes comerciales o estratos 5 y 6).
- "meta_kwh": la meta de consumo de la Resolución CREG 101 120 de 2026 si aparece (ej. "Mt.:1250.23kWh" o "META:173.1kWh"). "cargo_meta": el valor cobrado por superarla (ej. concepto "CA creg 101 120"), si existe.
- "valor_total": el total a pagar del mes.
- "estrato": solo el número (ej. "3-Medio Bajo" → 3); null si no aparece (los comerciales no tienen estrato).
- "zona": "Rural" si la dirección es una vereda (VDA), finca o corregimiento; "Urbana" si es calle, carrera o barrio; null si no se sabe. En Electrohuila el campo "Zona" (CENTRO, SUR…) es una región, NO indica urbana o rural.
- "tipo_conexion": solo si la factura lo dice explícitamente; si no, null. No lo deduzcas.

FORMATOS DE ELECTROHUILA (los más comunes):
1. Tirilla angosta (zonas rurales): INFORMACIÓN CONSUMO trae "Consumo (kWh)" del periodo; ÚLTIMOS CONSUMOS trae "Mes / Consumo" cada dos meses, y el primer mes es el periodo actual (no lo repitas en "historico"); FECHAS DE LECTURAS da el periodo; DETALLE DE CUENTA trae "CONSUMO PERIODO", "SUBSIDIO" y "ALUMBRADO"; COSTO UNITARIO aparece como "CUv,n,m: 948.16 ($/kWh)"; la meta como "RES.101 120 2026 => Mt. 1494.36kWh".
2. Hoja carta a color: "Periodo" (ej. 11/2026) y "Periodo facturado" (dd/mm/aa-dd/mm/aa); "Cálculo actual del consumo" trae el consumo; "Histórico de consumos" en dos columnas Año/Mes/Consumo; "Costo unitario"; en "Conceptos ElectroHuila": 21 Consumo Periodo, 995/996 Subsidio o Contribución, 487 CA creg 101 120.
Otros operadores: usa los mismos criterios.

REGLAS:
1. Los números van como número JSON, sin puntos de miles ni signo $ (ej. 98500, 948.1613).
2. Si un dato no aparece, usa null. NO inventes datos.
3. En "lectura_dudosa" pon el nombre exacto de cada campo que no se lea con claridad.
4. NO incluyas el nombre del titular, la dirección, la cédula ni el teléfono: no los necesitamos.
5. Si el documento no es una factura de energía eléctrica, responde {"es_factura_energia": false} y explica en "observaciones".
6. Si hay varias imágenes, son páginas o partes de la MISMA factura.`;

export class ErrorFactura extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Valida lo que manda el navegador
export function validarArchivos(archivos) {
  if (!Array.isArray(archivos) || archivos.length === 0) throw new ErrorFactura('Adjunte la foto o el PDF de la factura.');
  if (archivos.length > MAX_ARCHIVOS) throw new ErrorFactura(`Máximo ${MAX_ARCHIVOS} fotos por factura.`);
  let total = 0;
  const limpios = archivos.map(a => {
    const mime = String(a?.mime || '').toLowerCase();
    const datos = String(a?.datos || '').replace(/^data:[^,]*,/, '');
    if (!TIPOS_PERMITIDOS.includes(mime)) throw new ErrorFactura('Formato no permitido: use una foto (JPG, PNG) o un PDF.');
    if (!datos || !/^[A-Za-z0-9+/=\s]+$/.test(datos)) throw new ErrorFactura('El archivo llegó dañado. Vuelva a intentarlo.');
    total += datos.length;
    return { mime, datos };
  });
  if (total > MAX_BASE64_TOTAL) throw new ErrorFactura('El archivo es muy pesado (máx. 3 MB). Tome la foto de nuevo o use un PDF más liviano.', 413);
  return limpios;
}

export function extraerJSON(texto) {
  const limpio = String(texto || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(limpio);
  } catch {
    const i = limpio.indexOf('{');
    const j = limpio.lastIndexOf('}');
    if (i !== -1 && j > i) return JSON.parse(limpio.slice(i, j + 1));
    throw new Error('La IA no devolvió un JSON válido.');
  }
}

async function llamarModelo({ modelo, archivos, apiKey, fetchImpl }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIEMPO_POR_INTENTO);
  try {
    const resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT_FACTURA }, ...archivos.map(a => ({ inline_data: { mime_type: a.mime, data: a.datos } }))] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 }
      }),
      signal: controller.signal
    });
    if (!resp.ok) {
      const cuerpo = await resp.text().catch(() => '');
      const err = new Error(`HTTP ${resp.status}: ${cuerpo.slice(0, 300)}`);
      err.httpStatus = resp.status;
      throw err;
    }
    const data = await resp.json();
    const texto = (data?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    if (!texto) throw new Error('La IA no devolvió respuesta (posible bloqueo o imagen ilegible).');
    return extraerJSON(texto);
  } catch (e) {
    if (e.name === 'AbortError') {
      const err = new Error('La IA tardó demasiado en responder.');
      err.httpStatus = 504;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envía la factura a Gemini. Prueba modelos en orden y solo salta al siguiente si el modelo no existe (404).
 * @returns {Promise<{factura: object, modelo: string}>}
 */
export async function leerFacturaGemini({ archivos, apiKey, fetchImpl = fetch, modelos = MODELOS }) {
  if (!apiKey) throw new ErrorFactura('Falta configurar GEMINI_API_KEY en Vercel.', 500);
  let ultimo = null;
  for (const modelo of modelos) {
    try {
      const factura = await llamarModelo({ modelo, archivos, apiKey, fetchImpl });
      return { factura, modelo };
    } catch (e) {
      ultimo = e;
      if (e.httpStatus === 404) continue;
      break;
    }
  }
  const s = ultimo?.httpStatus;
  if (s === 429) throw new ErrorFactura('Se alcanzó el límite de uso de la IA por ahora. Intente en unos minutos o escriba los kWh a mano.', 429);
  if (s === 504) throw new ErrorFactura('La IA tardó demasiado. Intente de nuevo con una foto más nítida o escriba los kWh a mano.', 504);
  if (s === 400) throw new ErrorFactura('La IA no pudo abrir el archivo. Tome la foto de nuevo (JPG) o use otro PDF.', 502);
  if (s === 401 || s === 403) throw new ErrorFactura('La clave de Gemini no es válida o no tiene permiso. Revise GEMINI_API_KEY en Vercel.', 500);
  throw new ErrorFactura(`No se pudo leer la factura: ${ultimo?.message || 'error desconocido'}`, 502);
}
