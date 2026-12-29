'use client';

import { useMemo, useState } from 'react';
import { ACCIONES, SECCIONES, describirCambio, etiquetaVersion } from '../../lib/hoja-vida';
import { nombreRol } from '../AuthGate';

const fechaHora = iso =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** Historial de cambios: lo escribe la base de datos y no se puede editar ni borrar. */
export default function Historial({ cambios = [] }) {
  const [persona, setPersona] = useState('');
  const [seccion, setSeccion] = useState('');
  const [abiertos, setAbiertos] = useState({});
  const personas = useMemo(() => [...new Set(cambios.map(c => c.usuario_nombre).filter(Boolean))], [cambios]);
  const secciones = useMemo(() => [...new Set(cambios.flatMap(c => (c.detalle || []).map(d => d.seccion)).concat(cambios.map(c => c.seccion)).filter(s => s && s !== 'varias'))], [cambios]);
  const visibles = cambios.filter(c => (!persona || c.usuario_nombre === persona) && (!seccion || c.seccion === seccion || (c.detalle || []).some(d => d.seccion === seccion)));

  return (
    <div data-testid="historial">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="text-[14px] font-bold text-[#1E2A40] m-0">Historial de cambios</h3>
        <div className="flex gap-2">
          <select className="campo !py-1.5 !px-2 !text-[12.5px] !w-auto" aria-label="Filtrar por persona" value={persona} onChange={e => setPersona(e.target.value)}>
            <option value="">Todas las personas</option>
            {personas.map(p => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <select className="campo !py-1.5 !px-2 !text-[12.5px] !w-auto" aria-label="Filtrar por sección" value={seccion} onChange={e => setSeccion(e.target.value)}>
            <option value="">Todas las secciones</option>
            {secciones.map(s => (
              <option key={s} value={s}>
                {SECCIONES[s]?.titulo || s}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-[12px] text-brand-muted m-0 mb-3">Lo registra la base de datos en cada cambio. Nadie lo puede editar ni borrar.</p>
      <div className="overflow-x-auto">
        <table className="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Quién</th>
              <th>Cambio</th>
              <th>Observación</th>
              <th>Versión</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map(c => {
              const det = (c.detalle || []).filter(d => !seccion || d.seccion === seccion);
              const textos = det.map(describirCambio);
              const largo = textos.length > 3;
              const ver = abiertos[c.id] ? textos : textos.slice(0, 3);
              return (
                <tr key={c.id} className="align-top">
                  <td className="whitespace-nowrap">{fechaHora(c.fecha)}</td>
                  <td className="whitespace-nowrap">
                    {c.usuario_nombre || 'Sistema'}
                    {c.rol && <div className="text-[11.5px] text-brand-muted">{nombreRol(c.rol)}</div>}
                  </td>
                  <td className="min-w-[240px]">
                    <div className="font-semibold text-[#1E2A40]">
                      {ACCIONES[c.accion] || c.accion}
                      {c.accion !== 'crear' && c.seccion && c.seccion !== 'general' && c.seccion !== 'varias' ? ` · ${SECCIONES[c.seccion]?.titulo || c.seccion}` : ''}
                    </div>
                    {ver.length > 0 && (
                      <ul className="m-0 mt-1 pl-4 text-[12.5px] text-[#3A4558] space-y-0.5">
                        {ver.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    )}
                    {largo && (
                      <button type="button" className="text-[12px] font-semibold text-brand-blue mt-1" onClick={() => setAbiertos(a => ({ ...a, [c.id]: !a[c.id] }))}>
                        {abiertos[c.id] ? 'Ver menos' : `Ver los ${textos.length} cambios`}
                      </button>
                    )}
                  </td>
                  <td className="min-w-[160px]">{c.observacion || <span className="text-brand-muted">—</span>}</td>
                  <td className="whitespace-nowrap font-semibold">{etiquetaVersion(c.version)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!visibles.length && <p className="text-[13px] text-brand-muted m-0 mt-2">Sin cambios con ese filtro.</p>}
    </div>
  );
}
