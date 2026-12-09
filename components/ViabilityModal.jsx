'use client';

import { useState } from 'react';
import { fmt } from '../lib/solar-engine';
import { apiFetch } from '../lib/api';

// Solicitud de viabilidad: guarda el proyecto si hace falta, lo pasa a estado
// "viabilidad" y avisa al grupo de Telegram (y por correo si está configurado).
export default function ViabilityModal({ isOpen, onClose, projectData, onEnsureSaved, onSent }) {
  const [emailDestino, setEmailDestino] = useState('');
  const [comentarios, setComentarios] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);

  if (!isOpen) return null;

  const { cliente, ubicacion, calculo, kitResult, proyectoId } = projectData;

  const cerrar = () => {
    setStatus(null);
    setComentarios('');
    onClose();
  };

  const handleSendViability = async e => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);

    try {
      // El aviso se arma con lo que quedó guardado: primero se guarda
      const id = await onEnsureSaved();
      if (!id) throw new Error('No se pudo guardar el proyecto.');

      const res = await apiFetch('/api/solicitar-viabilidad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proyectoId: id, comentarios, emailDestino: emailDestino.trim() || undefined })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al enviar la solicitud.');

      setStatus({ type: data.telegram?.enviado || data.correo?.enviado ? 'success' : 'warning', message: data.message });
      onSent?.();
    } catch (err) {
      setStatus({ type: 'danger', message: 'Error: ' + err.message });
    } finally {
      setLoading(false);
    }
  };

  const estilos = {
    success: 'bg-green-50 text-brand-success border border-green-200',
    warning: 'bg-amber-50 text-amber-700 border border-amber-200',
    danger: 'bg-red-50 text-brand-danger border border-red-200'
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <h3 className="text-base font-bold text-brand-blue m-0">Solicitar viabilidad técnica</h3>
          <button type="button" onClick={cerrar} className="text-brand-muted hover:text-brand-danger text-xl font-bold px-2">
            ✕
          </button>
        </div>

        <form onSubmit={handleSendViability} className="space-y-4 text-xs">
          <div className="bg-blue-50/60 border border-blue-100 rounded-lg p-3 text-brand-text">
            <span className="font-bold text-brand-blue block mb-1">Prediseño que verá Infraestructura</span>
            <p className="m-0">
              <strong>Cliente:</strong> {cliente || 'Sin nombre'} ({ubicacion || 'sin ubicación'})<br />
              <strong>Kit:</strong> {kitResult?.kit ? kitResult.kit.nombre : 'A la medida'}<br />
              <strong>Sistema:</strong> {calculo?.numPaneles} paneles · {calculo?.numBatteries} baterías · inversor {fmt(calculo?.inverterW)} W
            </p>
            <p className="m-0 mt-2 text-brand-muted">
              {proyectoId
                ? 'Se guardarán los cambios actuales del proyecto antes de enviar.'
                : 'El proyecto aún no está guardado: se guardará al enviar.'}
            </p>
          </div>

          <div>
            <label className="block font-semibold text-brand-text mb-1">
              Observaciones para la visita (acceso, techo, red cercana…)
            </label>
            <textarea
              rows="3"
              placeholder="Ej.: techo de teja de barro a 6 m, la bomba está a 40 m de la casa, el cliente solo está en la tarde…"
              value={comentarios}
              onChange={e => setComentarios(e.target.value)}
              className="w-full bg-brand-panel border border-border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-brand-blue"
            />
          </div>

          <div>
            <label className="block font-semibold text-brand-text mb-1">
              Copia por correo (opcional)
            </label>
            <input
              type="email"
              placeholder="Vacío = correo de ingeniería configurado en Vercel"
              value={emailDestino}
              onChange={e => setEmailDestino(e.target.value)}
              className="w-full bg-brand-panel border border-border rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-brand-blue"
            />
          </div>

          {status && <div className={`p-3 rounded-lg text-xs font-semibold ${estilos[status.type]}`}>{status.message}</div>}

          <div className="flex gap-3 justify-end pt-2">
            <button type="button" onClick={cerrar} className="px-4 py-2 text-xs font-semibold text-brand-muted hover:text-brand-text">
              {status?.type === 'success' || status?.type === 'warning' ? 'Cerrar' : 'Cancelar'}
            </button>
            {!(status?.type === 'success' || status?.type === 'warning') && (
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold rounded-lg shadow-sm"
              >
                {loading ? 'Enviando…' : 'Solicitar viabilidad'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
