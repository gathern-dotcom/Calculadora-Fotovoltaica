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

Lee la(s) imagen(es) o el PDF adjunto y devuelve EXCLUSIVAMENTE un JSON con esta estructura:
{
  "es_factura_energia": true,
  "operador": "nombre del operador de red o comercializador (ej. Electrohuila)",
  "numero_cuenta": "número de cuenta, NIU o código de suscriptor",
  "estrato": 0,
  "clase_servicio": "Residencial | Comercial | Industrial | Oficial | Otro",
  "tipo_conexion": "Monofásico | Bifásico | Trifásico | null",
  "zona": "Urbana | Rural | null",
  "periodo_desde": "AAAA-MM-DD",
  "periodo_hasta": "AAAA-MM-DD",
  "dias_facturados": 0,
  "consumo_kwh": 0,
  "historico": [ { "periodo": "AAAA-MM", "kwh": 0 } ],
  "tarifa_kwh": 0,
  "valor_consumo": 0,
  "valor_total": 0,
  "lectura_dudosa": [],
  "calidad_imagen": "buena | regular | mala",
  "observaciones": ""
}

REGLAS:
1. "consumo_kwh" es la energía ACTIVA consumida en el periodo facturado, en kWh. Nunca pongas un valor en pesos ahí.
2. "historico": los consumos en kWh de los meses ANTERIORES que muestre la factura (gráfica de barras o tabla), del más reciente al más antiguo, SIN repetir el periodo actual. Si la gráfica no tiene números, estima la altura de cada barra con la escala del eje y agrega "historico" a "lectura_dudosa". Si no hay historial, deja la lista vacía.
3. "tarifa_kwh": el costo unitario o valor por kWh (en pesos) que se cobra al cliente. "valor_consumo": lo que se cobra solo por la energía del periodo. "valor_total": el total a pagar del mes, sin sumar deudas anteriores si aparecen aparte.
4. Los números van como número JSON, sin puntos de miles ni signo $ (ej. 98500, 812.45).
5. Si un dato no aparece, usa null. NO inventes datos.
6. En "lectura_dudosa" pon el nombre exacto de cada campo que no se lea con claridad (ej. "consumo_kwh", "tarifa_kwh", "historico").
7. NO incluyas el nombre del titular, la dirección, la cédula ni el teléfono: no los necesitamos.
8. Si el documento no es una factura de energía eléctrica, responde {"es_factura_energia": false} y explica en "observaciones".
9. Si hay varias imágenes, son páginas o partes de la MISMA factura.`;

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
