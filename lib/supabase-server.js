// Utilidades de servidor (rutas /api): valida el usuario que llama y devuelve
// un cliente de Supabase que actúa con SU sesión, así las reglas RLS aplican.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase-config';

export class AuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

export async function requireUser(req, rolesPermitidos = null) {
  const header = req.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AuthError('Inicia sesión para usar esta función.');

  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: userData, error: userError } = await db.auth.getUser(token);
  if (userError || !userData?.user) throw new AuthError('Sesión vencida. Vuelve a iniciar sesión.');

  const { data: perfil } = await db
    .from('perfiles')
    .select('id, email, nombre, rol, activo')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (!perfil?.rol || !perfil.activo) {
    throw new AuthError('Tu usuario no tiene un rol asignado.', 403);
  }
  if (rolesPermitidos && !rolesPermitidos.includes(perfil.rol)) {
    throw new AuthError('Tu rol no tiene permiso para esta acción.', 403);
  }

  return { db, user: userData.user, perfil };
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
