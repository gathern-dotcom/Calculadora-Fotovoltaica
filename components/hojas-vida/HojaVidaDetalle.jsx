'use client';

import { useCallback, useEffect, useState } from 'react';
import { ESTADOS_INSTALACION, capacidadW, diffHoja, estadoHoja, etiquetaVersion, fechaCorta } from '../../lib/hoja-vida';
import { hoyBogota } from '../../lib/fechas';
import {
  actualizarIntervencion,
  cargarHoja,
  completarEquiposSiFalta,
  descartarRechazado,
  encolarFotoHoja,
  guardarHoja,
  registrarIntervencion,
  sincronizarHoja,
  urlsFotos
} from '../../lib/hojas-vida-datos';
import SeccionEquipos from './SeccionEquipos';
import Intervenciones from './Intervenciones';
import Historial from './Historial';
import ObservacionModal from './ObservacionModal';
import { Aviso, Boton, Mensaje, Semaforo, Ventana, fmt, puedeEditarHV } from './comun';

function Dato({ titulo, children }) {
  return (
    <div>
      <div className="text-[11.5px] text-brand-muted">{titulo}</div>
      <div className="text-[14px] font-semibold text-[#1E2A40] leading-snug">{children}</div>
    </div>
  );
}

const resultadoTexto = r =>
  r?.rechazado
    ? { tipo: 'error', texto: `No se pudo guardar: ${r.mensaje}` }
    : r?.sinSenal
      ? { tipo: 'info', texto: 'Sin señal: quedó guardado en el celular y se sube solo cuando vuelva la señal.' }
      : r?.ok === false
        ? { tipo: 'error', texto: r.mensaje }
        : { tipo: 'ok', texto: 'Guardado.' };

