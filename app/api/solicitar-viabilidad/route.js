// =========================================================================
// API ROUTE: /api/solicitar-viabilidad
// Pasa el proyecto a estado "viabilidad", avisa al grupo de Telegram y
// (opcional) envía el correo a ingeniería. Los datos se leen de la base de
// datos, no del navegador, para que el aviso refleje lo que quedó guardado.
// =========================================================================

import { NextResponse } from 'next/server';
import { requireUser, AuthError, escapeHtml } from '../../../lib/supabase-server';
import { enviarTelegram, telegramConfigurado, t } from '../../../lib/telegram';

export const dynamic = 'force-dynamic';

const fmt = n => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 });

export async function POST(req) {
  try {
    const { db, user, perfil } = await requireUser(req, ['comercial', 'preventa', 'admin']);
    const { proyectoId, comentarios = '', emailDestino } = await req.json();
    if (!proyectoId) {
      return NextResponse.json({ error: 'Guarda el proyecto antes de solicitar la viabilidad.' }, { status: 400 });
    }

    const { data: p, error: readError } = await db
      .from('proyectos')
      .select('*')
      .eq('id', proyectoId)
      .maybeSingle();
    if (readError) throw readError;
    if (!p) return NextResponse.json({ error: 'No se encontró el proyecto.' }, { status: 404 });

    // 1. Estado del proyecto
    const ahora = new Date().toISOString();
    const nota = comentarios.trim()
      ? `${p.notas_seguimiento ? p.notas_seguimiento + '\n' : ''}[Viabilidad solicitada por ${perfil.nombre || perfil.email}] ${comentarios.trim()}`
      : p.notas_seguimiento;
    const { error: updError } = await db
      .from('proyectos')
      .update({
        estado: 'viabilidad',
        viabilidad_solicitada_en: ahora,
        viabilidad_solicitada_por: user.id,
        notas_seguimiento: nota
      })
      .eq('id', proyectoId);
    if (updError) throw updError;

    const r = p.resultados || {};
    const equipos = Array.isArray(p.equipos) ? p.equipos : [];
    const appUrl = process.env.APP_URL || req.headers.get('origin') || '';

    // 2. Aviso al grupo de Telegram
    const telegram = await enviarTelegram([
      '☀️ <b>Nueva solicitud de viabilidad</b>',
      `👤 <b>Cliente:</b> ${t(p.cliente || 'Sin nombre')}`,
      `📍 <b>Ubicación:</b> ${t(p.ubicacion || 'Sin ubicación')}`,
      p.telefono ? `📞 ${t(p.telefono)}` : null,
      `📦 <b>Prediseño:</b> ${t(p.kit_recomendado || 'A la medida')}`,
      `⚡ ${fmt(r.consumo_diario_wh)} Wh/día · ${fmt(r.num_paneles)} paneles · inversor ${fmt(r.inversor_w)} W · ${fmt(r.num_baterias)} baterías`,
      `🔌 ${equipos.length} equipo(s) declarados por comercial — Infraestructura valida V, A y fases en campo`,
      comentarios.trim() ? `📝 ${t(comentarios.trim())}` : null,
      `🙋 Solicitó: ${t(perfil.nombre || perfil.email)}`,
      appUrl ? `🔗 ${t(appUrl)}` : null
    ]);

    // 3. Correo a ingeniería (opcional, si Resend está configurado)
    let correo = { enviado: false, motivo: 'Resend no configurado' };
    const resendApiKey = process.env.RESEND_API_KEY;
    const destino = emailDestino || process.env.CORREO_INGENIERIA;
    if (resendApiKey && destino) {
      const filas = equipos.length
        ? equipos
            .map(
              eq => `<tr><td style="padding:6px;border:1px solid #ddd;">${escapeHtml(eq.equipo || eq.name)}</td><td style="padding:6px;border:1px solid #ddd;">${escapeHtml(eq.potencia_w ?? eq.power)} W</td><td style="padding:6px;border:1px solid #ddd;">${escapeHtml(eq.cantidad ?? eq.qty)}</td><td style="padding:6px;border:1px solid #ddd;">${escapeHtml(eq.horas_dia ?? eq.hours)} h</td></tr>`
            )
            .join('')
        : '<tr><td colspan="4" style="padding:6px;text-align:center;">Sin desglose de equipos</td></tr>';

      const html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#333;line-height:1.5;border:1px solid #ddd;border-radius:8px;overflow:hidden;">
          <div style="background:#0040CC;color:#fff;padding:20px;text-align:center;">
            <h2 style="margin:0;font-size:20px;">Solicitud de viabilidad técnica</h2>
            <p style="margin:5px 0 0;font-size:13px;opacity:.9;">Sinergy Soluciones Integrales</p>
          </div>
          <div style="padding:20px;">
            <h3 style="color:#0040CC;margin-top:0;">1. Cliente</h3>
            <p style="margin:4px 0;"><strong>Cliente:</strong> ${escapeHtml(p.cliente || 'No especificado')}</p>
            <p style="margin:4px 0;"><strong>Teléfono:</strong> ${escapeHtml(p.telefono || 'No especificado')}</p>
            <p style="margin:4px 0;"><strong>Cédula:</strong> ${escapeHtml(p.cedula || 'No especificado')}</p>
            <p style="margin:4px 0;"><strong>NIU:</strong> ${escapeHtml(p.niu || 'No especificado')}</p>
            <p style="margin:4px 0;"><strong>Ubicación:</strong> ${escapeHtml(p.ubicacion || 'No especificado')}</p>
            <h3 style="color:#0040CC;">2. Prediseño comercial</h3>
            <ul style="padding-left:20px;margin:10px 0;">
              <li><strong>Kit:</strong> ${escapeHtml(p.kit_recomendado || 'A la medida')}</li>
              <li><strong>Consumo diario:</strong> ${(Number(r.consumo_diario_wh || 0) / 1000).toFixed(2)} kWh/día</li>
              <li><strong>Paneles:</strong> ${fmt(r.num_paneles)}</li>
              <li><strong>Baterías:</strong> ${fmt(r.num_baterias)}</li>
              <li><strong>Inversor:</strong> ${fmt(r.inversor_w)} W</li>
            </ul>
            ${comentarios.trim() ? `<div style="background:#f9f9f9;border-left:4px solid #FF8000;padding:10px 14px;margin:15px 0;"><strong>Observaciones del asesor:</strong><br>${escapeHtml(comentarios.trim())}</div>` : ''}
            <h3 style="color:#0040CC;">3. Equipos declarados</h3>
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <thead><tr style="background:#f0f4fc;text-align:left;"><th style="padding:6px;border:1px solid #ddd;">Equipo</th><th style="padding:6px;border:1px solid #ddd;">Potencia</th><th style="padding:6px;border:1px solid #ddd;">Cant.</th><th style="padding:6px;border:1px solid #ddd;">Horas/día</th></tr></thead>
              <tbody>${filas}</tbody>
            </table>
          </div>
          <div style="background:#f5f5f5;color:#777;text-align:center;padding:12px;font-size:11px;">Solicitado por ${escapeHtml(perfil.nombre || perfil.email)} desde el Dimensionador FV.</div>
        </div>`;

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resendApiKey}` },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'Dimensionador Sinergy <onboarding@resend.dev>',
          to: [destino],
          subject: `Solicitud de viabilidad: ${p.cliente || 'Nuevo proyecto'} (${p.ubicacion || 'sin ubicación'})`,
          html
        })
      });
      correo = res.ok ? { enviado: true } : { enviado: false, motivo: `Resend: ${await res.text()}` };
    }

    const avisos = [];
    if (telegram.enviado) avisos.push('aviso enviado a Telegram');
    else if (telegramConfigurado()) avisos.push(`Telegram falló (${telegram.motivo})`);
    else avisos.push('Telegram aún no está configurado');
    if (correo.enviado) avisos.push(`correo enviado a ${destino}`);
    else if (resendApiKey && destino) avisos.push(`el correo falló (${correo.motivo})`);

    return NextResponse.json({
      success: true,
      estado: 'viabilidad',
      telegram,
      correo,
      message: `Proyecto pasado a "Viabilidad solicitada"; ${avisos.join('; ')}.`
    });
  } catch (error) {
    const status = error instanceof AuthError ? error.status : 500;
    return NextResponse.json({ error: error.message || 'Error al solicitar la viabilidad.' }, { status });
  }
}
