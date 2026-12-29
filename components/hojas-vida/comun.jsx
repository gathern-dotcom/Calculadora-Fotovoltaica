'use client';

import { useEffect, useRef } from 'react';

export const puedeEditarHV = rol => ['infraestructura', 'preventa', 'admin'].includes(rol);
export const puedeCrearHV = rol => ['preventa', 'admin'].includes(rol);

// Semáforo: rojo (falla), ámbar (alerta), azul (instalación), verde (al día)
const NIVELES = {
  falla: 'bg-[#FDECE7] text-[#9A2A0E] border-[#F5C4B3]',
  alerta: 'bg-[#FFF4D6] text-[#7A4B00] border-[#F5D58A]',
  instalacion: 'bg-[#E6EEFF] text-[#0033A3] border-[#B9CCF5]',
  ok: 'bg-[#DDF5E8] text-[#0B5E3B] border-[#A9DFC2]'
};
const PUNTO = { falla: 'bg-[#C2410C]', alerta: 'bg-[#D99A00]', instalacion: 'bg-brand-blue', ok: 'bg-[#149E60]' };

export function Semaforo({ nivel, children, grande = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 border rounded-full font-semibold whitespace-nowrap ${grande ? 'text-[13px] px-3 py-1' : 'text-[11.5px] px-2.5 py-0.5'} ${NIVELES[nivel] || NIVELES.ok}`}
      data-nivel={nivel}
    >
      <span className={`w-2 h-2 rounded-full ${PUNTO[nivel] || PUNTO.ok}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Aviso({ nivel = 'alerta', children, ...resto }) {
  const c = {
    falla: 'bg-[#FDECE7] text-[#9A2A0E]',
    alerta: 'bg-[#FFF4D6] text-[#6B4200]',
    info: 'bg-[#E6EEFF] text-[#0033A3]',
    ok: 'bg-[#DDF5E8] text-[#0B5E3B]'
  }[nivel];
  return (
    <div className={`rounded-lg px-3 py-2 text-[13px] ${c}`} {...resto}>
      {children}
    </div>
  );
}

/** Ventana sobre la página (diálogo accesible: Escape cierra, foco al abrir). */
export function Ventana({ titulo, onCerrar, children, ancho = 'max-w-lg', ...resto }) {
  const ref = useRef(null);
  useEffect(() => {
    const previo = document.activeElement;
    ref.current?.querySelector('textarea, input, select, button')?.focus();
    const tecla = e => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      previo?.focus?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-50 bg-[#0A1730]/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onMouseDown={e => e.target === e.currentTarget && onCerrar()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={titulo} className={`bg-white w-full ${ancho} rounded-t-2xl sm:rounded-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6`} {...resto}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <h2 className="text-[16px] font-bold text-[#1E2A40] m-0">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-brand-muted text-xl leading-none px-1">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Boton({ variante = 'secundario', className = '', ...resto }) {
  const v = {
    primario: 'bg-brand-blue text-white border-brand-blue hover:bg-brand-blue-dark',
    secundario: 'bg-white text-brand-blue border-[#C9D6EC] hover:bg-[#F2F6FD]',
    peligro: 'bg-white text-[#9A2A0E] border-[#F0C2B3] hover:bg-[#FDF3EF]',
    fantasma: 'bg-transparent text-brand-muted border-transparent hover:text-[#1E2A40]'
  }[variante];
  return <button type="button" className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[13px] font-semibold disabled:opacity-50 ${v} ${className}`} {...resto} />;
}

export function Mensaje({ estado }) {
  if (!estado) return null;
  const c = estado.tipo === 'error' ? 'text-brand-danger' : estado.tipo === 'ok' ? 'text-brand-success' : 'text-brand-muted';
  return (
    <p role="status" className={`text-[12.5px] m-0 ${c}`}>
      {estado.texto}
    </p>
  );
}

export const n = v => (v === null || v === undefined || v === '' ? null : Number(String(v).replace(',', '.')));
export const fmt = (v, dec = 1) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: dec }));
