'use client';

import { useState } from 'react';
import { CONDICIONES, SECCIONES, nuevoId, valorTexto } from '../../lib/hoja-vida';
import { Boton, n } from './comun';

const TARJETAS = new Set(['inversores', 'baterias', 'paneles']);

function Entrada({ def, valor, onCambio, etiqueta }) {
  const [campo, texto, tipo] = def;
  const aria = etiqueta || texto;
  if (tipo === 'condicion')
    return (
      <select className="campo !py-1.5 !px-2 !text-[13px]" aria-label={aria} value={valor || 'nuevo'} onChange={e => onCambio(e.target.value)}>
        {Object.entries(CONDICIONES).map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </select>
    );
  if (tipo === 'sino')
    return (
      <select
        className="campo !py-1.5 !px-2 !text-[13px]"
        aria-label={aria}
        value={valor === true ? 'si' : valor === false ? 'no' : ''}
        onChange={e => onCambio(e.target.value === 'si' ? true : e.target.value === 'no' ? false : null)}
      >
        <option value="">—</option>
        <option value="si">Sí</option>
        <option value="no">No</option>
      </select>
    );
  return (
    <input
      className="campo !py-1.5 !px-2 !text-[13px]"
      aria-label={aria}
      inputMode={tipo === 'numero' ? 'decimal' : undefined}
      type={tipo === 'fecha' ? 'date' : 'text'}
      value={valor ?? ''}
      onChange={e => onCambio(tipo === 'numero' ? (e.target.value === '' ? null : e.target.value) : e.target.value)}
      data-campo={campo}
    />
  );
}

// Los números se guardan como número (y no como texto) para comparar bien en el historial
function normalizar(seccion, fila) {
  const out = { ...fila };
  for (const [k, , tipo] of SECCIONES[seccion].campos) {
    if (tipo === 'numero' && out[k] !== undefined) out[k] = out[k] === null || out[k] === '' ? null : n(out[k]);
    if (typeof out[k] === 'string' && tipo !== 'fecha') out[k] = out[k].trim() === '' ? null : out[k].trim();
  }
  return out;
}

/**
 * Una sección de equipos: ver y, con permiso, editar.
 * valor: lista (o un objeto para "paneles"). onGuardar(nuevoValor) resuelve el flujo de observación.
 */
export default function SeccionEquipos({ seccion, valor, editable, onGuardar, vacio, resaltarVacios = [] }) {
  const def = SECCIONES[seccion];
  const esObjeto = seccion === 'paneles';
  const [borrador, setBorrador] = useState(null);
  const editando = borrador !== null;
  const filas = esObjeto ? [valor || {}] : valor || [];
  const enUso = editando ? (esObjeto ? [borrador] : borrador) : filas;
  const campos = def.campos.filter(c => c[0] !== 'path');

  const cambiar = (i, k, v) =>
    setBorrador(b => (esObjeto ? { ...b, [k]: v } : b.map((f, j) => (j === i ? { ...f, [k]: v } : f))));
  const agregar = () => {
    const ultimo = borrador[borrador.length - 1] || {};
    const base = { id: nuevoId(), condicion: 'nuevo' };
    if (seccion === 'strings') Object.assign(base, { n: (Number(ultimo.n) || borrador.length) + 1, inversor: ultimo.inversor ?? 1, mppt: ultimo.mppt ?? 1 });
    if (seccion === 'seriales') Object.assign(base, { string: ultimo.string ?? 1 });
    if (seccion === 'inversores' || seccion === 'baterias') Object.assign(base, { marca: ultimo.marca, modelo: ultimo.modelo, garantia_anos: ultimo.garantia_anos, ...(seccion === 'baterias' ? { tension_v: ultimo.tension_v, ah: ultimo.ah, kwh: ultimo.kwh, tecnologia: ultimo.tecnologia, ciclos: 0 } : { potencia_kw: ultimo.potencia_kw }) });
    setBorrador(b => [...b, base]);
  };
  const guardar = async () => {
    const nuevo = esObjeto ? normalizar(seccion, borrador) : borrador.map(f => normalizar(seccion, f));
    const ok = await onGuardar(nuevo);
    if (ok !== false) setBorrador(null);
  };
  const vacioCampo = (f, k) => resaltarVacios.includes(k) && (f[k] === null || f[k] === undefined || String(f[k]).trim() === '');

  return (
    <div data-testid={`seccion-${seccion}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="text-[14px] font-bold text-[#1E2A40] m-0">
          {def.titulo}
          {!esObjeto && <span className="ml-2 text-[12px] font-normal text-brand-muted">{filas.length}</span>}
        </h3>
        {editable && !editando && (
          <Boton onClick={() => setBorrador(esObjeto ? { ...(valor || {}) } : JSON.parse(JSON.stringify(filas)))} aria-label={`Editar ${def.titulo.toLowerCase()}`}>
            Editar
          </Boton>
        )}
      </div>

      {!editando && !esObjeto && !filas.length && <p className="text-[13px] text-brand-muted m-0">{vacio || 'Sin registros.'}</p>}

      {(editando || filas.length > 0 || esObjeto) &&
        (TARJETAS.has(seccion) ? (
          <div className={`grid gap-3 ${esObjeto ? '' : 'sm:grid-cols-2'}`}>
            {enUso.map((f, i) => (
              <div key={f.id || i} className="rounded-xl border border-[#E3E8F0] p-3">
                {!esObjeto && (
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[12.5px] font-bold text-[#1E2A40]">
                      {def.singular} {i + 1}
                    </span>
                    {editando && (
                      <button type="button" className="text-[12px] font-semibold text-[#9A2A0E]" onClick={() => setBorrador(b => b.filter((_, j) => j !== i))}>
                        Quitar
                      </button>
                    )}
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 m-0">
                  {campos.filter(c => editando || resaltarVacios.includes(c[0]) || !(f[c[0]] === null || f[c[0]] === undefined || f[c[0]] === '')).map(c => (
                    <div key={c[0]} className={c[0] === 'modelo' || c[0] === 'serial' ? 'col-span-2' : ''}>
                      <dt className="text-[11.5px] text-brand-muted">{c[1]}</dt>
                      <dd className={`m-0 text-[13px] ${vacioCampo(f, c[0]) && !editando ? 'text-[#9A6400] font-semibold' : 'text-[#1E2A40]'}`}>
                        {editando ? (
                          <Entrada def={c} valor={f[c[0]]} onCambio={v => cambiar(i, c[0], v)} etiqueta={esObjeto ? `Paneles: ${c[1]}` : `${def.singular} ${i + 1}: ${c[1]}`} />
                        ) : vacioCampo(f, c[0]) ? (
                          'Falta'
                        ) : (
                          valorTexto(seccion, c[0], f[c[0]]).replace('(vacío)', '—')
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="tabla">
              <thead>
                <tr>
                  {campos.map(c => (
                    <th key={c[0]} className="whitespace-nowrap">
                      {c[1]}
                    </th>
                  ))}
                  {editando && <th className="w-10" aria-label="Quitar" />}
                </tr>
              </thead>
              <tbody>
                {enUso.map((f, i) => (
                  <tr key={f.id || i}>
                    {campos.map(c => (
                      <td key={c[0]} className={`${editando ? 'min-w-[90px]' : ''} ${c[0] === 'serial' || c[0] === 'tipo' ? 'min-w-[150px]' : ''}`}>
                        {editando ? (
                          <Entrada def={c} valor={f[c[0]]} onCambio={v => cambiar(i, c[0], v)} etiqueta={`${def.singular} ${i + 1}: ${c[1]}`} />
                        ) : vacioCampo(f, c[0]) ? (
                          <span className="text-[#9A6400] font-semibold">Falta</span>
                        ) : (
                          valorTexto(seccion, c[0], f[c[0]]).replace('(vacío)', '—')
                        )}
                      </td>
                    ))}
                    {editando && (
                      <td>
                        <button type="button" aria-label={`Quitar ${def.singular.toLowerCase()} ${i + 1}`} className="text-[#9A2A0E] text-lg leading-none px-1" onClick={() => setBorrador(b => b.filter((_, j) => j !== i))}>
                          ×
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {editando && (
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
          {!esObjeto ? (
            <Boton onClick={agregar}>+ Agregar {def.singular.toLowerCase()}</Boton>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Boton variante="fantasma" onClick={() => setBorrador(null)}>
              Cancelar
            </Boton>
            <Boton variante="primario" onClick={guardar}>
              Guardar {def.titulo.toLowerCase()}
            </Boton>
          </div>
        </div>
      )}
    </div>
  );
}
