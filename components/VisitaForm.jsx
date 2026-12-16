'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { hoyBogota } from '../lib/fechas';
import { borrarFoto, urlsFirmadas, comprimirImagen } from '../lib/fotos';
import {
  borrarFotoLocal,
  encolarFoto,
  guardarVisitaLocal,
  leerFotoLocal,
  leerVisitaLocal,
  sincronizarVisita,
  sinRed,
  conTiempo
} from '../lib/sincronizacion';
import FirmaCliente from './FirmaCliente';
import {
  CHECKLIST,
  DATOS_SITIO,
  FOTOS,
  OPCIONES,
  calcularCarga,
  cargaDesdeEquipo,
  cargaVacia,
  pendientesParaEnviar,
  requiereFirma,
  resultadoSugerido,
  resumenCargas
} from '../lib/visita';


const n = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d });

export default function VisitaForm({ proyectoId, perfil, salir }) {
  const [proyecto, setProyecto] = useState(null);
  const [visita, setVisita] = useState(null);
  const [error, setError] = useState(null);
  const [sync, setSync] = useState({ estado: 'ok', texto: '' });
  const [sinSenal, setSinSenal] = useState(false);
  const [envioPendiente, setEnvioPendiente] = useState(false);
  const [envio, setEnvio] = useState(null);
  const [abierta, setAbierta] = useState('checklist');
  const [urls, setUrls] = useState({});
  const [subiendo, setSubiendo] = useState(null);
  const visitaRef = useRef(null);
  const timer = useRef(null);

  const editable = v =>
    v && (v.estado === 'borrador' ? ['infraestructura', 'preventa', 'admin'].includes(perfil.rol) : ['preventa', 'admin'].includes(perfil.rol));
  const soloLectura = !editable(visita);

  // Refleja en pantalla el resultado de una sincronización sin perder lo que se esté editando
  const aplicarSync = useCallback(
    async res => {
      const reg = await leerVisitaLocal(proyectoId);
      setEnvioPendiente(Boolean(reg?.envioPendiente));
      if (reg?.visita) {
        setVisita(prev => {
          if (!prev) return reg.visita;
          const porLocal = Object.fromEntries((reg.visita.fotos || []).filter(f => f.localId).map(f => [f.localId, f]));
          const fotos = (prev.fotos || []).map(f => (f.localId && porLocal[f.localId] && !porLocal[f.localId].local ? porLocal[f.localId] : f));
          const nueva = { ...prev, id: reg.visita.id, estado: reg.visita.estado, enviada_en: reg.visita.enviada_en, actualizado_en: reg.visita.actualizado_en, fotos };
          visitaRef.current = nueva;
          return nueva;
        });
      }
      if (res.ok) {
        setSinSenal(false);
        setSync(reg?.pendiente ? { estado: 'pendiente', texto: 'Cambios sin subir' } : { estado: 'ok', texto: 'Todo guardado' });
      } else if (res.sinSenal) {
        setSinSenal(true);
        setSync({ estado: 'local', texto: 'Sin señal · en el celular' });
      } else {
        setSync({ estado: 'error', texto: res.mensaje || 'No se pudo subir' });
      }
      return res;
    },
    [proyectoId]
  );

  const sincronizar = useCallback(async () => {
    clearTimeout(timer.current);
    setSync(s => (s.estado === 'local' ? s : { estado: 'guardando', texto: 'Subiendo…' }));
    return aplicarSync(await sincronizarVisita(proyectoId));
  }, [proyectoId, aplicarSync]);

  // ---------- Carga: primero internet; sin señal, lo guardado en el celular ----------
  useEffect(() => {
    (async () => {
      const reg = await leerVisitaLocal(proyectoId).catch(() => null);
      let p = null;
      let vServidor = null;
      let conSenal = true;
      try {
        if (perfil.sinSenal || sinRed()) throw new TypeError('sin señal');
        const r1 = await conTiempo(
          supabase
            .from('proyectos')
            .select('id, cliente, telefono, cedula, niu, ubicacion, kit_recomendado, equipos, notas_seguimiento, estado')
            .eq('id', proyectoId)
            .maybeSingle(),
          reg?.proyecto ? 8000 : 20000
        );
        if (r1.error) throw r1.error;
        p = r1.data;
        const r2 = await conTiempo(supabase.from('visitas').select('*').eq('proyecto_id', proyectoId).maybeSingle(), 12000);
        if (r2.error) throw r2.error;
        vServidor = r2.data;
      } catch {
        conSenal = false;
      }

      if (!conSenal) {
        if (!reg?.proyecto) {
          setError('Sin señal, y esta visita no está guardada en el celular. Ábrela con señal o usa "Preparar para trabajar sin señal" en la lista de visitas.');
          return;
        }
        p = reg.proyecto;
        setSinSenal(true);
        setSync({ estado: 'local', texto: 'Sin señal · en el celular' });
      } else if (!p) {
        setError('No se encontró el proyecto.');
        return;
      }
      setProyecto(p);

      const conCambiosLocales = reg?.pendiente || reg?.envioPendiente;
      const v =
        (conCambiosLocales ? reg.visita : null) ||
        vServidor ||
        reg?.visita || {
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
          firma: null,
          concepto: null,
          observaciones: '',
          material_pedido: ''
        };
      visitaRef.current = v;
      setVisita(v);
      setEnvioPendiente(Boolean(reg?.envioPendiente));
      await guardarVisitaLocal(proyectoId, { proyecto: p, visita: v });
      if (reg?.errorEnvio) setEnvio({ estado: 'error', texto: reg.errorEnvio, pendientes: reg.pendientesEnvio });
      if (conSenal && conCambiosLocales) sincronizar();
    })();
  }, [proyectoId, perfil.nombre, perfil.email, perfil.sinSenal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cuando vuelve la señal (lo detecta RegistrarSW), se refleja en pantalla
  useEffect(() => {
    const alSincronizar = () => aplicarSync({ ok: true });
    window.addEventListener('sinergy-sincronizado', alSincronizar);
    return () => window.removeEventListener('sinergy-sincronizado', alSincronizar);
  }, [aplicarSync]);

  // ---------- Miniaturas: fotos en cola desde el celular, fotos subidas con enlace temporal ----------
  const clavesFotos = (visita?.fotos || []).map(f => f.path || f.localId).join('|');
  useEffect(() => {
    const fotos = visitaRef.current?.fotos || [];
    const locales = fotos.filter(f => f.local && !urls[f.localId]);
    locales.forEach(async f => {
      const reg = await leerFotoLocal(f.localId);
      if (reg?.blob) setUrls(prev => ({ ...prev, [f.localId]: URL.createObjectURL(reg.blob) }));
    });
    const remotas = fotos.filter(f => f.path && !urls[f.path]).map(f => f.path);
    if (remotas.length && !sinSenal) {
      urlsFirmadas(remotas)
        .then(nuevas => setUrls(prev => ({ ...prev, ...nuevas })))
        .catch(() => {});
    }
  }, [clavesFotos, sinSenal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cada cambio: se guarda al instante en el celular y se sube a los 3 s
  const cambiar = useCallback(
    actualizar => {
      const prev = visitaRef.current;
      const nueva = typeof actualizar === 'function' ? actualizar(prev) : { ...prev, ...actualizar };
      visitaRef.current = nueva;
      setVisita(nueva);
      setSync(s => (s.estado === 'local' ? s : { estado: 'pendiente', texto: 'Cambios sin subir' }));
      guardarVisitaLocal(proyectoId, { visita: nueva, pendiente: true }, { edicion: true }).then(() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => sincronizar(), 3000);
      });
    },
    [proyectoId, sincronizar]
  );

  useEffect(() => () => clearTimeout(timer.current), []);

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

  const agregarFotos = async (categoria, files) => {
    const lista = Array.from(files || []);
    if (!lista.length) return;
    setSubiendo(categoria);
    try {
      const nuevas = [];
      for (const file of lista) {
        const blob = await comprimirImagen(file);
        nuevas.push(await encolarFoto(proyectoId, categoria, blob));
      }
      cambiar(v => ({ ...v, fotos: [...(v.fotos || []), ...nuevas] }));
    } catch (err) {
      alert('No se pudo guardar la foto en el celular: ' + err.message);
    } finally {
      setSubiendo(null);
    }
  };

  const quitarFoto = async foto => {
    if (!confirm('¿Eliminar esta foto?')) return;
    if (foto.local) await borrarFotoLocal(foto.localId);
    else if (foto.path) await borrarFoto(foto.path).catch(() => null); // sin señal queda el archivo, pero sin referencia
    cambiar(v => ({ ...v, fotos: v.fotos.filter(f => (f.localId || f.path) !== (foto.localId || foto.path)) }));
  };

  const guardarFirma = async (blob, datos) => {
    const anteriores = (visitaRef.current.fotos || []).filter(f => f.categoria === 'firma_cliente');
    for (const f of anteriores) {
      if (f.local) await borrarFotoLocal(f.localId);
      else if (f.path) await borrarFoto(f.path).catch(() => null);
    }
    const foto = await encolarFoto(proyectoId, 'firma_cliente', blob);
    cambiar(v => ({
      ...v,
      firma: { ...datos, firmado_en: new Date().toISOString() },
      fotos: [...(v.fotos || []).filter(f => f.categoria !== 'firma_cliente'), foto]
    }));
  };

  const enviar = async () => {
    setEnvio({ estado: 'enviando' });
    clearTimeout(timer.current);
    await guardarVisitaLocal(proyectoId, { visita: visitaRef.current, pendiente: true, envioPendiente: true, errorEnvio: null }, { edicion: true });
    setEnvioPendiente(true);
    const res = await sincronizar();
    if (res.enviada) setEnvio({ estado: 'ok', texto: res.mensaje });
    else if (res.sinSenal) setEnvio({ estado: 'cola', texto: 'Sin señal: la visita quedó lista y se enviará sola cuando el celular tenga internet.' });
    else setEnvio({ estado: 'error', texto: res.mensaje, pendientes: res.pendientes });
  };

  const respondidos = Object.values(visita.checklist || {}).filter(x => x?.cumple).length;
  const totalChecklist = CHECKLIST.reduce((s, x) => s + x.items.length, 0);
  const fotosObligatorias = FOTOS.filter(f => !f.opcional);
  const fotosOk = fotosObligatorias.filter(f => visita.fotos.some(x => x.categoria === f.key)).length;
  const adecuacionesActivas = visita.adecuaciones.filter(a => String(a.descripcion || '').trim());

  return (
    <Marco
      salir={salir}
      estadoGuardado={soloLectura && !sinSenal ? null : sync}
      onGuardar={soloLectura ? null : () => sincronizar()}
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
            {visita.estado === 'enviada' ? 'Enviada' : envioPendiente ? 'Por enviar' : 'Borrador'}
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

      {sinSenal && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
          Estás trabajando sin señal. Todo se guarda en este celular y se sube solo cuando vuelva el internet. No borres los datos del navegador ni desinstales la app hasta que diga &quot;Todo guardado&quot;.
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
                    <div className="flex gap-1.5">
                      <label className={`text-xs font-bold px-2.5 py-2 rounded-lg border ${subiendo === f.key ? 'text-brand-muted border-border' : 'text-brand-blue border-brand-blue'}`}>
                        {subiendo === f.key ? 'Guardando…' : '📷 Cámara'}
                        <input type="file" accept="image/*" capture="environment" className="hidden" disabled={Boolean(subiendo)} onChange={e => { agregarFotos(f.key, e.target.files); e.target.value = ''; }} />
                      </label>
                      <label className="text-xs font-bold px-2.5 py-2 rounded-lg border text-brand-blue border-brand-blue">
                        🖼️ Galería
                        <input type="file" accept="image/*" multiple className="hidden" disabled={Boolean(subiendo)} onChange={e => { agregarFotos(f.key, e.target.files); e.target.value = ''; }} />
                      </label>
                    </div>
                  )}
                </div>
                {deEsta.length > 0 && (
                  <div className="flex gap-2 mt-2 overflow-x-auto">
                    {deEsta.map(foto => {
                      const src = urls[foto.local ? foto.localId : foto.path];
                      return (
                      <div key={foto.localId || foto.path} className="relative shrink-0">
                        {src ? (
                          <a href={src} target="_blank" rel="noreferrer">
                            <img src={src} alt={f.label} className="w-24 h-24 object-cover rounded-lg border border-border" />
                          </a>
                        ) : (
                          <div className="w-24 h-24 rounded-lg bg-brand-panel border border-border flex items-center justify-center text-[10px] text-brand-muted text-center p-1">
                            {foto.local ? 'En el celular' : 'Subida ✓'}
                          </div>
                        )}
                        {foto.local && (
                          <span className="absolute bottom-1 left-1 bg-amber-500 text-white text-[9px] font-bold px-1 rounded">Por subir</span>
                        )}
                        {!soloLectura && (
                          <button type="button" onClick={() => quitarFoto(foto)} className="absolute -top-2 -right-2 bg-white border border-border rounded-full w-6 h-6 text-xs text-brand-danger" aria-label="Eliminar foto">
                            ✕
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Seccion>

      {/* Firma del cliente */}
      <Seccion
        id="firma"
        abierta={abierta}
        setAbierta={setAbierta}
        titulo={`5b. Firma del cliente${requiereFirma(visita) ? '' : ' (opcional)'}`}
        progreso={visita.firma?.nombre && visita.fotos.some(x => x.categoria === 'firma_cliente') ? 'Firmada' : 'Pendiente'}
        completa={!requiereFirma(visita) || Boolean(visita.firma?.nombre && visita.fotos.some(x => x.categoria === 'firma_cliente'))}
      >
        <FirmaCliente
          disabled={soloLectura}
          adecuaciones={adecuacionesActivas}
          firma={visita.firma}
          imagen={(() => {
            const f = visita.fotos.find(x => x.categoria === 'firma_cliente');
            return f ? urls[f.local ? f.localId : f.path] : null;
          })()}
          nombreSugerido={proyecto.cliente}
          cedulaSugerida={proyecto.cedula}
          onGuardar={guardarFirma}
        />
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
        <Campo label="Material pedido (como lo manda al grupo)" className="mt-3">
          <textarea
            disabled={soloLectura}
            rows={6}
            value={visita.material_pedido || ''}
            onChange={e => cambiar({ material_pedido: e.target.value })}
            className={INPUT}
            placeholder={'90m... fotovoltaico rojo\n45m... cable ac #8 blanco\n2.... breaker de 40 amp 2 polos\n7 tubos 1 1/4 sch 40'}
          />
          <span className="block text-xs text-brand-muted mt-1">Una cosa por línea, con la cantidad al inicio. Ingeniería lo valora y revisa si supera el material que ya incluye el precio.</span>
        </Campo>
        <Campo label="Observaciones generales" className="mt-3">
          <textarea disabled={soloLectura} rows={3} value={visita.observaciones || ''} onChange={e => cambiar({ observaciones: e.target.value })} className={INPUT} />
        </Campo>
      </Seccion>

      {/* Envío */}
      {visita.estado === 'borrador' && !soloLectura && envio?.estado !== 'cola' && (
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
            {envio?.estado === 'enviando' ? 'Enviando…' : envioPendiente ? 'Reintentar envío' : 'Enviar a Preventa'}
          </button>
        </div>
      )}
      {envio?.estado === 'ok' && <div className="bg-green-50 border border-green-200 text-brand-success rounded-xl p-4 text-sm font-semibold">{envio.texto}</div>}
      {(envio?.estado === 'cola' || (envioPendiente && !envio)) && visita.estado !== 'enviada' && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-4 text-sm font-semibold">
          {envio?.texto || 'La visita quedó lista y se enviará sola cuando el celular tenga internet.'}
        </div>
      )}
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
  const colores = { ok: 'text-brand-success', guardando: 'text-brand-muted', pendiente: 'text-amber-600', local: 'text-amber-700', error: 'text-brand-danger' };
  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-10">
      <header className="bg-white border-b border-border px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
        <a href="/visitas" className="text-sm font-semibold text-brand-blue">
          ← Visitas
        </a>
        <div className="flex items-center gap-3 text-xs">
          {estadoGuardado?.texto && <span className={colores[estadoGuardado.estado]}>{estadoGuardado.texto}</span>}
          {onGuardar && (
            <button type="button" onClick={onGuardar} className="bg-brand-blue text-white font-semibold rounded-lg px-3 py-1.5">
              Subir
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
