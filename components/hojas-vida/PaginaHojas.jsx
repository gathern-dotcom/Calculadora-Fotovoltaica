'use client';

import { nombreRol } from '../AuthGate';

// Marco de las páginas /hojas-vida (celular de Infraestructura y enlace del resumen de Telegram)
export default function PaginaHojas({ perfil, salir, children }) {
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="bg-white border-b border-border px-4 py-3 flex items-center justify-between gap-3">
        <a href="/hojas-vida" className="flex items-center gap-3 min-w-0">
          <img src="/logo-sinergy.webp" alt="Sinergy" className="h-8 w-auto" />
          <div className="leading-tight min-w-0">
            <div className="text-sm font-bold text-brand-text">Hojas de vida</div>
            <div className="text-[11px] text-brand-muted truncate">
              {perfil.nombre || perfil.email} · {nombreRol(perfil.rol)}
            </div>
          </div>
        </a>
        <nav className="flex items-center gap-2 text-xs" aria-label="Ir a">
          {['infraestructura', 'preventa', 'admin'].includes(perfil.rol) && (
            <a href="/visitas" className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue">
              Visitas
            </a>
          )}
          {perfil.rol !== 'infraestructura' && (
            <a href="/" className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-blue">
              Cotizador
            </a>
          )}
          <button type="button" onClick={salir} className="border border-border rounded-lg px-2.5 py-1.5 font-semibold text-brand-muted">
            Salir
          </button>
        </nav>
      </header>
      <main className="max-w-[1100px] mx-auto p-4 sm:p-6">{children}</main>
    </div>
  );
}
