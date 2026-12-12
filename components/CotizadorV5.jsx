'use client';

import { useState } from 'react';
import { apiFetch } from '../lib/api';
import { SERVICIOS, TIPO_AISLADO, TIPO_HIBRIDO, equipoV5, pasosDescuento, precioOferta, resumenEquipos } from '../lib/motor-v5';

const $ = v => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `$${Number(v).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`);
const num = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = v => `${(Number(v || 0) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const INPUT = 'w-full border border-border rounded-lg px-2.5 py-1.5 text-sm bg-[#FFFDE7] focus:outline-none focus:border-brand-blue';
const SELECT = INPUT;

export default function CotizadorV5({
  entrada,
  setEntrada,
  oferta,
  setOferta,
  resultado,
  kitCotizado,
  precio,
  portafolio,
  onSave,
  onViability,
  onCard,
  onReset,
  saveStatus
}) {
  const [aiText, setAiText] = useState('');
  const [aiStatus, setAiStatus] = useState(null);

  const set = (k, v) => setEntrada(e => ({ ...e, [k]: v }));
  const setMes = (i, v) => setEntrada(e => ({ ...e, meses: e.meses.map((m, j) => (j === i ? v : m)) }));
  const setEquipo = (i, k, v) => setEntrada(e => ({ ...e, equipos: e.equipos.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const setOf = (k, v) => setOferta(o => ({ ...o, [k]: v }));

  const analizarConIA = async () => {
    if (!aiText.trim()) return;
    setAiStatus({ type: 'muted', message: 'Analizando…' });
    try {
      const resp = await apiFetch('/api/analyze-equipment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: aiText })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Error desconocido');
      if (!data.equipos?.length) throw new Error('La IA no encontró equipos en el texto.');
      const nuevos = data.equipos.map(eq =>
        equipoV5({ name: eq.equipo || '', power: eq.potencia_w || 0, qty: eq.cantidad || 1, hours: eq.horas_dia || 0, hp: eq.hp || 0 })
      );
      setEntrada(e => ({ ...e, equipos: [...e.equipos, ...nuevos] }));
      setAiStatus({ type: 'success', message: `Se agregaron ${nuevos.length} equipo(s). Complete las horas de noche, si funcionan al mismo tiempo y si tienen motor.` });
      setAiText('');
    } catch (err) {
      setAiStatus({ type: 'danger', message: err.message });
    }
  };

  if (portafolio.cargando) return <Contenedor><p className="text-sm text-brand-muted">Cargando portafolio 2027…</p></Contenedor>;
  if (portafolio.error) {
    return (
      <Contenedor>
        <div className="card">
          <p className="text-sm text-brand-danger m-0">No se pudo cargar el portafolio: {portafolio.error}</p>
          <button type="button" onClick={portafolio.recargar} className="mt-3 text-sm font-semibold text-brand-blue">Reintentar</button>
        </div>
      </Contenedor>
    );
  }

  const r = resultado;
  const aislado = entrada.tipoSistema === TIPO_AISLADO;
  const eq = resumenEquipos(entrada.equipos);
  const kitsOrdenados = r.kits;
  const iTec = r.indices.tecnico;
  const kitDisponible = kitCotizado?.disponible;
  const kitCubre = kitCotizado ? kitsOrdenados.findIndex(k => k.codigo === kitCotizado.codigo) + 1 >= iTec : false;
  const pasos = kitCotizado ? pasosDescuento(kitCotizado.descuento_max) : [0];

  return (
    <Contenedor>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-brand-text m-0">Dimensionamiento y cotización · Portafolio 2027</h1>
          <p className="text-xs text-brand-muted m-0 mt-1">
            Diligencie las celdas amarillas. Resultado preliminar: el kit final lo define el experto técnico tras la visita.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* ============ ENTRADAS ============ */}
        <div className="space-y-5">
          <section className="card">
            <h2 className="section-title">1. Sistema</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Campo label="Tipo de sistema" ayuda="Aislado: sin red. Híbrido: con red y baterías de respaldo.">
                <select className={SELECT} value={entrada.tipoSistema} onChange={e => set('tipoSistema', e.target.value)}>
                  <option>{TIPO_AISLADO}</option>
                  <option>{TIPO_HIBRIDO}</option>
                </select>
              </Campo>
              <Campo label="Servicio eléctrico del predio" ayuda="Lo dice la factura. Los kits trabajan a 120/240 V.">
                <select className={SELECT} value={entrada.servicio} onChange={e => set('servicio', e.target.value)}>
                  {SERVICIOS.map(s => <option key={s}>{s}</option>)}
                </select>
              </Campo>
            </div>
          </section>

          <section className="card">
            <h2 className="section-title">2. Consumo de la factura (kWh por mes)</h2>
            <p className="text-xs text-brand-muted mt-0">
              Escriba kWh, no pesos. Lo ideal: 12 meses; mínimo 6.{entrada.servicio === 'Sin red' ? ' Si el predio no tiene red, déjelo vacío y use el listado de equipos.' : ''}
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {entrada.meses.map((m, i) => (
                <Campo key={i} label={`Mes ${i + 1}`}>
                  <input className={INPUT} inputMode="decimal" value={m} onChange={e => setMes(i, e.target.value)} />
                </Campo>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
              <Dato label="Meses ingresados" valor={r.factura.mesesIngresados} />
              <Dato label="Promedio" valor={`${num(r.factura.promedio)} kWh`} />
              <Dato label="Mes mayor" valor={`${num(r.factura.mesMayor)} kWh`} />
              <Dato label="Por listado de equipos" valor={`${num(r.consumoListado, 1)} kWh`} />
            </div>
          </section>

          <section className="card">
            <h2 className="section-title">4. Condiciones del sitio y del cliente</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Campo label="Consumo de equipos que piensa comprar (kWh/mes)">
                <input className={INPUT} inputMode="decimal" value={entrada.consumoFuturo} onChange={e => set('consumoFuturo', e.target.value)} />
              </Campo>
              <Campo label="Área libre de techo o terreno (m²)">
                <input className={INPUT} inputMode="decimal" value={entrada.areaLibre} onChange={e => set('areaLibre', e.target.value)} />
              </Campo>
              <Campo label="¿Hay sombras entre 9 a. m. y 3 p. m.?">
                <select className={SELECT} value={entrada.sombras} onChange={e => set('sombras', e.target.value)}>
                  <option>No</option>
                  <option>Sí</option>
                </select>
              </Campo>
              <Campo label="Distancia paneles a inversor (m)">
                <input className={INPUT} inputMode="decimal" value={entrada.distancia} onChange={e => set('distancia', e.target.value)} />
              </Campo>
              {aislado ? (
                <Campo label="Noches de autonomía" ayuda="Lo normal es 1.">
                  <input className={INPUT} inputMode="numeric" value={entrada.noches} onChange={e => set('noches', e.target.value)} />
                </Campo>
              ) : (
                <>
                  <Campo label="Potencia de equipos a respaldar en un corte (W)">
                    <input className={INPUT} inputMode="decimal" value={entrada.respaldoW} onChange={e => set('respaldoW', e.target.value)} />
                  </Campo>
                  <Campo label="Horas de respaldo deseadas">
                    <input className={INPUT} inputMode="decimal" value={entrada.respaldoHoras} onChange={e => set('respaldoHoras', e.target.value)} />
                  </Campo>
                </>
              )}
            </div>
          </section>
        </div>

        {/* ============ RESULTADOS ============ */}
        <div className="space-y-5">
          <section className="card">
            <h2 className="section-title">5. Resultado técnico</h2>
            <ul className="kit-specs">
              <Fila k={`Consumo base${aislado ? ' (mes de mayor consumo)' : ' (promedio)'}`} v={`${num(r.consumoBase, 1)} kWh/mes`} />
              <Fila k="Consumo de diseño" v={`${num(r.consumoDisenoMes, 1)} kWh/mes · ${num(r.consumoDisenoDia, 2)} kWh/día`} />
              <Fila k={`Generación requerida${aislado ? ' (+20 % sin red)' : ''}`} v={`${num(r.generacionRequerida, 1)} kWh/mes`} />
              <Fila k="Energía que debe dar la batería" v={`${num(r.energiaBateria, 2)} kWh`} />
              <Fila k="Potencia simultánea" v={`${num(r.potenciaSimultanea)} W`} />
              <Fila k="Carga continua (simultáneos + mayor no simultáneo)" v={`${num(r.cargaContinua)} W`} />
              <Fila k="Inversor mínimo requerido" v={`${num(r.inversorMinKw, 2)} kW`} />
            </ul>
            <h3 className="text-xs font-bold text-brand-blue uppercase tracking-wide mt-4 mb-2">Requerimiento técnico (base para Ingeniería)</h3>
            <ul className="kit-specs">
              <Fila k="Potencia solar necesaria" v={`${num(r.kwpNecesario, 2)} kWp`} />
              <Fila k="Paneles de 625 W necesarios" v={r.panelesNecesarios} />
              <Fila k="Área necesaria" v={`${num(r.areaNecesaria)} m²`} />
              <Fila k="Batería necesaria (nominal)" v={`${num(r.bateriaNominal, 2)} kWh`} />
            </ul>
          </section>

          <section className="card">
            <h2 className="section-title">6. Sistema recomendado</h2>
            {r.indices.recomendado === 0 ? (
              <p className="text-sm text-brand-muted m-0">Ingrese el consumo del cliente (factura o listado de equipos).</p>
            ) : (
              <>
                <div className={`rounded-xl p-4 border ${r.aLaMedida ? 'border-brand-danger bg-red-50' : 'border-brand-blue bg-blue-50/50'}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">Kit recomendado</div>
                  <div className="text-lg font-bold text-brand-text">{r.aLaMedida ? 'Proyecto a la medida con Ingeniería' : r.kit.nombre_completo}</div>
                  <div className="text-xs text-brand-muted mt-1">Lo que define el tamaño: {r.defineTamano}</div>
                </div>
                <ul className="kit-specs mt-3">
                  <Fila k="Kit mínimo por generación" v={nombreKit(r.kitPorGeneracion, r.indices.generacion)} />
                  <Fila k="Kit mínimo por inversor" v={nombreKit(r.kitPorInversor, r.indices.inversor)} />
                  <Fila k="Kit mínimo por baterías" v={nombreKit(r.kitPorBaterias, r.indices.baterias)} />
                </ul>
                {r.kit && (
                  <ul className="kit-specs mt-3">
                    <Fila k="Paneles" v={`${r.kit.paneles} paneles de ${r.kit.panel_w} W`} />
                    <Fila k="Inversor" v={r.kit.inversor} />
                    <Fila k="Baterías" v={`${r.kit.baterias} × ${num(r.kit.kwh_bateria, 1)} kWh (útil ${num(r.kit.bateria_util_kwh, 1)} kWh)`} />
                    <Fila k="Potencia instalada" v={`${num(r.kit.kwp, 3)} kWp`} />
                    <Fila k="Generación estimada" v={`${num(r.kit.generacion_mes)} kWh/mes`} />
                    <Fila k="Cobertura del consumo de diseño" v={r.cobertura != null ? pct(r.cobertura) : '—'} />
                    <Fila k="Área necesaria" v={`${num(r.kit.area_m2)} m²`} />
                  </ul>
                )}
                <p className="text-[11px] text-brand-muted mt-2 mb-0">Generación con la radiación de referencia de Pitalito. No es garantía de producción.</p>
              </>
            )}
          </section>

          {r.notas.length > 0 && (
            <section className="card">
              <h2 className="section-title">Notas para el asesor (no se entregan al cliente)</h2>
              <ul className="space-y-2 m-0 p-0 list-none">
                {r.notas.map((n, i) => (
                  <li key={i} className={`text-xs rounded-lg px-3 py-2 ${n.nivel === 'bloqueo' ? 'bg-red-50 text-brand-danger font-semibold' : 'bg-amber-50 text-amber-800'}`}>
                    {n.texto}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {/* ============ EQUIPOS ============ */}
      <section className="card">
        <h2 className="section-title">3. Listado de equipos del cliente</h2>
        <p className="text-xs text-brand-muted mt-0">
          Obligatorio aun con factura: la factura define paneles y baterías; este listado define el inversor.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[820px]">
            <thead>
              <tr className="text-left text-brand-muted">
                <th className="py-2 pr-2 font-semibold">Equipo</th>
                <th className="py-2 pr-2 font-semibold w-20">Potencia (W)</th>
                <th className="py-2 pr-2 font-semibold w-16">Cant.</th>
                <th className="py-2 pr-2 font-semibold w-20">Horas/día</th>
                <th className="py-2 pr-2 font-semibold w-20">De noche</th>
                <th className="py-2 pr-2 font-semibold w-20">Días/mes</th>
                <th className="py-2 pr-2 font-semibold w-28">¿Puede estar prendido con los demás?</th>
                <th className="py-2 pr-2 font-semibold w-24">¿Motor o compresor?</th>
                <th className="py-2 pr-2 font-semibold w-20 text-right">kWh/mes</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {entrada.equipos.map((e, i) => {
                const consumo = ((Number(e.power) || 0) * (Number(e.qty) || 0) * (Number(e.hours) || 0) * (Number(e.days) || 0)) / 1000;
                const nocheMal = Number(e.nightHours) > Number(e.hours || 0) || Number(e.nightHours) > 14;
                return (
                  <tr key={i} className="border-t border-border">
                    <td className="py-1.5 pr-2"><input className={INPUT} value={e.name} onChange={x => setEquipo(i, 'name', x.target.value)} /></td>
                    <td className="py-1.5 pr-2"><input className={INPUT} inputMode="decimal" value={e.power} onChange={x => setEquipo(i, 'power', x.target.value)} /></td>
                    <td className="py-1.5 pr-2"><input className={INPUT} inputMode="numeric" value={e.qty} onChange={x => setEquipo(i, 'qty', x.target.value)} /></td>
                    <td className="py-1.5 pr-2"><input className={INPUT} inputMode="decimal" value={e.hours} onChange={x => setEquipo(i, 'hours', x.target.value)} /></td>
                    <td className="py-1.5 pr-2">
                      <input className={`${INPUT} ${nocheMal ? 'border-brand-danger' : ''}`} inputMode="decimal" value={e.nightHours} onChange={x => setEquipo(i, 'nightHours', x.target.value)} title="No puede superar las horas de uso ni 14 h" />
                    </td>
                    <td className="py-1.5 pr-2"><input className={INPUT} inputMode="numeric" value={e.days} onChange={x => setEquipo(i, 'days', x.target.value)} /></td>
                    <td className="py-1.5 pr-2">
                      <select className={SELECT} value={e.simultaneous} onChange={x => setEquipo(i, 'simultaneous', x.target.value)}>
                        <option>Sí</option>
                        <option>No</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <select className={SELECT} value={e.motor} onChange={x => setEquipo(i, 'motor', x.target.value)}>
                        <option>No</option>
                        <option>Sí</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono">{num(consumo, 1)}</td>
                    <td className="py-1.5">
                      <button type="button" aria-label="Quitar equipo" onClick={() => setEntrada(x => ({ ...x, equipos: x.equipos.filter((_, j) => j !== i) }))} className="text-brand-danger font-bold px-1">✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => setEntrada(x => ({ ...x, equipos: [...x.equipos, equipoV5()] }))} className="mt-3 text-sm font-semibold text-brand-blue">
          + Agregar equipo
        </button>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3 text-xs">
          <Dato label="Consumo total" valor={`${num(eq.consumoMes, 1)} kWh/mes`} />
          <Dato label="Consumo nocturno" valor={`${num(eq.nocturnoDia, 2)} kWh/día`} />
          <Dato label="Potencia simultánea" valor={`${num(eq.simultanea)} W`} />
          <Dato label="Mayor motor" valor={`${num(eq.mayorMotor)} W`} />
          <Dato label="Mayor no simultáneo" valor={`${num(eq.mayorNoSimultaneo)} W`} />
        </div>

        <div className="mt-4 border-t border-border pt-3">
          <label className="block text-xs font-semibold text-brand-text mb-1">✨ Agregar equipos con IA a partir de la descripción del cliente</label>
          <div className="flex gap-2">
            <input className="flex-1 border border-border rounded-lg px-3 py-2 text-sm" placeholder="Ej.: nevera, 6 bombillos, TV de 50 pulgadas y una bomba de 1 HP una hora al día" value={aiText} onChange={e => setAiText(e.target.value)} />
            <button type="button" onClick={analizarConIA} className="bg-brand-blue text-white text-sm font-semibold px-4 rounded-lg">Analizar</button>
          </div>
          {aiStatus && <p className={`text-xs mt-2 mb-0 ${aiStatus.type === 'danger' ? 'text-brand-danger' : aiStatus.type === 'success' ? 'text-brand-success' : 'text-brand-muted'}`}>{aiStatus.message}</p>}
        </div>
      </section>

      {/* ============ OFERTA ============ */}
      <section className="card">
        <h2 className="section-title">7. Precio de la oferta</h2>
        <p className="text-xs text-brand-muted mt-0">
          El precio de contado es el máximo e incluye la instalación. El descuento solo aplica a contado y requiere autorización escrita de la Dirección.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Campo label="Kit a cotizar">
            <select className={SELECT} value={oferta.kitCodigo} onChange={e => setOf('kitCodigo', e.target.value)}>
              <option value="">Recomendado{r.kit ? ` (${r.kit.nombre_completo})` : ''}</option>
              {kitsOrdenados.map((k, idx) => (
                <option key={k.codigo} value={k.codigo} disabled={!k.disponible}>
                  {k.nombre_completo}
                  {!k.disponible ? ' (no disponible)' : iTec && idx + 1 < iTec ? ' (no cubre el requerimiento)' : ''}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Forma de pago">
            <select className={SELECT} value={oferta.formaPago} onChange={e => setOferta(o => ({ ...o, formaPago: e.target.value, descuento: e.target.value === 'Financiado' ? 0 : o.descuento }))}>
              <option>Contado</option>
              <option>Financiado</option>
            </select>
          </Campo>
          {oferta.formaPago === 'Contado' && kitDisponible && (
            <Campo label={`Descuento (máximo ${pct(kitCotizado.descuento_max)})`}>
              <select className={SELECT} value={String(oferta.descuento)} onChange={e => setOf('descuento', Number(e.target.value))} disabled={!kitCotizado.descuento_max}>
                {pasos.map(d => (
                  <option key={d} value={String(d)}>
                    {d === 0 ? 'Sin descuento (precio de lista)' : `${pct(d)} → ${$(precioOferta(kitCotizado, { formaPago: 'Contado', descuento: d }).precioVenta)}`}
                  </option>
                ))}
              </select>
            </Campo>
          )}
        </div>
        {oferta.formaPago === 'Contado' && Number(oferta.descuento) > 0 && (
          <Campo label="Número o fecha de la autorización escrita de la Dirección" className="mt-3">
            <input className={`${INPUT} ${!String(oferta.autorizacion || '').trim() ? 'border-brand-danger' : ''}`} value={oferta.autorizacion} onChange={e => setOf('autorizacion', e.target.value)} />
          </Campo>
        )}

        {kitCotizado && !kitCubre && (
          <p className="text-xs bg-red-50 text-brand-danger rounded-lg px-3 py-2 mt-3 mb-0 font-semibold">
            El kit elegido es menor que el mínimo técnico ({r.kits[iTec - 1]?.nombre_completo}). No cubre el requerimiento del cliente.
          </p>
        )}

        {!kitCotizado ? (
          <p className="text-sm text-brand-muted mt-3 mb-0">{r.aLaMedida ? 'A cotizar por Ingeniería.' : 'Sin kit seleccionado.'}</p>
        ) : !kitDisponible ? (
          <p className="text-sm text-brand-danger mt-3 mb-0">Este kit no está disponible en el portafolio vigente.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-4 text-xs">
            <Dato label="Precio de contado (lista)" valor={$(precio.lista)} />
            <Dato label="Precio financiado" valor={$(precio.financiado)} />
            {oferta.formaPago === 'Contado' && <Dato label="Precio mínimo de venta" valor={$(precio.precioMinimo)} />}
            <div className="bg-brand-blue text-white rounded-lg p-2.5">
              <div className="opacity-80">Precio de venta al cliente</div>
              <div className="font-bold text-base mt-0.5">{$(precio.precioVenta)}</div>
              {precio.valorDescuento > 0 && <div className="opacity-80 mt-0.5">Descuento: {$(precio.valorDescuento)}</div>}
            </div>
          </div>
        )}
        {kitCotizado && kitCotizado.estado !== 'Aprobado' && kitDisponible && (
          <p className="text-xs bg-amber-50 text-amber-800 rounded-lg px-3 py-2 mt-3 mb-0">Precio de este kit {kitCotizado.estado.toLowerCase()}: no lo dé en firme hasta que la Dirección lo publique.</p>
        )}
        <p className="text-[11px] text-brand-muted mt-3 mb-0">Resultado preliminar. No es una cotización: el kit final lo define el experto técnico después de la visita.</p>
      </section>

      {/* ============ ACCIONES ============ */}
      <section className="card">
        <div className="flex flex-wrap gap-2.5 items-center justify-between">
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={onSave} className="bg-brand-blue hover:bg-brand-blue-dark text-white text-[13px] font-semibold px-4 py-2.5 rounded-lg">Guardar proyecto</button>
            <button type="button" onClick={onCard} disabled={!kitDisponible} className="bg-brand-orange disabled:opacity-40 text-white text-[13px] font-semibold px-4 py-2.5 rounded-lg">✨ Ficha comercial (WhatsApp)</button>
            <button type="button" onClick={onViability} className="border border-border text-brand-text text-[13px] font-semibold px-4 py-2.5 rounded-lg">✉ Solicitar viabilidad</button>
          </div>
          <button type="button" onClick={onReset} className="text-xs text-brand-muted hover:text-brand-danger font-semibold">Nueva cotización</button>
        </div>
        {saveStatus && (
          <p className={`mt-3 mb-0 text-xs font-semibold ${saveStatus.type === 'success' ? 'text-brand-success' : saveStatus.type === 'danger' ? 'text-brand-danger' : 'text-brand-muted'}`}>{saveStatus.message}</p>
        )}
      </section>
    </Contenedor>
  );
}

function nombreKit(kit, indice) {
  if (!indice) return '—';
  if (!kit) return 'Supera el kit más grande';
  return kit.nombre_completo + (kit.disponible ? '' : ' (no disponible)');
}

function Contenedor({ children }) {
  return <div className="max-w-[1280px] mx-auto p-4 sm:p-7 space-y-5">{children}</div>;
}

function Campo({ label, ayuda, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[11px] font-semibold text-brand-muted mb-1">{label}</span>
      {children}
      {ayuda && <span className="block text-[10px] text-brand-muted mt-1">{ayuda}</span>}
    </label>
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

function Fila({ k, v }) {
  return (
    <li>
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </li>
  );
}
