import { NextResponse } from 'next/server';
import { requireUser, AuthError } from '../../../lib/supabase-server';
import { hoyBogota } from '../../../lib/fechas';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const { db } = await requireUser(req);
    const hoyStr = hoyBogota();

    // Proyectos con contacto vencido o para hoy que no estén cerrados
    const { data: pendientes, error } = await db
      .from('proyectos')
      .select('id')
      .lte('fecha_proximo_contacto', hoyStr)
      .not('estado', 'in', '("ganado","perdido")');

    if (error) throw error;

    const count = pendientes?.length || 0;
    return NextResponse.json({
      message: count
        ? `Se identificaron ${count} cliente(s) pendientes de seguimiento para hoy.`
        : 'No tienes clientes pendientes de seguimiento para hoy.',
      count
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
