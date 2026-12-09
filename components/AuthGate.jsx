'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { SUPABASE_URL } from '../lib/supabase-config';

const ROLES = {
  comercial: 'Comercial',
  infraestructura: 'Infraestructura',
  preventa: 'Preventa',
  admin: 'Administrador'
};

export function nombreRol(rol) {
  return ROLES[rol] || 'Sin rol';
}

// Envuelve la app: sin sesión muestra el inicio de sesión; con sesión pero
// sin rol asignado muestra un aviso; con rol entrega { session, perfil, salir }.
export default function AuthGate({ children }) {
  const [session, setSession] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    (async () => {
      // Sin señal, Supabase reintenta renovar un acceso vencido durante mucho
      // tiempo. Si este celular ya inició sesión antes y no hay conexión, se entra
      // directo en modo sin señal con el perfil guardado.
      const offline = sesionSinSenal();
      if (offline && !(await hayConexion())) {
        if (!activo) return;
        setSession(offline.session);
        setPerfil({ ...offline.perfil, sinSenal: true });
        setCargando(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      if (!activo) return;
      setSession(data.session);
      if (!data.session) setCargando(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nueva) => {
      setSession(nueva);
      if (!nueva) {
        setPerfil(null);
        setCargando(false);
      }
    });
    return () => {
      activo = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user?.id || session.sinSenal) return;
    setCargando(true);
    supabase
      .from('perfiles')
      .select('id, email, nombre, rol, activo')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          // Sin señal: se usa el perfil que quedó guardado en este celular
          const guardado = leerPerfilGuardado(session.user.id);
          setPerfil(guardado ? { ...guardado, sinSenal: true } : { id: session.user.id, email: session.user.email, rol: null, activo: true });
        } else {
          setPerfil(data || { id: session.user.id, email: session.user.email, rol: null, activo: true });
          if (data) guardarPerfil(data);
        }
        setCargando(false);
      });
  }, [session?.user?.id, session?.sinSenal]);

  const salir = async () => {
    try {
      localStorage.removeItem(CLAVE_PERFIL);
    } catch {
      /* sin almacenamiento */
    }
    await supabase.auth.signOut();
    if (session?.sinSenal) window.location.reload();
  };

  if (cargando) {
    return <Pantalla><p className="text-sm text-brand-muted">Cargando…</p></Pantalla>;
  }

  if (!session) return <Login />;

  if (!perfil?.rol || !perfil.activo) {
    return (
      <Pantalla>
        <h2 className="text-base font-bold text-brand-text m-0">Usuario sin rol asignado</h2>
        <p className="text-sm text-brand-muted mt-2">
          Ingresaste como <strong>{session.user.email}</strong>, pero aún no tienes un rol
          (comercial, infraestructura o preventa). Pide al administrador que te lo asigne.
        </p>
        <button type="button" onClick={salir} className="mt-4 text-sm font-semibold text-brand-blue">
          Cerrar sesión
        </button>
      </Pantalla>
    );
  }

  return children({ session, perfil, salir });
}

// ---- Perfil guardado en el celular para trabajar sin señal ----
const CLAVE_PERFIL = 'sinergy-perfil';
const CLAVE_SESION = 'sb-brcnxiqetcuhnfvlcwgp-auth-token';

function guardarPerfil(perfil) {
  try {
    localStorage.setItem(CLAVE_PERFIL, JSON.stringify(perfil));
  } catch {
    /* sin almacenamiento */
  }
}

function leerPerfilGuardado(userId) {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE_PERFIL) || 'null');
    return p && (!userId || p.id === userId) ? p : null;
  } catch {
    return null;
  }
}

// ¿Responde Supabase? (navigator.onLine no basta: el celular puede tener wifi sin internet)
async function hayConexion() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    await fetch(`${SUPABASE_URL}/auth/v1/health`, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(t);
    return true;
  } catch {
    return false;
  }
}

function sesionSinSenal() {
  try {
    // La sesión de Supabase sigue en el celular (no se cerró sesión) aunque el acceso esté vencido
    const raw = Object.keys(localStorage).find(k => k === CLAVE_SESION || (k.startsWith('sb-') && k.endsWith('-auth-token')));
    const stored = raw ? JSON.parse(localStorage.getItem(raw) || 'null') : null;
    const userId = stored?.user?.id;
    const perfil = leerPerfilGuardado(userId);
    if (!userId || !perfil?.rol) return null;
    return { session: { user: stored.user, sinSenal: true }, perfil };
  } catch {
    return null;
  }
}

function Pantalla({ children }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
      <div className="bg-white border border-border rounded-2xl shadow-sm p-7 w-full max-w-sm">
        <img src="/logo-sinergy.webp" alt="Sinergy Soluciones Integrales" className="h-10 w-auto mb-5" />
        {children}
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [estado, setEstado] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const entrar = async e => {
    e.preventDefault();
    setEnviando(true);
    setEstado(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setEstado({ tipo: 'error', texto: 'Correo o contraseña incorrectos.' });
    setEnviando(false);
  };

  const recuperar = async () => {
    if (!email.trim()) {
      setEstado({ tipo: 'error', texto: 'Escribe tu correo y vuelve a pulsar "Olvidé mi contraseña".' });
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/restablecer`
    });
    setEstado(
      error
        ? { tipo: 'error', texto: 'No se pudo enviar el correo. Intenta de nuevo.' }
        : { tipo: 'ok', texto: 'Te enviamos un correo para crear una nueva contraseña.' }
    );
  };

  return (
    <Pantalla>
      <h2 className="text-base font-bold text-brand-text m-0">Dimensionador FV</h2>
      <p className="text-xs text-brand-muted mt-1 mb-4">Ingresa con tu usuario de Sinergy.</p>
      <form onSubmit={entrar} className="space-y-3">
        <input
          type="email"
          required
          autoComplete="email"
          placeholder="Correo"
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-blue"
        />
        <input
          type="password"
          required
          autoComplete="current-password"
          placeholder="Contraseña"
          value={password}
          onChange={e => setPassword(e.target.value)}
          className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-blue"
        />
        {estado && (
          <p className={`text-xs m-0 ${estado.tipo === 'ok' ? 'text-brand-success' : 'text-brand-danger'}`}>{estado.texto}</p>
        )}
        <button
          type="submit"
          disabled={enviando}
          className="w-full bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-semibold py-2.5 rounded-lg"
        >
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
        <button type="button" onClick={recuperar} className="w-full text-xs text-brand-muted hover:text-brand-blue">
          Olvidé mi contraseña
        </button>
      </form>
    </Pantalla>
  );
}
