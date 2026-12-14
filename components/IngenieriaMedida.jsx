'use client';

import { useEffect, useMemo, useState } from 'react';
import { cambiosFrenteAKit, capacidadArreglo, costoEquipos, dimensionarPreliminar, inversorEquivalente, rangoSerie, sugerirArreglo, sugerirBaterias, sugerirStrings, validarArreglo, validarBaterias } from '../lib/ingenieria';
import { equiposDelKit } from '../lib/catalogo';
import { PARAMETROS_MATERIALES, calcularMateriales, costearLineas } from '../lib/materiales';

const INPUT = 'w-full border border-border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:border-brand-blue bg-[#FFFDE7]';
const fmt = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: d }));
const num = v => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const ESTILO = { corregir: 'border-red-300 bg-red-50 text-red-800', confirmar: 'border-amber-300 bg-amber-50 text-amber-900', info: 'border-gray-200 bg-gray-50 text-gray-700' };
const CARD = 'bg-white border border-border rounded-xl p-4 sm:p-5';
const pesos = v => (v === null || v === undefined ? '—' : `$${Math.round(v).toLocaleString('es-CO')}`);
const fecha = iso => (iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }) : '');
export const ESTADOS_ING = {
  borrador: { texto: 'Borrador de Ingeniería', clase: 'bg-gray-100 text-gray-700' },
  aprobado: { texto: 'Aprobado por Ingeniería', clase: 'bg-green-100 text-green-800' },
  revisar: { texto: 'Ingeniería debe revisar', clase: 'bg-amber-100 text-amber-900' }
};
const TITULO = { corregir: 'Corregir', confirmar: 'Confirmar', info: 'Para tener en cuenta' };

// Diseño inicial a partir del kit cotizado
// Sin kit (a la medida) o a pedido: dimensionamiento preliminar desde el consumo, como la dimensionadora anterior
function disenoDesdeConsumo(equipos, condiciones, resultado, trifasico) {
  const cond = { tMin: condiciones.tMin, tCeldaMax: condiciones.tCeldaMax };
  const p = dimensionarPreliminar(resultado, equipos, cond, { trifasico });
  if (!p) return null;
  return {
    sitio: '',
    tMin: cond.tMin,
    tCeldaMax: cond.tCeldaMax,
    panel: p.panel.modelo,
    inversor: p.inversor.modelo,
    nPaneles: p.nPaneles,
    nInversores: p.nInversores,
    trifasico: p.trifasico,
    configs: p.configs,
    config: p.config,
    bateria: p.bateria?.modelo || '',
    nBaterias: p.nBaterias,
    origen: 'consumo',
    notasPrevio: p.notas
  };
}

function disenoDesdeKit(kit, equipos, condiciones, resultado, trifasico) {
  if (!kit) return disenoDesdeConsumo(equipos, condiciones, resultado, trifasico) || disenoDesdeKitBase(null, equipos, condiciones, resultado);
  return { ...disenoDesdeKitBase(kit, equipos, condiciones, resultado), origen: 'kit', notasPrevio: [`Base: Kit ${kit.codigo} de la cotización (${kit.paneles} × ${kit.panel_w} W, ${kit.inversor}, ${kit.baterias} × ${Number(kit.kwh_bateria).toLocaleString('es-CO')} kWh).`] };
}

function disenoDesdeKitBase(kit, equipos, condiciones, resultado) {
  const base = equiposDelKit(kit, equipos);
  const cond = { tMin: condiciones.tMin, tCeldaMax: condiciones.tCeldaMax };
  const panel = base.panel || equipos.filter(e => e.tipo === 'panel' && e.activo).sort((a, b) => b.specs.pmax - a.specs.pmax)[0];
  const inversor = base.inversor || equipos.find(e => e.tipo === 'inversor' && e.activo);
  const nPaneles = base.nPaneles || 10;
  const sug = panel && inversor ? sugerirStrings(panel, inversor, nPaneles, cond) : null;
  // Sin kit (o sin batería equivalente), el banco sale de las reglas de la dimensionadora anterior
  const sugBat = !base.bateria && inversor ? sugerirBaterias(inversor, equipos.filter(e => e.tipo === 'bateria'), requerido(resultado)) : null;
  return {
    sitio: '',
    tMin: cond.tMin,
    tCeldaMax: cond.tCeldaMax,
    panel: panel?.modelo || '',
    inversor: inversor?.modelo || '',
    nPaneles,
    config: sug ? sug.config : { mppts: [{ strings: [] }] },
    configs: [sug ? sug.config : { mppts: [{ strings: [] }] }],
    nInversores: 1,
    trifasico: false,
    panelAproximado: base.panelAproximado || null,
    bateria: base.bateria?.modelo || sugBat?.bateria.modelo || '',
    nBaterias: base.bateria ? base.nBaterias || 0 : sugBat?.cantidad || 0
  };
}

// Energía y potencia continua que pide la cotización (para revisar el banco)
const requerido = resultado => ({ energiaKwh: resultado?.bateriaNominal || 0, potenciaW: resultado?.cargaContinua || 0 });

