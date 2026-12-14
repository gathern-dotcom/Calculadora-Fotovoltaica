'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import { SERVICIOS, TIPO_AISLADO, TIPO_HIBRIDO, equipoV5, pasosDescuento, precioOferta, resumenEquipos } from '../lib/motor-v5';
import { EQUIPOS_TIPICOS, buscarTipico, equipoDesdeTipico } from '../lib/equipos-tipicos';
import { ahorroMensual } from '../lib/factura';
import EscanearFactura from './EscanearFactura';
import RevisionIngenieria from './RevisionIngenieria';

const $ = v => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `$${Number(v).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`);
const num = (v, d = 0) => Number(v || 0).toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = v => `${(Number(v || 0) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const INPUT = 'w-full border border-border rounded-lg px-2.5 py-2 text-sm bg-[#FFFDE7] focus:outline-none focus:border-brand-blue';
const SELECT = INPUT;
const RAPIDOS = ['Bombillo LED', 'Televisor LED (32"–43")', 'Nevera / refrigerador', 'Cargador de celular', 'Router / módem de internet', 'Ventilador', 'Licuadora', 'Lavadora', 'Motobomba 1 HP'];

const esTipico = e => e.tipicoW != null && Number(e.power) === Number(e.tipicoW);

export default function CotizadorV5({ entrada, setEntrada, oferta, setOferta, resultado, kitCotizado, precio, portafolio, onSave, onViability, onCard, onReset, saveStatus, ingenieria, viabilidadEn }) {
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
  const kitCubre = kitCotizado ? r.kits.findIndex(k => k.codigo === kitCotizado.codigo) + 1 >= iTec : false;
  const pasos = kitCotizado ? pasosDescuento(kitCotizado.descuento_max) : [0];
  const corregir = r.notas.filter(n => n.nivel === 'corregir');
  const confirmar = r.notas.filter(n => n.nivel === 'confirmar');
  const info = r.notas.filter(n => n.nivel === 'info');
  const sinConsumo = r.indices.recomendado === 0;
  const ahorro = r.kit && entrada.factura?.tarifa && entrada.servicio !== 'Sin red' ? ahorroMensual(entrada.factura.tarifa, r.kit.generacion_mes, r.consumoBase) : null;

  return (
    <Contenedor>
      <div>
        <h1 className="text-lg font-bold text-brand-text m-0">Cotizador · Portafolio 2027</h1>
        <p className="text-xs text-brand-muted m-0 mt-1">
          Llene los pasos en orden; las celdas amarillas son para escribir. La propuesta aparece al final. Es un resultado preliminar: el kit final lo define el experto técnico después de la visita.
        </p>
      </div>

      {/* ===== PASO 1 ===== */}
      <Paso n="1" titulo="¿Qué tipo de sistema busca el cliente?">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

      {/* ===== PASO 2 ===== */}
      <Paso n="2" titulo="Consumo de la factura (kWh por mes)">
        <p className="text-xs text-brand-muted mt-0">
          Escanee la factura o escriba los <strong>kWh</strong> (no los pesos). Lo ideal son 12 meses; mínimo 6.{' '}
          {entrada.servicio === 'Sin red' ? 'Si el predio no tiene red no hay factura: déjelo vacío y use el paso 3. Si tiene factura, escanéela.' : '¿No tiene la factura? Déjelo vacío y use el paso 3.'}
        </p>
        <EscanearFactura entrada={entrada} setEntrada={setEntrada} />
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {entrada.meses.map((m, i) => (
            <Campo key={i} label={`Mes ${i + 1}`}>
              <input className={INPUT} inputMode="decimal" value={m} onChange={e => setMes(i, e.target.value)} />
            </Campo>
          ))}
        </div>
        {r.factura.mesesIngresados > 0 && (
          <p className="text-xs text-brand-text mt-3 mb-0">
            {r.factura.mesesIngresados} mes(es) · promedio <strong>{num(r.factura.promedio)} kWh</strong> · mes más alto <strong>{num(r.factura.mesMayor)} kWh</strong>
          </p>
        )}
      </Paso>

      {/* ===== PASO 3 ===== */}
      <Paso n="3" titulo="Equipos que se van a conectar">
        <p className="text-xs text-brand-muted mt-0">
          Siempre se llena, aunque haya factura: la factura define los paneles y las baterías; los equipos definen el inversor. Si el cliente no sabe la potencia, use la lista de equipos típicos.
        </p>

        <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3">
          <div className="text-xs font-bold text-brand-blue mb-2">Agregar equipo típico (consumo promedio)</div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {RAPIDOS.map(nombre => (
              <button key={nombre} type="button" onClick={() => agregarTipico(nombre)} className="text-xs bg-white border border-blue-200 text-brand-blue rounded-full px-3 py-1.5 font-semibold hover:bg-blue-50">
                + {nombre}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select className="flex-1 border border-border rounded-lg px-2.5 py-2 text-sm bg-white" value={tipicoSel} onChange={e => setTipicoSel(e.target.value)} aria-label="Más equipos típicos">
              <option value="">Más equipos…</option>
              {EQUIPOS_TIPICOS.map(g => (
                <optgroup key={g.grupo} label={g.grupo}>
                  {g.equipos.map(t => (
                    <option key={t.nombre} value={t.nombre}>
                      {t.nombre} · {num(t.w)} W
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <div className="flex gap-2">
              <input className="w-20 border border-border rounded-lg px-2.5 py-2 text-sm bg-white" inputMode="numeric" value={tipicoCant} onChange={e => setTipicoCant(e.target.value)} aria-label="Cantidad" />
              <button
                type="button"
                disabled={!tipicoSel}
                onClick={() => {
                  agregarTipico(tipicoSel, tipicoCant);
                  setTipicoSel('');
                  setTipicoCant(1);
                }}
                className="bg-brand-blue disabled:bg-gray-300 text-white text-sm font-semibold px-4 rounded-lg"
              >
                Agregar
              </button>
            </div>
          </div>
          {tipicoSel && buscarTipico(tipicoSel)?.nota && <p className="text-xs text-brand-text mt-2 mb-0">💡 {buscarTipico(tipicoSel).nota}</p>}
          <p className="text-[11px] text-brand-muted mt-2 mb-0">Son valores promedio. Ajuste cantidad y horas con el cliente; la potencia real se confirma con la placa del equipo en la visita.</p>
        </div>

        {/* Escritorio: tabla */}
        <div className="hidden md:block overflow-x-auto mt-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-brand-muted align-bottom">
                <th className="py-2 pr-2 font-semibold">Equipo</th>
                <th className="py-2 pr-2 font-semibold w-20">Potencia (W)</th>
                <th className="py-2 pr-2 font-semibold w-16">Cantidad</th>
                <th className="py-2 pr-2 font-semibold w-20">Horas al día</th>
                <th className="py-2 pr-2 font-semibold w-20">De esas, de noche</th>
                <th className="py-2 pr-2 font-semibold w-20">Días al mes</th>
                <th className="py-2 pr-2 font-semibold w-24">¿Se prende con los demás?</th>
                <th className="py-2 pr-2 font-semibold w-24">¿Motor o compresor?</th>
                <th className="py-2 pr-2 font-semibold w-20 text-right">kWh/mes</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {entrada.equipos.map((e, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="py-1.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      <input className={INPUT} value={e.name} onChange={x => setEquipo(i, 'name', x.target.value)} placeholder="Nombre del equipo" />
                      {esTipico(e) && <Insignia />}
                    </div>
                  </td>
                  <td className="py-1.5 pr-2"><input className={INPUT} inputMode="decimal" value={e.power} onChange={x => setEquipo(i, 'power', x.target.value)} /></td>
                  <td className="py-1.5 pr-2"><input className={INPUT} inputMode="numeric" value={e.qty} onChange={x => setEquipo(i, 'qty', x.target.value)} /></td>
                  <td className="py-1.5 pr-2"><input className={INPUT} inputMode="decimal" value={e.hours} onChange={x => setEquipo(i, 'hours', x.target.value)} /></td>
                  <td className="py-1.5 pr-2"><input className={`${INPUT} ${nocheMal(e) ? 'border-brand-danger' : ''}`} inputMode="decimal" value={e.nightHours} onChange={x => setEquipo(i, 'nightHours', x.target.value)} title="No puede superar las horas de uso ni 14 h" /></td>
                  <td className="py-1.5 pr-2"><input className={INPUT} inputMode="numeric" value={e.days} onChange={x => setEquipo(i, 'days', x.target.value)} /></td>
                  <td className="py-1.5 pr-2"><SiNo value={e.simultaneous} onChange={v => setEquipo(i, 'simultaneous', v)} siPrimero /></td>
                  <td className="py-1.5 pr-2"><SiNo value={e.motor} onChange={v => setEquipo(i, 'motor', v)} /></td>
                  <td className="py-1.5 pr-2 text-right font-mono">{num(consumoMes(e), 1)}</td>
                  <td className="py-1.5"><button type="button" aria-label="Quitar equipo" onClick={() => quitarEquipo(i)} className="text-brand-danger font-bold px-1">✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Celular: tarjetas */}
        <div className="md:hidden space-y-3 mt-4">
          {entrada.equipos.map((e, i) => (
            <div key={i} className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex items-center gap-2">
                <input className={`${INPUT} font-semibold`} value={e.name} onChange={x => setEquipo(i, 'name', x.target.value)} placeholder="Nombre del equipo" />
                <button type="button" aria-label="Quitar equipo" onClick={() => quitarEquipo(i)} className="text-brand-danger font-bold text-lg px-1">✕</button>
              </div>
              {esTipico(e) && <Insignia />}
              <div className="grid grid-cols-3 gap-2">
                <Campo label="Potencia (W)"><input className={INPUT} inputMode="decimal" value={e.power} onChange={x => setEquipo(i, 'power', x.target.value)} /></Campo>
                <Campo label="Cantidad"><input className={INPUT} inputMode="numeric" value={e.qty} onChange={x => setEquipo(i, 'qty', x.target.value)} /></Campo>
                <Campo label="Días al mes"><input className={INPUT} inputMode="numeric" value={e.days} onChange={x => setEquipo(i, 'days', x.target.value)} /></Campo>
                <Campo label="Horas al día"><input className={INPUT} inputMode="decimal" value={e.hours} onChange={x => setEquipo(i, 'hours', x.target.value)} /></Campo>
                <Campo label="De noche"><input className={`${INPUT} ${nocheMal(e) ? 'border-brand-danger' : ''}`} inputMode="decimal" value={e.nightHours} onChange={x => setEquipo(i, 'nightHours', x.target.value)} /></Campo>
                <Campo label="kWh/mes"><div className="py-2 text-sm font-mono">{num(consumoMes(e), 1)}</div></Campo>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Campo label="¿Se prende con los demás?"><SiNo value={e.simultaneous} onChange={v => setEquipo(i, 'simultaneous', v)} siPrimero /></Campo>
                <Campo label="¿Motor o compresor?"><SiNo value={e.motor} onChange={v => setEquipo(i, 'motor', v)} /></Campo>
              </div>
            </div>
          ))}
        </div>

        <button type="button" onClick={() => setEntrada(x => ({ ...x, equipos: [...x.equipos, equipoV5()] }))} className="mt-3 text-sm font-semibold text-brand-blue">
          + Agregar otro equipo a mano
        </button>
        <p className="text-xs text-brand-text mt-3 mb-0">
          Total: <strong>{num(eq.consumoMes, 1)} kWh/mes</strong> · de noche {num(eq.nocturnoDia, 2)} kWh/día · prendidos a la vez {num(eq.simultanea)} W
          {eq.mayorMotor > 0 ? ` · motor más grande ${num(eq.mayorMotor)} W` : ''}
        </p>

        <details className="mt-4 border-t border-border pt-3">
          <summary className="text-xs font-semibold text-brand-text cursor-pointer">✨ ¿El cliente le describió sus equipos con sus palabras? Péguelo aquí y la IA arma la lista</summary>
          <div className="flex gap-2 mt-2">
            <input className="flex-1 border border-border rounded-lg px-3 py-2 text-sm" placeholder="Ej.: nevera, 6 bombillos, TV de 50 pulgadas y una bomba de 1 HP una hora al día" value={aiText} onChange={e => setAiText(e.target.value)} />
            <button type="button" onClick={analizarConIA} className="bg-brand-blue text-white text-sm font-semibold px-4 rounded-lg">Analizar</button>
          </div>
          {aiStatus && <p className={`text-xs mt-2 mb-0 ${aiStatus.type === 'danger' ? 'text-brand-danger' : aiStatus.type === 'success' ? 'text-brand-success' : 'text-brand-muted'}`}>{aiStatus.message}</p>}
        </details>
      </Paso>

      {/* ===== PASO 4 ===== */}
      <Paso n="4" titulo="Condiciones del sitio y del cliente">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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

      {/* ===== AVISOS ===== */}
      {r.notas.length > 0 && (
        <section className="card space-y-3">
          <h2 className="section-title">Antes de presentar la propuesta</h2>
          <GrupoAvisos titulo="Corrija antes de cotizar" color="red" notas={corregir} />
          <GrupoAvisos titulo="Confirme con el cliente" color="amber" notas={confirmar} />
          <GrupoAvisos titulo="Para tener en cuenta" color="gray" notas={info} />
          <p className="text-[11px] text-brand-muted m-0">Estos avisos son para el asesor; no se le entregan al cliente.</p>
        </section>
      )}

      {/* ===== PROPUESTA ===== */}
      <RevisionIngenieria ingenieria={ingenieria} kitActual={kitCotizado} viabilidadEn={viabilidadEn} />

      <section ref={propuestaRef} id="propuesta" className="card border-2 border-brand-blue/30 space-y-4 scroll-mt-20">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="section-title m-0">Propuesta para el cliente</h2>
          {ingenieria?.estado === 'aprobado' ? (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-800" data-testid="sello-propuesta">✓ Validada por Ingeniería</span>
          ) : (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900" data-testid="sello-propuesta">Preliminar · sujeta a validación de Ingeniería</span>
          )}
        </div>

        {sinConsumo ? (
          <p className="text-sm text-brand-muted m-0">Escriba el consumo de la factura (paso 2) o agregue los equipos (paso 3) para ver la propuesta.</p>
        ) : (
          <>
            <p className="text-sm text-brand-text leading-relaxed m-0">{resumenEnPalabras(r, entrada)}</p>

            {r.kit ? (
              <div className="rounded-xl border border-brand-blue bg-blue-50/50 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">Kit recomendado</div>
                <div className="text-xl font-bold text-brand-text">{r.kit.nombre_completo}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 text-sm">
                  <Incluye icono="☀️" titulo={`${r.kit.paneles} paneles de ${r.kit.panel_w} W`} sub={`${num(r.kit.kwp, 2)} kWp`} />
                  <Incluye icono="🔌" titulo={r.kit.inversor} sub="Inversor 120/240 V" />
                  <Incluye icono="🔋" titulo={`${r.kit.baterias} × ${num(r.kit.kwh_bateria, 1)} kWh`} sub={`útil ${num(r.kit.bateria_util_kwh, 1)} kWh`} />
                </div>
                <p className="text-xs text-brand-muted mt-3 mb-0">
                  Genera cerca de {num(r.kit.generacion_mes)} kWh/mes ({pct(r.cobertura)} de lo que necesita el cliente) y ocupa unos {num(r.kit.area_m2)} m². Estimado con la radiación de Pitalito: no es garantía de producción.
                </p>
                {ahorro !== null && (
                  <p className="text-xs text-brand-text mt-2 mb-0" data-testid="ahorro-factura">
                    Con la tarifa de su factura (${num(entrada.factura.tarifa)}/kWh), esa energía equivale a unos <strong>{$(ahorro)} al mes</strong> que dejaría de pagarle a la red. Es una referencia: el ahorro real depende de cuánto consuma de día y de los cambios de tarifa.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-brand-danger bg-red-50 p-4">
                <div className="text-lg font-bold text-brand-danger">Proyecto a la medida con Ingeniería</div>
                <p className="text-xs text-brand-text mt-1 mb-0">Ningún kit del portafolio aplica. Envíe el caso a Ingeniería con el cálculo técnico de abajo.</p>
              </div>
            )}

            {/* Precio */}
            <div className="border-t border-border pt-4">
              <h3 className="text-sm font-bold text-brand-text mt-0 mb-1">Precio</h3>
              <p className="text-xs text-brand-muted mt-0">El precio de contado es el máximo e incluye la instalación. El descuento solo aplica a contado y requiere autorización escrita de la Dirección.</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
                  El kit elegido se queda corto: el mínimo para este cliente es {r.kits[iTec - 1]?.nombre_completo}.
                </p>
              )}
              {kitCotizado && kitDisponible ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-4 text-xs">
                  <Dato label="Contado (lista)" valor={$(precio.lista)} />
                  <Dato label="Financiado" valor={$(precio.financiado)} />
                  {oferta.formaPago === 'Contado' && <Dato label="Precio mínimo de venta" valor={$(precio.precioMinimo)} />}
                  <div className="bg-brand-blue text-white rounded-lg p-2.5 col-span-2 md:col-span-1">
                    <div className="opacity-80">Precio de venta al cliente</div>
                    <div className="font-bold text-lg mt-0.5">{$(precio.precioVenta)}</div>
                    {precio.valorDescuento > 0 && <div className="opacity-80 mt-0.5">Descuento: {$(precio.valorDescuento)}</div>}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-brand-muted mt-3 mb-0">{kitCotizado ? 'Este kit no está disponible en el portafolio vigente.' : 'A cotizar por Ingeniería.'}</p>
              )}
              {kitCotizado && kitDisponible && kitCotizado.estado !== 'Aprobado' && (
                <p className="text-xs bg-amber-50 text-amber-800 rounded-lg px-3 py-2 mt-3 mb-0">Precio de este kit {kitCotizado.estado.toLowerCase()}: no lo dé en firme hasta que la Dirección lo publique.</p>
              )}
            </div>

            <details className="border-t border-border pt-3">
              <summary className="text-xs font-semibold text-brand-text cursor-pointer">Ver el cálculo técnico (para Ingeniería)</summary>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">
                <ul className="kit-specs">
                  <Fila k={`Consumo base${aislado ? ' (mes más alto)' : ' (promedio)'}`} v={`${num(r.consumoBase, 1)} kWh/mes`} />
                  <Fila k="Consumo de diseño" v={`${num(r.consumoDisenoMes, 1)} kWh/mes · ${num(r.consumoDisenoDia, 2)} kWh/día`} />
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
          </>
        )}

        <div className="border-t border-border pt-4 flex flex-wrap gap-2.5 items-center justify-between">
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={onSave} className="bg-brand-blue hover:bg-brand-blue-dark text-white text-[13px] font-semibold px-4 py-2.5 rounded-lg">Guardar proyecto</button>
            <button type="button" onClick={onCard} disabled={!kitDisponible} className="bg-brand-orange disabled:opacity-40 text-white text-[13px] font-semibold px-4 py-2.5 rounded-lg">✨ Ficha comercial (WhatsApp)</button>
            <button type="button" onClick={onViability} className="border border-border text-brand-text text-[13px] font-semibold px-4 py-2.5 rounded-lg">✉ Solicitar viabilidad</button>
          </div>
          <button type="button" onClick={onReset} className="text-xs text-brand-muted hover:text-brand-danger font-semibold">Nueva cotización</button>
        </div>
        {saveStatus && (
          <p className={`m-0 text-xs font-semibold ${saveStatus.type === 'success' ? 'text-brand-success' : saveStatus.type === 'danger' ? 'text-brand-danger' : 'text-brand-muted'}`}>{saveStatus.message}</p>
        )}
      </section>

      {/* Barra inferior con el resultado mientras se llenan los pasos */}
      {!propuestaVisible && !sinConsumo && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-border shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-7 py-2.5 flex items-center justify-between gap-3">
            <div className="text-xs leading-tight min-w-0">
              <div className="text-brand-muted">Va así:</div>
              <div className="font-bold text-brand-text truncate">
                {r.kit ? `${r.kit.nombre_completo} · ${$(precio?.precioVenta ?? r.kit.precio_contado)}` : 'Proyecto a la medida'}
                {corregir.length > 0 && <span className="text-brand-danger"> · {corregir.length} aviso(s) por corregir</span>}
              </div>
            </div>
            <a href="#propuesta" className="bg-brand-blue text-white text-xs font-bold px-3 py-2 rounded-lg whitespace-nowrap">Ver propuesta ↓</a>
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
  return <div className="max-w-[1280px] mx-auto p-4 sm:p-7 pb-24 space-y-5">{children}</div>;
}

function Paso({ n, titulo, children }) {
  return (
    <section className="card">
      <h2 className="flex items-center gap-2.5 text-sm font-bold text-brand-text mt-0 mb-3">
        <span className="w-6 h-6 rounded-full bg-brand-blue text-white text-xs flex items-center justify-center shrink-0">{n}</span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function GrupoAvisos({ titulo, color, notas }) {
  if (!notas.length) return null;
  const estilos = {
    red: 'bg-red-50 text-brand-danger border-red-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    gray: 'bg-brand-panel text-brand-text border-border'
  };
  return (
    <div>
      <div className="text-xs font-bold text-brand-text mb-1.5">{titulo}</div>
      <ul className="space-y-1.5 m-0 p-0 list-none">
        {notas.map((n, i) => (
          <li key={i} className={`text-xs rounded-lg px-3 py-2 border ${estilos[color]}`}>{n.texto}</li>
        ))}
      </ul>
    </div>
  );
}

function Insignia() {
  return (
    <span className="inline-block text-[10px] font-bold uppercase bg-blue-100 text-brand-blue rounded px-1.5 py-0.5 whitespace-nowrap" title="Consumo promedio de referencia: confirme con la placa del equipo">
      típico
    </span>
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

function Incluye({ icono, titulo, sub }) {
  return (
    <div className="bg-white rounded-lg border border-blue-100 p-2.5">
      <div className="font-semibold text-brand-text">{icono} {titulo}</div>
      <div className="text-xs text-brand-muted">{sub}</div>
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
