'use client';

import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { PARAMETROS_V5, derivarKit } from '../lib/motor-v5';
import CatalogoEquiposAdmin from './CatalogoEquiposAdmin';
import ListaPreciosAdmin from './ListaPreciosAdmin';

// Administración (solo admin): portafolio de kits (precios y composición) y
// parámetros de cálculo. Las reglas de Supabase solo dejan escribir al rol admin.

const CAMPOS_KIT = [
  { k: 'nombre', label: 'Nombre', tipo: 'texto', ancho: 'w-36' },
  { k: 'paneles', label: 'Paneles', tipo: 'entero', ancho: 'w-16' },
  { k: 'panel_w', label: 'W por panel', tipo: 'numero', ancho: 'w-16' },
  { k: 'inversor', label: 'Inversor', tipo: 'texto', ancho: 'w-48' },
  { k: 'inversor_kw', label: 'Inversor kW', tipo: 'numero', ancho: 'w-16' },
  { k: 'baterias', label: 'Baterías', tipo: 'entero', ancho: 'w-14' },
  { k: 'kwh_bateria', label: 'kWh por batería', tipo: 'numero', ancho: 'w-16' },
  { k: 'precio_contado', label: 'Precio contado', tipo: 'pesos', ancho: 'w-28' },
  { k: 'precio_financiado', label: 'Precio financiado', tipo: 'pesos', ancho: 'w-28' },
  { k: 'descuento_max', label: 'Desc. máx. (%)', tipo: 'porcentaje', ancho: 'w-14' },
  { k: 'estado', label: 'Estado', tipo: 'estado', ancho: 'w-32' }
];

const PARAMETROS = [
  { clave: 'generacion_kwp_mes', label: 'Generación de referencia (kWh/mes por kWp)', min: 50, max: 200 },
  { clave: 'margen_aislado', label: 'Margen de sobredimensionamiento aislado (0,2 = 20 %)', min: 0, max: 1 },
  { clave: 'dod', label: 'Profundidad de descarga útil de la batería (0,9 = 90 %)', min: 0.5, max: 1 },
  { clave: 'eficiencia', label: 'Eficiencia batería e inversor (0,92 = 92 %)', min: 0.5, max: 1 },
  { clave: 'carga_continua', label: 'Carga continua máxima del inversor (0,8 = 80 %)', min: 0.3, max: 1 },
  { clave: 'capacidad_arranque', label: 'Capacidad de arranque del inversor (veces la nominal)', min: 1, max: 5 },
  { clave: 'arranque_motores', label: 'Arranque de motores (veces la nominal)', min: 1, max: 8 },
  { clave: 'fraccion_nocturna', label: 'Fracción nocturna del consumo sin listado (0,5 = 50 %)', min: 0, max: 1 },
  { clave: 'area_panel_m2', label: 'Área por panel (m²)', min: 1, max: 10 },
  { clave: 'distancia_max_m', label: 'Distancia máxima paneles–inversor sin cálculo especial (m)', min: 1, max: 200 }
];

const KIT_VACIO = { codigo: '', nombre: '', paneles: '', panel_w: 625, inversor: '', inversor_kw: '', baterias: 1, kwh_bateria: '', precio_contado: '', precio_financiado: '', descuento_max: 0, estado: 'Por confirmar' };

const aNumero = v => {
  if (v === '' || v === null || v === undefined) return null;
  const x = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(x) ? x : NaN;
};
const aPesos = v => {
  const limpio = String(v ?? '').replace(/[^\d]/g, '');
  return limpio === '' ? null : Number(limpio);
};

