'use client';

import { useState } from 'react';
import { describirCambio } from '../../lib/hoja-vida';
import { Boton, Ventana } from './comun';

/**
 * Antes de guardar: muestra qué va a cambiar y pide la observación.
 * requerida: después de cerrar la instalación, la base de datos no acepta cambios sin observación.
 */
export default function ObservacionModal({ titulo = 'Guardar cambios', cambios = [], requerida, sugerida = '', textoBoton = 'Guardar', onConfirmar, onCerrar }) {
  const [obs, setObs] = useState(sugerida);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const textos = cambios.map(describirCambio);
  const confirmar = async () => {
    if (requerida && !obs.trim()) {
      setError('Escriba qué se hizo y por qué. Queda en el historial de cambios.');
      return;
    }
    setGuardando(true);
    try {
      await onConfirmar(obs.trim());
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Ventana titulo={titulo} onCerrar={onCerrar} data-testid="ventana-observacion">
      {textos.length > 0 && (
        <div className="mb-4">
          <p className="text-[12.5px] font-semibold text-[#3A4558] m-0 mb-1.5">
            {textos.length === 1 ? 'Este cambio queda en el historial:' : `Estos ${textos.length} cambios quedan en el historial:`}
          </p>
          <ul className="m-0 pl-0 list-none max-h-48 overflow-y-auto rounded-lg bg-[#F4F6FA] px-3 py-2 text-[12.5px] text-[#1E2A40] space-y-1">
            {textos.slice(0, 40).map((t, i) => (
              <li key={i}>{t}</li>
            ))}
            {textos.length > 40 && <li className="text-brand-muted">… y {textos.length - 40} más</li>}
          </ul>
        </div>
      )}
      <label className="etiqueta" htmlFor="obs-cambio">
        Observación{requerida ? '' : ' (opcional)'}
      </label>
      <textarea
        id="obs-cambio"
        className="campo min-h-[90px] mt-1.5"
        value={obs}
        placeholder="Ejemplo: se cambió la batería 2 por garantía; la original no cargaba"
        aria-describedby="obs-error"
        onChange={e => {
          setObs(e.target.value);
          setError('');
        }}
      />
      <p id="obs-error" aria-live="polite" className="text-[12.5px] text-brand-danger min-h-[1.2em] m-0 mt-1">
        {error}
      </p>
      <div className="flex justify-end gap-2 mt-2">
        <Boton variante="fantasma" onClick={onCerrar}>
          Cancelar
        </Boton>
        <Boton variante="primario" onClick={confirmar} disabled={guardando}>
          {guardando ? 'Guardando…' : textoBoton}
        </Boton>
      </div>
    </Ventana>
  );
}
