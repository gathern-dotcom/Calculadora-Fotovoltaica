'use client';

import { useMemo, useState } from 'react';
import { CATEGORIAS } from '../lib/lista-precios';

const pesos = v => (v === null || v === undefined ? '—' : `$${Math.round(v).toLocaleString('es-CO')}`);
const numero = v => {
  const x = Number(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(x) ? x : null;
};

/**
 * Material medido en campo (como lo mandan los técnicos al grupo) frente a lo que el precio ya considera.
 * valor: salida de valorarMaterial (detalle con item, unitario y total por línea).
 */
export default function MaterialPedido({ texto, onTexto, deVisita, valor, precios, considerado, onLinea, onAgregar }) {
  const [agregando, setAgregando] = useState(null); // { i, descripcion, categoria, precio }
  const [estado, setEstado] = useState(null);
  const opciones = useMemo(
    () =>
      (precios || [])
        .filter(p => p.activo !== false && Number(p.precio_iva ?? p.precio) > 0)
        .sort((a, b) => String(a.categoria).localeCompare(String(b.categoria)) || String(a.descripcion).localeCompare(String(b.descripcion))),
    [precios]
  );

  const guardarNuevo = async () => {
    const precio = numero(agregando.precio);
    if (!agregando.descripcion.trim() || !(precio > 0)) {
      setEstado({ tipo: 'error', texto: 'Escriba la descripción y el precio con IVA.' });
      return;
    }
    setEstado({ tipo: 'trabajando', texto: 'Guardando…' });
    const r = await onAgregar(agregando.i, { descripcion: agregando.descripcion.trim(), categoria: agregando.categoria, precioIva: precio });
    if (r?.error) setEstado({ tipo: 'error', texto: r.error });
    else {
      setEstado({ tipo: 'ok', texto: `${r.codigo} agregado a la lista de precios.` });
      setAgregando(null);
    }
  };

  return (
    <div className="mt-6 pt-5 border-t border-[#EDF1F6]" data-testid="material-pedido">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[14px] font-bold text-[#1E2A40] m-0">Material pedido en campo</h3>
        {deVisita && deVisita.trim() !== texto.trim() && (
          <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={() => onTexto(deVisita)}>Usar el de la visita</button>
        )}
      </div>
      <p className="text-[12.5px] text-brand-muted mt-1 mb-2 max-w-[70ch]">
        Pegue la lista como la mandan al grupo de viabilidades. El precio ya considera {pesos(considerado)} de otros materiales; si lo medido pasa, se cobra el exceso con el margen.
      </p>
      <textarea
        className="campo min-h-[120px] font-normal"
        aria-label="Material pedido"
        value={texto}
        placeholder={'90m... fotovoltaico rojo\n45m... cable ac #8 blanco\n2.... breaker de 40 amp 2 polos\n7 tubos 1 1/4 sch 40'}
        onChange={e => onTexto(e.target.value)}
      />

      {valor && valor.detalle.length > 0 && (
        <>
          <div className="overflow-x-auto mt-3">
            <table className="tabla">
              <thead>
                <tr><th>Pedido</th><th className="w-20">Cant.</th><th>Ítem de la lista de precios</th><th className="text-right">Valor</th></tr>
              </thead>
              <tbody>
                {valor.detalle.map((l, i) => (
                  <tr key={i} className={!l.item || l.cantidad === null ? 'bg-[#FFF8E1]' : ''}>
                    <td className="text-[12px] text-brand-muted max-w-[14rem]">{l.linea}</td>
                    <td>
                      <input className="campo !py-1 !px-2 !text-[12.5px]" inputMode="decimal" aria-label={`Cantidad: ${l.linea}`}
                        value={l.cantidad ?? ''} placeholder="?"
                        onChange={e => onLinea(i, { cantidad: e.target.value === '' ? null : numero(e.target.value) })} />
                    </td>
                    <td>
                      <select className="campo !py-1 !px-2 !text-[12.5px]" aria-label={`Ítem: ${l.linea}`} value={l.codigo || ''}
                        onChange={e => {
                          if (e.target.value === '__nuevo') {
                            setEstado(null);
                            setAgregando({ i, descripcion: l.descripcion, categoria: 'Protecciones', precio: '' });
                          } else onLinea(i, { codigo: e.target.value || null, aprender: true });
                        }}>
                        <option value="">Sin precio</option>
                        {opciones.map(p => <option key={p.codigo} value={p.codigo}>{p.descripcion} ({pesos(p.precio_iva ?? p.precio)})</option>)}
                        <option value="__nuevo">+ Agregar a la lista de precios…</option>
                      </select>
                      {l.como === 'parecido' && <span className="block text-[11px] text-brand-muted mt-0.5">Reconocido por parecido: confírmelo</span>}
                      {l.esCableFv && <span className="block text-[11px] text-brand-muted mt-0.5">Cable FV: solo cuenta lo que pase del diseño</span>}
                    </td>
                    <td className="text-right whitespace-nowrap">{l.total === null ? <span className="text-amber-700">pendiente</span> : pesos(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {agregando && (
            <div className="mt-3 rounded-xl bg-[#F4F6FA] p-3 grid grid-cols-1 sm:grid-cols-[1fr_160px_150px_auto] gap-2 items-end" data-testid="agregar-material">
              <label className="etiqueta">Descripción
                <input className="campo" value={agregando.descripcion} onChange={e => setAgregando(a => ({ ...a, descripcion: e.target.value }))} />
              </label>
              <label className="etiqueta">Categoría
                <select className="campo" value={agregando.categoria} onChange={e => setAgregando(a => ({ ...a, categoria: e.target.value }))}>
                  {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="etiqueta">Precio con IVA
                <input className="campo" inputMode="numeric" aria-label="Precio con IVA" value={agregando.precio} onChange={e => setAgregando(a => ({ ...a, precio: e.target.value }))} />
              </label>
              <div className="flex gap-2">
                <button type="button" className="px-3 py-2 rounded-lg text-[13px] font-semibold bg-brand-blue text-white" onClick={guardarNuevo}>Agregar</button>
                <button type="button" className="px-2 py-2 text-[13px] font-semibold text-brand-muted" onClick={() => setAgregando(null)}>Cancelar</button>
              </div>
            </div>
          )}
          {estado && <p role="status" className={`text-[12.5px] mt-2 mb-0 ${estado.tipo === 'error' ? 'text-brand-danger' : estado.tipo === 'ok' ? 'text-brand-success' : 'text-brand-muted'}`}>{estado.texto}</p>}

          <div className="mt-3 rounded-xl px-4 py-3 text-[13px] bg-[#F4F6FA]" data-testid="resumen-material">
            Material medido: <strong className="cifra">{pesos(valor.medido)}</strong>
            {valor.cableExtra > 0 && <span className="text-brand-muted"> (incluye {pesos(valor.cableExtra)} de cable fotovoltaico adicional)</span>}
            . Considerado en el precio: {pesos(valor.considerado)}.{' '}
            {valor.extra > 0
              ? <strong className="text-[#9A2A0E]">Supera en {pesos(valor.extra)}: se suma al precio con el margen.</strong>
              : <strong className="text-[#0B5E3B]">No supera lo considerado.</strong>}
            {valor.pendientes.length > 0 && (
              <span className="block text-amber-700 mt-1">
                {valor.pendientes.length} {valor.pendientes.length === 1 ? 'línea queda' : 'líneas quedan'} sin precio o sin cantidad: el valor medido queda corto hasta completarlas.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
