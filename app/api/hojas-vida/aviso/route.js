// =========================================================================
// API ROUTE: /api/hojas-vida/aviso
// Aviso inmediato al grupo de Telegram cuando se registra una falla con el
// sistema apagado. Se envía una sola vez por intervención (avisado_en).
// =========================================================================
import { NextResponse } from 'next/server';
import { requireUser, AuthError } from '../../../../lib/supabase-server';
import { enviarTelegram, t } from '../../../../lib/telegram';
import { FALLAS, fechaCorta } from '../../../../lib/hoja-vida';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const { db, perfil } = await requireUser(req, ['infraestructura', 'preventa', 'admin']);
    const { intervencionId } = await req.json();
    if (!intervencionId) return NextResponse.json({ error: 'Falta la intervención.' }, { status: 400 });

    const { data: x, error } = await db
      .from('intervenciones')
      .select('id, fecha, observacion, fallo, que_fallo, sistema_apagado, resuelta, tecnico, avisado_en, anulada, hojas_vida(id, cliente, ubicacion)')
      .eq('id', intervencionId)
      .maybeSingle();
    if (error) throw error;
    if (!x) return NextResponse.json({ error: 'No se encontró la intervención.' }, { status: 404 });
    if (!x.fallo || !x.sistema_apagado || x.anulada) return NextResponse.json({ success: true, enviado: false, message: 'No requiere aviso.' });
    if (x.avisado_en) return NextResponse.json({ success: true, enviado: false, message: 'El aviso ya se había enviado.' });

    const h = x.hojas_vida || {};
    const origen = process.env.APP_URL || new URL(req.url).origin;
    const telegram = await enviarTelegram([
      '🚨 <b>Sistema apagado</b>',
      `👤 ${t(h.cliente || 'Sin nombre')}${h.ubicacion ? ` (${t(h.ubicacion)})` : ''}`,
      `📅 ${fechaCorta(x.fecha)} · ${t((x.que_fallo || []).map(c => FALLAS[c] || c).join(', ') || 'Falla')}`,
      `📝 ${t(x.observacion)}`,
      x.resuelta ? '✅ Quedó resuelto en la visita' : '⏳ Sin resolver',
      `🙋 ${t(x.tecnico || perfil.nombre || perfil.email)}`,
      `Ver hoja de vida: ${t(`${origen}/hojas-vida/${h.id}`)}`
    ]);
    if (telegram.enviado) await db.from('intervenciones').update({ avisado_en: new Date().toISOString() }).eq('id', x.id);
    return NextResponse.json({
      success: true,
      enviado: telegram.enviado,
      message: telegram.enviado ? 'Aviso enviado al grupo de Telegram.' : `El aviso de Telegram no salió (${telegram.motivo}).`
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ error: err.message || 'Error al enviar el aviso.' }, { status });
  }
}
