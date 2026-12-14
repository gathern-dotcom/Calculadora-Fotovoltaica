'use client';

import { useState } from 'react';
import { supabase } from '../lib/supabase';

// Catálogo técnico de equipos (solo admin): datos de ficha, reglas de experiencia y precio de compra opcional.

const CAMPOS = {
  panel: [
    ['pmax', 'Potencia (W)'], ['voc', 'Voc (V)'], ['vmp', 'Vmp (V)'], ['isc', 'Isc (A)'], ['imp', 'Imp (A)'],
    ['coef_voc', 'Coef. Voc (%/°C)'], ['coef_pmax', 'Coef. Pmax (%/°C)'], ['coef_isc', 'Coef. Isc (%/°C)'],
    ['largo_mm', 'Largo (mm)'], ['ancho_mm', 'Ancho (mm)'], ['peso_kg', 'Peso (kg)'], ['fusible_serie_a', 'Fusible máx. (A)']
  ],
  sosen: [
    ['potencia_w', 'Potencia AC (W)'], ['v_bateria', 'V batería'], ['mppts', 'MPPT'], ['strings_por_mppt', 'Strings por MPPT'],
    ['v_dc_max', 'V DC máx.'], ['v_mppt_min', 'MPPT mín. (V)'], ['v_mppt_max', 'MPPT máx. (V)'], ['v_mppt_plena_min', 'Potencia plena desde (V)'],
    ['v_arranque', 'Arranque (V)'], ['i_mppt_max', 'I máx. por MPPT (A)'], ['isc_mppt_max', 'Isc máx. por MPPT (A)'], ['p_fv_max', 'Paneles máx. (W)'],
    ['i_bateria_max', 'I batería máx. (A)'], ['paralelo_max', 'Máx. en paralelo (equipos)'], ['trifasico', 'Trifásico con 3 equipos (1 = sí, 0 = no)']
  ],
  foc: [['potencia_w', 'Potencia AC (W)'], ['v_bateria', 'V batería'], ['serie', 'Paneles por string (regla)'], ['max_paneles', 'Máx. paneles (regla)'], ['p_fv_max', 'Paneles máx. (W)'], ['paralelo_max', 'Máx. en paralelo (equipos)'], ['trifasico', 'Trifásico con 3 equipos (1 = sí, 0 = no)']],
  bateria: [['kwh_util', 'kWh útiles'], ['v_nominal', 'V nominal (24/48)'], ['i_carga_max', 'I carga máx. (A)'], ['i_descarga_max', 'I descarga máx. (A)'], ['max_paralelo', 'Máx. en paralelo']]
};
const TITULOS = { panel: 'Paneles', inversor: 'Inversores', bateria: 'Baterías' };
const input = 'border border-border rounded px-2 py-1 text-xs bg-[#FFFDE7] focus:outline-none focus:border-brand-blue';
// Datos técnicos: la coma es el decimal ("0,045"). Un solo punto también se toma como decimal;
// varios puntos ("1.500.000") son miles. Los rangos de abajo atajan cualquier lectura equivocada.
const decimal = v => {
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const aTexto = v => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));

// Rangos razonables por dato (evitan errores de digitación que dañarían los cálculos)
const RANGOS = {
  pmax: [50, 1000], voc: [10, 100], vmp: [10, 100], isc: [1, 30], imp: [1, 30],
  coef_voc: [-1, 0], coef_pmax: [-1, 0], coef_isc: [0, 0.2], largo_mm: [500, 3000], ancho_mm: [300, 2000], peso_kg: [1, 60], fusible_serie_a: [1, 60],
  potencia_w: [300, 100000], v_bateria: [12, 1000], mppts: [1, 12], strings_por_mppt: [1, 6], v_dc_max: [30, 1500], v_mppt_min: [10, 1500],
  v_mppt_max: [20, 1500], v_mppt_plena_min: [10, 1500], v_arranque: [10, 1500], i_mppt_max: [1, 100], isc_mppt_max: [1, 150], p_fv_max: [300, 200000],
  i_bateria_max: [5, 1000], serie: [1, 30], max_paneles: [1, 200], paralelo_max: [1, 16], trifasico: [0, 1],
  kwh_util: [0.5, 100], v_nominal: [12, 1000], i_carga_max: [5, 1000], i_descarga_max: [5, 1000], max_paralelo: [1, 64]
};
const camposDe = e => CAMPOS[e.tipo === 'inversor' ? (e.specs?.familia === 'foc' ? 'foc' : 'sosen') : e.tipo];

