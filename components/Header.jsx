'use client';

import { useState } from 'react';
import { nombreRol } from './AuthGate';

export default function Header({ projectMeta, setProjectMeta, perfil, onLogout, proyectoId, activeTab }) {
  // Los datos del cliente solo tienen sentido donde se cotiza o se diseña
  const conCliente = !['proyectos', 'portafolio', 'administracion'].includes(activeTab);
  const [logoError, setLogoError] = useState(false);

  const handleChange = (field, value) => {
    setProjectMeta(prev => ({ ...prev, [field]: value }));
  };

  const CLIENTE = 'bg-transparent border-0 border-b border-border px-1 py-1.5 text-sm text-[#1E2A40] placeholder:text-[#A3ACBA] focus:outline-none focus:border-brand-blue min-w-0';

  return (
    <header className="bg-white">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-7 pt-3 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {!logoError ? (
            <img src="/logo-sinergy.webp" alt="Sinergy Soluciones Integrales" className="h-9 w-auto block object-contain" onError={() => setLogoError(true)} />
          ) : (
            <span className="text-[17px] font-bold text-brand-blue tracking-tight">Sinergy</span>
          )}
          <span className="hidden sm:block h-6 w-px bg-border" />
          <span className="hidden sm:block text-[15px] font-bold text-[#1E2A40] whitespace-nowrap">Dimensionador FV</span>
        </div>

        {perfil && (
          <div className="flex items-center gap-2 sm:gap-3 text-xs">
            <a href="/visitas" className="rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue hover:bg-blue-50 whitespace-nowrap">Visitas de campo</a>
            <div className="hidden sm:block text-right leading-tight">
              <div className="font-semibold text-[#1E2A40]">{perfil.nombre || perfil.email}</div>
              <div className="text-brand-muted">{nombreRol(perfil.rol)}</div>
            </div>
            <button type="button" onClick={onLogout} className="rounded-lg px-2.5 py-1.5 font-semibold text-brand-muted hover:text-brand-danger hover:bg-red-50">
              Salir
            </button>
          </div>
        )}
      </div>

      {/* Datos del cliente del proyecto abierto */}
      {conCliente && (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-7 pb-3 grid grid-cols-2 sm:grid-cols-[minmax(180px,1.6fr)_repeat(4,minmax(0,1fr))_auto] items-end gap-x-4 gap-y-2">
        <input type="text" aria-label="Nombre del cliente" placeholder="Nombre del cliente…" value={projectMeta.cliente} onChange={e => handleChange('cliente', e.target.value)} className={`${CLIENTE} col-span-2 sm:col-span-1 text-[15px] font-semibold`} />
        <input type="text" aria-label="Teléfono" placeholder="Teléfono…" value={projectMeta.telefono} onChange={e => handleChange('telefono', e.target.value)} className={CLIENTE} />
        <input type="text" aria-label="Cédula" placeholder="Cédula…" value={projectMeta.cedula} onChange={e => handleChange('cedula', e.target.value)} className={CLIENTE} />
        <input type="text" aria-label="NIU o código de la factura" placeholder="NIU / Código…" value={projectMeta.niu} onChange={e => handleChange('niu', e.target.value)} className={CLIENTE} />
        <input type="text" aria-label="Ubicación" placeholder="Ubicación…" value={projectMeta.ubicacion} onChange={e => handleChange('ubicacion', e.target.value)} className={CLIENTE} />
        <span
          className={`justify-self-start sm:justify-self-end text-[11px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${proyectoId ? 'bg-green-50 text-brand-success' : 'bg-[#EEF2F8] text-brand-muted'}`}
          title={proyectoId ? 'Los cambios se guardan sobre este proyecto' : 'Proyecto nuevo, aún sin guardar'}
        >
          {proyectoId ? 'Proyecto guardado' : 'Sin guardar'}
        </span>
      </div>
      )}
    </header>
  );
}
