'use client';

import { useEffect, useRef, useState } from 'react';
import AuthGate, { nombreRol } from '../../components/AuthGate';
import { supabase } from '../../lib/supabase';
import { conTiempo, sinRed, contarPendientes, leerListaLocal, leerVisitaLocal, prepararSinSenal, sincronizarTodo } from '../../lib/sincronizacion';

export default function VisitasPage() {
  return <AuthGate>{({ perfil, salir }) => <ListaVisitas perfil={perfil} salir={salir} />}</AuthGate>;
}

const ETIQUETA = {
  sin_iniciar: { texto: 'Sin iniciar', clase: 'bg-amber-50 text-amber-700 border-amber-200' },
  borrador: { texto: 'En curso', clase: 'bg-blue-50 text-brand-blue border-blue-200' },
  enviada: { texto: 'Enviada a Preventa', clase: 'bg-green-50 text-brand-success border-green-200' },
  por_enviar: { texto: 'Por enviar', clase: 'bg-amber-50 text-amber-700 border-amber-200' }
};

function ListaVisitas({ perfil, salir }) {
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [verEnviadas, setVerEnviadas] = useState(false);
  const [sinSenal, setSinSenal] = useState(false);
  const [locales, setLocales] = useState({});
  const [pendientes, setPendientes] = useState({ visitas: 0, fotos: 0 });
  const [preparacion, setPreparacion] = useState(null);
  const [instalada, setInstalada] = useState(true);
  const filasRef = useRef([]);
  filasRef.current = filas;

  const refrescarLocal = async lista => {
    const regs = {};
    for (const p of lista) {
      const r = await leerVisitaLocal(p.id).catch(() => null);
      if (r) regs[p.id] = r;
    }
    setLocales(regs);
    setPendientes(await contarPendientes().catch(() => ({ visitas: 0, fotos: 0 })));
  };

  useEffect(() => {
    setInstalada(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
    (async () => {
      setCargando(true);
      let lista = [];
      try {
        if (perfil.sinSenal || sinRed()) throw new TypeError('sin señal');
        const { data, error } = await conTiempo(
          supabase
            .from('proyectos')
            .select('id, cliente, telefono, ubicacion, kit_recomendado, viabilidad_solicitada_en, visitas(id, estado, fecha_visita, actualizado_en, tecnico_nombre)')
            .eq('estado', 'viabilidad')
            .order('viabilidad_solicitada_en', { ascending: true, nullsFirst: false }),
          15000
        );
        if (error) throw error;
        lista = data || [];
        // Hay señal: se sube lo que haya quedado pendiente en el celular
        sincronizarTodo().then(() => refrescarLocal(lista));
      } catch {
        const guardada = await leerListaLocal().catch(() => null);
        if (guardada?.proyectos) {
          lista = guardada.proyectos;
          setSinSenal(true);
        } else {
          setError('Sin señal y no hay visitas guardadas en el celular.');
        }
      }
      setFilas(lista);
      await refrescarLocal(lista);
      setCargando(false);
    })();
    const alSincronizar = () => refrescarLocal(filasRef.current);
    window.addEventListener('sinergy-sincronizado', alSincronizar);
    return () => window.removeEventListener('sinergy-sincronizado', alSincronizar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function estadoDe(p) {
    const local = locales[p.id];
    if (local?.visita?.estado === 'enviada') return 'enviada';
    if (local?.envioPendiente) return 'por_enviar';
    const v = Array.isArray(p.visitas) ? p.visitas[0] : p.visitas;
    return v?.estado || local?.visita?.estado || 'sin_iniciar';
  }

  const preparar = async () => {
    setPreparacion({ estado: 'trabajando', texto: 'Guardando visitas en el celular…' });
    try {
      const n = await prepararSinSenal(filas.filter(p => estadoDe(p) !== 'enviada'));
      await refrescarLocal(filas);
      setPreparacion({ estado: 'ok', texto: `Listo: ${n} visita(s) guardadas en el celular. Ya puedes abrirlas sin señal.` });
    } catch (err) {
      setPreparacion({ estado: 'error', texto: 'No se pudo preparar: ' + err.message });
    }
  };

  const sincronizarAhora = async () => {
    setPreparacion({ estado: 'trabajando', texto: 'Subiendo lo pendiente…' });
    const res = await sincronizarTodo();
    await refrescarLocal(filas);
    const fallos = res.filter(r => !r.ok);
    setPreparacion(
      fallos.length
        ? { estado: 'error', texto: fallos.some(f => f.sinSenal) ? 'Sigue sin señal. Se subirá solo cuando vuelva.' : fallos.map(f => f.mensaje).join(' · ') }
        : { estado: 'ok', texto: 'Todo subido.' }
    );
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
          <a href="/hojas-vida" className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue">
            Hojas de vida
          </a>
          {perfil.rol !== 'infraestructura' && (
            <a href="/" className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue">
              Dimensionador
            </a>
          )}
          <button type="button" onClick={salir} className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-muted">
            Salir
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-4 space-y-3">
        {sinSenal && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
            Sin señal: estás viendo las visitas guardadas en el celular.
          </div>
        )}

        <div className="bg-white border border-border rounded-xl p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-brand-text">Trabajo sin señal</div>
              <div className="text-brand-muted">
                {pendientes.visitas || pendientes.fotos
                  ? `Por subir: ${pendientes.visitas} visita(s) y ${pendientes.fotos} foto(s)`
                  : 'Nada pendiente por subir'}
              </div>
            </div>
            {(pendientes.visitas > 0 || pendientes.fotos > 0) && !sinSenal && (
              <button type="button" onClick={sincronizarAhora} className="border border-brand-blue text-brand-blue font-bold rounded-lg px-3 py-2 whitespace-nowrap">
                Subir ahora
              </button>
            )}
          </div>
          {!sinSenal && (
            <button
              type="button"
              onClick={preparar}
              disabled={preparacion?.estado === 'trabajando' || !filas.length}
              className="w-full bg-brand-blue disabled:bg-gray-300 text-white font-bold rounded-lg py-2.5"
            >
              📥 Preparar para trabajar sin señal
            </button>
          )}
          {preparacion && (
            <p className={`m-0 ${preparacion.estado === 'error' ? 'text-brand-danger' : preparacion.estado === 'ok' ? 'text-brand-success' : 'text-brand-muted'}`}>
              {preparacion.texto}
            </p>
          )}
          {!instalada && (
            <p className="m-0 text-brand-muted">
              Para abrirla sin internet, instala la app: menú del navegador (⋮ o Compartir) → <strong>Agregar a pantalla de inicio</strong>.
            </p>
          )}
        </div>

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
            <a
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
              {locales[p.id] && (
                <div className="text-[11px] text-brand-muted mt-2">
                  📱 Guardada en el celular{locales[p.id].pendiente ? ' · con cambios por subir' : ''}
                </div>
              )}
            </a>
          );
        })}
      </main>
    </div>
  );
}