export default function CatalogoEquiposAdmin({ catalogo }) {
  const { equipos, precios = [], condiciones, recargar } = catalogo;
  const precioDe = codigo => precios.find(p => p.codigo === codigo);
  const CAT_PRECIO = { panel: 'Paneles', inversor: 'Inversores', bateria: 'Baterías' };
  const [editando, setEditando] = useState(null); // copia del equipo en edición
  const [estado, setEstado] = useState(null);
  const [temps, setTemps] = useState(null);

  const abrir = e => {
    setEstado(null);
    setEditando({
      ...e,
      codigo_precio: e.codigo_precio || '',
      valores: Object.fromEntries(camposDe(e).map(([k]) => [k, aTexto(e.specs?.[k])]))
    });
  };
  const nuevo = (tipo, familia) =>
    abrir({ id: null, tipo, marca: '', modelo: '', nombre: '', fuente: familia === 'foc' ? 'experiencia' : 'ficha', notas: '', activo: true, precio_compra: null, specs: familia ? { familia } : {} });

  const guardar = async () => {
    const e = editando;
    const specs = { ...e.specs };
    for (const [k, label] of camposDe(e)) {
      const v = decimal(e.valores[k]);
      if (Number.isNaN(v)) return setEstado({ tipo: 'danger', mensaje: `"${label}" no es un número.` });
      const rango = RANGOS[k];
      if (v !== null && rango && (v < rango[0] || v > rango[1])) {
        return setEstado({ tipo: 'danger', mensaje: `"${label}" = ${aTexto(v)} está fuera de lo normal (${aTexto(rango[0])} a ${aTexto(rango[1])}). Revise la ficha; use coma para los decimales.` });
      }
      if (v === null) delete specs[k];
      else specs[k] = v;
    }
    if (!e.marca.trim() || !e.modelo.trim() || !e.nombre.trim()) return setEstado({ tipo: 'danger', mensaje: 'Marca, modelo y nombre son obligatorios.' });
    const requeridos = { panel: ['pmax', 'voc', 'vmp', 'isc', 'imp'], sosen: ['potencia_w', 'v_dc_max', 'v_mppt_min', 'v_mppt_max', 'mppts'], foc: ['potencia_w', 'serie', 'max_paneles'], bateria: ['kwh_util', 'v_nominal'] };
    const falta = requeridos[e.tipo === 'inversor' ? specs.familia || 'sosen' : e.tipo].filter(k => !(specs[k] > 0));
    if (falta.length) return setEstado({ tipo: 'danger', mensaje: `Faltan datos para calcular: ${falta.join(', ')}.` });
    if (e.tipo === 'panel' && specs.vmp >= specs.voc) return setEstado({ tipo: 'danger', mensaje: 'Vmp debe ser menor que Voc. Revise la ficha.' });
    if (e.tipo === 'panel' && specs.imp >= specs.isc) return setEstado({ tipo: 'danger', mensaje: 'Imp debe ser menor que Isc. Revise la ficha.' });
    if (e.tipo === 'inversor' && specs.familia !== 'foc') {
      if (specs.v_mppt_max > specs.v_dc_max) return setEstado({ tipo: 'danger', mensaje: 'El máximo del MPPT no puede superar el voltaje DC máximo.' });
      if (specs.v_mppt_min >= specs.v_mppt_max) return setEstado({ tipo: 'danger', mensaje: 'El mínimo del MPPT debe ser menor que el máximo.' });
    }

    const fila = { tipo: e.tipo, marca: e.marca.trim(), modelo: e.modelo.trim(), nombre: e.nombre.trim(), specs, fuente: e.fuente, notas: e.notas?.trim() || null, activo: e.activo, codigo_precio: e.codigo_precio || null };
    const { error } = e.id ? await supabase.from('catalogo_equipos').update(fila).eq('id', e.id) : await supabase.from('catalogo_equipos').insert(fila);
    if (error) return setEstado({ tipo: 'danger', mensaje: error.code === '23505' ? 'Ya existe un equipo con ese modelo.' : error.message });
    setEditando(null);
    setEstado({ tipo: 'success', mensaje: `✓ ${fila.nombre} guardado.` });
    recargar();
  };

  const guardarTemps = async () => {
    const tMin = decimal(temps.tMin);
    const tMax = decimal(temps.tCeldaMax);
    if (!(tMin >= -20 && tMin <= 30) || !(tMax >= 40 && tMax <= 90)) return setEstado({ tipo: 'danger', mensaje: 'Temperaturas fuera de rango (mínima −20 a 30 °C, celda 40 a 90 °C).' });
    const r = await Promise.all([
      supabase.from('parametros_motor').update({ valor: tMin }).eq('clave', 'ing_temp_min'),
      supabase.from('parametros_motor').update({ valor: tMax }).eq('clave', 'ing_temp_celda_max')
    ]);
    const err = r.find(x => x.error)?.error;
    if (err) return setEstado({ tipo: 'danger', mensaje: err.message });
    setTemps(null);
    setEstado({ tipo: 'success', mensaje: '✓ Temperaturas por defecto guardadas.' });
    recargar();
  };

  return (
    <section className="card" data-testid="catalogo-admin">
      <h2 className="section-title">📐 Catálogo técnico de equipos (Ingeniería)</h2>
      <p className="text-xs text-brand-muted mt-0">
        Datos de las fichas técnicas que usa Ingeniería a la medida. Cada equipo se vincula con su código de la lista de precios.
        Un equipo no se borra: se desactiva para que no aparezca en diseños nuevos.
      </p>

      <div className="flex flex-wrap items-end gap-3 text-xs border border-border rounded-lg p-2 mb-3">
        <span className="font-semibold">Temperaturas por defecto de diseño:</span>
        {temps ? (
          <>
            <label>Mínima del sitio (°C) <input className={`${input} w-14`} value={temps.tMin} onChange={e => setTemps(t => ({ ...t, tMin: e.target.value }))} /></label>
            <label>Máx. de celda (°C) <input className={`${input} w-14`} value={temps.tCeldaMax} onChange={e => setTemps(t => ({ ...t, tCeldaMax: e.target.value }))} /></label>
            <button type="button" className="bg-brand-blue text-white font-semibold px-2 py-1 rounded" onClick={guardarTemps}>Guardar</button>
            <button type="button" className="text-brand-muted" onClick={() => setTemps(null)}>Cancelar</button>
          </>
        ) : (
          <>
            <span>mínima {condiciones.tMin} °C · celda {condiciones.tCeldaMax} °C</span>
            <button type="button" className="text-brand-blue underline" onClick={() => setTemps({ tMin: String(condiciones.tMin), tCeldaMax: String(condiciones.tCeldaMax) })}>Cambiar</button>
          </>
        )}
      </div>

      {estado && <p role="status" className={`text-xs ${estado.tipo === 'danger' ? 'text-brand-danger' : 'text-green-700'}`}>{estado.mensaje}</p>}

      {['panel', 'inversor', 'bateria'].map(tipo => (
        <div key={tipo} className="mb-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-brand-text my-1">{TITULOS[tipo]}</h3>
            <div className="flex gap-2 text-xs">
              {tipo === 'inversor' ? (
                <>
                  <button type="button" className="text-brand-blue underline" onClick={() => nuevo('inversor', 'sosen')}>+ Inversor con ficha (MPPT)</button>
                  <button type="button" className="text-brand-blue underline" onClick={() => nuevo('inversor', 'foc')}>+ Inversor con regla Sinergy</button>
                </>
              ) : (
                <button type="button" className="text-brand-blue underline" onClick={() => nuevo(tipo)}>+ Agregar</button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-brand-muted border-b border-border"><th className="py-1">Equipo</th><th>Modelo</th><th>Origen de datos</th><th>Precio (lista)</th><th>Estado</th><th></th></tr>
              </thead>
              <tbody>
                {equipos.filter(e => e.tipo === tipo).map(e => (
                  <tr key={e.id} className={`border-b border-border ${e.activo ? '' : 'text-brand-muted'}`}>
                    <td className="py-1">{e.nombre}</td>
                    <td>{e.modelo}</td>
                    <td>{e.fuente === 'experiencia' ? 'Regla Sinergy' : 'Ficha técnica'}</td>
                    <td>{e.codigo_precio && precioDe(e.codigo_precio)?.precio != null ? `${e.codigo_precio} · $${Number(precioDe(e.codigo_precio).precio).toLocaleString('es-CO')}` : <span className="text-amber-700">{e.codigo_precio ? `${e.codigo_precio} sin precio` : 'sin vincular'}</span>}</td>
                    <td>{e.activo ? 'Activo' : 'Inactivo'}</td>
                    <td><button type="button" className="text-brand-blue underline" onClick={() => abrir(e)}>Editar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editando && editando.tipo === tipo && (
            <div className="border border-brand-blue/40 rounded-lg p-3 mt-2 bg-white" data-testid="editor-equipo">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {[['marca', 'Marca'], ['modelo', 'Modelo'], ['nombre', 'Nombre que se muestra']].map(([k, l]) => (
                  <label key={k} className={k === 'nombre' ? 'col-span-2' : ''}>{l}<input className={`${input} w-full`} value={editando[k]} onChange={ev => setEditando(x => ({ ...x, [k]: ev.target.value }))} /></label>
                ))}
                {camposDe(editando).map(([k, l]) => (
                  <label key={k}>{l}<input className={`${input} w-full`} inputMode="decimal" value={editando.valores[k]} onChange={ev => setEditando(x => ({ ...x, valores: { ...x.valores, [k]: ev.target.value } }))} /></label>
                ))}
                <label className="col-span-2">Código en la lista de precios
                  <select className={`${input} w-full`} aria-label="Código de precio" value={editando.codigo_precio} onChange={ev => setEditando(x => ({ ...x, codigo_precio: ev.target.value }))}>
                    <option value="">Sin vincular</option>
                    {precios.filter(p => p.categoria === CAT_PRECIO[editando.tipo] || p.codigo === editando.codigo_precio).map(p => (
                      <option key={p.codigo} value={p.codigo}>{p.codigo} · {p.descripcion}{p.precio != null ? ` · $${Number(p.precio).toLocaleString('es-CO')}` : ' · sin precio'}</option>
                    ))}
                  </select>
                </label>
                <label className="col-span-2">Notas<input className={`${input} w-full`} value={editando.notas || ''} onChange={ev => setEditando(x => ({ ...x, notas: ev.target.value }))} /></label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={editando.activo} onChange={ev => setEditando(x => ({ ...x, activo: ev.target.checked }))} /> Activo</label>
              </div>
              <div className="flex gap-2 mt-2">
                <button type="button" className="bg-brand-blue text-white text-xs font-semibold px-3 py-1.5 rounded" onClick={guardar}>Guardar equipo</button>
                <button type="button" className="text-xs text-brand-muted" onClick={() => setEditando(null)}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
