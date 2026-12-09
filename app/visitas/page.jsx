'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AuthGate, { nombreRol } from '../../components/AuthGate';
import { supabase } from '../../lib/supabase';

export default function VisitasPage() {
  return <AuthGate>{({ perfil, salir }) => <ListaVisitas perfil={perfil} salir={salir} />}</AuthGate>;
}

const ETIQUETA = {
  sin_iniciar: { texto: 'Sin iniciar', clase: 'bg-amber-50 text-amber-700 border-amber-200' },
  borrador: { texto: 'En curso', clase: 'bg-blue-50 text-brand-blue border-blue-200' },
  enviada: { texto: 'Enviada a Preventa', clase: 'bg-green-50 text-brand-success border-green-200' }
};

function ListaVisitas({ perfil, salir }) {
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [verEnviadas, setVerEnviadas] = useState(false);

  useEffect(() => {
    (async () => {
      setCargando(true);
      const { data, error } = await supabase
        .from('proyectos')
        .select('id, cliente, telefono, ubicacion, kit_recomendado, viabilidad_solicitada_en, notas_seguimiento, visitas(id, estado, fecha_visita, actualizado_en, tecnico_nombre)')
        .eq('estado', 'viabilidad')
        .order('viabilidad_solicitada_en', { ascending: true, nullsFirst: false });
      if (error) setError(error.message);
      setFilas(data || []);
      setCargando(false);
    })();
  }, []);

  const estadoDe = p => {
    const v = Array.isArray(p.visitas) ? p.visitas[0] : p.visitas;
    return v?.estado || 'sin_iniciar';
  };
  const visibles = filas.filter(p => verEnviadas || estadoDe(p) !== 'enviada');
  const enviadas = filas.filter(p => estadoDe(p) === 'enviada').length;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="bg-white border-b border-border px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/logo-sinergy.webp" alt="Sinergy" className="h-8 w-auto" />
          <div className="leading-tight min-w-0">
            <div className="text-sm font-bold text-brand-text">Visitas de campo</div>
            <div className="text-[11px] text-brand-muted truncate">
              {perfil.nombre || perfil.email} · {nombreRol(perfil.rol)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {perfil.rol !== 'infraestructura' && (
            <Link href="/" className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue">
              Dimensionador
            </Link>
          )}
          <button type="button" onClick={salir} className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-muted">
            Salir
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs text-brand-muted m-0">
            Proyectos con viabilidad solicitada por Comercial, el más antiguo primero.
          </p>
          {enviadas > 0 && (
            <button type="button" onClick={() => setVerEnviadas(v => !v)} className="text-xs font-semibold text-brand-blue whitespace-nowrap ml-3">
              {verEnviadas ? 'Ocultar enviadas' : `Ver enviadas (${enviadas})`}
            </button>
          )}
        </div>

        {cargando && <p className="text-sm text-brand-muted">Cargando…</p>}
        {error && <p className="text-sm text-brand-danger">Error: {error}</p>}
        {!cargando && !error && visibles.length === 0 && (
          <div className="bg-white border border-border rounded-xl p-6 text-center text-sm text-brand-muted">
            No hay visitas pendientes.
          </div>
        )}

        {visibles.map(p => {
          const est = ETIQUETA[estadoDe(p)];
          const solicitada = p.viabilidad_solicitada_en
            ? new Date(p.viabilidad_solicitada_en).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' })
            : null;
          return (
            <Link
              key={p.id}
              href={`/visitas/${p.id}`}
              className="block bg-white border border-border rounded-xl p-4 hover:border-brand-blue active:bg-blue-50/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-brand-text truncate">{p.cliente || 'Sin nombre'}</div>
                  <div className="text-xs text-brand-muted mt-0.5">{p.ubicacion || 'Sin ubicación'}</div>
                </div>
                <span className={`text-[10px] font-bold uppercase tracking-wide border rounded px-2 py-1 whitespace-nowrap ${est.clase}`}>
                  {est.texto}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-text mt-3">
                <span>📦 {p.kit_recomendado || 'A la medida'}</span>
                {solicitada && <span>🗓️ Solicitada {solicitada}</span>}
                {p.telefono && <span>📞 {p.telefono}</span>}
              </div>
            </Link>
          );
        })}
      </main>
    </div>
  );
}