export default function IngenieriaMedida({ catalogo, kit, resultado, entrada, proyectoId, cliente, diseno, setDiseno, onGuardar, onIrACotizador, proyectos = [], onAbrirProyecto }) {
  const trifasico = entrada?.servicio === 'Trifásico';
  const { equipos, precios = [], condiciones, cargando, error } = catalogo;
  const [estado, setEstado] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!diseno && equipos.length) setDiseno(disenoDesdeKit(kit, equipos, condiciones, resultado, trifasico));
  }, [diseno, equipos, kit, condiciones, setDiseno]);

  const porModelo = useMemo(() => Object.fromEntries(equipos.map(e => [`${e.tipo}:${e.modelo}`, e])), [equipos]);
  const d = diseno;
  const panel = d ? porModelo[`panel:${d.panel}`] : null;
  const inversor = d ? porModelo[`inversor:${d.inversor}`] : null;
  const bateria = d?.bateria ? porModelo[`bateria:${d.bateria}`] : null;
  const cond = d ? { tMin: num(d.tMin), tCeldaMax: num(d.tCeldaMax) || 70 } : condiciones;
  const inv = inversor?.specs || {};
  const esFoc = inv.familia === 'foc';
  // Varios inversores: una conexión de strings por equipo (los diseños viejos tienen solo "config")
  const configs = d ? (Array.isArray(d.configs) && d.configs.length ? d.configs : [d.config || { mppts: [{ strings: [] }] }]) : [];
  const nInv = configs.length || 1;
  const cap = inversor ? capacidadArreglo(inversor) : { maxUnidades: 1, trifasico: false };
  const es3f = Boolean(d?.trifasico);

  const analisis = useMemo(() => (panel && inversor && d ? validarArreglo(panel, inversor, configs, cond, { trifasico: es3f }) : null), [panel, inversor, d, cond.tMin, cond.tCeldaMax]); // eslint-disable-line react-hooks/exhaustive-deps
  const rango = panel && inversor ? rangoSerie(panel, inversor, cond) : null;
  const banco = inversor && bateria && d ? validarBaterias(inversorEquivalente(inversor, nInv), bateria, d.nBaterias, requerido(resultado)) : null;
  const eqDiseno = d ? { panel, inversor, bateria, nPaneles: num(d.nPaneles), nBaterias: bateria ? num(d.nBaterias) : 0, config: configs[0], configs, nInversores: nInv, trifasico: es3f } : null;
  const cambiosInfo = eqDiseno && panel && inversor ? cambiosFrenteAKit(kit, eqDiseno) : { cambios: [], equipos: [] };
  const costos = eqDiseno ? costoEquipos(eqDiseno, precios) : null;
  const pm = { ...PARAMETROS_MATERIALES, ...(d?.materiales || {}) };
  const mats = eqDiseno && panel && inversor ? calcularMateriales({ panel, inversor, nPaneles: d.nPaneles, config: configs[0], configs, parametros: { ...pm, panelesPorFila: num(pm.panelesPorFila), espaciadoAnclajeMm: num(pm.espaciadoAnclajeMm), cablePorPanelM: num(pm.cablePorPanelM) } }) : null;
  const costoMats = mats ? costearLineas(mats.lineas, precios) : null;
  // Lo que ve el asesor: equipos + estructura (sin precios)
  const resumenEstructura = mats
    ? `Estructura: ${mats.filas.length} fila(s) (${mats.filas.join(' + ')} paneles), anclaje ${pm.techo === 'metal' ? 'hanger bolt (estructura metálica)' : 'hanger wood (vigas de madera)'}`
    : null;
  const pendientes = proyectos
    .filter(p => p.motor === 'v5' && p.viabilidad_solicitada_en && p.parametros?.ingenieria?.estado !== 'aprobado')
    .sort((a, b) => String(a.viabilidad_solicitada_en).localeCompare(String(b.viabilidad_solicitada_en)));

  if (cargando && !equipos.length) return <div className={`${CARD} text-sm text-brand-muted`}>Cargando catálogo de equipos…</div>;
  if (error) return <div className={`${CARD} text-sm text-brand-danger`}>{error}</div>;
  if (!d) return null;

  const cambiar = (campo, valor) => setDiseno(x => ({ ...x, [campo]: valor }));
  const cambiarMat = (campo, valor) => setDiseno(x => ({ ...x, materiales: { ...PARAMETROS_MATERIALES, ...(x.materiales || {}), [campo]: valor } }));
  const sugerir = (n = d.nPaneles) => {
    if (!panel || !inversor) return;
    const s = sugerirArreglo(panel, inversor, num(n), nInv, cond);
    if (!s) {
      setEstado({ tipo: 'danger', mensaje: `No hay una conexión válida para ${n} paneles con ${nInv > 1 ? `${nInv} inversores` : 'este inversor'} y este panel. Cambie la cantidad de paneles o de inversores.` });
      return;
    }
    setDiseno(x => ({ ...x, configs: s.configs, config: s.configs[0], nInversores: s.configs.length, nPaneles: s.paneles }));
    setEstado(s.exacto ? null : { tipo: 'warning', mensaje: `Con ${n} paneles no hay conexión válida: se propone ${s.paneles}.` });
  };
  // Cambia la cantidad de inversores y reparte los paneles de nuevo
  const ponerInversores = (cantidad, trifasicoNuevo = es3f) => {
    let q = Math.max(1, Math.round(num(cantidad)) || 1);
    if (trifasicoNuevo && q % 3 !== 0) q = Math.max(3, Math.round(q / 3) * 3);
    const s = panel && inversor ? sugerirArreglo(panel, inversor, num(d.nPaneles), q, cond) : null;
    setDiseno(x => {
      const actuales = Array.isArray(x.configs) && x.configs.length ? x.configs : [x.config || { mppts: [] }];
      const nuevos = s ? s.configs : Array.from({ length: q }, (_, i) => actuales[i] || actuales[0] || { mppts: [] });
      return { ...x, trifasico: trifasicoNuevo, nInversores: q, configs: nuevos, config: nuevos[0], ...(s ? { nPaneles: s.paneles } : {}) };
    });
    setEstado(s ? (s.exacto ? null : { tipo: 'warning', mensaje: `Con ${q} inversores se proponen ${s.paneles} paneles.` }) : { tipo: 'warning', mensaje: `No se encontró un reparto válido de ${d.nPaneles} paneles en ${q} inversores: ajuste la cantidad de paneles.` });
  };
  const sugerirBanco = () => {
    const s = inversor ? sugerirBaterias(inversor, equipos.filter(e => e.tipo === 'bateria'), requerido(resultado)) : null;
    if (!s) return setEstado({ tipo: 'danger', mensaje: `No hay baterías activas de ${inv.v_bateria} V en el catálogo.` });
    setDiseno(x => ({ ...x, bateria: s.bateria.modelo, nBaterias: s.cantidad }));
    setEstado(null);
  };
  const cambiarEquipo = (campo, modelo) => {
    setDiseno(x => ({ ...x, [campo]: modelo }));
    setEstado(null);
  };
  const ponerString = (k, i, j, valor) => {
    setDiseno(x => {
      const todas = (Array.isArray(x.configs) && x.configs.length ? x.configs : [x.config || { mppts: [] }]).map(c => ({ mppts: (c.mppts || []).map(m => ({ strings: [...(m.strings || [])] })) }));
      const mppts = todas[k].mppts;
      while (mppts.length <= i) mppts.push({ strings: [] });
      const v = Math.max(0, Math.round(num(valor)));
      if (v === 0) mppts[i].strings.splice(j, 1);
      else mppts[i].strings[j] = v;
      mppts[i].strings = mppts[i].strings.filter(Boolean);
      return { ...x, configs: todas, config: todas[0] };
    });
  };
  const ponerStringsFoc = cantidad => {
    const k = Math.max(0, Math.round(num(cantidad)));
    const c = { mppts: [{ strings: Array(k).fill(inv.serie || 1) }] };
    setDiseno(x => ({ ...x, configs: [c], config: c, nInversores: 1 }));
  };

  const guardar = async estadoNuevo => {
    setGuardando(true);
    setEstado(null);
    try {
      const { aprobacion, historial, version, ...base } = d; // los pone la base de datos
      await onGuardar({
        ...base,
        configs,
        config: configs[0],
        nInversores: nInv,
        trifasico: es3f,
        estado: estadoNuevo,
        kitCodigo: kit?.codigo || null,
        cambios: [...cambiosInfo.cambios, ...(pm.estructuraAdicional?.trim() ? [`Requiere construir estructura: ${pm.estructuraAdicional.trim()} (se cotiza aparte).`] : [])],
        equipos: [...cambiosInfo.equipos, ...(resumenEstructura ? [resumenEstructura] : [])],
        materiales: mats ? { parametros: pm, lineas: mats.lineas, filas: mats.filas } : null,
        notas: (d.notas || '').trim(),
        resumen: analisis
          ? {
              valido: analisis.valido && (banco ? banco.valido : true),
              totalPaneles: analisis.totalPaneles,
              kwp: Math.round(analisis.potenciaDc) / 1000,
              strings: configs.map(c => c.mppts.map(m => m.strings)),
              inversores: nInv,
              trifasico: es3f,
              bateriaKwh: banco?.kwh ?? 0,
              avisos: [...analisis.avisos, ...(banco?.avisos || [])].map(a => `${a.nivel}: ${a.texto}`)
            }
          : null,
        guardadoEn: new Date().toISOString()
      });
      setEstado({ tipo: 'success', mensaje: estadoNuevo === 'aprobado' ? '✓ Diseño aprobado: el asesor ya ve los cambios en el proyecto.' : '✓ Borrador guardado en el proyecto.' });
    } catch (err) {
      setEstado({ tipo: 'danger', mensaje: err.message || 'No se pudo guardar el diseño.' });
    } finally {
      setGuardando(false);
    }
  };

  const de = t => equipos.filter(e => e.tipo === t && (e.activo || e.modelo === d[t === 'panel' ? 'panel' : t === 'inversor' ? 'inversor' : 'bateria']));
  const avisoPanel = d.panelAproximado && panel && panel.specs.pmax === d.panelAproximado.usado
    ? [{ nivel: 'confirmar', texto: `La cotización usa paneles de ${d.panelAproximado.cotizado} W y no hay ficha de ese panel: se calcula con el de ${d.panelAproximado.usado} W. Agregue la ficha en Administración o confirme que los voltajes son iguales.` }]
    : [];
  const avisoAprox = panel?.fuente === 'experiencia' ? [{ nivel: 'confirmar', texto: `${panel.nombre}: ${panel.notas || 'datos eléctricos aproximados.'}` }] : [];
  const avisos = [...avisoPanel, ...avisoAprox, ...(analisis?.avisos || []), ...(banco?.avisos || []).map(a => ({ ...a, texto: `Baterías: ${a.texto}` }))];
  const grupos = ['corregir', 'confirmar', 'info'].map(n => ({ n, items: avisos.filter(a => a.nivel === n) })).filter(g => g.items.length);
  const filasMppt = esFoc ? 1 : inv.mppts || 1;
  const strMax = esFoc ? 0 : inv.strings_por_mppt || 1;
  const totalDistinto = analisis && analisis.totalPaneles !== num(d.nPaneles);
  const puedeAprobar = !!proyectoId && analisis?.valido && (!banco || banco.valido) && !totalDistinto;
  const est = ESTADOS_ING[d.estado];

  return (
    <div className="space-y-4">
      <details className={CARD} open={pendientes.length > 0 && !proyectoId} data-testid="bandeja-ingenieria">
        <summary className="cursor-pointer text-sm font-bold text-brand-text">
          📥 Bandeja de Ingeniería: {pendientes.length ? `${pendientes.length} proyecto(s) por validar` : 'sin proyectos pendientes'}
        </summary>
        {pendientes.length > 0 && (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-brand-muted border-b border-border"><th className="py-1 pr-2">Cliente</th><th className="pr-2">Kit</th><th className="pr-2">Viabilidad pedida</th><th className="pr-2">Estado</th><th></th></tr></thead>
              <tbody>
                {pendientes.map(p => (
                  <tr key={p.id} className={`border-b border-border ${p.id === proyectoId ? 'bg-blue-50' : ''}`}>
                    <td className="py-1 pr-2 font-semibold">{p.cliente || 'Sin nombre'}</td>
                    <td className="pr-2">{p.kit_codigo ? `Kit ${p.kit_codigo}` : 'A la medida'}</td>
                    <td className="pr-2">{fecha(p.viabilidad_solicitada_en)}</td>
                    <td className="pr-2">{ESTADOS_ING[p.parametros?.ingenieria?.estado]?.texto || 'Sin revisar'}</td>
                    <td>{p.id === proyectoId ? <span className="text-brand-muted">abierto</span> : <button type="button" className="text-brand-blue underline" onClick={() => onAbrirProyecto?.(p)}>Abrir</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <div className={CARD}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-brand-text m-0">
              📐 Ingeniería a la medida
              {est && <span className={`ml-2 align-middle text-[11px] font-semibold px-2 py-0.5 rounded-full ${est.clase}`} data-testid="estado-ingenieria">{est.texto}</span>}
            </h2>
            {d.aprobacion && (
              <p className="text-xs text-green-800 mt-1 mb-0">Aprobado por <strong>{d.aprobacion.por}</strong> · {fecha(d.aprobacion.en)}</p>
            )}
            <p className="text-xs text-brand-muted mt-1 mb-0">
              {proyectoId ? <>Proyecto: <strong>{cliente || 'sin nombre'}</strong></> : 'Sin proyecto abierto: el diseño no se puede guardar hasta abrir o guardar la cotización.'}
              {kit ? ` · Cotizado: Kit ${kit.codigo} (${kit.paneles} × ${kit.panel_w} W, ${kit.inversor})` : resultado?.aLaMedida ? ' · Cotización: proyecto a la medida' : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="text-xs font-semibold px-3 py-2 rounded-lg border border-border bg-white text-brand-blue" disabled={!kit} title={kit ? '' : 'La cotización no tiene kit'} onClick={() => { setDiseno(x => ({ ...disenoDesdeKit(kit, equipos, condiciones, resultado, trifasico), sitio: x?.sitio || '', notas: x?.notas, materiales: x?.materiales, estado: x?.estado, aprobacion: x?.aprobacion, historial: x?.historial, version: x?.version })); setEstado(null); }}>
              ↺ Partir del kit cotizado
            </button>
            <button type="button" className="text-xs font-semibold px-3 py-2 rounded-lg bg-brand-blue text-white" onClick={() => {
              const nuevo = disenoDesdeConsumo(equipos, condiciones, resultado, trifasico);
              if (!nuevo) return setEstado({ tipo: 'danger', mensaje: 'No hay paneles o inversores activos en el catálogo.' });
              setDiseno(x => ({ ...nuevo, sitio: x?.sitio || '', tMin: x?.tMin ?? nuevo.tMin, tCeldaMax: x?.tCeldaMax ?? nuevo.tCeldaMax, notas: x?.notas, materiales: x?.materiales, estado: x?.estado, aprobacion: x?.aprobacion, historial: x?.historial, version: x?.version }));
              setEstado(null);
            }}>
              ⚙ Dimensionar desde el consumo
            </button>
            {!proyectoId && onIrACotizador && (
              <button type="button" className="text-xs font-semibold px-3 py-2 rounded-lg border border-border bg-white text-brand-muted" onClick={onIrACotizador}>Ir al cotizador</button>
            )}
          </div>
        </div>
      </div>

      {Array.isArray(d.notasPrevio) && d.notasPrevio.length > 0 && (
        <div className="border border-blue-200 bg-blue-50 rounded-xl px-4 py-3 text-xs text-brand-text" data-testid="base-previo">
          <strong>{d.origen === 'consumo' ? '⚙ Dimensionamiento preliminar desde el consumo' : '↺ Dimensionamiento preliminar desde el kit'}</strong>
          <span className="text-brand-muted"> · es una base para ajustar y aprobar</span>
          <ul className="m-0 mt-1 pl-4">{d.notasPrevio.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      )}

      {/* 1. Sitio */}
      <div className={CARD}>
        <h3 className="text-sm font-bold text-brand-text mt-0 mb-2">1. Condiciones del sitio</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-brand-muted">Lugar
            <input className={INPUT} value={d.sitio || ''} placeholder="Ej. vereda, municipio, altura" onChange={e => cambiar('sitio', e.target.value)} />
          </label>
          <label className="text-xs text-brand-muted">Temperatura mínima (°C)
            <input className={INPUT} inputMode="decimal" aria-label="Temperatura mínima" value={d.tMin} onChange={e => cambiar('tMin', e.target.value)} />
            <span className="block mt-0.5">La madrugada más fría del lugar. Más frío = más voltaje en los strings.</span>
          </label>
          <label className="text-xs text-brand-muted">Temperatura máx. de celda (°C)
            <input className={INPUT} inputMode="decimal" value={d.tCeldaMax} onChange={e => cambiar('tCeldaMax', e.target.value)} />
            <span className="block mt-0.5">Panel al sol de mediodía. Más calor = menos voltaje.</span>
          </label>
        </div>
      </div>

      {/* 2. Equipos */}
      <div className={CARD}>
        <h3 className="text-sm font-bold text-brand-text mt-0 mb-2">2. Equipos</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-brand-muted">Panel
            <select className={INPUT} aria-label="Panel" value={d.panel} onChange={e => cambiarEquipo('panel', e.target.value)}>
              {de('panel').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}</option>)}
            </select>
            {panel && <span className="block mt-0.5">Voc {panel.specs.voc} V · Vmp {panel.specs.vmp} V · Isc {panel.specs.isc} A · Imp {panel.specs.imp} A</span>}
          </label>
          <label className="text-xs text-brand-muted">Inversor
            <select className={INPUT} aria-label="Inversor" value={d.inversor} onChange={e => cambiarEquipo('inversor', e.target.value)}>
              {de('inversor').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}{p.fuente === 'experiencia' ? ' (regla Sinergy)' : ''}</option>)}
            </select>
            {inversor && (
              <span className="block mt-0.5">
                {esFoc
                  ? `Regla Sinergy: strings de ${inv.serie}, máx. ${inv.max_paneles} paneles`
                  : `${inv.mppts} MPPT × ${inv.strings_por_mppt} strings · máx. ${inv.v_dc_max} V · MPPT ${inv.v_mppt_min}–${inv.v_mppt_max} V · ${inv.i_mppt_max} A`}
              </span>
            )}
          </label>
          <label className="text-xs text-brand-muted">Cantidad de paneles
            <div className="flex gap-2">
              <input className={INPUT} inputMode="numeric" aria-label="Cantidad de paneles" value={d.nPaneles} onChange={e => cambiar('nPaneles', e.target.value)} />
              <button type="button" className="text-xs font-semibold px-3 rounded-lg bg-brand-blue text-white whitespace-nowrap" onClick={() => sugerir()}>Sugerir conexión</button>
            </div>
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3" data-testid="arreglo-inversores">
          <label className="text-xs text-brand-muted">Cantidad de inversores
            <input className={INPUT} inputMode="numeric" aria-label="Cantidad de inversores" value={nInv} disabled={cap.maxUnidades === 1}
              onChange={e => ponerInversores(e.target.value)} />
            <span className="block mt-0.5">{cap.maxUnidades === 1 ? 'Este modelo no se conecta en paralelo (solo Sosen o Deye).' : `Este modelo: hasta ${cap.maxUnidades} en paralelo, con un banco de baterías común.`}</span>
          </label>
          <label className="text-xs text-brand-text flex items-start gap-2 sm:col-span-2 mt-4">
            <input type="checkbox" className="mt-0.5" aria-label="Trifásico" checked={es3f} disabled={!cap.trifasico && !es3f} onChange={e => ponerInversores(e.target.checked ? Math.max(3, nInv) : nInv, e.target.checked)} />
            <span>
              <strong>Trifásico 208/120 V</strong>: 3 inversores, uno por fase (o múltiplos de 3).
              {trifasico && !es3f ? <span className="text-amber-700"> La cotización dice servicio trifásico.</span> : ''}
              {!cap.trifasico ? <span className="text-brand-muted"> Este modelo no arma trifásico.</span> : ''}
            </span>
          </label>
        </div>
      </div>

      {/* 3. Strings */}
      <div className={CARD}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-brand-text mt-0 mb-2">3. Conexión de strings</h3>
          {rango && (
            <span className="text-xs text-brand-muted">
              {rango.porRegla ? `Strings de ${rango.min} paneles (regla Sinergy)` : `Con ${cond.tMin} °C: de ${rango.min} a ${rango.max} paneles por string`}
            </span>
          )}
        </div>

        {esFoc ? (
          <label className="text-xs text-brand-muted block max-w-xs">Strings de {inv.serie} paneles en paralelo
            <input className={INPUT} inputMode="numeric" aria-label="Cantidad de strings" value={configs[0]?.mppts?.[0]?.strings.length || 0} onChange={e => ponerStringsFoc(e.target.value)} />
          </label>
        ) : (
          <div className="space-y-3">
            {configs.map((c, k) => (
              <div key={k} data-testid={`inversor-${k + 1}`}>
                {nInv > 1 && (
                  <div className="text-xs font-bold text-brand-text mb-1">
                    Inversor {k + 1}{es3f ? ` · fase ${['A', 'B', 'C'][k % 3]}` : ''}
                    <span className="font-normal text-brand-muted"> · {analisis?.porInversor[k]?.totalPaneles ?? 0} paneles</span>
                  </div>
                )}
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(filasMppt, 4)}, minmax(0, 1fr))` }}>
                  {Array.from({ length: filasMppt }).map((_, i) => (
                    <div key={i} className="border border-border rounded-lg p-2">
                      <div className="text-xs font-semibold text-brand-text mb-1">MPPT {i + 1}</div>
                      {Array.from({ length: strMax }).map((__, j) => (
                        <label key={j} className="text-[11px] text-brand-muted block">String {j + 1}
                          <input className={INPUT} inputMode="numeric" aria-label={`${nInv > 1 ? `Inversor ${k + 1} ` : ''}MPPT ${i + 1} string ${j + 1}`} placeholder="—"
                            value={c.mppts?.[i]?.strings?.[j] ?? ''} onChange={e => ponerString(k, i, j, e.target.value)} />
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {analisis && analisis.filas.some(f => f.strings.length) && (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-brand-muted border-b border-border">
                  {nInv > 1 && <th className="py-1 pr-2">Inv.</th>}<th className="py-1 pr-2">{esFoc ? 'Entrada' : 'MPPT'}</th><th className="pr-2">Strings</th><th className="pr-2">Paneles</th>
                  <th className="pr-2" title={`A ${cond.tMin} °C`}>Voc máx (frío)</th><th className="pr-2" title={`Celda a ${cond.tCeldaMax} °C`}>Vmp mín (calor)</th>
                  <th className="pr-2">Corriente Imp</th><th className="pr-2">Isc</th><th>kWp</th>
                </tr>
              </thead>
              <tbody>
                {analisis.filas.filter(f => f.strings.length).map(f => {
                  const rojoV = !esFoc && f.vocMax > inv.v_dc_max;
                  const ambarV = !esFoc && f.vmpMin < inv.v_mppt_min;
                  const ambarI = !esFoc && inv.i_mppt_max && f.imp > inv.i_mppt_max;
                  const rojoI = !esFoc && inv.isc_mppt_max && f.isc > inv.isc_mppt_max;
                  return (
                    <tr key={`${f.inversor}-${f.mppt}`} className="border-b border-border">
                      {nInv > 1 && <td className="py-1 pr-2">{f.inversor}</td>}
                      <td className="py-1 pr-2 font-semibold">{f.mppt}</td>
                      <td className="pr-2">{f.strings.length} × {f.strings.join(' / ')}</td>
                      <td className="pr-2">{f.paneles}</td>
                      <td className={`pr-2 ${rojoV ? 'text-red-700 font-bold' : ''}`}>{fmt(f.vocMax, 0)} V{!esFoc ? <span className="text-brand-muted"> / {inv.v_dc_max}</span> : ''}</td>
                      <td className={`pr-2 ${ambarV ? 'text-amber-700 font-bold' : ''}`}>{fmt(f.vmpMin, 0)} V</td>
                      <td className={`pr-2 ${ambarI ? 'text-amber-700 font-bold' : ''}`}>{fmt(f.imp)} A{!esFoc && inv.i_mppt_max ? <span className="text-brand-muted"> / {inv.i_mppt_max}</span> : ''}</td>
                      <td className={`pr-2 ${rojoI ? 'text-red-700 font-bold' : ''}`}>{fmt(f.isc)} A</td>
                      <td>{fmt(f.potencia / 1000, 2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {analisis && (
          <p className="text-xs mt-2 mb-0 text-brand-text" data-testid="resumen-strings">
            <strong>{analisis.totalPaneles} paneles</strong> · {fmt(analisis.potenciaDc / 1000, 2)} kWp
            {nInv > 1 ? ` · ${nInv} inversores = ${fmt(analisis.potenciaAc / 1000)} kW${es3f ? ' (trifásico)' : ''}` : ''}
            {analisis.relacionDcAc !== null ? ` · paneles/inversor ${fmt(analisis.relacionDcAc * 100, 0)} %` : ''}
            {totalDistinto ? <span className="text-amber-700"> · la cantidad de paneles indicada es {d.nPaneles}</span> : ''}
            {' · '}
            <span className={analisis.valido ? 'text-green-700 font-semibold' : 'text-red-700 font-semibold'}>{analisis.valido ? 'Conexión válida' : 'Conexión con errores'}</span>
          </p>
        )}
      </div>

      {/* 4. Baterías */}
      <div className={CARD}>
        <h3 className="text-sm font-bold text-brand-text mt-0 mb-2">4. Banco de baterías</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-brand-muted sm:col-span-2">Batería
            <select className={INPUT} aria-label="Batería" value={d.bateria} onChange={e => cambiarEquipo('bateria', e.target.value)}>
              <option value="">Sin baterías</option>
              {de('bateria').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-brand-muted">Cantidad
            <div className="flex gap-2">
              <input className={INPUT} inputMode="numeric" aria-label="Cantidad de baterías" value={d.nBaterias} onChange={e => cambiar('nBaterias', e.target.value)} />
              <button type="button" className="text-xs font-semibold px-3 rounded-lg bg-brand-blue text-white whitespace-nowrap" onClick={sugerirBanco}>Sugerir baterías</button>
            </div>
          </label>
        </div>
        <p className="text-xs text-brand-muted mt-1 mb-0">
          Reglas Sinergy: en 24 V siempre 2 baterías de 12,8 V en serie; en 48 V baterías de 51,2 V (5,1 kW recomendados la de 11 kWh, 7,5 kW la de 16 kWh).
        </p>
        {banco && (
          <p className="text-xs mt-2 mb-0 text-brand-text" data-testid="resumen-baterias">
            {banco.serie > 1 ? `${banco.cantidad} baterías = ${banco.grupos} grupo(s) de ${banco.serie} en serie · ` : ''}
            <strong>{fmt(banco.kwh, 2)} kWh útiles</strong>
            {banco.pBanco ? ` · ${fmt(banco.pBanco / 1000)} kW recomendados` : banco.iDescarga ? ` · entregan hasta ${banco.iDescarga} A${banco.iInversor ? ` (el inversor pide hasta ${banco.iInversor} A)` : ''}` : ''}
            {resultado?.bateriaNominal ? ` · la cotización pide ${fmt(resultado.bateriaNominal, 2)} kWh` : ''}
            {resultado?.cargaContinua ? ` y ${fmt(resultado.cargaContinua / 1000)} kW continuos` : ''}
          </p>
        )}
      </div>

      {/* Avisos */}
      {grupos.length > 0 && (
        <div className={`${CARD} space-y-2`} data-testid="avisos-ingenieria">
          {grupos.map(g => (
            <div key={g.n} className={`border rounded-lg px-3 py-2 text-xs ${ESTILO[g.n]}`}>
              <strong>{TITULO[g.n]}</strong>
              <ul className="m-0 mt-1 pl-4">{g.items.map((a, i) => <li key={i}>{a.texto}</li>)}</ul>
            </div>
          ))}
        </div>
      )}

      {/* 5. Cambios para el asesor */}
      <div className={CARD} data-testid="cambios-ingenieria">
        <h3 className="text-sm font-bold text-brand-text mt-0 mb-1">5. Cambios frente a la cotización</h3>
        <p className="text-xs text-brand-muted mt-0 mb-2">Esto es lo que verá el asesor en el proyecto (sin precios de compra).</p>
        <ul className="text-xs text-brand-text m-0 pl-4">{cambiosInfo.cambios.map((c, i) => <li key={i}>{c}</li>)}</ul>
        <p className="text-xs font-semibold text-brand-text mt-2 mb-1">Equipos finales</p>
        <ul className="text-xs text-brand-text m-0 pl-4">{cambiosInfo.equipos.map((c, i) => <li key={i}>{c}</li>)}</ul>
        <label className="text-xs text-brand-muted block mt-3">Notas para el asesor y el cliente
          <textarea className={`${INPUT} min-h-[70px]`} aria-label="Notas de Ingeniería" value={d.notas || ''} placeholder="Ej. El techo solo permite 18 paneles; se cambia a 585 W. Se requiere breaker de 63 A en el tablero."
            onChange={e => cambiar('notas', e.target.value)} />
        </label>
      </div>

      {/* 6. Estructura y materiales */}
      {mats && (
        <div className={CARD} data-testid="materiales-ingenieria">
          <h3 className="text-sm font-bold text-brand-text mt-0 mb-1">6. Estructura, cable y caja combinadora (previo)</h3>
          <p className="text-xs text-brand-muted mt-0 mb-2">Cálculo preliminar con las reglas de Sinergy; ajústelo con la visita de campo.</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="text-xs text-brand-muted">Techo
              <select className={INPUT} aria-label="Tipo de techo" value={pm.techo} onChange={e => cambiarMat('techo', e.target.value)}>
                <option value="madera">Vigas de madera (hanger wood)</option>
                <option value="metal">Estructura metálica (hanger bolt)</option>
              </select>
            </label>
            <label className="text-xs text-brand-muted">Paneles por fila (máx.)
              <input className={INPUT} inputMode="numeric" aria-label="Paneles por fila" value={pm.panelesPorFila} onChange={e => cambiarMat('panelesPorFila', e.target.value)} />
            </label>
            <label className="text-xs text-brand-muted">Distancia entre hangers (mm)
              <input className={INPUT} inputMode="numeric" value={pm.espaciadoAnclajeMm} onChange={e => cambiarMat('espaciadoAnclajeMm', e.target.value)} />
            </label>
            <label className="text-xs text-brand-muted">Cable por panel (m)
              <input className={INPUT} inputMode="decimal" value={pm.cablePorPanelM} onChange={e => cambiarMat('cablePorPanelM', e.target.value)} />
            </label>
            <label className="text-xs text-brand-muted col-span-2 sm:col-span-4">¿Requiere construir estructura? (déjelo vacío si no)
              <input className={INPUT} aria-label="Estructura adicional" value={pm.estructuraAdicional || ''} placeholder="Ej. pérgola metálica de 6 × 4 m en el patio" onChange={e => cambiarMat('estructuraAdicional', e.target.value)} />
            </label>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-brand-muted border-b border-border"><th className="py-1 pr-2">Material</th><th className="pr-2">Código</th><th className="pr-2">Cant.</th><th className="pr-2 text-right">Unitario</th><th className="pr-2 text-right">Total sin IVA</th><th className="text-right">Total con IVA</th></tr></thead>
              <tbody>
                {costoMats.lineas.map((l, i) => (
                  <tr key={i} className="border-b border-border">
                    <td className="py-1 pr-2">{l.concepto}</td><td className="pr-2">{l.codigo}</td><td className="pr-2">{l.cantidad} {l.unidad}</td>
                    <td className="pr-2 text-right">{pesos(l.unitario)}</td><td className="pr-2 text-right">{pesos(l.total)}</td><td className="text-right">{pesos(l.totalIva ?? l.total)}</td>
                  </tr>
                ))}
                <tr className="font-semibold"><td className="py-1" colSpan={4}>Total materiales</td><td className="pr-2 text-right">{pesos(costoMats.total)}</td><td className="text-right">{pesos(costoMats.totalIva)}</td></tr>
              </tbody>
            </table>
          </div>
          <ul className="text-xs text-brand-muted m-0 mt-2 pl-4">{mats.notas.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      )}

      {/* 7. Costos (solo Preventa/Admin) */}
      {costos && (
        <div className={CARD} data-testid="costos-ingenieria">
          <h3 className="text-sm font-bold text-brand-text mt-0 mb-1">7. Costo de equipos principales</h3>
          <p className="text-xs text-brand-muted mt-0 mb-2">Precios de compra de la lista del proveedor (Administración). Solo los ven Preventa y Admin; no se guardan en el proyecto.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-brand-muted border-b border-border"><th className="py-1 pr-2">Equipo</th><th className="pr-2">Código</th><th className="pr-2">Cant.</th><th className="pr-2 text-right">Unitario</th><th className="pr-2 text-right">Total sin IVA</th><th className="text-right">Total con IVA</th></tr>
              </thead>
              <tbody>
                {costos.lineas.map((l, i) => (
                  <tr key={i} className="border-b border-border">
                    <td className="py-1 pr-2">{l.equipo}</td><td className="pr-2">{l.codigo || '—'}</td><td className="pr-2">{l.cantidad}</td>
                    <td className="pr-2 text-right">{pesos(l.unitario)}</td><td className="pr-2 text-right">{pesos(l.total)}</td><td className="text-right">{pesos(l.totalIva ?? l.total)}</td>
                  </tr>
                ))}
                <tr className="font-semibold"><td className="py-1" colSpan={4}>Total equipos principales</td><td className="pr-2 text-right">{pesos(costos.total)}</td><td className="text-right">{pesos(costos.totalIva)}</td></tr>
                {costoMats && (
                  <tr className="font-bold text-brand-text border-t-2 border-border" data-testid="total-proyecto"><td className="py-1" colSpan={4}>Total equipos + materiales</td><td className="pr-2 text-right">{pesos(costos.total + costoMats.total)}</td><td className="text-right">{pesos(costos.totalIva + costoMats.totalIva)}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {costos.sinPrecio.length > 0 && <p className="text-xs text-amber-700 mt-2 mb-0">Sin precio en la lista: {costos.sinPrecio.join(', ')}. Vincúlelo en Administración.</p>}
          {kit?.precio_contado ? <p className="text-xs text-brand-muted mt-2 mb-0">Precio de venta del Kit {kit.codigo} (contado, con instalación): {pesos(kit.precio_contado)}. Faltan protecciones (breakers, DPS) y mano de obra.</p> : null}
        </div>
      )}

      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!proyectoId || guardando} onClick={() => guardar('borrador')}
            className="text-sm font-semibold px-4 py-2 rounded-lg border border-brand-blue text-brand-blue bg-white disabled:opacity-50">
            Guardar borrador
          </button>
          <button type="button" disabled={!puedeAprobar || guardando} onClick={() => guardar('aprobado')}
            className="text-sm font-semibold px-4 py-2 rounded-lg bg-green-700 text-white disabled:opacity-50">
            {guardando ? 'Guardando…' : '✓ Aprobar diseño'}
          </button>
          {!puedeAprobar && proyectoId && <span className="text-xs text-brand-muted">Para aprobar, corrija los avisos en rojo{totalDistinto ? ' y cuadre la cantidad de paneles' : ''}.</span>}
          {estado && (
            <span role="status" className={`text-xs ${estado.tipo === 'danger' ? 'text-brand-danger' : estado.tipo === 'success' ? 'text-green-700' : 'text-amber-700'}`}>{estado.mensaje}</span>
          )}
        </div>
        {Array.isArray(d.historial) && d.historial.length > 0 && (
          <details className="text-xs" data-testid="historial-ingenieria">
            <summary className="cursor-pointer text-brand-blue">Historial ({d.historial.length})</summary>
            <ul className="m-0 mt-1 pl-4">
              {[...d.historial].reverse().map((h, i) => (
                <li key={i}><strong>{ESTADOS_ING[h.estado]?.texto || h.estado}</strong> · {h.por} · {fecha(h.en)}{h.cambios?.length ? ` — ${h.cambios.join('; ')}` : ''}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
