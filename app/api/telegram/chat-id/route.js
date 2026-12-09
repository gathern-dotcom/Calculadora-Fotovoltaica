// Ayuda para la configuración: lista los grupos donde el bot ha recibido
// mensajes, para copiar su ID en TELEGRAM_CHAT_ID. Solo preventa y admin.
// Uso: agrega el bot al grupo, escribe /start@NombreDelBot en el grupo y
// llama esta ruta desde la app (Proyectos → Configurar Telegram).
import { NextResponse } from 'next/server';
import { requireUser, AuthError } from '../../../../lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    await requireUser(req, ['preventa', 'admin']);
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      return NextResponse.json({ error: 'Falta TELEGRAM_BOT_TOKEN en las variables de Vercel.' }, { status: 400 });
    }
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || 'Telegram no respondió.');

    const chats = {};
    for (const u of data.result || []) {
      const chat = (u.message || u.my_chat_member || u.channel_post || {}).chat;
      if (chat && chat.type !== 'private') chats[chat.id] = { id: chat.id, titulo: chat.title, tipo: chat.type };
    }
    return NextResponse.json({
      configurado: Boolean(process.env.TELEGRAM_CHAT_ID),
      chatActual: process.env.TELEGRAM_CHAT_ID || null,
      grupos: Object.values(chats)
    });
  } catch (err) {
    const status = err instanceof AuthError ? err.status : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
