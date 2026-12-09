'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Llega aquí desde el correo de "Olvidé mi contraseña" (o una invitación):
// Supabase abre la sesión con el enlace y el usuario define su contraseña.
export default function Restablecer() {
  const [listo, setListo] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setListo(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setListo(Boolean(s)));
    return () => sub.subscription.unsubscribe();
  }, []);

  const guardar = async e => {
    e.preventDefault();
    if (password.length < 8) return setEstado({ tipo: 'error', texto: 'Usa al menos 8 caracteres.' });
    if (password !== confirmar) return setEstado({ tipo: 'error', texto: 'Las contraseñas no coinciden.' });
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return setEstado({ tipo: 'error', texto: 'No se pudo guardar. Pide un enlace nuevo.' });
    setEstado({ tipo: 'ok', texto: 'Contraseña guardada. Entrando…' });
    setTimeout(() => window.location.assign('/'), 1200);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
      <div className="bg-white border border-border rounded-2xl shadow-sm p-7 w-full max-w-sm">
        <img src="/logo-sinergy.webp" alt="Sinergy Soluciones Integrales" className="h-10 w-auto mb-5" />
        <h2 className="text-base font-bold text-brand-text m-0">Crear nueva contraseña</h2>
        {!listo ? (
          <p className="text-sm text-brand-muted mt-3">
            Abre esta página desde el enlace que llegó a tu correo. Si el enlace venció, pide uno nuevo en la pantalla de ingreso.
          </p>
        ) : (
          <form onSubmit={guardar} className="space-y-3 mt-4">
            <input type="password" placeholder="Nueva contraseña" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-blue" />
            <input type="password" placeholder="Repite la contraseña" value={confirmar} onChange={e => setConfirmar(e.target.value)} autoComplete="new-password" className="w-full border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-blue" />
            {estado && <p className={`text-xs m-0 ${estado.tipo === 'ok' ? 'text-brand-success' : 'text-brand-danger'}`}>{estado.texto}</p>}
            <button type="submit" className="w-full bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-semibold py-2.5 rounded-lg">Guardar contraseña</button>
          </form>
        )}
      </div>
    </div>
  );
}
