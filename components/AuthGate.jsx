'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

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
    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return;
      setSession(data.session);
      if (!data.session) setCargando(false);
    });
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
    if (!session?.user?.id) return;
    setCargando(true);
    supabase
      .from('perfiles')
      .select('id, email, nombre, rol, activo')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        setPerfil(data || { id: session.user.id, email: session.user.email, rol: null, activo: true });
        setCargando(false);
      });
  }, [session?.user?.id]);

  const salir = () => supabase.auth.signOut();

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
