'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { hoyBogota } from '../lib/fechas';

// Etapas del proceso comercial (el id es el valor guardado en proyectos.estado)
const ETAPAS = [
  { id: 'cotizado', texto: 'Cotizado', color: '#0040CC' },
  { id: 'seguimiento', texto: 'En seguimiento', color: '#E0A100' },
  { id: 'viabilidad', texto: 'Viabilidad solicitada', color: '#7C3AED' },
  { id: 'cierre', texto: 'En cierre', color: '#0A2F86' },
  { id: 'ganado', texto: 'Ganado', color: '#0E7A4D' },
  { id: 'perdido', texto: 'Descartado', color: '#9AA6B8' }
];
const ETAPA = Object.fromEntries(ETAPAS.map(e => [e.id, e]));
const cerrado = estado => estado === 'ganado' || estado === 'perdido';

// ---- fechas (YYYY-MM-DD en hora de Bogotá) ----
const aDia = s => {
  const [a, m, d] = String(s).split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86400000;
};
const deDia = n => new Date(n * 86400000).toISOString().slice(0, 10);
const sumarDias = (s, n) => deDia(aDia(s) + n);
const fechaCorta = s => new Date(`${s}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

function cuando(fecha, estado, hoy) {
  if (cerrado(estado)) return null;
  if (!fecha) return { tipo: 'sin', texto: 'Sin fecha', clase: 'text-brand-muted bg-[#EEF2F8]' };
  const d = aDia(fecha) - aDia(hoy);
  if (d < 0) return { tipo: 'atrasado', texto: `Atrasado ${-d} ${d === -1 ? 'día' : 'días'}`, clase: 'text-[#9A2A0E] bg-[#FDE8E1]' };
  if (d === 0) return { tipo: 'hoy', texto: 'Hoy', clase: 'text-[#5C4300] bg-[#FFF1B8]' };
  if (d === 1) return { tipo: 'proximo', texto: 'Mañana', clase: 'text-[#0A2F86] bg-[#E6ECFA]' };
  if (d <= 7) return { tipo: 'proximo', texto: `En ${d} días`, clase: 'text-[#0A2F86] bg-[#E6ECFA]' };
  return { tipo: 'despues', texto: fechaCorta(fecha), clase: 'text-brand-muted bg-[#EEF2F8]' };
}

const pesos = v => `$${Math.round(Number(v)).toLocaleString('es-CO')}`;
function precioDe(p) {
  const ing = p.parametros?.ingenieria;
  if (ing?.estado === 'aprobado' && ing?.precio?.contado > 0) return { valor: ing.precio.contado, nota: 'de Ingeniería' };
  if (Number(p.precio_final) > 0) return { valor: Number(p.precio_final), nota: '' };
  return null;
}
const kitCorto = p => (p.kit_recomendado || 'A la medida').replace('Proyecto a la medida con Ingeniería', 'A la medida').split('—')[0].trim();

function enlaceWhatsApp(p) {
  const tel = String(p.telefono || '').replace(/\D/g, '');
  if (tel.length < 7) return null;
  const numero = tel.startsWith('57') ? tel : `57${tel}`;
  const nombre = p.cliente ? p.cliente.split(' ')[0] : '';
  const ubicacion = p.ubicacion ? ` para su predio en ${p.ubicacion}` : '';
  const texto = `Hola${nombre ? ` ${nombre}` : ''}, le saludamos de Sinergy Soluciones Integrales. Le escribimos por la propuesta solar (${kitCorto(p)})${ubicacion}. ¿Pudo revisarla? Con gusto resolvemos sus dudas sobre los equipos o las formas de pago (contado o financiado).`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
const enlaceTel = p => {
  const tel = String(p.telefono || '').replace(/[^\d+]/g, '');
  return tel.length >= 7 ? `tel:${tel}` : null;
};

const ESTADO_ING = {
  aprobado: { texto: 'Ingeniería aprobó', clase: 'text-[#0B5E3B] bg-[#D6F5E5]' },
  revisar: { texto: 'Ingeniería debe revisar', clase: 'text-[#5C4300] bg-[#FFF1B8]' },
  borrador: { texto: 'En Ingeniería', clase: 'text-brand-muted bg-[#EEF2F8]' }
};

export default function ProyectosTab({ proyectos = [], loadingProyectos = false, onRefresh, onLoadProject, onDeleteProject, puedeBorrar = false, perfil = null }) {
  const [vista, setVista] = useState('agenda'); // agenda | etapas | todos
  const [etapa, setEtapa] = useState('cotizado');
  const [buscar, setBuscar] = useState('');
  const [abiertoId, setAbiertoId] = useState(null);
  const [locales, setLocales] = useState({}); // cambios aún no recargados (para que se vean al instante)
  const [aviso, setAviso] = useState(null);
  const [correo, setCorreo] = useState(null);
  const hoy = useMemo(() => hoyBogota(), []);

  useEffect(() => setLocales({}), [proyectos]);

  const lista = useMemo(() => proyectos.map(p => ({ ...p, estado: p.estado || 'cotizado', ...(locales[p.id] || {}) })), [proyectos, locales]);
  const filtrada = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter(p => [p.cliente, p.telefono, p.cedula, p.ubicacion, p.kit_recomendado, p.notas_seguimiento].some(v => String(v || '').toLowerCase().includes(q)));
  }, [lista, buscar]);

  const porFecha = (a, b) => (a.fecha_proximo_contacto || '9999') < (b.fecha_proximo_contacto || '9999') ? -1 : (a.fecha_proximo_contacto || '9999') > (b.fecha_proximo_contacto || '9999') ? 1 : 0;
  const abiertos = filtrada.filter(p => !cerrado(p.estado)).sort(porFecha);
  const grupos = {
    atrasado: abiertos.filter(p => cuando(p.fecha_proximo_contacto, p.estado, hoy)?.tipo === 'atrasado'),
    hoy: abiertos.filter(p => cuando(p.fecha_proximo_contacto, p.estado, hoy)?.tipo === 'hoy'),
    proximo: abiertos.filter(p => cuando(p.fecha_proximo_contacto, p.estado, hoy)?.tipo === 'proximo'),
    sin: abiertos.filter(p => !p.fecha_proximo_contacto),
    despues: abiertos.filter(p => cuando(p.fecha_proximo_contacto, p.estado, hoy)?.tipo === 'despues')
  };
  const abierto = lista.find(p => p.id === abiertoId) || null;

  const actualizar = async (p, campos) => {
    setAviso(null);
    if (campos.estado === 'ganado' && p.motor === 'v5' && p.parametros?.ingenieria?.estado !== 'aprobado') {
      setAviso({ tipo: 'error', texto: 'Para marcarlo como ganado, Ingeniería debe aprobar el diseño. Solicite la viabilidad desde el cotizador si aún no lo ha hecho.' });
      return false;
    }
    setLocales(l => ({ ...l, [p.id]: { ...(l[p.id] || {}), ...campos } }));
    const { error } = await supabase.from('proyectos').update(campos).eq('id', p.id);
    if (error) {
      setLocales(l => {
        const { [p.id]: _, ...resto } = l;
        return resto;
      });
      setAviso({ tipo: 'error', texto: `No se guardó: ${error.message}` });
      return false;
    }
    onRefresh?.();
    return true;
  };

  const enviarCorreo = async () => {
    setCorreo({ tipo: 'enviando', texto: 'Enviando…' });
    try {
      const res = await apiFetch('/api/send-reminders', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo enviar');
      setCorreo({ tipo: 'ok', texto: data.message || 'Resumen enviado.' });
    } catch (err) {
      setCorreo({ tipo: 'error', texto: `No se envió: ${err.message}` });
    }
  };

  const pendientesHoy = grupos.atrasado.length + grupos.hoy.length;

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-7 py-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-xl font-bold text-[#1E2A40] m-0">Clientes</h1>
          <p className="text-[13px] text-brand-muted m-0 mt-1" data-testid="resumen-crm">
            {pendientesHoy === 0
              ? 'Nadie por contactar hoy.'
              : <>Hoy tiene <strong className="text-[#1E2A40]">{grupos.hoy.length} por contactar</strong>{grupos.atrasado.length > 0 && <> y <strong className="text-[#9A2A0E]">{grupos.atrasado.length} atrasados</strong></>}.</>}
            {' '}{abiertos.length} clientes en proceso.
          </p>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <input
            type="search"
            className="campo sm:!w-72"
            placeholder="Buscar nombre, teléfono, municipio…"
            aria-label="Buscar cliente"
            value={buscar}
            onChange={e => setBuscar(e.target.value)}
          />
          <button type="button" onClick={onRefresh} disabled={loadingProyectos} aria-label="Actualizar lista" title="Actualizar lista"
            className="shrink-0 w-10 rounded-lg border border-border bg-white text-brand-blue hover:border-brand-blue disabled:opacity-50">
            <span aria-hidden="true" className={loadingProyectos ? 'inline-block animate-spin' : ''}>↻</span>
          </button>
        </div>
      </div>

      {/* Vistas */}
      <div className="mt-5 flex rounded-xl bg-white border border-border p-1 w-full sm:w-auto sm:inline-flex" role="tablist" aria-label="Vista">
        {[
          ['agenda', `Agenda${pendientesHoy ? ` (${pendientesHoy})` : ''}`],
          ['etapas', 'Etapas'],
          ['todos', `Todos (${filtrada.length})`]
        ].map(([id, texto]) => (
          <button key={id} type="button" role="tab" aria-selected={vista === id} onClick={() => setVista(id)}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-[13.5px] font-semibold whitespace-nowrap ${vista === id ? 'bg-brand-blue text-white' : 'text-brand-muted hover:text-[#1E2A40]'}`}>
            {texto}
          </button>
        ))}
      </div>

      {aviso && !abierto && <Aviso aviso={aviso} onCerrar={() => setAviso(null)} />}

      {/* ===== Agenda ===== */}
      {vista === 'agenda' && (
        <div className="mt-5 space-y-6" data-testid="agenda">
          {abiertos.length === 0 && <Vacio texto={buscar ? 'Ningún cliente en proceso coincide con la búsqueda.' : 'No hay clientes en proceso. Las cotizaciones guardadas aparecen aquí.'} />}
          <Grupo titulo="Atrasados" color="#B93815" items={grupos.atrasado} hoy={hoy} onAbrir={setAbiertoId} />
          <Grupo titulo="Para hoy" color="#E0A100" items={grupos.hoy} hoy={hoy} onAbrir={setAbiertoId}
            vacio={abiertos.length > 0 && grupos.atrasado.length === 0 ? 'Nadie para hoy. Revise los próximos o los que no tienen fecha.' : null} />
          <Grupo titulo="Próximos 7 días" color="#0040CC" items={grupos.proximo} hoy={hoy} onAbrir={setAbiertoId} />
          <Grupo titulo="Sin fecha de contacto" color="#9AA6B8" items={grupos.sin} hoy={hoy} onAbrir={setAbiertoId} ayuda="Póngales fecha para que no se queden quietos." />
          <Grupo titulo="Más adelante" color="#9AA6B8" items={grupos.despues} hoy={hoy} onAbrir={setAbiertoId} plegado />
          <p className="text-[12.5px] text-brand-muted m-0">
            <button type="button" className="font-semibold text-brand-blue disabled:opacity-50" disabled={correo?.tipo === 'enviando'} onClick={enviarCorreo}>Enviarme la agenda por correo</button>
            {correo && <span className={`ml-2 ${correo.tipo === 'error' ? 'text-brand-danger' : correo.tipo === 'ok' ? 'text-brand-success' : ''}`} role="status">{correo.texto}</span>}
          </p>
        </div>
      )}

      {/* ===== Etapas ===== */}
      {vista === 'etapas' && (
        <div className="mt-5" data-testid="etapas">
          <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="Etapa">
            {ETAPAS.map(e => {
              const n = filtrada.filter(p => p.estado === e.id).length;
              const activa = etapa === e.id;
              return (
                <button key={e.id} type="button" role="tab" aria-selected={activa} onClick={() => setEtapa(e.id)}
                  className={`shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-full border text-[13px] font-semibold ${activa ? 'bg-[#1E2A40] border-[#1E2A40] text-white' : 'bg-white border-border text-[#1E2A40] hover:border-[#9AA6B8]'}`}>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: e.color }} aria-hidden="true" />
                  {e.texto}
                  <span className={`text-[12px] ${activa ? 'text-white/70' : 'text-brand-muted'}`}>{n}</span>
                </button>
              );
            })}
          </div>
          <Lista items={filtrada.filter(p => p.estado === etapa).sort(porFecha)} hoy={hoy} onAbrir={setAbiertoId}
            vacio={`No hay clientes en "${ETAPA[etapa].texto}".`} />
        </div>
      )}

      {/* ===== Todos ===== */}
      {vista === 'todos' && (
        <div className="mt-5" data-testid="todos">
          {filtrada.length === 0 ? <Vacio texto="Ningún cliente coincide con la búsqueda." /> : (
            <>
              <div className="hidden md:block hoja !p-0 overflow-hidden">
                <table className="tabla">
                  <thead>
                    <tr><th className="!pl-5">Cliente</th><th>Propuesta</th><th className="text-right">Valor</th><th>Etapa</th><th>Próximo contacto</th></tr>
                  </thead>
                  <tbody>
                    {filtrada.map(p => {
                      const c = cuando(p.fecha_proximo_contacto, p.estado, hoy);
                      const pr = precioDe(p);
                      return (
                        <tr key={p.id} className="hover:bg-[#F7F9FC] cursor-pointer" onClick={() => setAbiertoId(p.id)}>
                          <td className="!pl-5">
                            <button type="button" className="font-semibold text-[#1E2A40] text-left hover:text-brand-blue" onClick={e => { e.stopPropagation(); setAbiertoId(p.id); }}>{p.cliente || 'Sin nombre'}</button>
                            <div className="text-[12px] text-brand-muted">{[p.telefono, p.ubicacion].filter(Boolean).join(', ') || '—'}</div>
                          </td>
                          <td>{kitCorto(p)}</td>
                          <td className="text-right whitespace-nowrap">{pr ? pesos(pr.valor) : <span className="text-brand-muted">Pendiente</span>}</td>
                          <td><EtapaChip id={p.estado} /></td>
                          <td>{c ? <span className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${c.clase}`}>{c.texto}</span> : <span className="text-brand-muted">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="md:hidden"><Lista items={filtrada} hoy={hoy} onAbrir={setAbiertoId} /></div>
            </>
          )}
        </div>
      )}

      {(perfil?.rol === 'preventa' || perfil?.rol === 'admin') && <div className="mt-10"><TelegramSetup /></div>}

      {abierto && (
        <Detalle
          p={abierto}
          hoy={hoy}
          aviso={aviso}
          onCerrar={() => { setAbiertoId(null); setAviso(null); }}
          onCerrarAviso={() => setAviso(null)}
          onActualizar={campos => actualizar(abierto, campos)}
          onAbrirCotizador={() => onLoadProject?.(abierto)}
          onEliminar={puedeBorrar ? () => onDeleteProject?.(abierto.id) : null}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------ piezas

function Aviso({ aviso, onCerrar }) {
  return (
    <div role="alert" className={`mt-4 flex items-start gap-3 rounded-xl px-4 py-3 text-[13px] ${aviso.tipo === 'error' ? 'bg-[#FDE8E1] text-[#7A2410]' : 'bg-[#D6F5E5] text-[#0B5E3B]'}`}>
      <span className="flex-1">{aviso.texto}</span>
      <button type="button" aria-label="Cerrar aviso" onClick={onCerrar} className="font-bold opacity-70 hover:opacity-100">✕</button>
    </div>
  );
}

function Vacio({ texto }) {
  return <div className="hoja text-center text-[13.5px] text-brand-muted">{texto}</div>;
}

function EtapaChip({ id }) {
  const e = ETAPA[id] || ETAPA.cotizado;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1E2A40] whitespace-nowrap">
      <span className="w-2 h-2 rounded-full" style={{ background: e.color }} aria-hidden="true" />
      {e.texto}
    </span>
  );
}

function Grupo({ titulo, color, items, hoy, onAbrir, vacio, ayuda, plegado }) {
  if (!items.length && !vacio) return null;
  const cuerpo = items.length ? <Lista items={items} hoy={hoy} onAbrir={onAbrir} /> : <p className="text-[13px] text-brand-muted m-0 mt-2">{vacio}</p>;
  const cabeza = (
    <span className="flex items-center gap-2.5">
      <span className="w-1.5 h-5 rounded-full" style={{ background: color }} aria-hidden="true" />
      <span className="text-[15px] font-bold text-[#1E2A40]">{titulo}</span>
      <span className="text-[13px] text-brand-muted">{items.length}</span>
    </span>
  );
  if (plegado) {
    return (
      <details>
        <summary className="cursor-pointer list-none">{cabeza}</summary>
        <div className="mt-2.5">{cuerpo}</div>
      </details>
    );
  }
  return (
    <section aria-label={titulo}>
      <h2 className="m-0">{cabeza}</h2>
      {ayuda && items.length > 0 && <p className="text-[12.5px] text-brand-muted m-0 mt-1 ml-4">{ayuda}</p>}
      <div className="mt-2.5">{cuerpo}</div>
    </section>
  );
}

function Lista({ items, hoy, onAbrir, vacio }) {
  if (!items.length) return vacio ? <div className="mt-3"><Vacio texto={vacio} /></div> : null;
  return (
    <ul className="m-0 p-0 list-none grid grid-cols-1 lg:grid-cols-2 gap-2.5 mt-1">
      {items.map(p => <Fila key={p.id} p={p} hoy={hoy} onAbrir={onAbrir} />)}
    </ul>
  );
}

function Fila({ p, hoy, onAbrir }) {
  const c = cuando(p.fecha_proximo_contacto, p.estado, hoy);
  const pr = precioDe(p);
  const wa = enlaceWhatsApp(p);
  const tel = enlaceTel(p);
  const ing = ESTADO_ING[p.parametros?.ingenieria?.estado];
  return (
    <li className="hoja !p-0 overflow-hidden flex flex-col" data-testid="fila-cliente">
      <button type="button" onClick={() => onAbrir(p.id)} className="flex-1 w-full text-left px-4 pt-3.5 pb-2.5 hover:bg-[#F7F9FC]" aria-label={`Ver ${p.cliente || 'cliente sin nombre'}`}>
        <div className="flex items-start justify-between gap-3">
          <span className="text-[15px] font-bold text-[#1E2A40] leading-snug">{p.cliente || 'Cliente sin nombre'}</span>
          {c && <span className={`shrink-0 text-[12px] font-semibold px-2 py-0.5 rounded-full ${c.clase}`}>{c.texto}</span>}
        </div>
        <div className="text-[13px] text-[#3A4558] mt-1">
          {kitCorto(p)}
          <span className="text-brand-muted">, </span>
          {pr ? <strong className="font-semibold cifra">{pesos(pr.valor)}</strong> : <span className="text-brand-muted">precio pendiente</span>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
          <EtapaChip id={p.estado} />
          {ing && <span className={`text-[11.5px] font-semibold px-1.5 py-px rounded ${ing.clase}`}>{ing.texto}</span>}
          {p.ubicacion && <span className="text-[12px] text-brand-muted truncate max-w-[14rem]">{p.ubicacion}</span>}
        </div>
        {p.notas_seguimiento && <p className="text-[12.5px] text-brand-muted m-0 mt-1.5 line-clamp-1">“{p.notas_seguimiento}”</p>}
      </button>
      {(wa || tel) && (
        <div className="flex border-t border-[#EDF1F6] text-[13px] font-semibold">
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="flex-1 text-center py-2.5 text-[#0B7A3E] hover:bg-[#EFFAF3]">WhatsApp</a>}
          {tel && <a href={tel} className="flex-1 text-center py-2.5 text-brand-blue hover:bg-blue-50 border-l border-[#EDF1F6]">Llamar</a>}
        </div>
      )}
    </li>
  );
}

function Detalle({ p, hoy, aviso, onCerrar, onCerrarAviso, onActualizar, onAbrirCotizador, onEliminar }) {
  const [nota, setNota] = useState(p.notas_seguimiento || '');
  const [notaEstado, setNotaEstado] = useState(null);
  const cerrarRef = useRef(null);
  const onCerrarRef = useRef(onCerrar);
  onCerrarRef.current = onCerrar;
  useEffect(() => setNota(p.notas_seguimiento || ''), [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Al abrir: foco en Cerrar, Escape cierra y la página de atrás no se desplaza
  useEffect(() => {
    const anterior = document.activeElement;
    cerrarRef.current?.focus();
    const tecla = e => e.key === 'Escape' && onCerrarRef.current();
    window.addEventListener('keydown', tecla);
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = previo;
      anterior?.focus?.();
    };
  }, []);

  const c = cuando(p.fecha_proximo_contacto, p.estado, hoy);
  const pr = precioDe(p);
  const wa = enlaceWhatsApp(p);
  const tel = enlaceTel(p);
  const ing = p.parametros?.ingenieria;
  const notaCambio = nota.trim() !== (p.notas_seguimiento || '').trim();
  const guardarNota = async () => {
    setNotaEstado('guardando');
    const ok = await onActualizar({ notas_seguimiento: nota.trim() || null });
    setNotaEstado(ok ? 'ok' : null);
  };
  const atajos = [['Hoy', 0], ['Mañana', 1], ['En 3 días', 3], ['En 1 semana', 7], ['En 15 días', 15]];

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="detalle-titulo">
      <button type="button" aria-label="Cerrar" tabIndex={-1} className="absolute inset-0 bg-[#1E2A40]/40 cursor-default" onClick={onCerrar} />
      <div className="relative w-full md:w-[460px] h-full bg-[#F4F6FA] overflow-y-auto shadow-2xl" data-testid="detalle-cliente">
        <div className="sticky top-0 z-10 bg-white border-b border-border px-5 py-3.5 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 id="detalle-titulo" className="text-[17px] font-bold text-[#1E2A40] m-0 leading-snug">{p.cliente || 'Cliente sin nombre'}</h2>
            <div className="text-[12.5px] text-brand-muted mt-0.5">{[p.telefono, p.ubicacion].filter(Boolean).join(', ') || 'Sin teléfono ni ubicación'}</div>
          </div>
          <button ref={cerrarRef} type="button" onClick={onCerrar} aria-label="Cerrar" className="w-9 h-9 -mr-2 rounded-lg text-[18px] text-brand-muted hover:bg-[#EEF2F8]">✕</button>
        </div>

        <div className="p-4 space-y-3.5">
          {(wa || tel) && (
            <div className="grid grid-cols-2 gap-2">
              {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="text-center rounded-lg py-2.5 text-[14px] font-semibold text-white bg-[#128C4B] hover:bg-[#0E7A40]">WhatsApp</a> : <span />}
              {tel ? <a href={tel} className="text-center rounded-lg py-2.5 text-[14px] font-semibold text-brand-blue bg-white border border-brand-blue hover:bg-blue-50">Llamar</a> : <span />}
            </div>
          )}

          {aviso && <Aviso aviso={aviso} onCerrar={onCerrarAviso} />}

          <section className="hoja !p-4">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0 mb-2.5">Etapa</h3>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Etapa">
              {ETAPAS.map(e => {
                const activa = p.estado === e.id;
                return (
                  <button key={e.id} type="button" role="radio" aria-checked={activa} onClick={() => !activa && onActualizar({ estado: e.id })}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[13px] font-semibold text-left ${activa ? 'border-[#1E2A40] bg-[#1E2A40] text-white' : 'border-border bg-white text-[#1E2A40] hover:border-[#9AA6B8]'}`}>
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: e.color }} aria-hidden="true" />
                    {e.texto}
                  </button>
                );
              })}
            </div>
          </section>

          {!cerrado(p.estado) && (
            <section className="hoja !p-4">
              <div className="flex items-baseline justify-between gap-2 mb-2.5">
                <h3 className="text-[13px] font-bold text-[#1E2A40] m-0">Próximo contacto</h3>
                {c && <span className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${c.clase}`}>{c.texto}</span>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {atajos.map(([texto, dias]) => {
                  const f = sumarDias(hoy, dias);
                  const activa = p.fecha_proximo_contacto === f;
                  return (
                    <button key={texto} type="button" onClick={() => onActualizar({ fecha_proximo_contacto: f })}
                      className={`px-3 py-1.5 rounded-full border text-[12.5px] font-semibold ${activa ? 'border-brand-blue bg-brand-blue text-white' : 'border-border bg-white text-[#1E2A40] hover:border-brand-blue'}`}>
                      {texto}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <input type="date" className="campo !w-auto" aria-label="Fecha del próximo contacto" value={p.fecha_proximo_contacto || ''}
                  onChange={e => onActualizar({ fecha_proximo_contacto: e.target.value || null })} />
                {p.fecha_proximo_contacto && <button type="button" className="text-[12.5px] font-semibold text-brand-muted hover:text-brand-danger" onClick={() => onActualizar({ fecha_proximo_contacto: null })}>Quitar fecha</button>}
              </div>
            </section>
          )}

          <section className="hoja !p-4">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0 mb-2">Nota de seguimiento</h3>
            <textarea className="campo min-h-[84px]" aria-label="Nota de seguimiento" value={nota} placeholder="Ej. Pidió llamarlo el viernes; compara con financiado."
              onChange={e => { setNota(e.target.value); setNotaEstado(null); }} />
            <div className="flex items-center gap-3 mt-2">
              <button type="button" disabled={!notaCambio || notaEstado === 'guardando'} onClick={guardarNota}
                className="px-4 py-2 rounded-lg text-[13px] font-semibold bg-brand-blue text-white disabled:bg-[#C9D2DF]">
                {notaEstado === 'guardando' ? 'Guardando…' : 'Guardar nota'}
              </button>
              {notaEstado === 'ok' && !notaCambio && <span className="text-[12.5px] text-brand-success font-semibold" role="status">Nota guardada</span>}
            </div>
          </section>

          <section className="hoja !p-4">
            <h3 className="text-[13px] font-bold text-[#1E2A40] m-0 mb-2">Propuesta</h3>
            <ul className="kit-specs">
              <li><span className="k">Kit</span><span className="v">{p.kit_recomendado || 'A la medida'}</span></li>
              <li><span className="k">Valor</span><span className="v">{pr ? `${pesos(pr.valor)}${pr.nota ? ` (${pr.nota})` : ''}` : 'Pendiente: lo define Ingeniería'}</span></li>
              {p.forma_pago && <li><span className="k">Forma de pago</span><span className="v">{p.forma_pago}</span></li>}
              <li><span className="k">Ingeniería</span><span className="v">{ing?.estado ? ESTADO_ING[ing.estado]?.texto + (ing.estado === 'aprobado' && ing.aprobacion?.por ? ` (${ing.aprobacion.por})` : '') : p.viabilidad_solicitada_en ? 'Viabilidad solicitada' : 'Sin solicitar'}</span></li>
              {p.cedula && <li><span className="k">Cédula</span><span className="v">{p.cedula}</span></li>}
              {p.creado_en && <li><span className="k">Cotizado</span><span className="v">{new Date(p.creado_en).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Bogota' })}</span></li>}
            </ul>
            <button type="button" onClick={onAbrirCotizador} className="w-full mt-3 px-4 py-2.5 rounded-lg text-[14px] font-semibold bg-brand-blue text-white hover:bg-brand-blue-dark">
              Abrir en el cotizador
            </button>
          </section>

          {onEliminar && (
            <button type="button" onClick={onEliminar} className="text-[12.5px] font-semibold text-brand-muted hover:text-brand-danger px-1">Eliminar proyecto</button>
          )}
        </div>
      </div>
    </div>
  );
}

// Ayuda de configuración del bot (solo preventa y admin): muestra los grupos
// donde está el bot para copiar el ID en la variable TELEGRAM_CHAT_ID de Vercel.
function TelegramSetup() {
  const [info, setInfo] = useState(null);
  const [cargando, setCargando] = useState(false);

  const consultar = async () => {
    setCargando(true);
    try {
      const res = await apiFetch('/api/telegram/chat-id');
      const data = await res.json();
      setInfo(res.ok ? data : { error: data.error });
    } catch (err) {
      setInfo({ error: err.message });
    } finally {
      setCargando(false);
    }
  };

  return (
    <details className="hoja !p-4 text-[12.5px]">
      <summary className="font-semibold text-[#1E2A40] cursor-pointer">Configurar avisos de Telegram</summary>
      <ol className="mt-2 space-y-1 text-brand-muted pl-4 list-decimal">
        <li>Agregue el bot al grupo y escriba en el grupo /start@NombreDelBot (los bots solo leen comandos en grupos).</li>
        <li>Pulse &quot;Buscar grupos&quot; y copie el ID del grupo.</li>
        <li>En Vercel, cree la variable TELEGRAM_CHAT_ID con ese ID y vuelva a publicar.</li>
      </ol>
      <button type="button" onClick={consultar} disabled={cargando} className="mt-3 bg-brand-blue text-white font-semibold px-3 py-1.5 rounded-lg">
        {cargando ? 'Buscando…' : 'Buscar grupos'}
      </button>
      {info?.error && <p className="mt-2 text-brand-danger">{info.error}</p>}
      {info && !info.error && (
        <div className="mt-2 space-y-1">
          <p className="m-0">Estado: {info.configurado ? `configurado (ID ${info.chatActual})` : 'falta TELEGRAM_CHAT_ID'}</p>
          {info.grupos.length === 0 ? (
            <p className="m-0 text-brand-muted">No hay mensajes recientes de grupos. Escriba /start@NombreDelBot en el grupo y vuelva a buscar.</p>
          ) : (
            info.grupos.map(g => <p key={g.id} className="m-0">{g.titulo}: <strong>{g.id}</strong></p>)
          )}
        </div>
      )}
    </details>
  );
}
