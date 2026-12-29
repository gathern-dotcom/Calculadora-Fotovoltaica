'use client';

import { useState } from 'react';
import { FALLAS, TIPOS_INTERVENCION, fechaCorta } from '../../lib/hoja-vida';
import { importarHojaExcel } from '../../lib/hojas-vida-datos';
import { Aviso, Boton, Ventana } from './comun';

const MARCAS = {
  panel: ['Luxen'],
  inversor: ['Sosen', 'FOC Energy', 'Deye'],
  bateria: ['FOC Energy']
};
const TIPOS_SISTEMA = ['Híbrido (con red)', 'Aislado (sin red)', 'On-grid (sin baterías)'];

function CampoMarca({ id, etiqueta, opciones, valor, onCambio }) {
  return (
    <label className="etiqueta !text-[12px]">
      {etiqueta}
      <input className="campo !py-1.5 !text-[13px]" list={id} value={valor || ''} placeholder="Elija o escriba" onChange={e => onCambio(e.target.value)} />
      <datalist id={id}>
        {opciones.map(o => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </label>
  );
}

function Marcas({ prefijo, m, onCambio, conBaterias = true }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <CampoMarca id={`${prefijo}-p`} etiqueta="Marca de paneles" opciones={MARCAS.panel} valor={m.panel} onCambio={v => onCambio({ ...m, panel: v })} />
      <CampoMarca id={`${prefijo}-i`} etiqueta="Marca del inversor" opciones={MARCAS.inversor} valor={m.inversor} onCambio={v => onCambio({ ...m, inversor: v })} />
      <label className="etiqueta !text-[12px]">
        Modelo del inversor
        <input className="campo !py-1.5 !text-[13px]" value={m.modeloInversor || ''} placeholder="Ej.: 10 kW 48 V" onChange={e => onCambio({ ...m, modeloInversor: e.target.value })} />
      </label>
      {conBaterias && <CampoMarca id={`${prefijo}-b`} etiqueta="Marca de baterías" opciones={MARCAS.bateria} valor={m.bateria} onCambio={v => onCambio({ ...m, bateria: v })} />}
    </div>
  );
}

const resumen = d =>
  [
    d.paneles.cantidad ? `${d.paneles.cantidad} paneles${d.paneles.potencia_w ? ` de ${d.paneles.potencia_w} W` : ''}` : null,
    `${d.strings.length} strings`,
    `${d.inversores.length} ${d.inversores.length === 1 ? 'inversor' : 'inversores'}`,
    `${d.baterias.length} baterías`,
    `${d.estructura.length} ítems de estructura`,
    `${d.cableado.length} de cableado`,
    `${d.seriales.length} seriales`,
    `${d.intervenciones.length} intervenciones`,
    d.imagenes.length ? `${d.imagenes.length} foto(s)` : null
  ]
    .filter(Boolean)
    .join(' · ');

export default function ImportarExcel({ clientesExistentes = [], onCerrar, onListo }) {
  const [items, setItems] = useState([]); // { clave, archivo, datos, marcas, incluir, error, abierto, resultado }
  const [leyendo, setLeyendo] = useState(false);
  const [todos, setTodos] = useState({ panel: '', inversor: '', bateria: '', modeloInversor: '' });
  const [importando, setImportando] = useState(null); // { hecho, total }
  const [terminado, setTerminado] = useState(false);

  const leer = async files => {
    setLeyendo(true);
    const { leerHojaVidaExcel, erroresPendientes } = await import('../../lib/importar-hoja-excel');
    const nuevos = [];
    for (const f of files) {
      const clave = `${f.name}-${f.size}`;
      if (items.some(x => x.clave === clave)) continue;
      try {
        const datos = leerHojaVidaExcel(await f.arrayBuffer(), { archivo: f.name, clientesExistentes });
        const duplicado = datos.avisos.some(a => a.texto.startsWith('Ya existe una hoja de vida'));
        nuevos.push({ clave, archivo: f.name, datos, marcas: { ...todos }, incluir: !duplicado, abierto: erroresPendientes(datos).length > 0 || duplicado });
      } catch (err) {
        nuevos.push({ clave, archivo: f.name, error: err.message, incluir: false });
      }
    }
    setItems(xs => [...xs, ...nuevos]);
    setLeyendo(false);
  };

  const cambiar = (clave, fn) => setItems(xs => xs.map(x => (x.clave === clave ? fn(x) : x)));
  const cambiarDatos = (clave, cambios) => cambiar(clave, x => ({ ...x, datos: { ...x.datos, ...cambios } }));
  const cambiarIv = (clave, id, cambios) =>
    cambiar(clave, x => ({ ...x, datos: { ...x.datos, intervenciones: x.datos.intervenciones.map(i => (i.id === id ? { ...i, ...cambios } : i)) } }));

  const pendientesDe = x => {
    if (!x.datos) return [];
    const e = [];
    if (!x.datos.cliente?.trim()) e.push('Falta el nombre del cliente.');
    if (!x.datos.fecha_instalacion) e.push('Falta la fecha de instalación.');
    for (const i of x.datos.intervenciones.filter(i => i.importar)) {
      if (!i.fecha) e.push(`Intervención "${i.observacion}": fecha no válida.`);
      else if (x.datos.fecha_instalacion && i.fecha < x.datos.fecha_instalacion) e.push(`Intervención "${i.observacion}": fecha anterior a la instalación.`);
    }
    return e;
  };
  const elegidos = items.filter(x => x.incluir && x.datos && !x.resultado);
  const conErrores = elegidos.filter(x => pendientesDe(x).length);

  const importar = async () => {
    if (conErrores.length) {
      setItems(xs => xs.map(x => (conErrores.includes(x) ? { ...x, abierto: true } : x)));
      return;
    }
    const { aplicarMarcas } = await import('../../lib/importar-hoja-excel');
    setImportando({ hecho: 0, total: elegidos.length });
    for (const [n, x] of elegidos.entries()) {
      const datos = aplicarMarcas(x.datos, {
        panel: x.marcas.panel || null,
        inversor: x.marcas.inversor || null,
        bateria: x.marcas.bateria || null,
        modeloInversor: x.marcas.modeloInversor || null
      });
      let resultado;
      try {
        resultado = await importarHojaExcel({ ...datos, cliente: datos.cliente.trim() });
      } catch (err) {
        resultado = { error: err.message };
      }
      cambiar(x.clave, y => ({ ...y, resultado, abierto: false }));
      setImportando({ hecho: n + 1, total: elegidos.length });
    }
    setImportando(null);
    setTerminado(true);
  };

  const importadas = items.filter(x => x.resultado?.id && !x.resultado.error).length;

  return (
    <Ventana titulo="Importar hojas de vida desde Excel" onCerrar={() => (terminado ? onListo() : onCerrar())} ancho="max-w-4xl" data-testid="ventana-importar">
      <p className="text-[13px] text-brand-muted mt-0 mb-3">
        Formato IF-HV-FO-001 versión 1.2. Los archivos se leen en este navegador; nada se guarda hasta que pulse Importar. Cada hoja queda con la instalación cerrada y en el historial como importada.
      </p>

      {!terminado && (
        <label className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#C9D6EC] bg-[#F7F9FC] px-4 py-6 text-center cursor-pointer">
          <span className="text-[14px] font-semibold text-brand-blue">{leyendo ? 'Leyendo…' : items.length ? '+ Agregar más archivos' : 'Elegir los archivos de Excel'}</span>
          <span className="text-[12px] text-brand-muted">Puede elegir varios a la vez (.xlsx)</span>
          <input
            type="file"
            multiple
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Archivos de Excel de hojas de vida"
            onChange={e => {
              const fs = [...(e.target.files || [])];
              e.target.value = '';
              if (fs.length) leer(fs);
            }}
          />
        </label>
      )}

      {items.length > 1 && !terminado && (
        <div className="mt-4 rounded-xl bg-[#F4F6FA] p-3">
          <p className="text-[12.5px] font-semibold text-[#3A4558] m-0 mb-2">El Excel no trae las marcas; con ellas se calculan las garantías. Si son las mismas para todos:</p>
          <Marcas prefijo="todos" m={todos} onCambio={setTodos} />
          <Boton className="mt-2" onClick={() => setItems(xs => xs.map(x => (x.datos ? { ...x, marcas: { ...todos } } : x)))}>
            Aplicar estas marcas a todos
          </Boton>
        </div>
      )}

      <ul className="list-none m-0 p-0 mt-4 space-y-3">
        {items.map(x => {
          const pend = pendientesDe(x);
          const d = x.datos;
          return (
            <li key={x.clave} className={`rounded-xl border ${x.resultado?.error || x.error ? 'border-[#F0C2B3]' : x.resultado ? 'border-[#A9DFC2]' : 'border-[#E3E8F0]'} bg-white`} data-testid="archivo-importar">
              <div className="flex flex-wrap items-center gap-3 px-3.5 py-3">
                {!x.resultado && d && (
                  <input type="checkbox" aria-label={`Importar ${x.archivo}`} checked={x.incluir} onChange={e => cambiar(x.clave, y => ({ ...y, incluir: e.target.checked }))} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-[#1E2A40] truncate">{d?.cliente || x.archivo}</div>
                  <div className="text-[12px] text-brand-muted truncate">
                    {x.archivo}
                    {d ? ` · ${resumen(d)}` : ''}
                  </div>
                </div>
                {x.resultado ? (
                  x.resultado.error ? (
                    <span className="text-[12.5px] font-semibold text-[#9A2A0E]">Con problemas</span>
                  ) : (
                    <span className="text-[12.5px] font-semibold text-[#0B5E3B]">✓ Importada</span>
                  )
                ) : x.error ? (
                  <span className="text-[12.5px] font-semibold text-[#9A2A0E]">No se pudo leer</span>
                ) : pend.length && x.incluir ? (
                  <span className="text-[12.5px] font-semibold text-[#9A2A0E]">{pend.length} por corregir</span>
                ) : (
                  <span className="text-[12.5px] text-brand-muted">{x.incluir ? 'Lista' : 'No se importará'}</span>
                )}
                {d && !x.resultado && (
                  <button type="button" className="text-[12.5px] font-semibold text-brand-blue" aria-expanded={!!x.abierto} onClick={() => cambiar(x.clave, y => ({ ...y, abierto: !y.abierto }))}>
                    {x.abierto ? 'Cerrar revisión' : 'Revisar'}
                  </button>
                )}
              </div>
              {x.error && <p className="text-[12.5px] text-[#9A2A0E] m-0 px-3.5 pb-3">{x.error}</p>}
              {x.resultado?.error && <p className="text-[12.5px] text-[#9A2A0E] m-0 px-3.5 pb-3">{x.resultado.error}</p>}

              {d && x.abierto && !x.resultado && (
                <div className="border-t border-[#EDF1F6] px-3.5 py-3 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="etiqueta !text-[12px] col-span-2 sm:col-span-1">
                      Cliente
                      <input className="campo !py-1.5 !text-[13px]" value={d.cliente || ''} onChange={e => cambiarDatos(x.clave, { cliente: e.target.value })} />
                    </label>
                    <label className="etiqueta !text-[12px]">
                      Municipio
                      <input className="campo !py-1.5 !text-[13px]" value={d.ubicacion || ''} onChange={e => cambiarDatos(x.clave, { ubicacion: e.target.value })} />
                    </label>
                    <label className="etiqueta !text-[12px]">
                      Fecha de instalación
                      <input type="date" className="campo !py-1.5 !text-[13px]" value={d.fecha_instalacion || ''} onChange={e => cambiarDatos(x.clave, { fecha_instalacion: e.target.value || null })} />
                    </label>
                    <label className="etiqueta !text-[12px]">
                      Tipo de sistema
                      <select className="campo !py-1.5 !text-[13px]" value={d.tipo_sistema || ''} onChange={e => cambiarDatos(x.clave, { tipo_sistema: e.target.value })}>
                        {TIPOS_SISTEMA.map(t => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Marcas prefijo={x.clave} m={x.marcas} conBaterias={d.baterias.length > 0} onCambio={m => cambiar(x.clave, y => ({ ...y, marcas: m }))} />

                  {/* Los problemas de fechas de intervenciones se muestran (y corrigen) en su fila de la tabla */}
                  {d.avisos.some(a => !a.texto.startsWith('Intervención de la fila')) && (
                    <ul className="list-none m-0 p-0 space-y-1">
                      {d.avisos.filter(a => !a.texto.startsWith('Intervención de la fila')).map((a, i) => (
                        <li key={i} className={`text-[12.5px] rounded-lg px-2.5 py-1.5 ${a.nivel === 'error' ? 'bg-[#FDECE7] text-[#9A2A0E]' : a.nivel === 'alerta' ? 'bg-[#FFF4D6] text-[#6B4200]' : 'bg-[#F4F6FA] text-[#3A4558]'}`}>
                          {a.texto}
                        </li>
                      ))}
                    </ul>
                  )}

                  {d.intervenciones.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="tabla">
                        <thead>
                          <tr>
                            <th>Importar</th>
                            <th>Fecha</th>
                            <th>Tipo</th>
                            <th>Observación</th>
                            <th>Falló</th>
                            <th>Quedó resuelta</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.intervenciones.map(i => {
                            const mal = i.importar && (!i.fecha || (d.fecha_instalacion && i.fecha < d.fecha_instalacion));
                            return (
                              <tr key={i.id} className={mal ? 'bg-[#FDF3EF]' : ''}>
                                <td>
                                  <input type="checkbox" aria-label={`Importar intervención ${i.observacion}`} checked={i.importar} onChange={e => cambiarIv(x.clave, i.id, { importar: e.target.checked })} />
                                </td>
                                <td>
                                  <input
                                    type="date"
                                    className={`campo !py-1 !px-2 !text-[12.5px] !w-[140px] ${mal ? '!border-[#E2A08A]' : ''}`}
                                    aria-label={`Fecha de la intervención ${i.observacion}`}
                                    value={i.fecha || ''}
                                    onChange={e => cambiarIv(x.clave, i.id, { fecha: e.target.value || null })}
                                  />
                                  {mal && <div className="text-[11.5px] text-[#9A2A0E] mt-0.5">{!i.fecha ? 'Fecha no válida' : `Antes de la instalación (${fechaCorta(d.fecha_instalacion)})`}</div>}
                                </td>
                                <td>{TIPOS_INTERVENCION[i.tipo]}</td>
                                <td className="min-w-[160px]">{i.observacion}</td>
                                <td>
                                  {i.fallo ? (i.que_fallo || []).map(c => FALLAS[c] || c).join(', ') : 'No'}
                                  {i.sistema_apagado ? ' · se apagó' : ''}
                                </td>
                                <td>
                                  {i.fallo ? (
                                    <input type="checkbox" aria-label={`Resuelta: ${i.observacion}`} checked={i.resuelta} onChange={e => cambiarIv(x.clave, i.id, { resuelta: e.target.checked })} />
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <p className="text-[11.5px] text-brand-muted mt-1 mb-0">El Excel no dice si las fallas quedaron resueltas: desmarque las que sigan pendientes.</p>
                    </div>
                  )}
                </div>
              )}
              {x.resultado?.id && (
                <div className="px-3.5 pb-3">
                  <button type="button" className="text-[12.5px] font-semibold text-brand-blue" onClick={() => onListo(x.resultado.id)}>
                    Abrir la hoja de vida
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-0 bg-white pt-3 mt-4 border-t border-[#EDF1F6] flex flex-wrap items-center justify-between gap-2">
        <div className="text-[12.5px]" aria-live="polite">
          {importando ? (
            <span className="text-brand-muted">
              Importando {importando.hecho} de {importando.total}…
            </span>
          ) : terminado ? (
            <span className="text-[#0B5E3B] font-semibold">
              Listo: {importadas} {importadas === 1 ? 'hoja de vida importada' : 'hojas de vida importadas'}.
            </span>
          ) : conErrores.length ? (
            <span className="text-[#9A2A0E]">
              {conErrores.length} archivo(s) con datos por corregir: corrija las fechas marcadas o no importe esas intervenciones.
            </span>
          ) : elegidos.length ? (
            <span className="text-brand-muted">{elegidos.length} archivo(s) listos para importar.</span>
          ) : null}
        </div>
        <div className="flex gap-2 ml-auto">
          {terminado ? (
            <Boton variante="primario" onClick={() => onListo()}>
              Ver las hojas de vida
            </Boton>
          ) : (
            <>
              <Boton variante="fantasma" onClick={onCerrar}>
                Cancelar
              </Boton>
              <Boton variante="primario" onClick={importar} disabled={!!importando || !elegidos.length}>
                Importar {elegidos.length || ''} {elegidos.length === 1 ? 'hoja de vida' : 'hojas de vida'}
              </Boton>
            </>
          )}
        </div>
      </div>
      {items.some(x => x.datos?.avisos.some(a => a.texto.startsWith('Ya existe'))) && !terminado && (
        <div className="mt-3">
          <Aviso nivel="alerta">Los archivos de clientes que ya tienen hoja de vida quedan sin marcar. Márquelos solo si son otro sistema.</Aviso>
        </div>
      )}
    </Ventana>
  );
}