// Convierte lo escrito en el formulario a los valores de la tabla, o devuelve el error
function validarKit(f) {
  const d = {};
  for (const c of CAMPOS_KIT) {
    const v = f[c.k];
    if (c.tipo === 'texto') {
      if (!String(v || '').trim()) return { error: `Falta ${c.label.toLowerCase()}.` };
      d[c.k] = String(v).trim();
    } else if (c.tipo === 'entero' || c.tipo === 'numero') {
      const x = aNumero(v);
      if (x === null || Number.isNaN(x) || x <= 0 || (c.tipo === 'entero' && !Number.isInteger(x))) return { error: `${c.label}: escriba un número mayor que 0${c.tipo === 'entero' ? ' y sin decimales' : ''}.` };
      d[c.k] = x;
    } else if (c.tipo === 'pesos') {
      d[c.k] = aPesos(v);
    } else if (c.tipo === 'porcentaje') {
      const x = aNumero(v);
      if (x === null || Number.isNaN(x) || x < 0 || x >= 50) return { error: 'El descuento máximo debe estar entre 0 y 49 %.' };
      d[c.k] = Math.round(x * 10) / 1000;
    } else if (c.tipo === 'estado') {
      d[c.k] = v;
    }
  }
  if (d.precio_contado === null) d.estado = 'No disponible';
  if (d.precio_contado !== null && d.precio_financiado !== null && d.precio_financiado < d.precio_contado) {
    return { error: 'El precio financiado no puede ser menor que el de contado.' };
  }
  if (d.estado !== 'No disponible' && d.precio_contado === null) return { error: 'Un kit disponible necesita precio de contado.' };
  return { datos: d };
}

