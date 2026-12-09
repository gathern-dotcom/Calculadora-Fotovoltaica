'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabase';
import { apiFetch } from '../lib/api';
import { hoyBogota } from '../lib/fechas';
import { subirFoto, borrarFoto, urlsFirmadas } from '../lib/fotos';
import {
  CHECKLIST,
  DATOS_SITIO,
  FOTOS,
  OPCIONES,
  calcularCarga,
  cargaDesdeEquipo,
  cargaVacia,
  pendientesParaEnviar,
  resultadoSugerido,
  resumenCargas
} from '../lib/visita';

const CAMPOS_GUARDABLES = [
  'fecha_visita',
  'tecnico_nombre',
  'checklist',
  'cargas',
  'datos_sitio',
  'adecuaciones',
  'fotos',
  'concepto',
  'observaciones'
];

const n = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d });
const claveLocal = id => `visita-borrador-${id}`;

export default function VisitaForm({ proyectoId, perfil, salir }) {
  const [proyecto, setProyecto] = useState(null);
  const [visita, setVisita] = useState(null);
  const [error, setError] = useState(null);
  const [guardado, setGuardado] = useState({ estado: 'ok', texto: '' });
  const [respaldoLocal, setRespaldoLocal] = useState(null);
  const [envio, setEnvio] = useState(null);
  const [abierta, setAbierta] = useState('checklist');
  const [urls, setUrls] = useState({});
  const [subiendo, setSubiendo] = useState(null);
  const sucio = useRef(false);
  const timer = useRef(null);

  const puedeEditar =
    visita &&
    (visita.estado === 'borrador' ? ['infraestructura', 'preventa', 'admin'].includes(perfil.rol) : ['preventa', 'admin'].includes(perfil.rol));
  const soloLectura = !puedeEditar;

  // ---------- Carga inicial ----------
  useEffect(() => {
    (async () => {
      const { data: p, error: e1 } = await supabase
        .from('proyectos')
        .select('id, cliente, telefono, cedula, niu, ubicacion, kit_recomendado, equipos, notas_seguimiento, estado, resultados')
        .eq('id', proyectoId)
        .maybeSingle();
      if (e1 || !p) {
        setError(e1?.message || 'No se encontró el proyecto.');
        return;
      }
      setProyecto(p);

      const { data: v, error: e2 } = await supabase.from('visitas').select('*').eq('proyecto_id', proyectoId).maybeSingle();
      if (e2) {
        setError(e2.message);
        return;
      }
      const base = v || {
        id: null,
        proyecto_id: proyectoId,
        estado: 'borrador',
        tecnico_nombre: perfil.nombre || perfil.email,
        fecha_visita: hoyBogota(),
        checklist: {},
        cargas: (Array.isArray(p.equipos) ? p.equipos : []).map(cargaDesdeEquipo),
        datos_sitio: {},
        adecuaciones: [],
        fotos: [],
        concepto: null,
        observaciones: ''
      };
      setVisita(base);

      // ¿Quedaron cambios en este celular que no alcanzaron a subir?
      try {
        const local = JSON.parse(localStorage.getItem(claveLocal(proyectoId)) || 'null');
        const servidor = v?.actualizado_en ? Date.parse(v.actualizado_en) : 0;
        if (local && base.estado === 'borrador' && local.guardadoEn > servidor) setRespaldoLocal(local);
      } catch {
        /* almacenamiento no disponible */
      }
    })();
  }, [proyectoId, perfil.nombre, perfil.email]);

  // ---------- Fotos: enlaces temporales ----------
  const pathsFotos = (visita?.fotos || []).map(f => f.path).join('|');
  useEffect(() => {
    const paths = pathsFotos ? pathsFotos.split('|') : [];
    const faltan = paths.filter(p => !urls[p]);
    if (!faltan.length) return;
    urlsFirmadas(faltan)
      .then(nuevas => setUrls(prev => ({ ...prev, ...nuevas })))
      .catch(() => {});
  }, [pathsFotos]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Guardado ----------
  const guardar = useCallback(
    async (v = visita) => {
      if (!v || soloLectura) return v;
      clearTimeout(timer.current);
      setGuardado({ estado: 'guardando', texto: 'Guardando…' });
      const datos = Object.fromEntries(CAMPOS_GUARDABLES.map(k => [k, v[k]]));
      try {
        let res;
        if (v.id) {
          res = await supabase.from('visitas').update(datos).eq('id', v.id).select('id, actualizado_en').single();
        } else {
          res = await supabase
            .from('visitas')
            .insert({ ...datos, proyecto_id: proyectoId })
            .select('id, actualizado_en')
            .single();
          // Otro guardado ya creó la visita (doble toque o autoguardado): se actualiza esa
          if (res.error?.code === '23505') {
            res = await supabase.from('visitas').update(datos).eq('proyecto_id', proyectoId).select('id, actualizado_en').single();
          }
        }
        if (res.error) throw res.error;
        sucio.current = false;
        const actualizada = { ...v, id: res.data.id, actualizado_en: res.data.actualizado_en };
        setVisita(prev => ({ ...prev, id: res.data.id, actualizado_en: res.data.actualizado_en }));
        try {
          localStorage.removeItem(claveLocal(proyectoId));
        } catch {
          /* sin almacenamiento */
        }
        setGuardado({ estado: 'ok', texto: 'Guardado' });
        return actualizada;
      } catch (err) {
        setGuardado({ estado: 'error', texto: navigator.onLine === false ? 'Sin señal: guardado en este celular' : `No se pudo guardar: ${err.message}` });
        return null;
      }
    },
    [visita, soloLectura, proyectoId]
  );

  // Cada cambio: respaldo inmediato en el celular y guardado en la nube a los 4 s
  const cambiar = useCallback(
    actualizar => {
      setVisita(prev => {
        const nueva = typeof actualizar === 'function' ? actualizar(prev) : { ...prev, ...actualizar };
        try {
          localStorage.setItem(claveLocal(proyectoId), JSON.stringify({ ...nueva, guardadoEn: Date.now() }));
        } catch {
          /* sin almacenamiento */
        }
        sucio.current = true;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => guardarRef.current(nueva), 4000);
        return nueva;
      });
      setGuardado({ estado: 'pendiente', texto: 'Cambios sin guardar' });
    },
    [proyectoId]
  );
  const guardarRef = useRef(guardar);
  guardarRef.current = guardar;

  useEffect(() => {
    const avisar = e => {
      if (sucio.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', avisar);
    return () => {
      window.removeEventListener('beforeunload', avisar);
      clearTimeout(timer.current);
    };
  }, []);

  // ---------- Derivados ----------
  const resumen = useMemo(() => resumenCargas(visita?.cargas), [visita?.cargas]);
  const sugerido = useMemo(() => resultadoSugerido(visita?.checklist), [visita?.checklist]);
  const pendientes = useMemo(() => (visita ? pendientesParaEnviar(visita) : []), [visita]);

  if (error) return <Marco salir={salir}><p className="text-sm text-brand-danger">Error: {error}</p></Marco>;
  if (!visita || !proyecto) return <Marco salir={salir}><p className="text-sm text-brand-muted">Cargando…</p></Marco>;

  const setCheck = (codigo, campo, valor) =>
    cambiar(v => ({ ...v, checklist: { ...v.checklist, [codigo]: { ...(v.checklist[codigo] || {}), [campo]: valor } } }));
  const setCarga = (i, campo, valor) =>
    cambiar(v => ({ ...v, cargas: v.cargas.map((c, j) => (j === i ? { ...c, [campo]: valor } : c)) }));
  const setSitio = (k, valor) => cambiar(v => ({ ...v, datos_sitio: { ...v.datos_sitio, [k]: valor } }));
  const setAdec = (i, campo, valor) =>
    cambiar(v => ({ ...v, adecuaciones: v.adecuaciones.map((a, j) => (j === i ? { ...a, [campo]: valor } : a)) }));

  const agregarFoto = async (categoria, file) => {
    if (!file) return;
    setSubiendo(categoria);
    try {
      const foto = await subirFoto(proyectoId, categoria, file);
      const conFoto = { ...visita, fotos: [...(visita.fotos || []), foto] };
      setVisita(conFoto);
      await guardar(conFoto);
    } catch (err) {
      alert('No se pudo subir la foto: ' + err.message);
    } finally {
      setSubiendo(null);
    }
  };

  const quitarFoto = async path => {
    if (!confirm('¿Eliminar esta foto?')) return;
    try {
      await borrarFoto(path);
      const sinFoto = { ...visita, fotos: visita.fotos.filter(f => f.path !== path) };
      setVisita(sinFoto);
      await guardar(sinFoto);
    } catch (err) {
      alert('No se pudo eliminar: ' + err.message);
    }
  };

  const enviar = async () => {
    setEnvio({ estado: 'enviando' });
    const guardada = await guardar(visita);
    if (!guardada?.id) {
      setEnvio({ estado: 'error', texto: 'Primero hay que guardar la visita. Revisa la señal e intenta de nuevo.' });
      return;
    }
    try {
      const res = await apiFetch('/api/visita/enviar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitaId: guardada.id })
      });
      const data = await res.json();
      if (!res.ok) {
        setEnvio({ estado: 'error', texto: data.error, pendientes: data.pendientes });
        return;
      }
      setVisita(v => ({ ...v, estado: 'enviada', resumen_cargas: resumen, resultado_sugerido: sugerido }));
      setEnvio({ estado: 'ok', texto: data.message });
    } catch (err) {
      setEnvio({ estado: 'error', texto: err.message });
    }
  };

  const respondidos = Object.values(visita.checklist || {}).filter(x => x?.cumple).length;
  const totalChecklist = CHECKLIST.reduce((s, x) => s + x.items.length, 0);
  const fotosObligatorias = FOTOS.filter(f => !f.opcional);
  const fotosOk = fotosObligatorias.filter(f => visita.fotos.some(x => x.categoria === f.key)).length;
  const adecuacionesActivas = visita.adecuaciones.filter(a => String(a.descripcion || '').trim());

  return (
    <Marco
      salir={salir}
      estadoGuardado={soloLectura ? null : guardado}
      onGuardar={soloLectura ? null : () => guardar()}
    >
      {/* Datos del proyecto */}
      <div className="bg-white border border-border rounded-xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-brand-text m-0 truncate">{proyecto.cliente || 'Sin nombre'}</h1>
            <p className="text-xs text-brand-muted m-0 mt-0.5">{proyecto.ubicacion || 'Sin ubicación'}</p>
          </div>
          <span
            className={`text-[10px] font-bold uppercase border rounded px-2 py-1 whitespace-nowrap ${
              visita.estado === 'enviada' ? 'bg-green-50 text-brand-success border-green-200' : 'bg-blue-50 text-brand-blue border-blue-200'
            }`}
          >
            {visita.estado === 'enviada' ? 'Enviada' : 'Borrador'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-brand-text mt-3">
          <span>📦 {proyecto.kit_recomendado || 'A la medida'}</span>
          {proyecto.telefono && (
            <a href={`tel:${proyecto.telefono}`} className="text-brand-blue font-semibold">
              📞 {proyecto.telefono}
            </a>
          )}
          {proyecto.cedula && <span>🪪 {proyecto.cedula}</span>}
          {proyecto.niu && <span>NIU {proyecto.niu}</span>}
        </div>
        {proyecto.notas_seguimiento && (
          <p className="text-xs bg-brand-panel rounded-lg p-2.5 mt-3 mb-0 whitespace-pre-line text-brand-text">{proyecto.notas_seguimiento}</p>
        )}
        <div className="grid grid-cols-2 gap-3 mt-3">
          <Campo label="Fecha de visita">
            <input type="date" disabled={soloLectura} value={visita.fecha_visita || ''} onChange={e => cambiar({ fecha_visita: e.target.value })} className={INPUT} />
          </Campo>
          <Campo label="Técnico">
            <input disabled={soloLectura} value={visita.tecnico_nombre || ''} onChange={e => cambiar({ tecnico_nombre: e.target.value })} className={INPUT} />
          </Campo>
        </div>
      </div>

      {respaldoLocal && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
          Hay cambios en este celular que no alcanzaron a subir.
          <div className="flex gap-3 mt-2">
            <button
              type="button"
              className="font-bold text-brand-blue"
              onClick={() => {
                const { guardadoEn, ...datos } = respaldoLocal; // eslint-disable-line no-unused-vars
                setRespaldoLocal(null);
                cambiar({ ...datos, id: visita.id, estado: visita.estado });
              }}
            >
              Recuperarlos
            </button>
            <button
              type="button"
              className="font-semibold text-brand-muted"
              onClick={() => {
                localStorage.removeItem(claveLocal(proyectoId));
                setRespaldoLocal(null);
              }}
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {/* 1. Checklist */}
      <Seccion id="checklist" abierta={abierta} setAbierta={setAbierta} titulo="1. Checklist del sitio" progreso={`${respondidos}/${totalChecklist}`} completa={respondidos === totalChecklist}>
        {CHECKLIST.map(s => (
          <div key={s.seccion} className="mb-4 last:mb-0">
            <h3 className="text-xs font-bold text-brand-blue uppercase tracking-wide mb-2">{s.seccion}</h3>
            <div className="space-y-3">
              {s.items.map(([codigo, texto]) => {
                const r = visita.checklist[codigo] || {};
                return (
                  <div key={codigo} className="border-b border-border pb-3 last:border-0">
                    <p className="text-sm text-brand-text m-0 mb-2">
                      <span className="font-bold mr-1">{codigo}</span>
                      {texto}
                    </p>
                    <div className="flex gap-2">
                      {['Si', 'No', 'N.A.'].map(op => (
                        <button
                          key={op}
                          type="button"
                          disabled={soloLectura}
                          onClick={() => setCheck(codigo, 'cumple', op)}
                          className={`flex-1 py-2 rounded-lg text-sm font-semibold border ${
                            r.cumple === op
                              ? op === 'Si'
                                ? 'bg-brand-success text-white border-brand-success'
                                : op === 'No'
                                  ? 'bg-brand-danger text-white border-brand-danger'
                                  : 'bg-brand-muted text-white border-brand-muted'
                              : 'bg-white text-brand-text border-border'
                          }`}
                        >
                          {op === 'Si' ? 'Sí' : op}
                        </button>
                      ))}
                    </div>
                    {(r.cumple === 'No' || r.obs) && (
                      <input
                        disabled={soloLectura}
                        placeholder={r.cumple === 'No' ? '¿Por qué no cumple? (obligatorio)' : 'Observación'}
                        value={r.obs || ''}
                        onChange={e => setCheck(codigo, 'obs', e.target.value)}
                        className={`${INPUT} mt-2 ${r.cumple === 'No' && !r.obs ? 'border-brand-danger' : ''}`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </Seccion>

      {/* 2. Cargas */}
      <Seccion
        id="cargas"
        abierta={abierta}
        setAbierta={setAbierta}
        titulo="2. Equipos a conectar"
        progreso={`${visita.cargas.length - resumen.cargas_incompletas}/${visita.cargas.length}`}
        completa={visita.cargas.length > 0 && resumen.cargas_incompletas === 0}
      >
        <p className="text-xs text-brand-muted mt-0 mb-3">
          Vienen precargados los equipos que declaró Comercial. Confirma cada uno con la placa o una medición. Si tienes la corriente pero no la potencia (o al revés), deja el otro vacío y se calcula.
        </p>
        <div className="space-y-3">
          {visita.cargas.map((c, i) => {
            const x = calcularCarga(c);
            return (
              <div key={i} className={`border rounded-xl p-3 ${x.completa ? 'border-border' : 'border-amber-300 bg-amber-50/40'}`}>
                <div className="flex gap-2">
                  <input disabled={soloLectura} placeholder="Equipo" value={c.equipo} onChange={e => setCarga(i, 'equipo', e.target.value)} className={`${INPUT} font-semibold`} />
                  {!soloLectura && (
                    <button
                      type="button"
                      onClick={() => confirm(`¿Quitar "${c.equipo || 'equipo'}"?`) && cambiar(v => ({ ...v, cargas: v.cargas.filter((_, j) => j !== i) }))}
                      className="text-brand-danger text-lg px-2"
                      aria-label="Quitar equipo"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <Campo label="Cantidad"><input disabled={soloLectura} inputMode="numeric" value={c.cantidad} onChange={e => setCarga(i, 'cantidad', e.target.value)} className={INPUT} /></Campo>
                  <Campo label="Voltaje (V)">
                    <Select disabled={soloLectura} value={c.voltaje} opciones={OPCIONES.voltaje} onChange={v => setCarga(i, 'voltaje', v)} />
                  </Campo>
                  <Campo label="Corriente (A)"><input disabled={soloLectura} inputMode="decimal" value={c.corriente_a} onChange={e => setCarga(i, 'corriente_a', e.target.value)} className={INPUT} /></Campo>
                  <Campo label="Potencia (W)"><input disabled={soloLectura} inputMode="decimal" value={c.potencia_w} onChange={e => setCarga(i, 'potencia_w', e.target.value)} className={INPUT} /></Campo>
                  <Campo label="Fases"><Select disabled={soloLectura} value={c.fases} opciones={OPCIONES.fases} onChange={v => setCarga(i, 'fases', v)} /></Campo>
                  <Campo label="Tipo de carga"><Select disabled={soloLectura} value={c.tipo_carga} opciones={OPCIONES.tipoCarga} onChange={v => setCarga(i, 'tipo_carga', v)} /></Campo>
                  <Campo label="Horas de uso al día"><input disabled={soloLectura} inputMode="decimal" value={c.horas_dia} onChange={e => setCarga(i, 'horas_dia', e.target.value)} className={INPUT} /></Campo>
                  <Campo label="Fuente del dato"><Select disabled={soloLectura} value={c.fuente} opciones={OPCIONES.fuente} onChange={v => setCarga(i, 'fuente', v)} /></Campo>
                  <Campo label="Ubicación"><input disabled={soloLectura} placeholder="Cocina, patio…" value={c.ubicacion} onChange={e => setCarga(i, 'ubicacion', e.target.value)} className={INPUT} /></Campo>
                  <Campo label="FP (opcional)"><input disabled={soloLectura} inputMode="decimal" placeholder={String(x.fp)} value={c.fp} onChange={e => setCarga(i, 'fp', e.target.value)} className={INPUT} /></Campo>
                </div>
                <label className="flex items-center gap-2 text-xs text-brand-text mt-2">
                  <input type="checkbox" disabled={soloLectura} checked={Boolean(c.critica)} onChange={e => setCarga(i, 'critica', e.target.checked)} className="w-4 h-4" />
                  Carga crítica (debe funcionar sí o sí)
                </label>
                <div className="text-xs mt-2 pt-2 border-t border-border flex flex-wrap gap-x-3 gap-y-1 text-brand-text">
                  <span>⚡ {n(x.potenciaTotal)} W</span>
                  <span>🔌 {n(x.corrienteTotal, 2)} A</span>
                  <span>🔋 {n(x.energiaDia / 1000, 2)} kWh/día</span>
                  {x.picoArranqueExtra > 0 && <span className="text-brand-danger">Arranque +{n(x.picoArranqueExtra)} W</span>}
                </div>
                {!x.completa && <p className="text-xs text-amber-700 m-0 mt-1">Falta: {x.faltantes.join(', ')}</p>}
              </div>
            );
          })}
        </div>
        {!soloLectura && (
          <button type="button" onClick={() => cambiar(v => ({ ...v, cargas: [...v.cargas, cargaVacia()] }))} className="w-full mt-3 border-2 border-dashed border-border rounded-xl py-3 text-sm font-semibold text-brand-blue">
            + Agregar equipo
          </button>
        )}
        <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
          <Dato label="Potencia instalada" valor={`${n(resumen.potencia_instalada_w)} W`} />
          <Dato label="Consumo" valor={`${n(resumen.energia_dia_kwh, 2)} kWh/día · ${n(resumen.energia_mes_kwh)} kWh/mes`} />
          <Dato label="Corriente a 110–120 V" valor={`${n(resumen.corriente_120_a, 1)} A`} />
          <Dato label="Corriente a 220–240 V" valor={`${n(resumen.corriente_240_a, 1)} A`} />
          <Dato label="Mayor pico de arranque" valor={`+${n(resumen.mayor_pico_arranque_w)} W`} />
          <Dato label="Cargas críticas" valor={`${n(resumen.potencia_critica_w)} W · ${n(resumen.energia_critica_kwh, 2)} kWh/día`} />
        </div>
      </Seccion>

      {/* 3. Sitio */}
      <Seccion
        id="sitio"
        abierta={abierta}
        setAbierta={setAbierta}
        titulo="3. Datos técnicos del sitio"
        progreso={`${DATOS_SITIO.filter(d => String(visita.datos_sitio[d.key] ?? '').trim()).length}/${DATOS_SITIO.length}`}
        completa={DATOS_SITIO.filter(d => d.requerido).every(d => String(visita.datos_sitio[d.key] ?? '').trim())}
      >
        <div className="grid grid-cols-2 gap-3">
          {DATOS_SITIO.map(d => (
            <Campo key={d.key} label={`${d.label}${d.requerido ? ' *' : ''}`}>
              {d.tipo === 'select' ? (
                <Select disabled={soloLectura} value={visita.datos_sitio[d.key]} opciones={d.opciones} onChange={v => setSitio(d.key, v)} />
              ) : (
                <input
                  disabled={soloLectura}
                  inputMode={d.tipo === 'number' ? 'decimal' : 'text'}
                  value={visita.datos_sitio[d.key] ?? ''}
                  onChange={e => setSitio(d.key, e.target.value)}
                  className={INPUT}
                />
              )}
            </Campo>
          ))}
        </div>
      </Seccion>

      {/* 4. Adecuaciones */}
      <Seccion
        id="adecuaciones"
        abierta={abierta}
        setAbierta={setAbierta}
        titulo="4. Adecuaciones acordadas"
        progreso={adecuacionesActivas.length ? `${adecuacionesActivas.filter(a => a.aceptada_cliente).length}/${adecuacionesActivas.length} aceptadas` : 'Ninguna'}
        completa={adecuacionesActivas.every(a => a.aceptada_cliente && a.ejecuta && a.asume_costo)}
      >
        <p className="text-xs text-brand-muted mt-0 mb-3">
          Todo lo que haya que hacer antes de instalar. Explícalo al cliente y deja claro quién lo hace y quién lo paga.
        </p>
        <div className="space-y-3">
          {visita.adecuaciones.map((a, i) => (
            <div key={i} className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex gap-2">
                <input disabled={soloLectura} placeholder="¿Qué hay que hacer?" value={a.descripcion || ''} onChange={e => setAdec(i, 'descripcion', e.target.value)} className={INPUT} />
                {!soloLectura && (
                  <button type="button" onClick={() => cambiar(v => ({ ...v, adecuaciones: v.adecuaciones.filter((_, j) => j !== i) }))} className="text-brand-danger text-lg px-2" aria-label="Quitar adecuación">
                    ✕
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Campo label="Tipo"><Select disabled={soloLectura} value={a.tipo} opciones={OPCIONES.tipoAdecuacion} onChange={v => setAdec(i, 'tipo', v)} /></Campo>
                <Campo label="Costo estimado (COP)"><input disabled={soloLectura} inputMode="numeric" value={a.costo_estimado ?? ''} onChange={e => setAdec(i, 'costo_estimado', e.target.value)} className={INPUT} /></Campo>
                <Campo label="Quién la ejecuta"><Select disabled={soloLectura} value={a.ejecuta} opciones={OPCIONES.responsable} onChange={v => setAdec(i, 'ejecuta', v)} /></Campo>
                <Campo label="Quién la paga"><Select disabled={soloLectura} value={a.asume_costo} opciones={OPCIONES.responsable} onChange={v => setAdec(i, 'asume_costo', v)} /></Campo>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-brand-text">
                <input type="checkbox" disabled={soloLectura} checked={Boolean(a.aceptada_cliente)} onChange={e => setAdec(i, 'aceptada_cliente', e.target.checked)} className="w-4 h-4" />
                Se la expliqué al cliente y la aceptó
              </label>
            </div>
          ))}
        </div>
        {!soloLectura && (
          <button
            type="button"
            onClick={() => cambiar(v => ({ ...v, adecuaciones: [...v.adecuaciones, { descripcion: '', tipo: '', ejecuta: '', asume_costo: '', costo_estimado: '', aceptada_cliente: false }] }))}
            className="w-full mt-3 border-2 border-dashed border-border rounded-xl py-3 text-sm font-semibold text-brand-blue"
          >
            + Agregar adecuación
          </button>
        )}
      </Seccion>

      {/* 5. Fotos */}
      <Seccion id="fotos" abierta={abierta} setAbierta={setAbierta} titulo="5. Fotos" progreso={`${fotosOk}/${fotosObligatorias.length} obligatorias`} completa={fotosOk === fotosObligatorias.length}>
        <div className="space-y-4">
          {FOTOS.map(f => {
            const deEsta = visita.fotos.filter(x => x.categoria === f.key);
            return (
              <div key={f.key}>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-brand-text">
                    {f.label}
                    {f.opcional && <span className="text-brand-muted text-xs"> (si aplica)</span>}
                  </span>
                  {!soloLectura && (
                    <label className={`text-xs font-bold px-3 py-2 rounded-lg border ${subiendo === f.key ? 'text-brand-muted border-border' : 'text-brand-blue border-brand-blue'}`}>
                      {subiendo === f.key ? 'Subiendo…' : '📷 Agregar'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        disabled={Boolean(subiendo)}
                        onChange={e => {
                          agregarFoto(f.key, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
                {deEsta.length > 0 && (
                  <div className="flex gap-2 mt-2 overflow-x-auto">
                    {deEsta.map(foto => (
                      <div key={foto.path} className="relative shrink-0">
                        {urls[foto.path] ? (
                          <a href={urls[foto.path]} target="_blank" rel="noreferrer">
                            <img src={urls[foto.path]} alt={f.label} className="w-24 h-24 object-cover rounded-lg border border-border" />
                          </a>
                        ) : (
                          <div className="w-24 h-24 rounded-lg bg-brand-panel border border-border" />
                        )}
                        {!soloLectura && (
                          <button type="button" onClick={() => quitarFoto(foto.path)} className="absolute -top-2 -right-2 bg-white border border-border rounded-full w-6 h-6 text-xs text-brand-danger" aria-label="Eliminar foto">
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Seccion>

      {/* 6. Concepto */}
      <Seccion id="concepto" abierta={abierta} setAbierta={setAbierta} titulo="6. Concepto de Infraestructura" progreso={visita.concepto ? 'Listo' : 'Pendiente'} completa={Boolean(visita.concepto)}>
        <div className="bg-brand-panel rounded-lg p-3 text-xs text-brand-text mb-3">
          Sugerido por el checklist: <strong>{sugerido}</strong>
        </div>
        <div className="space-y-2">
          {OPCIONES.concepto.map(op => (
            <button
              key={op}
              type="button"
              disabled={soloLectura}
              onClick={() => cambiar({ concepto: op })}
              className={`w-full text-left px-3 py-3 rounded-lg border text-sm ${
                visita.concepto === op ? 'border-brand-blue bg-blue-50 font-bold text-brand-blue' : 'border-border text-brand-text bg-white'
              }`}
            >
              {op}
            </button>
          ))}
        </div>
        <Campo label="Observaciones generales" className="mt-3">
          <textarea disabled={soloLectura} rows={3} value={visita.observaciones || ''} onChange={e => cambiar({ observaciones: e.target.value })} className={INPUT} />
        </Campo>
      </Seccion>

      {/* Envío */}
      {visita.estado === 'borrador' && !soloLectura && (
        <div className="bg-white border border-border rounded-xl p-4">
          {pendientes.length > 0 ? (
            <>
              <p className="text-sm font-bold text-brand-text m-0">Falta para enviar a Preventa</p>
              <ul className="text-xs text-brand-danger mt-2 mb-0 pl-4 space-y-1 list-disc">
                {pendientes.map(p => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm font-semibold text-brand-success m-0">Todo completo. Ya puedes enviar la visita.</p>
          )}
          {envio?.estado === 'error' && (
            <p className="text-xs text-brand-danger mt-3 mb-0">
              {envio.texto}
              {envio.pendientes?.length ? `: ${envio.pendientes.join('; ')}` : ''}
            </p>
          )}
          <button
            type="button"
            disabled={pendientes.length > 0 || envio?.estado === 'enviando'}
            onClick={enviar}
            className="w-full mt-3 bg-brand-blue disabled:bg-gray-300 text-white font-bold py-3 rounded-xl"
          >
            {envio?.estado === 'enviando' ? 'Enviando…' : 'Enviar a Preventa'}
          </button>
        </div>
      )}
      {envio?.estado === 'ok' && <div className="bg-green-50 border border-green-200 text-brand-success rounded-xl p-4 text-sm font-semibold">{envio.texto}</div>}
      {visita.estado === 'enviada' && !envio && (
        <p className="text-xs text-brand-muted text-center">
          Visita enviada a Preventa{visita.enviada_en ? ` el ${new Date(visita.enviada_en).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : ''}.
          {soloLectura ? ' Solo Preventa puede reabrirla.' : ''}
        </p>
      )}
    </Marco>
  );
}

const INPUT = 'w-full border border-border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-brand-panel focus:outline-none focus:border-brand-blue';

function Marco({ children, salir, estadoGuardado, onGuardar }) {
  const colores = { ok: 'text-brand-success', guardando: 'text-brand-muted', pendiente: 'text-amber-600', error: 'text-brand-danger' };
  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-10">
      <header className="bg-white border-b border-border px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
        <Link href="/visitas" className="text-sm font-semibold text-brand-blue">
          ← Visitas
        </Link>
        <div className="flex items-center gap-3 text-xs">
          {estadoGuardado?.texto && <span className={colores[estadoGuardado.estado]}>{estadoGuardado.texto}</span>}
          {onGuardar && (
            <button type="button" onClick={onGuardar} className="bg-brand-blue text-white font-semibold rounded-lg px-3 py-1.5">
              Guardar
            </button>
          )}
          <button type="button" onClick={salir} className="text-brand-muted font-semibold">
            Salir
          </button>
        </div>
      </header>
      <main className="max-w-2xl mx-auto p-4 space-y-3">{children}</main>
    </div>
  );
}

function Seccion({ id, abierta, setAbierta, titulo, progreso, completa, children }) {
  const open = abierta === id;
  return (
    <section className="bg-white border border-border rounded-xl overflow-hidden">
      <button type="button" onClick={() => setAbierta(open ? null : id)} className="w-full flex items-center justify-between px-4 py-3 text-left">
        <span className="font-bold text-sm text-brand-text">{titulo}</span>
        <span className={`text-xs font-semibold ${completa ? 'text-brand-success' : 'text-brand-muted'}`}>
          {completa ? '✓ ' : ''}
          {progreso} {open ? '▲' : '▼'}
        </span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

function Campo({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11px] font-semibold text-brand-muted mb-1">{label}</span>
      {children}
    </label>
  );
}

function Select({ value, opciones, onChange, disabled }) {
  return (
    <select disabled={disabled} value={value ?? ''} onChange={e => onChange(e.target.value)} className={INPUT}>
      <option value="">Elegir…</option>
      {opciones.map(o => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function Dato({ label, valor }) {
  return (
    <div className="bg-brand-panel rounded-lg p-2.5">
      <div className="text-brand-muted">{label}</div>
      <div className="font-bold text-brand-text mt-0.5">{valor}</div>
    </div>
  );
}
