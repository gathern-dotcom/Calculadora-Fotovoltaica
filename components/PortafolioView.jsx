'use client';

import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { derivarKit } from '../lib/motor-v5';

const $ = v => (v === null || v === undefined || v === '' ? 'No disponible' : `$${Number(v).toLocaleString('es-CO')}`);
const num = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d });

// Portafolio vigente. Todos lo ven; solo admin edita precios, descuento máximo y estado.
export default function PortafolioView({ portafolio, perfil }) {
  // La edición se hace en la pestaña Administración
  const esAdmin = false;
  const puedeAdministrar = perfil?.rol === 'admin';
  const [edicion, setEdicion] = useState({});
  const [estado, setEstado] = useState(null);

  if (portafolio.cargando) return <div className="max-w-[1280px] mx-auto p-7 text-sm text-brand-muted">Cargando portafolio…</div>;
  if (portafolio.error) return <div className="max-w-[1280px] mx-auto p-7 text-sm text-brand-danger">{portafolio.error}</div>;

  const kits = portafolio.kits.map(k => derivarKit(k, portafolio.parametros));
  const cambiar = (codigo, campo, valor) => setEdicion(e => ({ ...e, [codigo]: { ...(e[codigo] || {}), [campo]: valor } }));

  const guardar = async codigo => {
    const c = edicion[codigo];
    if (!c) return;
    const datos = {};
    for (const campo of ['precio_contado', 'precio_financiado']) {
      if (campo in c) {
        const v = String(c[campo]).replace(/[^\d]/g, '');
        datos[campo] = v === '' ? null : Number(v);
      }
    }
    if ('descuento_max' in c) {
      const v = Number(String(c.descuento_max).replace(',', '.'));
      if (!Number.isFinite(v) || v < 0 || v >= 50) return setEstado({ tipo: 'error', texto: 'El descuento máximo debe estar entre 0 y 49 %.' });
      datos.descuento_max = v / 100;
    }
    if ('estado' in c) datos.estado = c.estado;
    if (datos.precio_contado === null) datos.estado = 'No disponible';
    if (!confirm(`¿Guardar los cambios del Kit ${codigo}? Las cotizaciones ya guardadas conservan su precio.`)) return;
    const { error } = await supabase.from('portafolio_kits').update(datos).eq('codigo', codigo);
    if (error) return setEstado({ tipo: 'error', texto: error.message });
    setEdicion(e => {
      const { [codigo]: _, ...resto } = e; // eslint-disable-line no-unused-vars
      return resto;
    });
    setEstado({ tipo: 'ok', texto: `Kit ${codigo} actualizado.` });
    portafolio.recargar();
  };

  const valor = (k, campo) => (edicion[k.codigo]?.[campo] ?? (campo === 'descuento_max' ? Number(k.descuento_max) * 100 : k[campo] ?? ''));

  return (
    <div className="max-w-[1280px] mx-auto p-4 sm:p-7 space-y-4">
      <div>
        <h1 className="text-lg font-bold text-brand-text m-0">Portafolio de kits 2027</h1>
        <p className="text-xs text-brand-muted mt-1 mb-0">
          Precios de venta al cliente con instalación incluida. Generación estimada con la radiación de referencia de Pitalito: no es garantía de producción.
          {puedeAdministrar ? ' Para cambiar precios o kits, use la pestaña Administración.' : ''}
        </p>
      </div>
      {estado && <p className={`text-xs m-0 ${estado.tipo === 'ok' ? 'text-brand-success' : 'text-brand-danger'}`}>{estado.texto}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-xs min-w-[980px]">
          <thead>
            <tr className="text-left text-brand-muted">
              <th className="py-2 pr-2">Kit</th>
              <th className="py-2 pr-2">Paneles</th>
              <th className="py-2 pr-2">Inversor</th>
              <th className="py-2 pr-2">Baterías</th>
              <th className="py-2 pr-2 text-right">kWp</th>
              <th className="py-2 pr-2 text-right">kWh/mes</th>
              <th className="py-2 pr-2 text-right">Área</th>
              <th className="py-2 pr-2 text-right">Contado</th>
              <th className="py-2 pr-2 text-right">Financiado</th>
              <th className="py-2 pr-2 text-right">Desc. máx.</th>
              <th className="py-2 pr-2">Estado</th>
              {esAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {kits.map(k => (
              <tr key={k.codigo} className={`border-t border-border ${k.disponible ? '' : 'text-brand-muted'}`}>
                <td className="py-2 pr-2 font-semibold">{k.nombre_completo}</td>
                <td className="py-2 pr-2">{k.paneles} × {k.panel_w} W</td>
                <td className="py-2 pr-2">{k.inversor}</td>
                <td className="py-2 pr-2">{k.baterias} × {num(k.kwh_bateria, 1)} kWh</td>
                <td className="py-2 pr-2 text-right">{num(k.kwp, 2)}</td>
                <td className="py-2 pr-2 text-right">{num(k.generacion_mes)}</td>
                <td className="py-2 pr-2 text-right">{num(k.area_m2)} m²</td>
                {esAdmin ? (
                  <>
                    <td className="py-1 pr-2"><input className="w-28 border border-border rounded px-1.5 py-1 text-right" value={valor(k, 'precio_contado')} onChange={e => cambiar(k.codigo, 'precio_contado', e.target.value)} placeholder="vacío = no disponible" /></td>
                    <td className="py-1 pr-2"><input className="w-28 border border-border rounded px-1.5 py-1 text-right" value={valor(k, 'precio_financiado')} onChange={e => cambiar(k.codigo, 'precio_financiado', e.target.value)} /></td>
                    <td className="py-1 pr-2"><input className="w-14 border border-border rounded px-1.5 py-1 text-right" value={valor(k, 'descuento_max')} onChange={e => cambiar(k.codigo, 'descuento_max', e.target.value)} /> %</td>
                    <td className="py-1 pr-2">
                      <select className="border border-border rounded px-1 py-1" value={valor(k, 'estado')} onChange={e => cambiar(k.codigo, 'estado', e.target.value)}>
                        <option>Aprobado</option>
                        <option>Por confirmar</option>
                        <option>No disponible</option>
                      </select>
                    </td>
                    <td className="py-1">
                      {edicion[k.codigo] && (
                        <button type="button" onClick={() => guardar(k.codigo)} className="bg-brand-blue text-white rounded px-2 py-1 font-semibold">Guardar</button>
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="py-2 pr-2 text-right">{$(k.precio_contado)}</td>
                    <td className="py-2 pr-2 text-right">{$(k.precio_financiado)}</td>
                    <td className="py-2 pr-2 text-right">{num(Number(k.descuento_max) * 100, 1)} %</td>
                    <td className="py-2 pr-2">{k.estado}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
