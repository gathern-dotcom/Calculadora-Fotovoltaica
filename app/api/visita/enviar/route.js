// =========================================================================
// API ROUTE: /api/visita/enviar
// Infraestructura cierra la visita de campo: se vuelve a validar en el
// servidor, queda en estado "enviada" y se avisa al grupo de Telegram.
// =========================================================================
import { NextResponse } from 'next/server';
import { requireUser, AuthError } from '../../../../lib/supabase-server';
import { enviarTelegram, t } from '../../../../lib/telegram';
import { pendientesParaEnviar, resultadoSugerido, resumenCargas } from '../../../../lib/visita';

export const dynamic = 'force-dynamic';

const n1 = v => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 });

export async function POST(req) {
  try {
    const { db, perfil } = await requireUser(req, ['infraestructura', 'preventa', 'admin']);
    const { visitaId } = await req.json();
    if (!visitaId) return NextResponse.json({ error: 'Falta la visita.' }, { status: 400 });

    const { data: v, error } = await db
      .from('visitas')
      .select('*, proyectos(id, cliente, ubicacion, kit_recomendado)')
      .eq('id', visitaId)
      .maybeSingle();
    if (error) throw error;
    if (!v) return NextResponse.json({ error: 'No se encontró la visita.' }, { status: 404 });
    if (v.estado === 'enviada') {
      return NextResponse.json({ error: 'Esta visita ya fue enviada a Preventa.' }, { status: 409 });
    }

    const pendientes = pendientesParaEnviar(v);
    if (pendientes.length) {
      return NextResponse.json({ error: 'Faltan datos para enviar la visita.', pendientes }, { status: 422 });
    }

    const resumen = resumenCargas(v.cargas);
    const sugerido = resultadoSugerido(v.checklist);
    const { error: updError } = await db
      .from('visitas')
      .update({
        estado: 'enviada',
        enviada_en: new Date().toISOString(),
        resumen_cargas: resumen,
        resultado_sugerido: sugerido
      })
      .eq('id', visitaId);
    if (updError) throw updError;

    const p = v.proyectos || {};
    const adecuaciones = (v.adecuaciones || []).filter(a => String(a.descripcion || '').trim());
    const telegram = await enviarTelegram([
      '🛠️ <b>Visita de viabilidad realizada</b>',
      `👤 <b>Cliente:</b> ${t(p.cliente || 'Sin nombre')} · ${t(p.ubicacion || '')}`,
      `📋 <b>Concepto de campo:</b> ${t(v.concepto)}`,
      sugerido !== v.concepto ? `🤖 Sugerido por el checklist: ${t(sugerido)}` : null,
      `🔌 ${v.cargas.length} carga(s) · ${n1(resumen.potencia_instalada_w)} W instalados · ${n1(resumen.energia_dia_kwh)} kWh/día`,
      resumen.mayor_pico_arranque_w > 0 ? `⚠️ Pico de arranque de motor: +${n1(resumen.mayor_pico_arranque_w)} W` : null,
      adecuaciones.length ? `🧱 ${adecuaciones.length} adecuación(es) acordada(s) con el cliente` : null,
      v.firma?.nombre ? `✍️ Firmado en pantalla por ${t(v.firma.nombre)}` : null,
      `📷 ${(v.fotos || []).filter(f => f.categoria !== 'firma_cliente').length} foto(s)`,
      `🙋 Técnico: ${t(v.tecnico_nombre || perfil.nombre || perfil.email)}`,
      '➡️ Pendiente de dimensionamiento final en Preventa'
    ]);

    return NextResponse.json({
      success: true,
      telegram,
      message: telegram.enviado
        ? 'Visita enviada a Preventa y aviso publicado en Telegram.'
        : `Visita enviada a Preventa. El aviso de Telegram no salió (${telegram.motivo}).`
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ error: err.message || 'Error al enviar la visita.' }, { status });
  }
}
