'use client';

import { useState } from 'react';
import { FALLAS, TIPOS_INTERVENCION, fechaCorta } from '../../lib/hoja-vida';
import { hoyBogota } from '../../lib/fechas';
import { encolarFotoHoja } from '../../lib/hojas-vida-datos';
import ObservacionModal from './ObservacionModal';
import { Boton, Ventana, fmt, n } from './comun';

const vacia = perfil => ({
  fecha: hoyBogota(),
  tipo: 'preventivo',
  observacion: '',
  fallo: false,
  que_fallo: [],
  sistema_apagado: false,
  resuelta: true,
  duracion_h: '',
  temperatura: '',
  radiacion: '',
  tecnico: perfil?.nombre || perfil?.email || '',
  fotos: []
});

function NuevaIntervencion({ hoja, perfil, onGuardar, onCerrar }) {
  const [f, setF] = useState(() => vacia(perfil));
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const poner = (k, v) => {
    setF(x => ({ ...x, [k]: v }));
    setErrores(e => ({ ...e, [k]: '' }));
  };
  const guardar = async () => {
    const e = {};
    if (!f.fecha) e.fecha = 'Escriba la fecha.';
    else if (f.fecha > hoyBogota()) e.fecha = 'La fecha no puede ser futura.';
    else if (hoja.fecha_instalacion && f.fecha < hoja.fecha_instalacion) e.fecha = `Es anterior a la instalación (${fechaCorta(hoja.fecha_instalacion)}).`;
    if (!f.observacion.trim()) e.observacion = 'Describa qué se hizo o qué se encontró.';
    if (f.fallo && !f.que_fallo.length) e.que_fallo = 'Marque qué falló.';
    setErrores(e);
    if (Object.keys(e).length) return;
    setGuardando(true);
    try {
      await onGuardar({
        ...f,
        observacion: f.observacion.trim(),
        tipo: f.fallo && f.tipo === 'preventivo' ? 'preventivo' : f.tipo,
        duracion_h: n(f.duracion_h),
        temperatura: n(f.temperatura),
        radiacion: n(f.radiacion),
        tecnico: f.tecnico.trim() || null
      });
    } finally {
      setGuardando(false);
    }
  };
  const err = k => (
    <p id={`err-${k}`} aria-live="polite" className="text-[12px] text-brand-danger m-0 mt-1 min-h-[1em]">
      {errores[k] || ''}
    </p>
  );
  return (
    <Ventana titulo="Registrar intervención" onCerrar={onCerrar} ancho="max-w-xl" data-testid="ventana-intervencion">
      <div className="grid grid-cols-2 gap-3">
        <label className="etiqueta">
          Fecha
          <input type="date" className="campo" value={f.fecha} max={hoyBogota()} min={hoja.fecha_instalacion || undefined} aria-describedby="err-fecha" onChange={e => poner('fecha', e.target.value)} />
          {err('fecha')}
        </label>
        <label className="etiqueta">
          Tipo de mantenimiento
          <select className="campo" value={f.tipo} onChange={e => poner('tipo', e.target.value)}>
            <option value="preventivo">Preventivo</option>
            <option value="correctivo">Correctivo</option>
          </select>
        </label>
      </div>
      <label className="etiqueta mt-1">
        Observación
        <textarea className="campo min-h-[80px]" value={f.observacion} aria-describedby="err-observacion" placeholder="Qué se revisó, qué se encontró y qué se hizo" onChange={e => poner('observacion', e.target.value)} />
        {err('observacion')}
      </label>

      <fieldset className="border-0 p-0 m-0 mt-1">
        <legend className="etiqueta">¿Falló algo?</legend>
        <div className="flex gap-2 mt-1.5">
          {[
            [false, 'No'],
            [true, 'Sí']
          ].map(([v, t]) => (
            <button key={t} type="button" aria-pressed={f.fallo === v} onClick={() => setF(x => ({ ...x, fallo: v, tipo: v ? 'correctivo' : x.tipo, resuelta: v ? x.resuelta : true }))} className={`px-4 py-1.5 rounded-lg border text-[13px] font-semibold ${f.fallo === v ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-[#3A4558] border-[#D9E0EA]'}`}>
              {t}
            </button>
          ))}
        </div>
      </fieldset>

      {f.fallo && (
        <div className="mt-3 rounded-xl bg-[#FDF6F3] p-3 space-y-3">
          <fieldset className="border-0 p-0 m-0">
            <legend className="etiqueta">¿Qué falló?</legend>
            <div className="flex flex-wrap gap-1.5 mt-1.5" aria-describedby="err-que_fallo">
              {Object.entries(FALLAS).map(([k, t]) => {
                const on = f.que_fallo.includes(k);
                return (
                  <button key={k} type="button" aria-pressed={on} onClick={() => poner('que_fallo', on ? f.que_fallo.filter(x => x !== k) : [...f.que_fallo, k])} className={`px-3 py-1 rounded-full border text-[12.5px] font-semibold ${on ? 'bg-[#9A2A0E] text-white border-[#9A2A0E]' : 'bg-white text-[#3A4558] border-[#E3C9BF]'}`}>
                    {t}
                  </button>
                );
              })}
            </div>
            {err('que_fallo')}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-[13px] font-semibold text-[#3A4558]">
              <input type="checkbox" checked={f.sistema_apagado} onChange={e => poner('sistema_apagado', e.target.checked)} />
              Se apagó el sistema
            </label>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-[#3A4558]">
              <input type="checkbox" checked={f.resuelta} onChange={e => poner('resuelta', e.target.checked)} />
              Quedó resuelto
            </label>
          </div>
          {f.sistema_apagado && <p className="text-[12px] text-[#9A2A0E] m-0">Se avisará al grupo de Telegram apenas se guarde (o cuando vuelva la señal).</p>}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 mt-3">
        <label className="etiqueta">
          Duración (h)
          <input className="campo" inputMode="decimal" value={f.duracion_h} onChange={e => poner('duracion_h', e.target.value)} />
        </label>
        <label className="etiqueta">
          Temp. (°C)
          <input className="campo" inputMode="decimal" value={f.temperatura} onChange={e => poner('temperatura', e.target.value)} />
        </label>
        <label className="etiqueta">
          Radiación (W/m²)
          <input className="campo" inputMode="decimal" value={f.radiacion} onChange={e => poner('radiacion', e.target.value)} />
        </label>
      </div>
      <label className="etiqueta mt-3">
        Técnico
        <input className="campo" value={f.tecnico} onChange={e => poner('tecnico', e.target.value)} />
      </label>
      <div className="mt-3">
        <span className="etiqueta">Evidencias</span>
        <div className="flex flex-wrap items-center gap-2 mt-1.5">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9D6EC] px-3 py-2 text-[13px] font-semibold text-brand-blue cursor-pointer">
            + Foto
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={async e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const ref = await encolarFotoHoja(hoja.id, file, f.observacion.slice(0, 60));
                setF(x => ({ ...x, fotos: [...x.fotos, ref] }));
              }}
            />
          </label>
          {f.fotos.length > 0 && <span className="text-[12.5px] text-brand-muted">{f.fotos.length} foto(s) lista(s)</span>}
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <Boton variante="fantasma" onClick={onCerrar}>
          Cancelar
        </Boton>
        <Boton variante="primario" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar intervención'}
        </Boton>
      </div>
    </Ventana>
  );
}

export default function Intervenciones({ hoja, intervenciones, editable, perfil, onRegistrar, onActualizar, urls = {} }) {
  const [nueva, setNueva] = useState(false);
  const [accion, setAccion] = useState(null); // { tipo: 'resolver'|'anular', x }
  const [verAnuladas, setVerAnuladas] = useState(false);
  const cerrada = hoja.estado_instalacion === 'cerrada';
  const lista = intervenciones.filter(x => verAnuladas || !x.anulada);
  const anuladas = intervenciones.filter(x => x.anulada).length;

  return (
    <div data-testid="intervenciones">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-[14px] font-bold text-[#1E2A40] m-0">Intervenciones</h3>
        {editable && (
          <Boton variante="primario" onClick={() => setNueva(true)} disabled={!cerrada} title={cerrada ? undefined : 'Primero se cierra la instalación'}>
            Registrar intervención
          </Boton>
        )}
      </div>
      {!cerrada && editable && <p className="text-[12.5px] text-brand-muted m-0 mb-2">Las intervenciones se registran después de cerrar la instalación.</p>}
      {!lista.length && <p className="text-[13px] text-brand-muted m-0">Todavía no hay intervenciones.</p>}
      <ol className="list-none m-0 p-0 border-l-2 border-[#D9E0EA] ml-1.5 space-y-4">
        {lista.map(x => {
          const abierta = x.tipo === 'correctivo' && x.fallo && !x.resuelta && !x.anulada;
          return (
            <li key={x.id} className="relative pl-5" data-testid="intervencion">
              <span className={`absolute -left-[7px] top-1.5 w-3 h-3 rounded-full border-2 border-white ${x.anulada ? 'bg-[#B8C0CC]' : abierta ? 'bg-[#C2410C]' : x.tipo === 'correctivo' ? 'bg-[#D99A00]' : x.tipo === 'instalacion' ? 'bg-brand-blue' : 'bg-[#149E60]'}`} aria-hidden="true" />
              <div className={`text-[12.5px] ${x.anulada ? 'line-through text-brand-muted' : 'text-brand-muted'}`}>
                {fechaCorta(x.fecha)} · {TIPOS_INTERVENCION[x.tipo]}
                {x.duracion_h ? ` · ${fmt(x.duracion_h)} h` : ''}
                {x.tecnico ? ` · ${x.tecnico}` : ''}
                {x.local ? ' · sin subir' : ''}
              </div>
              <div className={`text-[13.5px] mt-0.5 ${x.anulada ? 'line-through text-brand-muted' : 'text-[#1E2A40]'}`}>{x.observacion}</div>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {x.fallo &&
                  (x.que_fallo || []).map(c => (
                    <span key={c} className="text-[11.5px] rounded-full bg-[#FDECE7] text-[#9A2A0E] px-2 py-0.5">
                      {FALLAS[c] || c}
                    </span>
                  ))}
                {x.sistema_apagado && <span className="text-[11.5px] rounded-full bg-[#9A2A0E] text-white px-2 py-0.5">Sistema apagado</span>}
                {abierta && <span className="text-[11.5px] rounded-full border border-[#C2410C] text-[#9A2A0E] px-2 py-0.5">Sin resolver</span>}
                {x.fallo && x.resuelta && x.resuelta_en && <span className="text-[11.5px] rounded-full bg-[#DDF5E8] text-[#0B5E3B] px-2 py-0.5">Resuelta el {fechaCorta(x.resuelta_en, false)}</span>}
                {(x.temperatura || x.radiacion) && (
                  <span className="text-[11.5px] text-brand-muted">
                    {x.temperatura ? `${fmt(x.temperatura)} °C` : ''}
                    {x.temperatura && x.radiacion ? ' · ' : ''}
                    {x.radiacion ? `${fmt(x.radiacion, 0)} W/m²` : ''}
                  </span>
                )}
              </div>
              {(x.fotos || []).length > 0 && (
                <div className="flex gap-2 mt-2 flex-wrap">
                  {x.fotos.map(f =>
                    f.path && urls[f.path] ? (
                      <a key={f.id || f.path} href={urls[f.path]} target="_blank" rel="noreferrer">
                        <img src={urls[f.path]} alt={f.descripcion || 'Evidencia'} className="w-20 h-20 object-cover rounded-lg border border-[#E3E8F0]" />
                      </a>
                    ) : (
                      <span key={f.id || f.localId} className="w-20 h-20 rounded-lg bg-[#F4F6FA] text-[11px] text-brand-muted flex items-center justify-center text-center p-1">
                        Foto sin subir
                      </span>
                    )
                  )}
                </div>
              )}
              {editable && !x.anulada && !x.local && (
                <div className="flex gap-3 mt-1.5">
                  {abierta && (
                    <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={() => setAccion({ tipo: 'resolver', x })}>
                      Marcar resuelta
                    </button>
                  )}
                  {x.tipo !== 'instalacion' && (
                    <button type="button" className="text-[12.5px] font-semibold text-brand-muted" onClick={() => setAccion({ tipo: 'anular', x })}>
                      Anular
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {anuladas > 0 && (
        <button type="button" className="text-[12.5px] font-semibold text-brand-muted mt-3" onClick={() => setVerAnuladas(v => !v)}>
          {verAnuladas ? 'Ocultar anuladas' : `Ver ${anuladas} anulada(s)`}
        </button>
      )}

      {nueva && (
        <NuevaIntervencion
          hoja={hoja}
          perfil={perfil}
          onCerrar={() => setNueva(false)}
          onGuardar={async fila => {
            const r = await onRegistrar(fila);
            if (r !== false) setNueva(false);
          }}
        />
      )}
      {accion && (
        <ObservacionModal
          titulo={accion.tipo === 'resolver' ? 'Marcar la falla como resuelta' : 'Anular la intervención'}
          requerida
          cambios={[
            accion.tipo === 'resolver'
              ? { seccion: 'intervenciones', tipo: 'cambio', campo: 'resuelta', antes: false, despues: true, fecha_intervencion: accion.x.fecha }
              : { seccion: 'intervenciones', tipo: 'cambio', campo: 'anulada', antes: false, despues: true, fecha_intervencion: accion.x.fecha }
          ]}
          textoBoton={accion.tipo === 'resolver' ? 'Marcar resuelta' : 'Anular'}
          onCerrar={() => setAccion(null)}
          onConfirmar={async obs => {
            const cambios = accion.tipo === 'resolver' ? { resuelta: true, resuelta_en: hoyBogota() } : { anulada: true };
            const r = await onActualizar(accion.x.id, cambios, obs);
            if (r !== false) setAccion(null);
          }}
        />
      )}
    </div>
  );
}