export default function AdministracionView({ portafolio, perfil, catalogo }) {
  const [edicion, setEdicion] = useState({});
  const [nuevo, setNuevo] = useState(null);
  const [params, setParams] = useState({});
  const [aviso, setAviso] = useState(null);
  const [guardando, setGuardando] = useState(false);

  if (perfil?.rol !== 'admin') {
    return <div className="max-w-[1280px] mx-auto p-7 text-sm text-brand-danger">Esta sección es solo para el administrador.</div>;
  }
  if (portafolio.cargando) return <div className="max-w-[1280px] mx-auto p-7 text-sm text-brand-muted">Cargando…</div>;
  if (portafolio.error) return <div className="max-w-[1280px] mx-auto p-7 text-sm text-brand-danger">{portafolio.error}</div>;

  const kits = [...portafolio.kits].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
  const derivados = kits.map(k => derivarKit(k, portafolio.parametros)).sort((a, b) => a.kwp - b.kwp);
  // Advertencia si al ordenar por tamaño el inversor o la batería bajan
  const desorden = derivados.some((k, i) => i > 0 && (Number(k.inversor_kw) < Number(derivados[i - 1].inversor_kw) || k.bateria_util_kwh < derivados[i - 1].bateria_util_kwh));

  const valorForm = (k, c) => {
    const e = edicion[k.codigo];
    if (e && c.k in e) return e[c.k];
    if (c.tipo === 'porcentaje') return Math.round(Number(k.descuento_max) * 1000) / 10;
    if (c.tipo === 'pesos') return k[c.k] == null ? '' : Number(k[c.k]).toLocaleString('es-CO');
    return k[c.k] ?? '';
  };
  const cambiar = (codigo, campo, valor) => setEdicion(e => ({ ...e, [codigo]: { ...(e[codigo] || {}), [campo]: valor } }));

  const guardarKit = async k => {
    const form = Object.fromEntries(CAMPOS_KIT.map(c => [c.k, valorForm(k, c)]));
    const { error, datos } = validarKit(form);
    if (error) return setAviso({ tipo: 'error', texto: `Kit ${k.codigo}: ${error}` });
    if (!confirm(`¿Guardar los cambios del Kit ${k.codigo} · ${datos.nombre}?\n\nLas cotizaciones ya guardadas conservan su precio.`)) return;
    setGuardando(true);
    const { error: e } = await supabase.from('portafolio_kits').update(datos).eq('codigo', k.codigo);
    setGuardando(false);
    if (e) return setAviso({ tipo: 'error', texto: e.message });
    setEdicion(x => {
      const { [k.codigo]: _, ...resto } = x; // eslint-disable-line no-unused-vars
      return resto;
    });
    setAviso({ tipo: 'ok', texto: `Kit ${k.codigo} actualizado.` });
    portafolio.recargar();
  };

  const crearKit = async () => {
    const codigo = String(nuevo.codigo || '').trim().padStart(2, '0');
    if (!/^\d{2,3}$/.test(codigo)) return setAviso({ tipo: 'error', texto: 'El código debe ser un número, por ejemplo 11.' });
    if (kits.some(k => k.codigo === codigo)) return setAviso({ tipo: 'error', texto: `Ya existe un kit con el código ${codigo}.` });
    const { error, datos } = validarKit(nuevo);
    if (error) return setAviso({ tipo: 'error', texto: `Kit nuevo: ${error}` });
    if (!confirm(`¿Crear el Kit ${codigo} · ${datos.nombre}?`)) return;
    setGuardando(true);
    const { error: e } = await supabase.from('portafolio_kits').insert({ ...datos, codigo });
    setGuardando(false);
    if (e) return setAviso({ tipo: 'error', texto: e.message });
    setNuevo(null);
    setAviso({ tipo: 'ok', texto: `Kit ${codigo} creado.` });
    portafolio.recargar();
  };

  const guardarParametros = async () => {
    const filas = [];
    for (const p of PARAMETROS) {
      if (!(p.clave in params)) continue;
      const x = aNumero(params[p.clave]);
      if (x === null || Number.isNaN(x) || x < p.min || x > p.max) return setAviso({ tipo: 'error', texto: `${p.label}: debe estar entre ${p.min} y ${p.max}.` });
      filas.push({ clave: p.clave, valor: x });
    }
    if (!filas.length) return;
    if (!confirm(`¿Guardar ${filas.length} parámetro(s)? Cambian el cálculo de todas las cotizaciones nuevas.`)) return;
    setGuardando(true);
    for (const f of filas) {
      const { error } = await supabase.from('parametros_motor').update({ valor: f.valor }).eq('clave', f.clave);
      if (error) {
        setGuardando(false);
        return setAviso({ tipo: 'error', texto: error.message });
      }
    }
    setGuardando(false);
    setParams({});
    setAviso({ tipo: 'ok', texto: 'Parámetros actualizados.' });
    portafolio.recargar();
  };

  const input = 'border border-border rounded px-1.5 py-1 text-xs bg-white focus:outline-none focus:border-brand-blue';
  const campoInput = (valor, onChange, c) =>
    c.tipo === 'estado' ? (
      <select className={`${input} ${c.ancho}`} value={valor} onChange={e => onChange(e.target.value)}>
        <option>Aprobado</option>
        <option>Por confirmar</option>
        <option>No disponible</option>
      </select>
    ) : (
      <input
        className={`${input} ${c.ancho} ${c.tipo === 'texto' ? '' : 'text-right'}`}
        value={valor}
        inputMode={c.tipo === 'texto' ? 'text' : 'decimal'}
        placeholder={c.tipo === 'pesos' ? 'vacío = no disponible' : ''}
        onChange={e => onChange(e.target.value)}
      />
    );

  return (
    <div className="max-w-[1400px] mx-auto p-4 sm:p-7 space-y-6">
      <div>
        <h1 className="text-lg font-bold text-brand-text m-0">Administración</h1>
        <p className="text-xs text-brand-muted mt-1 mb-0">
          Solo el administrador ve esta sección. Los cambios aplican de inmediato a las cotizaciones nuevas; las ya guardadas conservan su precio hasta que se cambie su kit, forma de pago o descuento.
        </p>
      </div>
      {aviso && (
        <p className={`text-sm m-0 rounded-lg px-3 py-2 ${aviso.tipo === 'ok' ? 'bg-green-50 text-brand-success' : 'bg-red-50 text-brand-danger'}`}>{aviso.texto}</p>
      )}

      {/* Kits */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="section-title m-0">Portafolio de kits</h2>
          {!nuevo && (
            <button type="button" onClick={() => setNuevo({ ...KIT_VACIO, codigo: String(Math.max(0, ...kits.map(k => Number(k.codigo) || 0)) + 1).padStart(2, '0') })} className="bg-brand-blue text-white text-xs font-semibold px-3 py-2 rounded-lg">
              + Agregar kit
            </button>
          )}
        </div>
        <p className="text-xs text-brand-muted mt-0">
          Precio de contado vacío = el kit no está disponible y el cotizador salta al siguiente. Los precios incluyen la instalación. Para retirar un kit, márquelo "No disponible" (no se borra porque puede estar en cotizaciones guardadas).
        </p>
        {desorden && (
          <p className="text-xs bg-amber-50 text-amber-800 rounded-lg px-3 py-2">
            Ordenados por potencia de paneles, algún kit tiene menos inversor o batería que el anterior. El cotizador sigue eligiendo bien (busca el primero que cumple todo), pero revise que la composición sea la correcta.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-brand-muted align-bottom">
                <th className="py-2 pr-2">Código</th>
                {CAMPOS_KIT.map(c => <th key={c.k} className="py-2 pr-2 font-semibold">{c.label}</th>)}
                <th className="py-2 pr-2 text-right">kWp</th>
                <th className="py-2 pr-2 text-right">kWh/mes</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {kits.map(k => {
                const d = derivarKit(k, portafolio.parametros);
                const sucio = Boolean(edicion[k.codigo]);
                return (
                  <tr key={k.codigo} className={`border-t border-border ${sucio ? 'bg-amber-50/50' : ''}`}>
                    <td className="py-1.5 pr-2 font-mono font-bold">{k.codigo}</td>
                    {CAMPOS_KIT.map(c => (
                      <td key={c.k} className="py-1.5 pr-2">{campoInput(valorForm(k, c), v => cambiar(k.codigo, c.k, v), c)}</td>
                    ))}
                    <td className="py-1.5 pr-2 text-right">{d.kwp.toLocaleString('es-CO', { maximumFractionDigits: 2 })}</td>
                    <td className="py-1.5 pr-2 text-right">{Math.round(d.generacion_mes).toLocaleString('es-CO')}</td>
                    <td className="py-1.5 whitespace-nowrap">
                      {sucio && (
                        <>
                          <button type="button" disabled={guardando} onClick={() => guardarKit(k)} className="bg-brand-blue text-white rounded px-2 py-1 font-semibold mr-1">Guardar</button>
                          <button type="button" onClick={() => setEdicion(x => { const { [k.codigo]: _, ...r } = x; return r; })} className="text-brand-muted px-1">Cancelar</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {nuevo && (
                <tr className="border-t-2 border-brand-blue bg-blue-50/40">
                  <td className="py-1.5 pr-2">
                    <input className={`${input} w-12 font-mono`} value={nuevo.codigo} onChange={e => setNuevo(n => ({ ...n, codigo: e.target.value }))} />
                  </td>
                  {CAMPOS_KIT.map(c => (
                    <td key={c.k} className="py-1.5 pr-2">{campoInput(nuevo[c.k], v => setNuevo(n => ({ ...n, [c.k]: v })), c)}</td>
                  ))}
                  <td colSpan={2} />
                  <td className="py-1.5 whitespace-nowrap">
                    <button type="button" disabled={guardando} onClick={crearKit} className="bg-brand-blue text-white rounded px-2 py-1 font-semibold mr-1">Crear</button>
                    <button type="button" onClick={() => setNuevo(null)} className="text-brand-muted px-1">Cancelar</button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-brand-muted mt-2 mb-0">
          Última modificación: {kits.reduce((m, k) => (k.actualizado_en > m ? k.actualizado_en : m), '') ? new Date(kits.reduce((m, k) => (k.actualizado_en > m ? k.actualizado_en : m), '')).toLocaleString('es-CO', { timeZone: 'America/Bogota' }) : '—'}
        </p>
      </section>

      {/* Parámetros */}
      <section className="card">
        <h2 className="section-title">Parámetros de cálculo</h2>
        <p className="text-xs text-brand-muted mt-0">Vienen del Excel v5 (hoja Admin). Cambiarlos modifica el dimensionamiento de todas las cotizaciones nuevas: hágalo solo con criterio de Ingeniería.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
          {PARAMETROS.map(p => {
            const actual = portafolio.parametros[p.clave];
            const original = PARAMETROS_V5[p.clave];
            return (
              <label key={p.clave} className="flex items-center justify-between gap-3 text-xs border-b border-border py-1.5">
                <span className="text-brand-text">
                  {p.label}
                  {actual !== original && <span className="text-amber-700"> · Excel: {String(original).replace('.', ',')}</span>}
                </span>
                <input className={`${input} w-20 text-right`} inputMode="decimal" value={p.clave in params ? params[p.clave] : String(actual).replace('.', ',')} onChange={e => setParams(x => ({ ...x, [p.clave]: e.target.value }))} />
              </label>
            );
          })}
        </div>
        {Object.keys(params).length > 0 && (
          <div className="flex gap-2 mt-3">
            <button type="button" disabled={guardando} onClick={guardarParametros} className="bg-brand-blue text-white text-xs font-semibold px-3 py-2 rounded-lg">Guardar parámetros</button>
            <button type="button" onClick={() => setParams({})} className="text-xs text-brand-muted">Cancelar</button>
          </div>
        )}
      </section>

      {catalogo && <ListaPreciosAdmin catalogo={catalogo} />}
      {catalogo && <CatalogoEquiposAdmin catalogo={catalogo} />}
    </div>
  );
}
