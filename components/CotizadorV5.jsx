'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { SERVICIOS, TIPO_AISLADO, TIPO_HIBRIDO, equipoV5, pasosDescuento, precioOferta, resumenEquipos, avisoSosen220, sosenSin220 } from '../lib/motor-v5';
import { EQUIPOS_TIPICOS, MOTORES_HP, buscarTipico, equipoDesdeTipico, wattsDeHp } from '../lib/equipos-tipicos';
import { ahorroMensual } from '../lib/factura';
import EscanearFactura from './EscanearFactura';
import RevisionIngenieria from './RevisionIngenieria';
import Paso from './Paso';
import GenerarPropuesta from './propuesta/GenerarPropuesta';

const $ = v => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `$${Number(v).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`);
const num = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = v => `${(Number(v || 0) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const INPUT = 'campo';
const SELECT = INPUT;
const RAPIDOS = ['Bombillo LED', 'Televisor LED (32"–43")', 'Nevera / refrigerador', 'Cargador de celular', 'Router / módem de internet', 'Ventilador', 'Licuadora', 'Lavadora', 'Motobomba 1 HP', 'Motor eléctrico (elija los HP)'];

const esTipico = e => e.tipicoW != null && Number(e.power) === Number(e.tipicoW);

export default function CotizadorV5({ entrada, setEntrada, oferta, setOferta, resultado, kitCotizado, precio, portafolio, onSave, onViability, onCard, onReset, saveStatus, ingenieria, viabilidadEn, projectMeta, setProjectMeta, perfil }) {
  const [aiText, setAiText] = useState('');
  const [aiStatus, setAiStatus] = useState(null);
  const [tipicoSel, setTipicoSel] = useState('');
  const [tipicoCant, setTipicoCant] = useState(1);
  const propuestaRef = useRef(null);
  const [propuestaVisible, setPropuestaVisible] = useState(false);

  useEffect(() => {
    if (!propuestaRef.current || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => setPropuestaVisible(e.isIntersecting), { threshold: 0.05 });
    obs.observe(propuestaRef.current);
    return () => obs.disconnect();
  }, [portafolio.cargando, portafolio.error]);

  const set = (k, v) => setEntrada(e => ({ ...e, [k]: v }));
  const setMes = (i, v) => setEntrada(e => ({ ...e, meses: e.meses.map((m, j) => (j === i ? v : m)) }));
  const setEquipo = (i, k, v) => setEntrada(e => ({ ...e, equipos: e.equipos.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const setCampos = (i, campos) => setEntrada(e => ({ ...e, equipos: e.equipos.map((x, j) => (j === i ? { ...x, ...campos } : x)) }));
  // Motor: Sí/No; al quitarlo se borran los HP
  const setMotor = (i, v) => setCampos(i, v === 'Sí' ? { motor: v } : { motor: v, hp: 0 });
  // Elegir HP pone la potencia del motor (y un nombre si la fila no tiene)
  const setHp = (i, hp) =>
    setEntrada(e => ({
      ...e,
      equipos: e.equipos.map((x, j) => {
        if (j !== i) return x;
        const h = Number(hp) || 0;
        if (!h) return { ...x, hp: 0 };
        const nombre = String(x.name || '').trim();
        return { ...x, hp: h, power: wattsDeHp(h), motor: 'Sí', name: nombre || `Motor de ${MOTORES_HP.find(m => m.hp === h)?.texto || `${h} HP`}` };
      })
    }));
  // Si cambian la potencia a mano, los HP dejan de corresponder
  const setPotencia = (i, v) => setEntrada(e => ({ ...e, equipos: e.equipos.map((x, j) => (j === i ? { ...x, power: v, ...(Number(x.hp) > 0 && Number(v) !== wattsDeHp(x.hp) ? { hp: 0 } : {}) } : x)) }));
  const quitarEquipo = i => setEntrada(x => ({ ...x, equipos: x.equipos.filter((_, j) => j !== i) }));
  const setOf = (k, v) => setOferta(o => ({ ...o, [k]: v }));

  // Agrega un equipo típico; si la única fila está vacía, la reemplaza
  const agregarTipico = (nombre, cantidad = 1) => {
    const t = buscarTipico(nombre);
    if (!t) return;
    setEntrada(e => {
      const vacia = x => !String(x.name || '').trim() && !Number(x.power);
      const base = e.equipos.length === 1 && vacia(e.equipos[0]) ? [] : e.equipos;
      return { ...e, equipos: [...base, equipoDesdeTipico(t, Number(cantidad) || 1)] };
    });
  };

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
      const nuevos = data.equipos.map(eq => equipoV5({ name: eq.equipo || '', power: eq.potencia_w || 0, qty: eq.cantidad || 1, hours: eq.horas_dia || 0, hp: eq.hp || 0 }));
      setEntrada(e => ({ ...e, equipos: [...e.equipos.filter(x => String(x.name || '').trim() || Number(x.power)), ...nuevos] }));
      setAiStatus({ type: 'success', message: `Se agregaron ${nuevos.length} equipo(s). Revise las horas de noche, si se prenden con los demás y si tienen motor.` });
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
  const iTec = r.indices.tecnico;
  const kitDisponible = kitCotizado?.disponible;
  // Precio que puso Ingeniería al aprobar (sin margen ni costos)
  const precioIng = ingenieria?.estado === 'aprobado' && ingenieria?.precio?.contado > 0 ? ingenieria.precio : null;
  const kitCubre = kitCotizado ? r.kits.findIndex(k => k.codigo === kitCotizado.codigo) + 1 >= iTec : false;
  const pasos = kitCotizado ? pasosDescuento(kitCotizado.descuento_max) : [0];
  const corregir = r.notas.filter(n => n.nivel === 'corregir');
  const confirmar = r.notas.filter(n => n.nivel === 'confirmar');
  const info = r.notas.filter(n => n.nivel === 'info');
  const sinConsumo = r.indices.recomendado === 0;
  const ahorro = r.kit && entrada.factura?.tarifa && entrada.servicio !== 'Sin red' ? ahorroMensual(entrada.factura.tarifa, r.kit.generacion_mes, r.consumoBase) : null;

  return (
    <Contenedor>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8 lg:items-start">
        <div className="space-y-5 min-w-0">
          <div className="sm:pl-[52px]">
            <h1 className="text-xl font-bold text-[#1E2A40] m-0">Cotización con el portafolio 2027</h1>
            <p className="text-[13px] text-brand-muted m-0 mt-1 max-w-[68ch]">
              Siga los pasos en orden; las celdas con línea amarilla son para escribir. El kit sale preliminar: Ingeniería lo confirma después de la visita.
            </p>
          </div>

          <Paso n="1" titulo="Tipo de sistema">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Campo label="Tipo de sistema" ayuda="Aislado: el predio no tiene red. Híbrido: tiene red y quiere respaldo con baterías.">
                <select className={SELECT} value={entrada.tipoSistema} onChange={e => set('tipoSistema', e.target.value)}>
                  <option>{TIPO_AISLADO}</option>
                  <option>{TIPO_HIBRIDO}</option>
                </select>
              </Campo>
              <Campo label="Servicio eléctrico del predio" ayuda="Aparece en la factura. Los kits trabajan a 120/240 V.">
                <select className={SELECT} value={entrada.servicio} onChange={e => set('servicio', e.target.value)}>
                  {SERVICIOS.map(s => <option key={s}>{s}</option>)}
                </select>
              </Campo>
            </div>
          </Paso>

          <Paso
            n="2"
            titulo="Consumo de la factura"
            ayuda={`Escanee la factura o escriba los kWh de cada mes (no los pesos). Lo ideal son 12 meses; mínimo 6. ${entrada.servicio === 'Sin red' ? 'Si el predio no tiene red, déjelo vacío y use el paso 3.' : 'Sin factura, déjelo vacío y use el paso 3.'}`}
          >
            <EscanearFactura entrada={entrada} setEntrada={setEntrada} />
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {entrada.meses.map((m, i) => (
                <Campo key={i} label={`Mes ${i + 1}`}>
                  <input className={INPUT} inputMode="decimal" value={m} onChange={e => setMes(i, e.target.value)} />
                </Campo>
              ))}
            </div>
            {r.factura.mesesIngresados > 0 && (
              <p className="text-[13px] text-[#1E2A40] mt-3 mb-0">
                Promedio de {r.factura.mesesIngresados} mes(es): <strong>{num(r.factura.promedio)} kWh</strong>. Mes más alto: <strong>{num(r.factura.mesMayor)} kWh</strong>.
              </p>
            )}
          </Paso>

          <Paso n="3" titulo="Equipos que se van a conectar" ayuda="Siempre se llena, aunque haya factura: la factura define paneles y baterías; los equipos definen el inversor.">
            <div>
              <div className="text-[12.5px] font-semibold text-[#1E2A40] mb-2">Equipos típicos (consumo promedio)</div>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {RAPIDOS.map(nombre => (
                  <button key={nombre} type="button" onClick={() => agregarTipico(nombre)} className="text-[12.5px] bg-white border border-border text-[#1E2A40] rounded-full px-3 py-1.5 hover:border-brand-blue hover:text-brand-blue">
                    + {nombre}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select className={`${SELECT} flex-1`} value={tipicoSel} onChange={e => setTipicoSel(e.target.value)} aria-label="Más equipos típicos">
                  <option value="">Más equipos…</option>
                  {EQUIPOS_TIPICOS.map(g => (
                    <optgroup key={g.grupo} label={g.grupo}>
                      {g.equipos.map(t => (
                        <option key={t.nombre} value={t.nombre}>
                          {t.nombre} ({num(t.w)} W)
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input className={`${INPUT} !w-20`} inputMode="numeric" value={tipicoCant} onChange={e => setTipicoCant(e.target.value)} aria-label="Cantidad" />
                  <button
                    type="button"
                    disabled={!tipicoSel}
                    onClick={() => {
                      agregarTipico(tipicoSel, tipicoCant);
                      setTipicoSel('');
                      setTipicoCant(1);
                    }}
                    className="bg-brand-blue disabled:bg-[#C9D2DF] text-white text-sm font-semibold px-4 rounded-lg"
                  >
                    Agregar
                  </button>
                </div>
              </div>
              {tipicoSel && buscarTipico(tipicoSel)?.nota && <p className="text-[12.5px] text-[#1E2A40] mt-2 mb-0">{buscarTipico(tipicoSel).nota}</p>}
            </div>

            {/* Escritorio: tabla */}
            <div className="hidden md:block overflow-x-auto mt-5">
              <table className="tabla">
                <thead>
                  <tr className="align-bottom">
                    <th className="min-w-[200px]">Equipo</th>
                    <th className="w-20">Potencia (W)</th>
                    <th className="w-16">Cantidad</th>
                    <th className="w-20">Horas al día</th>
                    <th className="w-20">De esas, de noche</th>
                    <th className="w-20">Días al mes</th>
                    <th className="w-24">¿Se prende con los demás?</th>
                    <th className="w-32">¿Motor o compresor?</th>
                    <th className="w-20 text-right">kWh/mes</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {entrada.equipos.map((e, i) => (
                    <tr key={i}>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <input className={INPUT} value={e.name} onChange={x => setEquipo(i, 'name', x.target.value)} placeholder="Nombre del equipo" />
                          {esTipico(e) && <Insignia />}
                        </div>
                      </td>
                      <td><input className={INPUT} inputMode="decimal" value={e.power} onChange={x => setPotencia(i, x.target.value)} /></td>
                      <td><input className={INPUT} inputMode="numeric" value={e.qty} onChange={x => setEquipo(i, 'qty', x.target.value)} /></td>
                      <td><input className={INPUT} inputMode="decimal" value={e.hours} onChange={x => setEquipo(i, 'hours', x.target.value)} /></td>
                      <td><input className={`${INPUT} ${nocheMal(e) ? '!border-brand-danger' : ''}`} inputMode="decimal" value={e.nightHours} onChange={x => setEquipo(i, 'nightHours', x.target.value)} title="No puede superar las horas de uso ni 14 h" /></td>
                      <td><input className={INPUT} inputMode="numeric" value={e.days} onChange={x => setEquipo(i, 'days', x.target.value)} /></td>
                      <td><SiNo value={e.simultaneous} onChange={v => setEquipo(i, 'simultaneous', v)} siPrimero /></td>
                      <td>
                        <SiNo value={e.motor} onChange={v => setMotor(i, v)} />
                        {e.motor === 'Sí' && <SelectorHp value={e.hp} onChange={hp => setHp(i, hp)} className="mt-1.5" />}
                      </td>
                      <td className="text-right">{num(consumoMes(e), 1)}</td>
                      <td><button type="button" aria-label="Quitar equipo" onClick={() => quitarEquipo(i)} className="text-brand-muted hover:text-brand-danger px-1">✕</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Celular: tarjetas */}
            <div className="md:hidden space-y-3 mt-5">
              {entrada.equipos.map((e, i) => (
                <div key={i} className="border border-border rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input className={`${INPUT} font-semibold`} value={e.name} onChange={x => setEquipo(i, 'name', x.target.value)} placeholder="Nombre del equipo" />
                    <button type="button" aria-label="Quitar equipo" onClick={() => quitarEquipo(i)} className="text-brand-muted hover:text-brand-danger text-lg px-1">✕</button>
                  </div>
                  {esTipico(e) && <Insignia />}
                  <div className="grid grid-cols-3 gap-2">
                    <Campo label="Potencia (W)"><input className={INPUT} inputMode="decimal" value={e.power} onChange={x => setPotencia(i, x.target.value)} /></Campo>
                    <Campo label="Cantidad"><input className={INPUT} inputMode="numeric" value={e.qty} onChange={x => setEquipo(i, 'qty', x.target.value)} /></Campo>
                    <Campo label="Días al mes"><input className={INPUT} inputMode="numeric" value={e.days} onChange={x => setEquipo(i, 'days', x.target.value)} /></Campo>
                    <Campo label="Horas al día"><input className={INPUT} inputMode="decimal" value={e.hours} onChange={x => setEquipo(i, 'hours', x.target.value)} /></Campo>
                    <Campo label="De noche"><input className={`${INPUT} ${nocheMal(e) ? '!border-brand-danger' : ''}`} inputMode="decimal" value={e.nightHours} onChange={x => setEquipo(i, 'nightHours', x.target.value)} /></Campo>
                    <Campo label="kWh/mes"><div className="py-2 text-sm cifra">{num(consumoMes(e), 1)}</div></Campo>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Campo label="¿Se prende con los demás?"><SiNo value={e.simultaneous} onChange={v => setEquipo(i, 'simultaneous', v)} siPrimero /></Campo>
                    <Campo label="¿Motor o compresor?"><SiNo value={e.motor} onChange={v => setMotor(i, v)} /></Campo>
                    {e.motor === 'Sí' && <Campo label="Caballos de fuerza"><SelectorHp value={e.hp} onChange={hp => setHp(i, hp)} /></Campo>}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-3 mt-3">
              <button type="button" onClick={() => setEntrada(x => ({ ...x, equipos: [...x.equipos, equipoV5()] }))} className="text-sm font-semibold text-brand-blue">
                + Agregar otro equipo a mano
              </button>
              <p className="text-[13px] text-[#1E2A40] m-0">
                Total <strong>{num(eq.consumoMes, 1)} kWh/mes</strong>, {num(eq.simultanea)} W a la vez
                {eq.mayorMotor > 0 ? `, motor más grande ${num(eq.mayorMotor)} W` : ''}
              </p>
            </div>

            <details className="mt-4 pt-3 border-t border-border">
              <summary className="text-[13px] font-semibold text-brand-blue cursor-pointer">¿El cliente describió sus equipos con sus palabras? Péguelo y la IA arma la lista</summary>
              <div className="flex gap-2 mt-2">
                <input className={`${INPUT} flex-1`} placeholder="Ej.: nevera, 6 bombillos, TV de 50 pulgadas y una bomba de 1 HP una hora al día" value={aiText} onChange={e => setAiText(e.target.value)} />
                <button type="button" onClick={analizarConIA} className="bg-brand-blue text-white text-sm font-semibold px-4 rounded-lg">Analizar</button>
              </div>
              {aiStatus && <p className={`text-[12.5px] mt-2 mb-0 ${aiStatus.type === 'danger' ? 'text-brand-danger' : aiStatus.type === 'success' ? 'text-brand-success' : 'text-brand-muted'}`}>{aiStatus.message}</p>}
            </details>
          </Paso>

          <Paso n="4" titulo="Condiciones del sitio y del cliente">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Campo label="Área libre de techo o terreno (m²)">
                <input className={INPUT} inputMode="decimal" value={entrada.areaLibre} onChange={e => set('areaLibre', e.target.value)} />
              </Campo>
              <Campo label="¿Hay sombras entre 9 a. m. y 3 p. m.?">
                <select className={SELECT} value={entrada.sombras} onChange={e => set('sombras', e.target.value)}>
                  <option>No</option>
                  <option>Sí</option>
                </select>
              </Campo>
              <Campo label="Distancia de los paneles al inversor (m)">
                <input className={INPUT} inputMode="decimal" value={entrada.distancia} onChange={e => set('distancia', e.target.value)} />
              </Campo>
              <Campo label="Equipos que piensa comprar (kWh/mes)" ayuda="Déjelo en 0 si no planea comprar más.">
                <input className={INPUT} inputMode="decimal" value={entrada.consumoFuturo} onChange={e => set('consumoFuturo', e.target.value)} />
              </Campo>
              {aislado ? (
                <Campo label="Noches de autonomía" ayuda="Lo normal es 1.">
                  <input className={INPUT} inputMode="numeric" value={entrada.noches} onChange={e => set('noches', e.target.value)} />
                </Campo>
              ) : (
                <>
                  <Campo label="Equipos a respaldar en un corte (W)" ayuda="Lo que debe seguir funcionando si se va la luz.">
                    <input className={INPUT} inputMode="decimal" value={entrada.respaldoW} onChange={e => set('respaldoW', e.target.value)} />
                  </Campo>
                  <Campo label="Horas de respaldo deseadas">
                    <input className={INPUT} inputMode="decimal" value={entrada.respaldoHoras} onChange={e => set('respaldoHoras', e.target.value)} />
                  </Campo>
                </>
              )}
            </div>
          </Paso>

          <Paso n="5" titulo="Kit y precio" ayuda="El precio de contado es el máximo e incluye la instalación. El descuento solo aplica a contado y requiere autorización escrita de la Dirección.">
            {!sinConsumo && <p className="text-[14px] text-[#1E2A40] leading-relaxed mt-0 mb-4 max-w-[70ch]">{resumenEnPalabras(r, entrada)}</p>}
            <div className="grid grid-cols-1 md:grid-cols-[1.6fr_1fr_1.4fr] gap-4">
              <Campo label="Kit a cotizar">
                <select className={SELECT} value={oferta.kitCodigo} onChange={e => setOf('kitCodigo', e.target.value)}>
                  <option value="">El recomendado{r.kit ? ` (${r.kit.nombre_completo})` : ''}</option>
                  {r.kits.map((k, idx) => (
                    <option key={k.codigo} value={k.codigo} disabled={!k.disponible}>
                      {k.nombre_completo}
                      {!k.disponible ? ' (no disponible)' : iTec && idx + 1 < iTec ? ' (se queda corto)' : ''}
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
                  <select className={SELECT} value={String(oferta.descuento)} onChange={e => setOf('descuento', Number(e.target.value))} disabled={!Number(kitCotizado.descuento_max)}>
                    {pasos.map(d => (
                      <option key={d} value={String(d)}>
                        {d === 0 ? 'Sin descuento (precio de lista)' : `${pct(d)}: ${$(precioOferta(kitCotizado, { formaPago: 'Contado', descuento: d }).precioVenta)}`}
                      </option>
                    ))}
                  </select>
                </Campo>
              )}
            </div>
            {oferta.formaPago === 'Contado' && Number(oferta.descuento) > 0 && (
              <Campo label="Número o fecha de la autorización escrita de la Dirección" className="mt-4">
                <input className={`${INPUT} ${!String(oferta.autorizacion || '').trim() ? '!border-brand-danger' : ''}`} value={oferta.autorizacion} onChange={e => setOf('autorizacion', e.target.value)} />
              </Campo>
            )}
            {kitCotizado && !kitCubre && (
              <p className="text-[13px] bg-red-50 text-brand-danger rounded-lg px-3 py-2 mt-4 mb-0 font-semibold">
                El kit elegido se queda corto: el mínimo para este cliente es {r.kits[iTec - 1]?.nombre_completo}.
              </p>
            )}
            {kitCotizado && kitCotizado.codigo !== r.kit?.codigo && sosenSin220(kitCotizado, entrada) && (
              <p className="text-[13px] bg-red-50 text-brand-danger rounded-lg px-3 py-2 mt-4 mb-0 font-semibold" data-testid="aviso-sosen-220">{avisoSosen220(kitCotizado)}</p>
            )}
            {kitCotizado && kitDisponible && kitCotizado.estado !== 'Aprobado' && (
              <p className="text-[13px] bg-amber-50 text-amber-900 rounded-lg px-3 py-2 mt-4 mb-0">Precio de este kit {kitCotizado.estado.toLowerCase()}: no lo dé en firme hasta que la Dirección lo publique.</p>
            )}

            {!sinConsumo && (
              <details className="mt-5 pt-3 border-t border-border">
                <summary className="text-[13px] font-semibold text-brand-blue cursor-pointer">Ver el cálculo técnico</summary>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 mt-3">
                  <ul className="kit-specs">
                    <Fila k={`Consumo base${aislado ? ' (mes más alto)' : ' (promedio)'}`} v={`${num(r.consumoBase, 1)} kWh/mes`} />
                    <Fila k="Consumo de diseño" v={`${num(r.consumoDisenoMes, 1)} kWh/mes (${num(r.consumoDisenoDia, 2)} por día)`} />
                    <Fila k={`Generación requerida${aislado ? ` (+${pct(r.margenAislado)})` : ''}`} v={`${num(r.generacionRequerida, 1)} kWh/mes`} />
                    <Fila k="Energía de la batería" v={`${num(r.energiaBateria, 2)} kWh`} />
                    <Fila k="Potencia simultánea" v={`${num(r.potenciaSimultanea)} W`} />
                    <Fila k="Carga continua" v={`${num(r.cargaContinua)} W`} />
                    <Fila k="Inversor mínimo" v={`${num(r.inversorMinKw, 2)} kW`} />
                  </ul>
                  <ul className="kit-specs">
                    <Fila k="Potencia solar necesaria" v={`${num(r.kwpNecesario, 2)} kWp`} />
                    <Fila k="Paneles de 625 W" v={r.panelesNecesarios} />
                    <Fila k="Área necesaria" v={`${num(r.areaNecesaria)} m²`} />
                    <Fila k="Batería nominal" v={`${num(r.bateriaNominal, 2)} kWh`} />
                    <Fila k="Mínimo por generación" v={nombreKit(r.kitPorGeneracion, r.indices.generacion)} />
                    <Fila k="Mínimo por inversor" v={nombreKit(r.kitPorInversor, r.indices.inversor)} />
                    <Fila k="Mínimo por baterías" v={nombreKit(r.kitPorBaterias, r.indices.baterias)} />
                    <Fila k="Lo que define el tamaño" v={r.defineTamano || '—'} />
                  </ul>
                </div>
              </details>
            )}
          </Paso>
        </div>

        {/* ===== Placa con la propuesta, acciones y avisos ===== */}
        <aside ref={propuestaRef} id="propuesta" className="mt-6 lg:mt-0 lg:sticky lg:top-[60px] lg:max-h-[calc(100vh-76px)] lg:overflow-y-auto space-y-4 scroll-mt-20 pb-1">
          <div className="placa">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-white/75">Propuesta para el cliente</span>
              {ingenieria?.estado === 'aprobado' ? (
                <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-[#D6F5E5] text-[#0B5E3B]" data-testid="sello-propuesta">✓ Validada por Ingeniería</span>
              ) : (
                <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-[#FFE600] text-[#3D3500]" data-testid="sello-propuesta">Preliminar</span>
              )}
            </div>

            {sinConsumo ? (
              <p className="text-[14px] text-white/85 mt-3 mb-0">Escriba el consumo de la factura (paso 2) o agregue los equipos (paso 3) para ver el kit.</p>
            ) : r.kit ? (
              <>
                <div className="text-[22px] font-bold leading-tight mt-2 mb-3">{r.kit.nombre_completo}</div>
                <ul className="placa-filas">
                  <li><span>Paneles</span><span>{r.kit.paneles} × {r.kit.panel_w} W ({num(r.kit.kwp, 2)} kWp)</span></li>
                  <li><span>Inversor</span><span>{r.kit.inversor}</span></li>
                  <li><span>Baterías</span><span>{r.kit.baterias} × {num(r.kit.kwh_bateria, 1)} kWh (útil {num(r.kit.bateria_util_kwh, 1)})</span></li>
                  <li><span>Genera al mes</span><span>{num(r.kit.generacion_mes)} kWh ({pct(r.cobertura)})</span></li>
                  <li><span>Área</span><span>{num(r.kit.area_m2)} m²</span></li>
                </ul>
                {ahorro !== null && (
                  <p className="text-[12.5px] text-white/85 mt-3 mb-0" data-testid="ahorro-factura">
                    Con la tarifa de su factura (${num(entrada.factura.tarifa)}/kWh) equivale a unos <strong className="text-white">{$(ahorro)} al mes</strong> que dejaría de pagarle a la red. Es una referencia.
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="text-[20px] font-bold leading-tight mt-2">Proyecto a la medida</div>
                <p className="text-[13px] text-white/85 mt-1 mb-0">Ningún kit del portafolio aplica. Solicite la viabilidad para que Ingeniería lo diseñe.</p>
              </>
            )}

            {!sinConsumo && (
              <div className="mt-4 pt-3 border-t border-white/20">
                {kitCotizado && kitDisponible ? (
                  <>
                    <div className="text-[12.5px] text-white/75">Precio de venta {oferta.formaPago === 'Financiado' ? 'financiado' : 'de contado'}</div>
                    <div className="placa-cifra">{$(precio.precioVenta)}</div>
                    <ul className="placa-filas mt-2">
                      {kitCotizado.codigo !== r.kit?.codigo && <li><span>Kit cotizado</span><span>{kitCotizado.nombre_completo}</span></li>}
                      <li><span>Contado (lista)</span><span>{$(precio.lista)}</span></li>
                      <li><span>Financiado</span><span>{$(precio.financiado)}</span></li>
                      {oferta.formaPago === 'Contado' && <li><span>Mínimo de venta</span><span>{$(precio.precioMinimo)}</span></li>}
                      {precio.valorDescuento > 0 && <li><span>Descuento</span><span>{$(precio.valorDescuento)}</span></li>}
                    </ul>
                  </>
                ) : precioIng ? (
                  <>
                    <div className="text-[12.5px] text-white/75">Precio de Ingeniería {oferta.formaPago === 'Financiado' ? 'a crédito' : 'de contado'}</div>
                    <div className="placa-cifra" data-testid="precio-ingenieria">{$(oferta.formaPago === 'Financiado' ? precioIng.credito : precioIng.contado)}</div>
                    <ul className="placa-filas mt-2">
                      <li><span>Contado</span><span>{$(precioIng.contado)}</span></li>
                      <li><span>Crédito</span><span>{$(precioIng.credito)}</span></li>
                    </ul>
                  </>
                ) : (
                  <p className="text-[13px] text-white/85 m-0">{kitCotizado ? 'Este kit no está disponible en el portafolio vigente.' : 'El precio lo define Ingeniería al aprobar el diseño.'}</p>
                )}
                {kitCotizado && kitDisponible && precioIng && precioIng.contado !== Number(kitCotizado.precio_contado) && (
                  <p className="text-[12.5px] text-[#FFE600] mt-3 mb-0" data-testid="precio-ingenieria-distinto">
                    Ingeniería aprobó el diseño en {$(precioIng.contado)} de contado ({$(precioIng.credito)} a crédito), distinto al precio del kit. Cotice con el precio de Ingeniería.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="hoja !p-4 space-y-2.5">
            <button type="button" onClick={onSave} className="w-full bg-brand-blue hover:bg-brand-blue-dark text-white text-sm font-semibold px-4 py-2.5 rounded-lg">Guardar proyecto</button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onCard} disabled={!kitDisponible} className="bg-brand-orange disabled:opacity-40 text-white text-[13px] font-semibold px-3 py-2.5 rounded-lg">Ficha (WhatsApp)</button>
              <button type="button" onClick={onViability} className="border border-brand-blue text-brand-blue text-[13px] font-semibold px-3 py-2.5 rounded-lg hover:bg-blue-50">Solicitar viabilidad</button>
            </div>
            {!sinConsumo && (
              <GenerarPropuesta {...{ entrada, resultado: r, kitCotizado, precio, oferta, ingenieria, projectMeta, setProjectMeta, perfil }} />
            )}
            {saveStatus && (
              <p role="status" className={`m-0 text-[12.5px] font-semibold ${saveStatus.type === 'success' ? 'text-brand-success' : saveStatus.type === 'danger' ? 'text-brand-danger' : 'text-brand-muted'}`}>{saveStatus.message}</p>
            )}
            <button type="button" onClick={onReset} className="text-[12.5px] text-brand-muted hover:text-brand-danger font-semibold">Empezar una cotización nueva</button>
          </div>

          {r.notas.length > 0 && (
            <div className="hoja !p-4 space-y-3" data-testid="avisos-asesor">
              <div>
                <h2 className="text-[14px] font-bold text-[#1E2A40] m-0">Antes de presentar</h2>
                <p className="text-[12px] text-brand-muted m-0">Solo para el asesor; no se le entregan al cliente.</p>
              </div>
              <GrupoAvisos titulo="Corrija antes de cotizar" color="red" notas={corregir} />
              <GrupoAvisos titulo="Confirme con el cliente" color="amber" notas={confirmar} />
              {info.length > 0 && (
                <details>
                  <summary className="text-[12.5px] font-semibold text-[#1E2A40] cursor-pointer">Para tener en cuenta ({info.length})</summary>
                  <ul className="mt-2 space-y-1.5 m-0 p-0 list-none">
                    {info.map((n, i) => <li key={i} className="text-[12.5px] text-brand-text pl-3 border-l-2 border-border">{n.texto}</li>)}
                  </ul>
                </details>
              )}
            </div>
          )}

          <RevisionIngenieria ingenieria={ingenieria} kitActual={kitCotizado} viabilidadEn={viabilidadEn} />
        </aside>
      </div>

      {/* Barra inferior (celular) con el resultado mientras se llenan los pasos */}
      {!propuestaVisible && !sinConsumo && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#0A2F86] text-white">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-7 py-2.5 flex items-center justify-between gap-3">
            <div className="text-[12.5px] leading-tight min-w-0">
              <div className="text-white/70">Va así</div>
              <div className="font-bold truncate">
                {r.kit ? `${r.kit.nombre_completo}, ${$(precio?.precioVenta ?? r.kit.precio_contado)}` : 'Proyecto a la medida'}
                {corregir.length > 0 && <span className="text-[#FFE600]"> ({corregir.length} por corregir)</span>}
              </div>
            </div>
            <a href="#propuesta" className="bg-[#FFE600] text-[#1E2A40] text-[12.5px] font-bold px-3 py-2 rounded-lg whitespace-nowrap">Ver propuesta</a>
          </div>
        </div>
      )}
    </Contenedor>
  );
}

// Explicación en palabras sencillas de por qué sale ese kit
function resumenEnPalabras(r, entrada) {
  const fuente =
    r.factura.mesesIngresados > 0
      ? r.aislado
        ? `Según la factura, el mes de mayor consumo fue de ${num(r.consumoBase)} kWh`
        : `Según la factura, el cliente usa en promedio ${num(r.consumoBase)} kWh al mes`
      : `Según los equipos que nos contó, el cliente usa cerca de ${num(r.consumoBase)} kWh al mes`;
  const futuro = Number(entrada.consumoFuturo) > 0 ? `, más ${num(entrada.consumoFuturo)} kWh de equipos que piensa comprar` : '';
  const margen = r.aislado ? ` Como no tiene red de respaldo, se diseña con ${pct(r.margenAislado)} de margen.` : '';
  if (r.aLaMedida) {
    return `${fuente}${futuro}.${margen} Necesita cerca de ${num(r.kwpNecesario, 1)} kWp (${r.panelesNecesarios} paneles), y no aplica un kit del portafolio: es un proyecto para Ingeniería.`;
  }
  const define = r.defineTamano || '';
  const porque = define.startsWith('La generación')
    ? 'el tamaño lo define la energía que necesita al mes'
    : define.startsWith('La potencia')
      ? 'el tamaño lo define la potencia de los equipos que se prenden a la vez'
      : 'el tamaño lo definen las baterías que necesita para la noche';
  const salto = r.indices.recomendado > r.indices.tecnico ? ' (los kits más pequeños no están disponibles)' : '';
  return `${fuente}${futuro}.${margen} El kit más pequeño que le cumple es el ${r.kit.nombre_completo}${salto}: ${porque}.`;
}

function consumoMes(e) {
  return ((Number(e.power) || 0) * (Number(e.qty) || 0) * (Number(e.hours) || 0) * (Number(e.days) || 0)) / 1000;
}
function nocheMal(e) {
  return Number(e.nightHours) > Number(e.hours || 0) || Number(e.nightHours) > 14;
}
function nombreKit(kit, indice) {
  if (!indice) return '—';
  if (!kit) return 'Supera el kit más grande';
  return kit.nombre_completo + (kit.disponible ? '' : ' (no disponible)');
}

function Contenedor({ children }) {
  return <div className="max-w-[1280px] mx-auto px-4 sm:px-7 py-6 sm:py-8 pb-24 lg:pb-10">{children}</div>;
}

function GrupoAvisos({ titulo, color, notas }) {
  if (!notas.length) return null;
  const estilos = { red: 'border-brand-danger text-[#7A2410]', amber: 'border-[#E0A100] text-[#5C4300]' };
  return (
    <div>
      <div className="text-[12.5px] font-semibold text-[#1E2A40] mb-1.5">{titulo}</div>
      <ul className="space-y-1.5 m-0 p-0 list-none">
        {notas.map((n, i) => (
          <li key={i} className={`text-[12.5px] leading-snug pl-3 border-l-[3px] ${estilos[color]}`}>{n.texto}</li>
        ))}
      </ul>
    </div>
  );
}

function Insignia() {
  return (
    <span className="inline-block text-[11px] font-semibold bg-[#EEF2F8] text-brand-muted rounded px-1.5 py-0.5 whitespace-nowrap" title="Consumo promedio de referencia: confirme con la placa del equipo">
      típico
    </span>
  );
}

// Caballos de fuerza del motor: al elegirlos se pone la potencia
function SelectorHp({ value, onChange, className = '' }) {
  const actual = MOTORES_HP.find(m => Math.abs(m.hp - Number(value)) < 0.01);
  return (
    <select className={`${SELECT} ${className}`} aria-label="Caballos de fuerza (HP)" value={actual ? String(actual.hp) : ''} onChange={e => onChange(Number(e.target.value))}>
      <option value="">HP…</option>
      {MOTORES_HP.map(m => (
        <option key={m.hp} value={String(m.hp)}>{m.texto}</option>
      ))}
    </select>
  );
}

function SiNo({ value, onChange, siPrimero = false }) {
  const ops = siPrimero ? ['Sí', 'No'] : ['No', 'Sí'];
  return (
    <select className={SELECT} value={value} onChange={e => onChange(e.target.value)}>
      {ops.map(o => <option key={o}>{o}</option>)}
    </select>
  );
}

function Campo({ label, ayuda, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[12.5px] font-semibold text-[#3A4558] mb-1.5">{label}</span>
      {children}
      {ayuda && <span className="block text-[11.5px] text-brand-muted mt-1.5 leading-snug">{ayuda}</span>}
    </label>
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
