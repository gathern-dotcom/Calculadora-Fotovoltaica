'use client';

import { useEffect, useMemo, useState } from 'react';
import { capacidadW, estadoHoja, fechaCorta } from '../../lib/hoja-vida';
import { hoyBogota } from '../../lib/fechas';
import { apiFetch } from '../../lib/api';
import { contarPendientesHojas, crearHojaManual, listarHojas, prepararHojasSinSenal, sincronizarTodasLasHojas } from '../../lib/hojas-vida-datos';
import { Aviso, Boton, Mensaje, Semaforo, Ventana, fmt, puedeCrearHV, puedeEditarHV } from './comun';
import ImportarExcel from './ImportarExcel';

const ORDEN = { falla: 0, alerta: 1, instalacion: 2, ok: 3 };
const FILTROS = {
  todos: 'Todos',
  falla: 'Con falla',
  preventivo: 'Preventivo vencido o próximo',
  garantia: 'Garantía por vencer',
  instalacion: 'Por instalar o en instalación',
  ok: 'Al día'
};
const normal = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function SistemaAnterior({ onCerrar, onCreado }) {
  const [f, setF] = useState({ cliente: '', ubicacion: '', direccion: '', tipo_sistema: 'Híbrido (con red)', fecha_instalacion: '', observacion: '' });
  const [errores, setErrores] = useState({});
  const [estado, setEstado] = useState(null);
  const poner = (k, v) => {
    setF(x => ({ ...x, [k]: v }));
    setErrores(e => ({ ...e, [k]: '' }));
  };
  const crear = async () => {
    const e = {};
    if (!f.cliente.trim()) e.cliente = 'Escriba el nombre del cliente o del predio.';
    if (!f.fecha_instalacion) e.fecha_instalacion = 'Escriba la fecha de instalación (aproximada si no la sabe).';
    else if (f.fecha_instalacion > hoyBogota()) e.fecha_instalacion = 'La fecha no puede ser futura.';
    setErrores(e);
    if (Object.keys(e).length) return;
    setEstado({ tipo: 'info', texto: 'Creando…' });
    try {
      const id = await crearHojaManual(
        {
          cliente: f.cliente.trim(),
          ubicacion: f.ubicacion.trim() || null,
          direccion: f.direccion.trim() || null,
          tipo_sistema: f.tipo_sistema,
          fecha_instalacion: f.fecha_instalacion,
          estado_instalacion: 'en_instalacion'
        },
        f.observacion.trim() || 'Sistema instalado antes de la app'
      );
      onCreado(id);
    } catch (err) {
      setEstado({ tipo: 'error', texto: err.message });
    }
  };
  const err = k => (
    <p id={`err-${k}`} aria-live="polite" className="text-[12px] text-brand-danger m-0 mt-1 min-h-[1em]">
      {errores[k] || ''}
    </p>
  );
  return (
    <Ventana titulo="Registrar un sistema instalado antes de la app" onCerrar={onCerrar} data-testid="ventana-sistema-anterior">
      <p className="text-[12.5px] text-brand-muted mt-0 mb-3">Queda en instalación para completar equipos, seriales y medidas; al cerrarla empieza el conteo de preventivos.</p>
      <label className="etiqueta">
        Cliente o predio
        <input className="campo" value={f.cliente} aria-describedby="err-cliente" onChange={e => poner('cliente', e.target.value)} />
        {err('cliente')}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="etiqueta">
          Municipio
          <input className="campo" value={f.ubicacion} onChange={e => poner('ubicacion', e.target.value)} />
        </label>
        <label className="etiqueta">
          Fecha de instalación
          <input type="date" className="campo" max={hoyBogota()} value={f.fecha_instalacion} aria-describedby="err-fecha_instalacion" onChange={e => poner('fecha_instalacion', e.target.value)} />
          {err('fecha_instalacion')}
        </label>
      </div>
      <label className="etiqueta">
        Dirección
        <input className="campo" value={f.direccion} onChange={e => poner('direccion', e.target.value)} />
      </label>
      <label className="etiqueta mt-3">
        Tipo de sistema
        <select className="campo" value={f.tipo_sistema} onChange={e => poner('tipo_sistema', e.target.value)}>
          <option>Híbrido (con red)</option>
          <option>Aislado (sin red)</option>
          <option>On-grid (sin baterías)</option>
        </select>
      </label>
      <label className="etiqueta mt-3">
        Observación
        <input className="campo" value={f.observacion} placeholder="Ejemplo: pasado de la hoja de vida en Excel v1.2" onChange={e => poner('observacion', e.target.value)} />
      </label>
      <div className="flex items-center justify-between gap-2 mt-4">
        <Mensaje estado={estado} />
        <div className="flex gap-2 ml-auto">
          <Boton variante="fantasma" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton variante="primario" onClick={crear}>
            Registrar sistema
          </Boton>
        </div>
      </div>
    </Ventana>
  );
}

