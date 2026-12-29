// =========================================================================
// API ROUTE: /api/hojas-vida/resumen
// Resumen semanal de las hojas de vida al grupo de Telegram.
//   GET  → lo llama Vercel Cron los lunes a las 7 a. m. (hora de Colombia),
//          con "Authorization: Bearer <CRON_SECRET>". Lee con la llave de
//          servicio de Supabase (SUPABASE_SERVICE_ROLE_KEY), solo en el servidor.
//   POST → Preventa o Admin lo envían a mano desde la app (con su sesión).
// Si no hay nada pendiente no se envía mensaje.
// =========================================================================
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireUser, AuthError } from '../../../../lib/supabase-server';
import { SUPABASE_URL } from '../../../../lib/supabase-config';
import { enviarTelegram } from '../../../../lib/telegram';
import { resumenSemanal } from '../../../../lib/hoja-vida';
import { hoyBogota } from '../../../../lib/fechas';

export const dynamic = 'force-dynamic';

const SELECT = 'id, cliente, ubicacion, estado_instalacion, fecha_instalacion, equipos_pendientes, paneles, strings, seriales, inversores, baterias, intervenciones(fecha, tipo, observacion, fallo, que_fallo, sistema_apagado, resuelta, anulada)';

async function enviar(db, origen) {
  const { data, error } = await db.from('hojas_vida').select(SELECT);
  if (error) throw error;
  const lineas = resumenSemanal(data || [], hoyBogota(), `${origen}/hojas-vida`);
  if (!lineas) return { enviado: false, vacio: true, message: 'No hay nada pendiente: no se envió mensaje.' };
  const r = await enviarTelegram(lineas);
  return r.enviado
    ? { enviado: true, message: 'Resumen enviado al grupo de Telegram.' }
    : { enviado: false, message: `El resumen no salió (${r.motivo}).` };
}

export async function GET(req) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Falta SUPABASE_SERVICE_ROLE_KEY en Vercel.' }, { status: 500 });
  }
  try {
    const db = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    return NextResponse.json(await enviar(db, process.env.APP_URL || new URL(req.url).origin));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const { db } = await requireUser(req, ['preventa', 'admin']);
    return NextResponse.json(await enviar(db, process.env.APP_URL || new URL(req.url).origin));
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
