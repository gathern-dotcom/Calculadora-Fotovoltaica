// Avisos al grupo de Telegram. Variables en Vercel:
//   TELEGRAM_BOT_TOKEN (de @BotFather) y TELEGRAM_CHAT_ID (ID del grupo, empieza por -100…)
import { escapeHtml } from './supabase-server';

export function telegramConfigurado() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function enviarTelegram(lineas) {
  if (!telegramConfigurado()) return { enviado: false, motivo: 'Telegram no configurado' };
  const texto = lineas.filter(l => l !== null && l !== undefined).join('\n');
  const res = await fetch(
    `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: process.env.TELEGRAM_CHAT_ID,
        text: texto,
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    return { enviado: false, motivo: data.description || `Telegram respondió ${res.status}` };
  }
  return { enviado: true };
}

// Texto seguro para parse_mode HTML
export const t = escapeHtml;
