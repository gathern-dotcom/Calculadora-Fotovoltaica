'use client';

import ArmadoPaneles from './ArmadoPaneles';

// Lo que el asesor ve del trabajo de Ingeniería en su proyecto: estado, quién aprobó,
// qué cambió frente a la cotización, equipos finales, notas e historial. Sin precios de compra.

const pesos = v => `$${Math.round(Number(v) || 0).toLocaleString('es-CO')}`;
const fecha = iso => (iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }) : '');
const ESTADOS = {
  borrador: { texto: 'En revisión de Ingeniería', clase: 'bg-gray-100 text-gray-700', borde: 'border-l-[#9AA6B8]' },
  aprobado: { texto: '✓ Aprobado por Ingeniería', clase: 'bg-green-100 text-green-800', borde: 'border-l-[#0E7A4D]' },
  revisar: { texto: 'Ingeniería debe revisar de nuevo', clase: 'bg-amber-100 text-amber-900', borde: 'border-l-[#E0A100]' }
};

export default function RevisionIngenieria({ ingenieria, kitActual, viabilidadEn }) {
  if (!ingenieria) {
    if (!viabilidadEn) return null;
    return (
      <section className="hoja !p-4 border-l-4 border-l-[#9AA6B8]" data-testid="revision-ingenieria">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-bold text-[#1E2A40] m-0">Revisión de Ingeniería</h2>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">Pendiente de validación</span>
        </div>
        <p className="text-[13px] text-brand-text mt-2 mb-0">
          Viabilidad solicitada el {fecha(viabilidadEn)}. Ingeniería revisará el dimensionamiento previo; mientras tanto la propuesta es preliminar y el proyecto no se puede marcar como ganado.
        </p>
      </section>
    );
  }
  const ing = ingenieria;
  const e = ESTADOS[ing.estado] || ESTADOS.borrador;
  const cambioDeKit = ing.estado === 'aprobado' && ing.kitCodigo !== undefined && (kitActual?.codigo || null) !== (ing.kitCodigo || null);
  const historial = Array.isArray(ing.historial) ? [...ing.historial].reverse() : [];

  return (
    <section className={`hoja !p-4 border-l-4 ${e.borde}`} data-testid="revision-ingenieria">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[14px] font-bold text-[#1E2A40] m-0">Revisión de Ingeniería</h2>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${e.clase}`}>{e.texto}</span>
      </div>
      {ing.aprobacion && (
        <p className="text-[13px] text-brand-text mt-2 mb-0">
          {ing.estado === 'aprobado' ? 'Aprobó' : 'Lo había aprobado'} <strong>{ing.aprobacion.por}</strong> · {fecha(ing.aprobacion.en)}
        </p>
      )}
      {ing.estado === 'revisar' && historial[0]?.cambios?.[0] && <p className="text-[13px] text-amber-800 mt-2 mb-0">{historial[0].cambios[0]}</p>}
      {cambioDeKit && (
        <p className="text-[13px] text-amber-800 mt-2 mb-0">
          Cambió el kit frente al diseño aprobado (Kit {ing.kitCodigo || 'a la medida'}). Si guarda la cotización así, Ingeniería tendrá que revisarla de nuevo.
        </p>
      )}

      {ing.precio?.contado > 0 && (
        <p className="text-[13px] text-[#1E2A40] mt-3 mb-0" data-testid="precio-revision">
          Precio de Ingeniería: <strong>{pesos(ing.precio.contado)}</strong> de contado, <strong>{pesos(ing.precio.credito)}</strong> a crédito.
        </p>
      )}
      {Array.isArray(ing.cambios) && ing.cambios.length > 0 && (
        <>
          <p className="text-xs font-semibold text-brand-text mt-3 mb-1">Qué cambió frente a la cotización</p>
          <ul className="text-[13px] text-brand-text m-0 pl-5">{ing.cambios.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </>
      )}
      {Array.isArray(ing.equipos) && ing.equipos.length > 0 && (
        <>
          <p className="text-xs font-semibold text-brand-text mt-3 mb-1">Equipos que se van a instalar</p>
          <ul className="text-[13px] text-brand-text m-0 pl-5">{ing.equipos.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </>
      )}
      {ing.materiales?.parametros?.armado?.grupos?.length > 0 && (
        <details className="mt-3" data-testid="armado-asesor">
          <summary className="cursor-pointer text-[12.5px] font-semibold text-brand-blue">Ver cómo quedan los paneles en el techo</summary>
          <div className="mt-2">
            <ArmadoPaneles armado={ing.materiales.parametros.armado} techo={ing.materiales.parametros.techo} />
          </div>
        </details>
      )}
      {ing.notas && (
        <>
          <p className="text-xs font-semibold text-brand-text mt-3 mb-1">Notas de Ingeniería</p>
          <p className="text-[13px] text-brand-text m-0 whitespace-pre-line">{ing.notas}</p>
        </>
      )}
      {historial.length > 0 && (
        <details className="text-xs mt-3">
          <summary className="cursor-pointer text-brand-blue">Historial de revisiones ({historial.length})</summary>
          <ul className="m-0 mt-1 pl-4">
            {historial.map((h, i) => (
              <li key={i}><strong>{(ESTADOS[h.estado] || ESTADOS.borrador).texto.replace('✓ ', '')}</strong> · {h.por} · {fecha(h.en)}{h.cambios?.length ? ` — ${h.cambios.join('; ')}` : ''}</li>
            ))}
          </ul>
        </details>
      )}
      {ing.estado === 'aprobado' && (
        <p className="text-xs text-brand-muted mt-3 mb-0">El precio sigue siendo el de la cotización. Si los cambios de Ingeniería lo afectan, consulte con Preventa.</p>
      )}
    </section>
  );
}