export default function HojasVidaLista({ perfil, onAbrir }) {
  const [hojas, setHojas] = useState(null);
  const [error, setError] = useState(null);
  const [sinSenal, setSinSenal] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [nuevo, setNuevo] = useState(false);
  const [importar, setImportar] = useState(false);
  const [estado, setEstado] = useState(null);
  const [pendientes, setPendientes] = useState(0);
  const hoy = hoyBogota();
  const editable = puedeEditarHV(perfil?.rol);

  const cargar = async () => {
    try {
      const r = await listarHojas();
      setHojas(r.hojas);
      setSinSenal(r.sinSenal);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
    setPendientes(await contarPendientesHojas().catch(() => 0));
  };
  useEffect(() => {
    cargar();
    sincronizarTodasLasHojas().then(r => r.some(x => x.subido) && cargar());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filas = useMemo(
    () =>
      (hojas || [])
        .map(h => ({ h, e: estadoHoja(h, h.intervenciones || [], hoy) }))
        .sort((a, b) => ORDEN[a.e.nivel] - ORDEN[b.e.nivel] || String(a.h.cliente).localeCompare(String(b.h.cliente))),
    [hojas, hoy]
  );
  const cuenta = {
    instalados: filas.filter(x => x.h.estado_instalacion === 'cerrada').length,
    falla: filas.filter(x => x.e.abiertas.length || x.e.repetidas.length).length,
    vencido: filas.filter(x => x.e.diasPreventivo !== null && x.e.diasPreventivo < 0).length,
    garantia: filas.filter(x => x.e.porVencer.length).length,
    instalar: filas.filter(x => x.h.estado_instalacion !== 'cerrada').length
  };
  const q = normal(buscar);
  const visibles = filas.filter(({ h, e }) => {
    if (q && !normal(`${h.cliente} ${h.ubicacion} ${h.direccion} ${h.kit_codigo ? `kit ${h.kit_codigo}` : ''}`).includes(q)) return false;
    if (filtro === 'falla') return e.nivel === 'falla';
    if (filtro === 'preventivo') return e.diasPreventivo !== null && e.diasPreventivo <= 15;
    if (filtro === 'garantia') return e.porVencer.length > 0;
    if (filtro === 'instalacion') return h.estado_instalacion !== 'cerrada';
    if (filtro === 'ok') return e.nivel === 'ok';
    return true;
  });

  const preparar = async () => {
    setEstado({ tipo: 'info', texto: 'Guardando en el celular…' });
    try {
      const ids = filas.filter(x => x.e.nivel !== 'ok').map(x => x.h.id);
      const nn = await prepararHojasSinSenal(ids);
      setEstado({ tipo: 'ok', texto: `Listo: ${nn} hoja(s) de vida guardadas en el celular para abrirlas sin señal.` });
    } catch (err) {
      setEstado({ tipo: 'error', texto: err.message });
    }
  };
  const enviarResumen = async () => {
    setEstado({ tipo: 'info', texto: 'Enviando el resumen al grupo…' });
    const res = await apiFetch('/api/hojas-vida/resumen', { method: 'POST' }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setEstado(res?.ok ? { tipo: 'ok', texto: data.message } : { tipo: 'error', texto: data?.error || 'No se pudo enviar el resumen.' });
  };

  if (error) return <Aviso nivel="falla">{error}</Aviso>;
  if (!hojas) return <p className="text-[13px] text-brand-muted">Cargando hojas de vida…</p>;

  const Metrica = ({ titulo, valor, color, onClick, activo }) => (
    <button type="button" onClick={onClick} aria-pressed={activo} className={`text-left rounded-xl px-3.5 py-3 border ${activo ? 'border-brand-blue bg-[#F2F6FD]' : 'border-transparent bg-white'}`}>
      <div className="text-[12px] text-brand-muted">{titulo}</div>
      <div className={`text-[24px] font-bold leading-tight ${color || 'text-[#1E2A40]'}`}>{valor}</div>
    </button>
  );

  return (
    <div className="space-y-4" data-testid="hojas-vida-lista">
      {sinSenal && <Aviso nivel="alerta">Sin señal: está viendo la lista guardada en el celular.</Aviso>}
      {pendientes > 0 && (
        <Aviso nivel="info">
          {pendientes} cambio(s) en el celular sin subir.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={async () => {
              await sincronizarTodasLasHojas();
              await cargar();
            }}
          >
            Subir ahora
          </button>
        </Aviso>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <Metrica titulo="Instalados" valor={cuenta.instalados} onClick={() => setFiltro('todos')} activo={filtro === 'todos'} />
        <Metrica titulo="Con falla" valor={cuenta.falla} color={cuenta.falla ? 'text-[#B93815]' : undefined} onClick={() => setFiltro('falla')} activo={filtro === 'falla'} />
        <Metrica titulo="Preventivo vencido" valor={cuenta.vencido} color={cuenta.vencido ? 'text-[#8A5A00]' : undefined} onClick={() => setFiltro('preventivo')} activo={filtro === 'preventivo'} />
        <Metrica titulo="Garantía por vencer" valor={cuenta.garantia} onClick={() => setFiltro('garantia')} activo={filtro === 'garantia'} />
        <Metrica titulo="Por instalar" valor={cuenta.instalar} onClick={() => setFiltro('instalacion')} activo={filtro === 'instalacion'} />
      </div>

      <div className="hoja !p-4 sm:!p-5">
        <div className="flex flex-wrap gap-2 items-center">
          <input className="campo flex-1 min-w-[200px]" placeholder="Buscar cliente, municipio o kit" aria-label="Buscar hoja de vida" value={buscar} onChange={e => setBuscar(e.target.value)} />
          <select className="campo !w-auto" aria-label="Filtrar por estado" value={filtro} onChange={e => setFiltro(e.target.value)}>
            {Object.entries(FILTROS).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
          {puedeCrearHV(perfil?.rol) && (
            <>
              <Boton onClick={() => setImportar(true)} disabled={sinSenal}>
                Importar desde Excel
              </Boton>
              <Boton onClick={() => setNuevo(true)} disabled={sinSenal}>
                + Sistema anterior
              </Boton>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3 mt-2">
          {editable && (
            <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={preparar} disabled={sinSenal}>
              Preparar sin señal
            </button>
          )}
          {puedeCrearHV(perfil?.rol) && (
            <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={enviarResumen} disabled={sinSenal}>
              Enviar el resumen al grupo ahora
            </button>
          )}
          <Mensaje estado={estado} />
        </div>

        {!visibles.length && <p className="text-[13px] text-brand-muted mt-4 mb-0">{hojas.length ? 'Ninguna hoja de vida con ese filtro.' : 'Todavía no hay hojas de vida. Nacen solas cuando un proyecto se marca como ganado.'}</p>}

        {/* Escritorio: tabla */}
        {visibles.length > 0 && (
          <table className="tabla mt-4 hidden md:table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Sistema</th>
                <th>Instalación</th>
                <th>Próximo preventivo</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map(({ h, e }) => (
                <tr key={h.id} className="cursor-pointer hover:bg-[#F7F9FC]" onClick={() => onAbrir(h.id)}>
                  <td>
                    <button type="button" className="font-semibold text-[#1E2A40] text-left hover:text-brand-blue" onClick={ev => { ev.stopPropagation(); onAbrir(h.id); }}>
                      {h.cliente}
                    </button>
                    <div className="text-[12px] text-brand-muted">{[h.ubicacion, h.kit_codigo ? `Kit ${h.kit_codigo}` : null].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    {capacidadW(h) ? `${fmt(capacidadW(h) / 1000, 2)} kWp` : '—'}
                    {(h.baterias || []).length ? ` · ${h.baterias.length} bat.` : ''}
                  </td>
                  <td className="whitespace-nowrap">{h.fecha_instalacion ? fechaCorta(h.fecha_instalacion) : '—'}</td>
                  <td className="whitespace-nowrap">{e.proximo ? fechaCorta(e.proximo) : '—'}</td>
                  <td>
                    <Semaforo nivel={e.nivel}>{e.etiqueta}</Semaforo>
                    {h.pendientes ? <div className="text-[11.5px] text-brand-muted mt-0.5">Sin subir</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Celular: tarjetas */}
        <ul className="md:hidden list-none m-0 p-0 mt-3 space-y-2">
          {visibles.map(({ h, e }) => (
            <li key={h.id}>
              <button type="button" onClick={() => onAbrir(h.id)} className="w-full text-left rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-[#1E2A40] truncate">{h.cliente}</div>
                    <div className="text-[12px] text-brand-muted">{[h.ubicacion, capacidadW(h) ? `${fmt(capacidadW(h) / 1000, 2)} kWp` : null].filter(Boolean).join(' · ')}</div>
                  </div>
                  <Semaforo nivel={e.nivel}>{e.etiqueta}</Semaforo>
                </div>
                {e.alertas[0] && <div className="text-[12px] text-[#3A4558] mt-1.5 line-clamp-2">{e.alertas[0].texto}</div>}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {importar && (
        <ImportarExcel
          clientesExistentes={(hojas || []).map(h => h.cliente)}
          onCerrar={() => setImportar(false)}
          onListo={async id => {
            setImportar(false);
            if (id) onAbrir(id);
            else await cargar();
          }}
        />
      )}

      {nuevo && (
        <SistemaAnterior
          onCerrar={() => setNuevo(false)}
          onCreado={id => {
            setNuevo(false);
            onAbrir(id);
          }}
        />
      )}
    </div>
  );
}
