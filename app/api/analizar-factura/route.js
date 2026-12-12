// =========================================================================
// API ROUTE: /api/analizar-factura
// Lee una factura de energía (foto o PDF) con Gemini y devuelve los datos
// normalizados y con avisos. No guarda la imagen: el asesor revisa y confirma.
// =========================================================================

import { NextResponse } from 'next/server';
import { requireUser, AuthError } from '../../../lib/supabase-server';
import { ErrorFactura, leerFacturaGemini, validarArchivos } from '../../../lib/gemini-factura';
import { normalizarFactura } from '../../../lib/factura';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ROLES = ['comercial', 'preventa', 'admin'];

export async function POST(req) {
  try {
    await requireUser(req, ROLES);

    let body;
    try {
      body = await req.json();
    } catch {
      throw new ErrorFactura('El archivo es muy pesado o llegó incompleto (máx. 3 MB).', 413);
    }

    const archivos = validarArchivos(body?.archivos);
    const { factura, modelo } = await leerFacturaGemini({ archivos, apiKey: process.env.GEMINI_API_KEY });
    return NextResponse.json({ factura: normalizarFactura(factura), proveedor: `gemini (${modelo})` });
  } catch (err) {
    if (err instanceof AuthError || err instanceof ErrorFactura) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('analizar-factura:', err);
    return NextResponse.json({ error: 'Error interno al leer la factura.' }, { status: 500 });
  }
}