export default function HojaVidaDetalle({ id, perfil, onVolver }) {
  const [reg, setReg] = useState(null);
  const [error, setError] = useState(null);
  const [estado, setEstado] = useState(null);
  const [confirmar, setConfirmar] = useState(null); // { despues, cambios, requerida, sugerida, titulo, despuesDeGuardar }
  const [instalacion, setInstalacion] = useState(null); // 'iniciar' | 'cerrar'
  const [urls, setUrls] = useState({});
  const [pdf, setPdf] = useState(null);
  const [fotoNueva, setFotoNueva] = useState(null); // { file, descripcion }
  const editable = puedeEditarHV(perfil?.rol);
  const hoy = hoyBogota();

  const cargar = useCallback(async () => {
    try {
      let r = await cargarHoja(id);
      if (editable && !r.sinSenal && r.hoja.equipos_pendientes) {
        const c = await completarEquiposSiFalta(r).catch(() => null);
        if (c?.ok) r = await cargarHoja(id);
      }
      setReg(r);
      setError(null);
      if (!r.sinSenal) {
        const paths = [...(r.hoja.fotos || []), ...r.intervenciones.flatMap(x => x.fotos || [])].map(f => f.path).filter(Boolean);
        urlsFotos(paths).then(setUrls).catch(() => null);
      }
    } catch (err) {
      setError(err.message);
    }
  }, [id, editable]);

  useEffect(() => {
    cargar();
    const alVolver = () => sincronizarHoja(id).then(r => r?.subido && cargar());
    window.addEventListener('online', alVolver);
    return () => window.removeEventListener('online', alVolver);
  }, [cargar, id]);

  if (error)
    return (
      <div className="hoja">
        <Aviso nivel="falla">{error}</Aviso>
        <Boton className="mt-3" onClick={onVolver}>
          ← Volver
        </Boton>
      </div>
    );
  if (!reg) return <p className="text-[13px] text-brand-muted">Cargando la hoja de vida…</p>;

  const { hoja, intervenciones, cambios, pendientes = [] } = reg;
  const e = estadoHoja(hoja, intervenciones, hoy);
  const cerrada = hoja.estado_instalacion === 'cerrada';
  const cap = capacidadW(hoja);
  const nBat = (hoja.baterias || []).length;
  const kwhBat = (hoja.baterias || []).reduce((s, b) => s + (Number(b.kwh) || 0), 0);
  const rechazado = pendientes[0]?.error;

  const confirmarGuardado = async (despues, observacion, despuesDeGuardar) => {
    setEstado({ tipo: 'info', texto: 'Guardando…' });
    const r = await guardarHoja(id, hoja, despues, observacion);
    if (r?.ok !== false && despuesDeGuardar) await despuesDeGuardar(observacion);
    setEstado(resultadoTexto(r));
    await cargar();
    return r?.rechazado ? false : true;
  };

  // Todo cambio pasa por aquí: con la instalación cerrada se pide la observación
  const guardar = async (despues, { titulo, sugerida, preguntar, despuesDeGuardar } = {}) => {
    const cambiosHoja = diffHoja(hoja, despues);
    if (!cambiosHoja.length) {
      setEstado({ tipo: 'info', texto: 'No hubo cambios.' });
      return true;
    }
    if (cerrada || preguntar) {
      // La ventana termina de guardar; la promesa dice si se guardó (true) o se canceló (false)
      return new Promise(resolver => setConfirmar({ despues, cambios: cambiosHoja, requerida: cerrada, sugerida, titulo, despuesDeGuardar, resolver }));
    }
    return confirmarGuardado(despues, null, despuesDeGuardar);
  };

  const guardarSeccion = clave => valor => guardar({ ...hoja, [clave]: valor }).then(r => r);

  const intervencionNueva = async fila => {
    setEstado({ tipo: 'info', texto: 'Guardando…' });
    const r = await registrarIntervencion(id, fila);
    setEstado(
      r?.ok !== false && fila.fallo && fila.sistema_apagado && r?.subido
        ? { tipo: 'ok', texto: 'Intervención guardada y aviso enviado al grupo de Telegram.' }
        : resultadoTexto(r)
    );
    await cargar();
    return !r?.rechazado;
  };
  const intervencionCambio = async (iid, cambiosIv, obs) => {
    const r = await actualizarIntervencion(id, iid, cambiosIv, obs);
    setEstado(resultadoTexto(r));
    await cargar();
    return !r?.rechazado;
  };

  const descargar = async () => {
    setPdf('trabajando');
    try {
      const { descargarHojaVidaPdf } = await import('./HojaVidaPdf');
      await descargarHojaVidaPdf({ hoja, intervenciones, cambios, estado: e, hoy });
      setPdf(null);
    } catch (err) {
      setPdf(null);
      setEstado({ tipo: 'error', texto: `No se pudo generar el PDF: ${err.message}` });
    }
  };

  const fotosHoja = hoja.fotos || [];

  return (
    <div className="space-y-4" data-testid="hoja-vida-detalle">
      <button type="button" className="text-[13px] font-semibold text-brand-blue" onClick={onVolver}>
        ← Hojas de vida
      </button>

      {reg.sinSenal && <Aviso nivel="alerta">Sin señal: está viendo la copia guardada en el celular. Lo que cambie se sube cuando vuelva la señal.</Aviso>}
      {pendientes.length > 0 && (
        <Aviso nivel={rechazado ? 'falla' : 'info'} data-testid="pendientes">
          {rechazado ? (
            <>
              No se pudo subir un cambio: {rechazado}{' '}
              <button
                type="button"
                className="font-semibold underline ml-1"
                onClick={async () => {
                  await descartarRechazado(id);
                  await cargar();
                }}
              >
                Descartar ese cambio
              </button>
            </>
          ) : (
            <>
              {pendientes.length} cambio(s) guardado(s) en el celular sin subir.{' '}
              <button
                type="button"
                className="font-semibold underline ml-1"
                onClick={async () => {
                  setEstado(resultadoTexto(await sincronizarHoja(id)));
                  await cargar();
                }}
              >
                Subir ahora
              </button>
            </>
          )}
        </Aviso>
      )}

      <section className="hoja">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[20px] font-bold text-[#1E2A40] m-0 leading-tight">{hoja.cliente}</h2>
            <p className="text-[13px] text-brand-muted m-0 mt-1">
              {[hoja.ubicacion, hoja.direccion, hoja.kit_codigo ? `Kit ${hoja.kit_codigo}` : null, hoja.tipo_sistema, hoja.fecha_instalacion ? `instalado el ${fechaCorta(hoja.fecha_instalacion)}` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Semaforo nivel={e.nivel} grande>
              {e.etiqueta}
            </Semaforo>
            <span className="text-[12px] text-brand-muted" title="Sube con cada cambio">
              {etiquetaVersion(hoja.version)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          {editable && hoja.estado_instalacion === 'por_instalar' && (
            <Boton variante="primario" onClick={() => setInstalacion('iniciar')}>
              Iniciar instalación
            </Boton>
          )}
          {editable && hoja.estado_instalacion === 'en_instalacion' && (
            <Boton variante="primario" onClick={() => setInstalacion('cerrar')}>
              Cerrar instalación
            </Boton>
          )}
          <Boton onClick={descargar} disabled={pdf === 'trabajando'}>
            {pdf === 'trabajando' ? 'Generando PDF…' : 'Descargar hoja de vida (PDF)'}
          </Boton>
        </div>
        <div className="mt-2">
          <Mensaje estado={estado} />
        </div>

        {e.alertas.length > 0 && (
          <div className="space-y-2 mt-4" data-testid="alertas">
            {e.alertas.map((a, i) => (
              <Aviso key={i} nivel={a.nivel}>
                {a.texto}
              </Aviso>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-[#EDF1F6]">
          <Dato titulo="Capacidad">{cap ? `${fmt(cap, 0)} W` : '—'}</Dato>
          <Dato titulo="Paneles">
            {hoja.paneles?.cantidad ? ((hoja.strings || []).length ? `${hoja.paneles.cantidad} en ${hoja.strings.length} ${hoja.strings.length === 1 ? 'string' : 'strings'}` : `${hoja.paneles.cantidad}`) : '—'}
          </Dato>
          <Dato titulo="Inversor">
            {(hoja.inversores || []).length ? `${hoja.inversores.length > 1 ? `${hoja.inversores.length} × ` : ''}${hoja.inversores[0].marca || ''} ${hoja.inversores[0].potencia_kw ? `${fmt(hoja.inversores[0].potencia_kw)} kW` : ''}`.trim() : '—'}
          </Dato>
          <Dato titulo="Baterías">{nBat ? `${nBat} · ${fmt(kwhBat)} kWh` : 'Sin baterías'}</Dato>
          <Dato titulo="Estado">{ESTADOS_INSTALACION[hoja.estado_instalacion]}</Dato>
          <Dato titulo="Próximo preventivo">{e.proximo ? fechaCorta(e.proximo) : '—'}</Dato>
          <div className="col-span-2">
            <div className="text-[11.5px] text-brand-muted">Garantías</div>
            {e.garantias.length ? (
              <ul className="m-0 p-0 list-none text-[13px] text-[#1E2A40]">
                {e.garantias.map(g => (
                  <li key={g.equipo}>
                    {g.equipo}: {g.anos} {g.anos === 1 ? 'año' : 'años'}, hasta {fechaCorta(g.vence)}
                    {g.dias < 0 ? <span className="text-brand-muted"> (vencida)</span> : g.dias <= 60 ? <span className="text-[#7A4B00] font-semibold"> (faltan {g.dias} días)</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-[13px] text-brand-muted">{hoja.fecha_instalacion ? 'Sin datos de garantía' : 'Se calculan con la fecha de instalación'}</div>
            )}
          </div>
        </div>
      </section>

      <nav className="flex gap-1 overflow-x-auto text-[13px] font-semibold py-1" aria-label="Secciones de la hoja de vida">
        {[
          ['hv-equipos', 'Equipos'],
          ['hv-intervenciones', 'Intervenciones'],
          ['hv-fotos', 'Fotos'],
          ['hv-historial', 'Historial']
        ].map(([ancla, t]) => (
          <a key={ancla} href={`#${ancla}`} className="px-3 py-1.5 rounded-full bg-white border border-[#D9E0EA] text-[#3A4558] whitespace-nowrap">
            {t}
          </a>
        ))}
      </nav>

      <section className="hoja space-y-7" id="hv-equipos">
        {hoja.equipos_pendientes && <Aviso nivel="info">Los equipos del diseño se cargan la primera vez que Preventa o Infraestructura abre esta hoja con señal.</Aviso>}
        <SeccionEquipos seccion="paneles" valor={hoja.paneles} editable={editable} onGuardar={guardarSeccion('paneles')} />
        <SeccionEquipos seccion="strings" valor={hoja.strings} editable={editable} onGuardar={guardarSeccion('strings')} resaltarVacios={hoja.estado_instalacion === 'por_instalar' ? [] : ['tension_v', 'corriente_a']} />
        <SeccionEquipos seccion="inversores" valor={hoja.inversores} editable={editable} onGuardar={guardarSeccion('inversores')} resaltarVacios={hoja.estado_instalacion === 'por_instalar' ? [] : ['serial']} />
        <SeccionEquipos seccion="baterias" valor={hoja.baterias} editable={editable} onGuardar={guardarSeccion('baterias')} vacio="Sistema sin baterías." resaltarVacios={hoja.estado_instalacion === 'por_instalar' ? [] : ['serial']} />
        <SeccionEquipos seccion="seriales" valor={hoja.seriales} editable={editable} onGuardar={guardarSeccion('seriales')} resaltarVacios={hoja.estado_instalacion === 'por_instalar' ? [] : ['serial']} />
        <SeccionEquipos seccion="estructura" valor={hoja.estructura} editable={editable} onGuardar={guardarSeccion('estructura')} />
        <SeccionEquipos seccion="cableado" valor={hoja.cableado} editable={editable} onGuardar={guardarSeccion('cableado')} />
      </section>

      <section className="hoja" id="hv-intervenciones">
        <Intervenciones hoja={hoja} intervenciones={intervenciones} editable={editable} perfil={perfil} onRegistrar={intervencionNueva} onActualizar={intervencionCambio} urls={urls} />
      </section>

      <section className="hoja" id="hv-fotos" data-testid="fotos-hoja">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-[14px] font-bold text-[#1E2A40] m-0">Fotos del sistema</h3>
          {editable && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9D6EC] px-3 py-2 text-[13px] font-semibold text-brand-blue cursor-pointer bg-white">
              + Agregar foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Agregar foto del sistema"
                onChange={async ev => {
                  const file = ev.target.files?.[0];
                  ev.target.value = '';
                  if (!file) return;
                  setFotoNueva({ file, descripcion: '' });
                }}
              />
            </label>
          )}
        </div>
        {!fotosHoja.length && <p className="text-[13px] text-brand-muted m-0">Sin fotos todavía. Las de cada intervención aparecen en su registro.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {fotosHoja.map(f => (
            <figure key={f.id} className="m-0">
              {f.path && urls[f.path] ? (
                <a href={urls[f.path]} target="_blank" rel="noreferrer">
                  <img src={urls[f.path]} alt={f.descripcion || 'Foto del sistema'} className="w-full aspect-square object-cover rounded-lg border border-[#E3E8F0]" />
                </a>
              ) : (
                <div className="w-full aspect-square rounded-lg bg-[#F4F6FA] text-[12px] text-brand-muted flex items-center justify-center text-center p-2">{f.local ? 'Sin subir' : 'Sin vista previa'}</div>
              )}
              <figcaption className="text-[12px] text-[#3A4558] mt-1">{f.descripcion}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="hoja" id="hv-historial">
        <Historial cambios={cambios} />
      </section>

      {confirmar && (
        <ObservacionModal
          titulo={confirmar.titulo || 'Guardar cambios'}
          cambios={confirmar.cambios}
          requerida={confirmar.requerida}
          sugerida={confirmar.sugerida}
          onCerrar={() => {
            confirmar.resolver?.(false);
            setConfirmar(null);
          }}
          onConfirmar={async obs => {
            const ok = await confirmarGuardado(confirmar.despues, obs, confirmar.despuesDeGuardar);
            if (ok) {
              confirmar.resolver?.(true);
              setConfirmar(null);
            }
          }}
        />
      )}

      {fotoNueva && (
        <Ventana titulo="Agregar foto" onCerrar={() => setFotoNueva(null)}>
          <label className="etiqueta">
            ¿Qué muestra la foto?
            <input className="campo" value={fotoNueva.descripcion} placeholder="Tablero, inversor, paneles, puesta a tierra…" onChange={ev => setFotoNueva(f => ({ ...f, descripcion: ev.target.value }))} />
          </label>
          <div className="flex justify-end gap-2 mt-4">
            <Boton variante="fantasma" onClick={() => setFotoNueva(null)}>
              Cancelar
            </Boton>
            <Boton
              variante="primario"
              onClick={async () => {
                const descripcion = fotoNueva.descripcion.trim() || 'Foto del sistema';
                const ref = await encolarFotoHoja(id, fotoNueva.file, descripcion);
                setFotoNueva(null);
                await guardar({ ...hoja, fotos: [...fotosHoja, ref] }, { sugerida: `Foto agregada: ${descripcion}` });
              }}
            >
              Agregar
            </Boton>
          </div>
        </Ventana>
      )}

      {instalacion && (
        <VentanaInstalacion
          modo={instalacion}
          hoja={hoja}
          faltantes={e.faltantes}
          onCerrar={() => setInstalacion(null)}
          onConfirmar={async ({ fecha, observacion }) => {
            if (instalacion === 'iniciar') {
              await confirmarGuardado({ ...hoja, estado_instalacion: 'en_instalacion', fecha_instalacion: fecha }, observacion || 'Inicio de la instalación');
            } else {
              await confirmarGuardado({ ...hoja, estado_instalacion: 'cerrada', fecha_instalacion: fecha }, observacion || 'Instalación terminada', async obs => {
                await registrarIntervencion(id, {
                  fecha,
                  tipo: 'instalacion',
                  observacion: obs || 'Instalación terminada y puesta en marcha',
                  tecnico: perfil?.nombre || perfil?.email || null,
                  fotos: []
                });
              });
            }
            setInstalacion(null);
          }}
        />
      )}
    </div>
  );
}

function VentanaInstalacion({ modo, hoja, faltantes, onConfirmar, onCerrar }) {
  const [fecha, setFecha] = useState(hoja.fecha_instalacion || hoyBogota());
  const [obs, setObs] = useState(modo === 'cerrar' ? 'Instalación terminada y puesta en marcha' : '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  return (
    <Ventana titulo={modo === 'iniciar' ? 'Iniciar la instalación' : 'Cerrar la instalación'} onCerrar={onCerrar} data-testid="ventana-instalacion">
      {modo === 'cerrar' && (
        <>
          {faltantes.length > 0 ? (
            <Aviso nivel="alerta">
              Todavía falta {faltantes.map(f => f.texto).join(', ')}. Puede cerrar igual, pero quedará en el resumen del lunes como instalación sin completar.
            </Aviso>
          ) : (
            <Aviso nivel="ok">Todos los seriales y medidas están completos.</Aviso>
          )}
          <p className="text-[12.5px] text-brand-muted mt-3 mb-0">Después de cerrar, cada cambio en esta hoja pedirá una observación.</p>
        </>
      )}
      <label className="etiqueta mt-3">
        Fecha de instalación
        <input
          type="date"
          className="campo"
          value={fecha}
          max={hoyBogota()}
          aria-describedby="err-fecha-inst"
          onChange={ev => {
            setFecha(ev.target.value);
            setError('');
          }}
        />
      </label>
      <p id="err-fecha-inst" aria-live="polite" className="text-[12px] text-brand-danger m-0 mt-1 min-h-[1em]">
        {error}
      </p>
      <label className="etiqueta mt-1">
        Observación
        <textarea className="campo min-h-[70px]" value={obs} onChange={ev => setObs(ev.target.value)} />
      </label>
      <div className="flex justify-end gap-2 mt-4">
        <Boton variante="fantasma" onClick={onCerrar}>
          Cancelar
        </Boton>
        <Boton
          variante="primario"
          disabled={guardando}
          onClick={async () => {
            if (!fecha) return setError('Escriba la fecha de instalación.');
            if (fecha > hoyBogota()) return setError('La fecha no puede ser futura.');
            setGuardando(true);
            try {
              await onConfirmar({ fecha, observacion: obs.trim() });
            } finally {
              setGuardando(false);
            }
          }}
        >
          {modo === 'iniciar' ? 'Iniciar instalación' : 'Cerrar instalación'}
        </Boton>
      </div>
    </Ventana>
  );
}
