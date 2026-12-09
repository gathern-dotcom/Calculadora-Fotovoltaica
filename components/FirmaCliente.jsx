'use client';

import { useEffect, useRef, useState } from 'react';

// Firma del cliente con el dedo en la pantalla. Se guarda como imagen JPEG
// (fondo blanco) junto con el nombre y la cédula de quien firma.
export default function FirmaCliente({ disabled, adecuaciones, firma, imagen, nombreSugerido, cedulaSugerida, onGuardar }) {
  const canvasRef = useRef(null);
  const dibujando = useRef(false);
  const [trazos, setTrazos] = useState(0);
  const [nombre, setNombre] = useState(firma?.nombre || nombreSugerido || '');
  const [cedula, setCedula] = useState(firma?.cedula || cedulaSugerida || '');
  const [rehacer, setRehacer] = useState(!imagen && !firma);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!rehacer) return;
    const c = canvasRef.current;
    if (!c) return;
    const escala = window.devicePixelRatio || 1;
    const ancho = c.clientWidth;
    const alto = c.clientHeight;
    c.width = ancho * escala;
    c.height = alto * escala;
    const ctx = c.getContext('2d');
    ctx.scale(escala, escala);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1F2937';
    setTrazos(0);
  }, [rehacer]);

  const punto = e => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const inicio = e => {
    if (disabled) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = punto(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };
  const mover = e => {
    if (!dibujando.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = punto(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const fin = () => {
    if (dibujando.current) setTrazos(t => t + 1);
    dibujando.current = false;
  };

  const limpiar = () => {
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.clientWidth, c.clientHeight);
    setTrazos(0);
  };

  const guardar = async () => {
    if (!nombre.trim()) return alert('Escribe el nombre de quien firma.');
    if (!trazos) return alert('Falta la firma.');
    setGuardando(true);
    const blob = await new Promise(res => canvasRef.current.toBlob(res, 'image/jpeg', 0.9));
    await onGuardar(blob, { nombre: nombre.trim(), cedula: cedula.trim() });
    setGuardando(false);
    setRehacer(false);
  };

  const INPUT = 'w-full border border-border rounded-lg px-3 py-2 text-sm bg-white disabled:bg-brand-panel focus:outline-none focus:border-brand-blue';

  return (
    <div className="space-y-3">
      <div className="bg-brand-panel rounded-lg p-3 text-xs text-brand-text">
        {adecuaciones.length ? (
          <>
            <p className="m-0 font-semibold">Con mi firma confirmo que Sinergy me explicó la visita técnica y que conozco y acepto estas adecuaciones antes de la instalación:</p>
            <ul className="mt-2 mb-0 pl-4 list-disc space-y-0.5">
              {adecuaciones.map((a, i) => (
                <li key={i}>
                  {a.descripcion}
                  {a.ejecuta ? ` — la hace ${a.ejecuta}` : ''}
                  {a.asume_costo ? `, la paga ${a.asume_costo}` : ''}
                  {a.costo_estimado ? ` (aprox. $${Number(a.costo_estimado).toLocaleString('es-CO')})` : ''}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="m-0">Con mi firma confirmo que Sinergy realizó la visita técnica en mi predio. (Es obligatoria solo si hay adecuaciones).</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="block text-[11px] font-semibold text-brand-muted mb-1">Nombre de quien firma</span>
          <input disabled={disabled || !rehacer} value={nombre} onChange={e => setNombre(e.target.value)} className={INPUT} />
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold text-brand-muted mb-1">Cédula</span>
          <input disabled={disabled || !rehacer} inputMode="numeric" value={cedula} onChange={e => setCedula(e.target.value)} className={INPUT} />
        </label>
      </div>

      {rehacer ? (
        <>
          <canvas
            ref={canvasRef}
            onPointerDown={inicio}
            onPointerMove={mover}
            onPointerUp={fin}
            onPointerCancel={fin}
            onPointerLeave={fin}
            className="w-full h-44 border-2 border-dashed border-border rounded-xl bg-white touch-none"
            aria-label="Espacio para la firma del cliente"
          />
          {!disabled && (
            <div className="flex gap-2">
              <button type="button" onClick={limpiar} className="flex-1 border border-border rounded-lg py-2.5 text-sm font-semibold text-brand-muted">
                Borrar
              </button>
              <button type="button" disabled={guardando} onClick={guardar} className="flex-1 bg-brand-blue text-white rounded-lg py-2.5 text-sm font-bold">
                {guardando ? 'Guardando…' : 'Guardar firma'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2">
          {imagen ? (
            <img src={imagen} alt="Firma del cliente" className="w-full h-44 object-contain border border-border rounded-xl bg-white" />
          ) : (
            <div className="w-full h-24 border border-border rounded-xl bg-brand-panel flex items-center justify-center text-xs text-brand-muted">Firma guardada</div>
          )}
          {firma?.firmado_en && (
            <p className="text-[11px] text-brand-muted m-0">
              Firmó {firma.nombre} · {new Date(firma.firmado_en).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}
            </p>
          )}
          {!disabled && (
            <button type="button" onClick={() => setRehacer(true)} className="text-xs font-semibold text-brand-blue">
              Volver a firmar
            </button>
          )}
        </div>
      )}
    </div>
  );
}
