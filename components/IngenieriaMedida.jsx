'use client';

import { useEffect, useMemo, useState } from 'react';
import { cambiosFrenteAKit, capacidadArreglo, costoEquipos, dimensionarPreliminar, inversorEquivalente, rangoSerie, sugerirArreglo, sugerirBaterias, sugerirStrings, validarArreglo, validarBaterias } from '../lib/ingenieria';
import { equiposDelKit } from '../lib/catalogo';
import { PARAMETROS_MATERIALES, calcularMateriales, costearLineas } from '../lib/materiales';
import Paso from './Paso';
import { supabase } from '../lib/supabase';
import { PARAMETROS_VENTA, precioVenta, valoresKit } from '../lib/precio-venta';
import { clave as claveMaterial, parsearMaterial, reconocer, valorarMaterial } from '../lib/material-pedido';
import { disenoIgualAlKit } from '../lib/propuesta';
import MaterialPedido from './MaterialPedido';
import ArmadoPaneles from './ArmadoPaneles';
import { armadoAutomatico, contarPaneles, medidasPanel, resumenArmado } from '../lib/armado';

const INPUT = 'campo';
const fmt = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-CO', { maximumFractionDigits: d }));
const num = v => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const ESTILO = { corregir: 'border-brand-danger text-[#7A2410]', confirmar: 'border-[#E0A100] text-[#5C4300]', info: 'border-border text-brand-text' };
const CARD = 'hoja';
const pesos = v => (v === null || v === undefined ? '—' : `$${Math.round(v).toLocaleString('es-CO')}`);
const pct = v => `${(v * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`;
const soloDigitos = v => String(v).replace(/\D/g, '');
const fecha = iso => (iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }) : '');
export const ESTADOS_ING = {
  borrador: { texto: 'Borrador de Ingeniería', clase: 'bg-white/15 text-white' },
  aprobado: { texto: 'Aprobado por Ingeniería', clase: 'bg-[#D6F5E5] text-[#0B5E3B]' },
  revisar: { texto: 'Ingeniería debe revisar', clase: 'bg-[#FFE600] text-[#3D3500]' }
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
  // Ajustes del precio de venta (margen %, otros materiales, mano de obra, financiación %); vacío = valores del kit
  const [ajustes, setAjustes] = useState({});
  // Material medido en campo: texto como lo mandan los técnicos y correcciones de Ingeniería por línea
  const [material, setMaterial] = useState({ texto: '', correcciones: {}, deVisita: '' });
  const [desplazamiento, setDesplazamiento] = useState('');
  const [alias, setAlias] = useState([]);

  useEffect(() => {
    let vivo = true;
    setAjustes({});
    setMaterial({ texto: '', correcciones: {}, deVisita: '' });
    setDesplazamiento('');
    supabase
      .from('material_alias')
      .select('texto, codigo')
      .then(({ data }) => vivo && setAlias(data || []));
    if (!proyectoId) return undefined;
    Promise.all([
      supabase.from('ingenieria_precios').select('*').eq('proyecto_id', proyectoId),
      supabase.from('visitas').select('material_pedido').eq('proyecto_id', proyectoId)
    ]).then(([rp, rv]) => {
      if (!vivo) return;
      const f = rp.data?.[0];
      const deVisita = rv.error ? '' : rv.data?.[0]?.material_pedido || '';
      if (f) {
        setAjustes({
          margen: String(+(f.margen * 100).toFixed(2)).replace('.', ','),
          otros: String(Math.round(f.otros_materiales)),
          manoObra: String(Math.round(f.mano_obra)),
          financiacion: String(+(f.financiacion * 100).toFixed(2)).replace('.', ',')
        });
        if (Number(f.desplazamiento) > 0) setDesplazamiento(String(Math.round(f.desplazamiento)));
      }
      const correcciones = Object.fromEntries((f?.material_lineas || []).map((l, i) => [i, { codigo: l.codigo ?? null, cantidad: l.cantidad ?? null }]));
      setMaterial({ texto: f?.material_texto ?? deVisita, correcciones: f?.material_texto ? correcciones : {}, deVisita });
    });
    return () => {
      vivo = false;
    };
  }, [proyectoId]);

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
  // Armado físico: el que armó Ingeniería, o uno automático que sigue la cantidad de paneles
  const armadoPropio = pm.armado?.grupos?.length && !pm.armado.automatico ? pm.armado : null;
  const armadoActual = armadoPropio || armadoAutomatico(num(d?.nPaneles), num(pm.panelesPorFila) || 8);
  const armadoDistinto = d ? contarPaneles(armadoActual) !== num(d.nPaneles) : false;
  const mats = eqDiseno && panel && inversor ? calcularMateriales({ panel, inversor, nPaneles: d.nPaneles, config: configs[0], configs, parametros: { ...pm, armado: armadoActual, panelesPorFila: num(pm.panelesPorFila), cablePorPanelM: num(pm.cablePorPanelM) } }) : null;
  const costoMats = mats ? costearLineas(mats.lineas, precios) : null;
  // Lo que ve el asesor: equipos + estructura (sin precios)
  const resumenEstructura = mats
    ? `Estructura: ${resumenArmado(mats.estructura)}; anclaje ${pm.techo === 'metal' ? 'hanger bolt (estructura metálica)' : 'hanger wood (vigas de madera)'}`
    : null;
  // Precio de venta con el método de los kits 2027
  const valores = inversor && d ? valoresKit({ inversor, nInversores: nInv, nPaneles: num(d.nPaneles) }) : null;
  const dado = k => ajustes[k] !== undefined && ajustes[k] !== '';
  const paramVenta = valores
    ? {
        margen: dado('margen') ? num(ajustes.margen) / 100 : valores.margen,
        otrosMateriales: dado('otros') ? num(ajustes.otros) : valores.otrosMateriales,
        manoObra: dado('manoObra') ? num(ajustes.manoObra) : valores.manoObra,
        financiacion: dado('financiacion') ? num(ajustes.financiacion) / 100 : valores.financiacion
      }
    : null;
  // Material pedido: lo que el precio ya considera es "otros materiales"; si lo medido pasa, se cobra el exceso
  const cableIncluido = Object.fromEntries((costoMats?.lineas || []).filter(l => /^FO37[23]$/.test(l.codigo)).map(l => [l.codigo, l.cantidad]));
  const lineasMaterial = reconocer(
    parsearMaterial(material.texto).map((l, i) => {
      const c = material.correcciones[i];
      return c ? { ...l, ...(c.codigo !== undefined ? { codigo: c.codigo } : {}), ...(c.cantidad !== undefined && c.cantidad !== null ? { cantidad: c.cantidad } : {}) } : l;
    }),
    precios,
    alias,
    Object.keys(cableIncluido)
  );
  const valorMaterial = paramVenta && material.texto.trim() ? valorarMaterial(lineasMaterial, { cableIncluido, considerado: paramVenta.otrosMateriales }) : null;
  const kitIgual = Boolean(kit?.precio_contado && d && disenoIgualAlKit({ ...d, nInversores: nInv }, kit));
  const lineasVenta = [
    ...(costos?.lineas || []).map(l => ({ concepto: l.equipo, cantidad: l.cantidad, unitarioIva: l.unitarioIva ?? l.unitario, costoReal: l.costoReal })),
    ...(costoMats?.lineas || []).map(l => ({ concepto: l.concepto, cantidad: l.cantidad, unitarioIva: l.unitarioIva ?? l.unitario, costoReal: l.costoReal }))
  ];
  const venta = costos && paramVenta
    ? precioVenta({
        lineas: lineasVenta,
        ...paramVenta,
        otrosMateriales: Math.max(paramVenta.otrosMateriales, valorMaterial?.medido || 0),
        desplazamiento: num(desplazamiento),
        kit: kitIgual ? { precio: Number(kit.precio_contado), otrosIncluidos: paramVenta.otrosMateriales } : null
      })
    : null;
  const guardarAlias = async (texto, codigo) => {
    if (!texto || !codigo) return;
    const { error: e } = await supabase.from('material_alias').upsert({ texto, codigo }, { onConflict: 'texto' });
    if (!e) setAlias(a => [...a.filter(x => x.texto !== texto), { texto, codigo }]);
  };
  const sinPrecioVenta = [...(costos?.sinPrecio || []), ...(costoMats?.sinPrecio || [])];
  const pendientes = proyectos
    .filter(p => p.motor === 'v5' && p.viabilidad_solicitada_en && p.parametros?.ingenieria?.estado !== 'aprobado')
    .sort((a, b) => String(a.viabilidad_solicitada_en).localeCompare(String(b.viabilidad_solicitada_en)));

  if (cargando && !equipos.length) return <div className={`${CARD} m-6 text-sm text-brand-muted`}>Cargando catálogo de equipos…</div>;
  if (error) return <div className={`${CARD} m-6 text-sm text-brand-danger`}>{error}</div>;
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
        materiales: mats
          ? { parametros: { ...pm, armado: { ...armadoActual, automatico: !armadoPropio, panel: { largo_mm: medidasPanel(panel).largo, ancho_mm: medidasPanel(panel).ancho } } }, lineas: mats.lineas, filas: mats.filas }
          : null,
        notas: (d.notas || '').trim(),
        // el asesor ve solo el precio; margen y costos quedan en ingenieria_precios
        precio: venta && venta.contado > 0 ? { contado: venta.contado, credito: Math.round(venta.credito), metodo: venta.precioKit !== null ? 'precio-kit' : 'kits-2027' } : null,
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
      if (paramVenta && proyectoId) {
        const { error: ep } = await supabase.from('ingenieria_precios').upsert(
          { proyecto_id: proyectoId, margen: paramVenta.margen, otros_materiales: paramVenta.otrosMateriales, mano_obra: paramVenta.manoObra, financiacion: paramVenta.financiacion },
          { onConflict: 'proyecto_id' }
        );
        if (ep) throw new Error(`El diseño se guardó, pero no el margen: ${ep.message}`);
        if (material.texto.trim() || num(desplazamiento) > 0) {
          const { error: em } = await supabase
            .from('ingenieria_precios')
            .update({
              material_texto: material.texto.trim() || null,
              material_lineas: (valorMaterial?.detalle || []).map(l => ({ linea: l.linea, cantidad: l.cantidad, codigo: l.codigo || null, unitario: l.unitario, total: l.total })),
              desplazamiento: num(desplazamiento)
            })
            .eq('proyecto_id', proyectoId);
          if (em) throw new Error(`El diseño se guardó, pero no el material ni el desplazamiento (¿falta la migración 012?): ${em.message}`);
        }
      }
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
  // Sosen: para trabajar con la red necesita 220 V; con servicio monofásico 120 V solo funciona aislado
  const avisoSosen = inv?.familia === 'sosen' && entrada?.tipoSistema === 'Híbrido (con red)' && entrada?.servicio === 'Monofásico 120 V'
    ? [{ nivel: 'confirmar', texto: 'El Sosen necesita 220 V (bifásico 120/240 V) para trabajar con la red y el predio es monofásico 120 V: use un FOC Energy, confirme que el servicio pase a bifásico o deje el sistema sin conexión a la red.' }]
    : [];
  const avisoArmado = armadoDistinto ? [{ nivel: 'corregir', texto: `El armado en el techo tiene ${contarPaneles(armadoActual)} paneles y el diseño ${d.nPaneles}. Cuádrelos en el paso 5.` }] : [];
  const avisos = [...avisoPanel, ...avisoAprox, ...avisoSosen, ...avisoArmado, ...(analisis?.avisos || []), ...(banco?.avisos || []).map(a => ({ ...a, texto: `Baterías: ${a.texto}` }))];
  const grupos = ['corregir', 'confirmar', 'info'].map(n => ({ n, items: avisos.filter(a => a.nivel === n) })).filter(g => g.items.length);
  const filasMppt = esFoc ? 1 : inv.mppts || 1;
  const strMax = esFoc ? 0 : inv.strings_por_mppt || 1;
  const totalDistinto = analisis && analisis.totalPaneles !== num(d.nPaneles);
  const puedeAprobar = !!proyectoId && analisis?.valido && (!banco || banco.valido) && !totalDistinto && !armadoDistinto;
  const est = ESTADOS_ING[d.estado];

  const L = 'etiqueta';
  const BOTON2 = 'text-[13px] font-semibold px-3 py-2 rounded-lg border border-border bg-white text-brand-blue hover:border-brand-blue whitespace-nowrap';
  const BOTON1 = 'text-[13px] font-semibold px-3 py-2 rounded-lg bg-brand-blue text-white hover:bg-brand-blue-dark whitespace-nowrap';
  const totalCostoIva = costos && costoMats ? costos.totalIva + costoMats.totalIva : costos?.totalIva ?? null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-7 py-6 sm:py-8">
      <details className="hoja !py-3 !px-4 sm:!px-5" open={pendientes.length > 0 && !proyectoId} data-testid="bandeja-ingenieria">
        <summary className="cursor-pointer text-[14px] font-semibold text-[#1E2A40] flex items-center gap-2">
          Bandeja de Ingeniería
          <span className={`text-[12px] px-2 py-px rounded-full ${pendientes.length ? 'bg-brand-blue text-white' : 'bg-[#EEF2F8] text-brand-muted'}`}>
            {pendientes.length ? `${pendientes.length} por validar` : 'sin pendientes'}
          </span>
        </summary>
        {pendientes.length > 0 && (
          <div className="overflow-x-auto mt-3">
            <table className="tabla">
              <thead><tr><th>Cliente</th><th>Kit</th><th>Viabilidad pedida</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {pendientes.map(p => (
                  <tr key={p.id} className={p.id === proyectoId ? 'bg-blue-50' : ''}>
                    <td className="font-semibold">{p.cliente || 'Sin nombre'}</td>
                    <td>{p.kit_codigo ? `Kit ${p.kit_codigo}` : 'A la medida'}</td>
                    <td>{fecha(p.viabilidad_solicitada_en)}</td>
                    <td>{ESTADOS_ING[p.parametros?.ingenieria?.estado]?.texto || 'Sin revisar'}</td>
                    <td className="text-right">{p.id === proyectoId ? <span className="text-brand-muted">abierto</span> : <button type="button" className="font-semibold text-brand-blue" onClick={() => onAbrirProyecto?.(p)}>Abrir</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8 lg:items-start">
        <div className="space-y-5 min-w-0">
          <div className="sm:pl-[52px]">
            <h1 className="text-xl font-bold text-[#1E2A40] m-0">Ingeniería a la medida</h1>
            <p className="text-[13px] text-brand-muted mt-1 mb-0">
              {proyectoId ? <>Proyecto de <strong className="text-[#1E2A40]">{cliente || 'cliente sin nombre'}</strong>.</> : 'Sin proyecto abierto: abra uno de la bandeja o guarde la cotización para poder guardar el diseño.'}
              {kit ? ` Cotizado con el Kit ${kit.codigo}: ${kit.paneles} × ${kit.panel_w} W, ${kit.inversor}.` : resultado?.aLaMedida ? ' La cotización salió a la medida.' : ''}
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button type="button" className={`${BOTON2} disabled:opacity-40`} disabled={!kit} title={kit ? '' : 'La cotización no tiene kit'} onClick={() => { setDiseno(x => ({ ...disenoDesdeKit(kit, equipos, condiciones, resultado, trifasico), sitio: x?.sitio || '', notas: x?.notas, materiales: x?.materiales, estado: x?.estado, aprobacion: x?.aprobacion, historial: x?.historial, version: x?.version })); setEstado(null); }}>
                ↺ Partir del kit cotizado
              </button>
              <button type="button" className={BOTON2} onClick={() => {
                const nuevo = disenoDesdeConsumo(equipos, condiciones, resultado, trifasico);
                if (!nuevo) return setEstado({ tipo: 'danger', mensaje: 'No hay paneles o inversores activos en el catálogo.' });
                setDiseno(x => ({ ...nuevo, sitio: x?.sitio || '', tMin: x?.tMin ?? nuevo.tMin, tCeldaMax: x?.tCeldaMax ?? nuevo.tCeldaMax, notas: x?.notas, materiales: x?.materiales, estado: x?.estado, aprobacion: x?.aprobacion, historial: x?.historial, version: x?.version }));
                setEstado(null);
              }}>
                Dimensionar desde el consumo
              </button>
              {!proyectoId && onIrACotizador && (
                <button type="button" className="text-[13px] font-semibold px-3 py-2 text-brand-muted hover:text-brand-blue" onClick={onIrACotizador}>Ir al cotizador</button>
              )}
            </div>
            {Array.isArray(d.notasPrevio) && d.notasPrevio.length > 0 && (
              <div className="mt-3 pl-3 border-l-[3px] border-brand-blue text-[12.5px] text-brand-text" data-testid="base-previo">
                <strong className="text-[#1E2A40]">{d.origen === 'consumo' ? 'Dimensionamiento preliminar desde el consumo' : 'Dimensionamiento preliminar desde el kit'}</strong>
                <span className="text-brand-muted">: una base para ajustar y aprobar.</span>
                <ul className="m-0 mt-1 pl-4">{d.notasPrevio.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </div>
            )}
          </div>

          <Paso n="1" titulo="Condiciones del sitio">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className={L}>Lugar
                <input className={INPUT} value={d.sitio || ''} placeholder="Ej. vereda, municipio, altura" onChange={e => cambiar('sitio', e.target.value)} />
              </label>
              <label className={L}>Temperatura mínima (°C)
                <input className={INPUT} inputMode="decimal" aria-label="Temperatura mínima" value={d.tMin} onChange={e => cambiar('tMin', e.target.value)} />
                <span className="ayuda">La madrugada más fría del lugar. Más frío, más voltaje en los strings.</span>
              </label>
              <label className={L}>Temperatura máx. de celda (°C)
                <input className={INPUT} inputMode="decimal" value={d.tCeldaMax} onChange={e => cambiar('tCeldaMax', e.target.value)} />
                <span className="ayuda">Panel al sol de mediodía. Más calor, menos voltaje.</span>
              </label>
            </div>
          </Paso>

          <Paso n="2" titulo="Equipos">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className={L}>Panel
                <select className={INPUT} aria-label="Panel" value={d.panel} onChange={e => cambiarEquipo('panel', e.target.value)}>
                  {de('panel').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}</option>)}
                </select>
                {panel && <span className="ayuda">Voc {panel.specs.voc} V, Vmp {panel.specs.vmp} V, Isc {panel.specs.isc} A, Imp {panel.specs.imp} A</span>}
              </label>
              <label className={L}>Inversor
                <select className={INPUT} aria-label="Inversor" value={d.inversor} onChange={e => cambiarEquipo('inversor', e.target.value)}>
                  {de('inversor').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}{p.fuente === 'experiencia' ? ' (regla Sinergy)' : ''}</option>)}
                </select>
                {inversor && (
                  <span className="ayuda">
                    {esFoc
                      ? `Regla Sinergy: strings de ${inv.serie}, máx. ${inv.max_paneles} paneles`
                      : `${inv.mppts} MPPT × ${inv.strings_por_mppt} strings, máx. ${inv.v_dc_max} V, MPPT ${inv.v_mppt_min}–${inv.v_mppt_max} V, ${inv.i_mppt_max} A`}
                  </span>
                )}
              </label>
              <label className={L}>Cantidad de paneles
                <div className="flex gap-2">
                  <input className={INPUT} inputMode="numeric" aria-label="Cantidad de paneles" value={d.nPaneles} onChange={e => cambiar('nPaneles', e.target.value)} />
                  <button type="button" className={BOTON1} onClick={() => sugerir()}>Sugerir conexión</button>
                </div>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 pt-4 border-t border-[#EDF1F6]" data-testid="arreglo-inversores">
              <label className={L}>Cantidad de inversores
                <input className={INPUT} inputMode="numeric" aria-label="Cantidad de inversores" value={nInv} disabled={cap.maxUnidades === 1}
                  onChange={e => ponerInversores(e.target.value)} />
                <span className="ayuda">{cap.maxUnidades === 1 ? 'Este modelo no se conecta en paralelo (solo Sosen o Deye).' : `Este modelo admite hasta ${cap.maxUnidades} en paralelo, con un banco de baterías común.`}</span>
              </label>
              <label className="text-[13px] text-brand-text flex items-start gap-2.5 sm:col-span-2 sm:mt-6 cursor-pointer">
                <input type="checkbox" className="mt-0.5 w-4 h-4 accent-[#0040CC]" aria-label="Trifásico" checked={es3f} disabled={!cap.trifasico && !es3f} onChange={e => ponerInversores(e.target.checked ? Math.max(3, nInv) : nInv, e.target.checked)} />
                <span>
                  <strong className="text-[#1E2A40]">Trifásico 208/120 V</strong>: 3 inversores, uno por fase (o múltiplos de 3).
                  {trifasico && !es3f ? <span className="text-amber-700"> La cotización dice servicio trifásico.</span> : ''}
                  {!cap.trifasico ? <span className="text-brand-muted"> Este modelo no arma trifásico.</span> : ''}
                </span>
              </label>
            </div>
          </Paso>

          <Paso
            n="3"
            titulo="Conexión de strings"
            extra={rango && (
              <span className="text-[12.5px] text-brand-muted">
                {rango.porRegla ? `Strings de ${rango.min} paneles (regla Sinergy)` : `Con ${cond.tMin} °C: de ${rango.min} a ${rango.max} paneles por string`}
              </span>
            )}
          >
            {esFoc ? (
              <label className={`${L} max-w-xs`}>Strings de {inv.serie} paneles en paralelo
                <input className={INPUT} inputMode="numeric" aria-label="Cantidad de strings" value={configs[0]?.mppts?.[0]?.strings.length || 0} onChange={e => ponerStringsFoc(e.target.value)} />
              </label>
            ) : (
              <div className="space-y-4">
                {configs.map((c, k) => (
                  <div key={k} data-testid={`inversor-${k + 1}`}>
                    {nInv > 1 && (
                      <div className="text-[13px] font-semibold text-[#1E2A40] mb-1.5">
                        Inversor {k + 1}{es3f ? `, fase ${['A', 'B', 'C'][k % 3]}` : ''}
                        <span className="font-normal text-brand-muted"> ({analisis?.porInversor[k]?.totalPaneles ?? 0} paneles)</span>
                      </div>
                    )}
                    <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(filasMppt, 4)}, minmax(0, 1fr))` }}>
                      {Array.from({ length: filasMppt }).map((_, i) => (
                        <div key={i} className="rounded-xl bg-[#F4F6FA] p-2.5">
                          <div className="text-[12.5px] font-bold text-[#1E2A40] mb-1.5">MPPT {i + 1}</div>
                          {Array.from({ length: strMax }).map((__, j) => (
                            <label key={j} className="block text-[11.5px] text-brand-muted mt-1.5 first-of-type:mt-0">String {j + 1}
                              <input className={`${INPUT} mt-1`} inputMode="numeric" aria-label={`${nInv > 1 ? `Inversor ${k + 1} ` : ''}MPPT ${i + 1} string ${j + 1}`} placeholder="—"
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
              <div className="overflow-x-auto mt-4">
                <table className="tabla">
                  <thead>
                    <tr>
                      {nInv > 1 && <th>Inv.</th>}<th>{esFoc ? 'Entrada' : 'MPPT'}</th><th>Strings</th><th>Paneles</th>
                      <th title={`A ${cond.tMin} °C`}>Voc máx (frío)</th><th title={`Celda a ${cond.tCeldaMax} °C`}>Vmp mín (calor)</th>
                      <th>Corriente Imp</th><th>Isc</th><th className="text-right">kWp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analisis.filas.filter(f => f.strings.length).map(f => {
                      const rojoV = !esFoc && f.vocMax > inv.v_dc_max;
                      const ambarV = !esFoc && f.vmpMin < inv.v_mppt_min;
                      const ambarI = !esFoc && inv.i_mppt_max && f.imp > inv.i_mppt_max;
                      const rojoI = !esFoc && inv.isc_mppt_max && f.isc > inv.isc_mppt_max;
                      return (
                        <tr key={`${f.inversor}-${f.mppt}`}>
                          {nInv > 1 && <td>{f.inversor}</td>}
                          <td className="font-semibold">{f.mppt}</td>
                          <td>{f.strings.length} × {f.strings.join(' / ')}</td>
                          <td>{f.paneles}</td>
                          <td className={rojoV ? 'text-red-700 font-bold' : ''}>{fmt(f.vocMax, 0)} V{!esFoc ? <span className="text-brand-muted"> / {inv.v_dc_max}</span> : ''}</td>
                          <td className={ambarV ? 'text-amber-700 font-bold' : ''}>{fmt(f.vmpMin, 0)} V</td>
                          <td className={ambarI ? 'text-amber-700 font-bold' : ''}>{fmt(f.imp)} A{!esFoc && inv.i_mppt_max ? <span className="text-brand-muted"> / {inv.i_mppt_max}</span> : ''}</td>
                          <td className={rojoI ? 'text-red-700 font-bold' : ''}>{fmt(f.isc)} A</td>
                          <td className="text-right">{fmt(f.potencia / 1000, 2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {analisis && (
              <p className="text-[13px] mt-3 mb-0 text-brand-text" data-testid="resumen-strings">
                <span className={`inline-block mr-2 px-2 py-px rounded-full text-[12px] font-semibold ${analisis.valido ? 'bg-[#D6F5E5] text-[#0B5E3B]' : 'bg-red-100 text-red-800'}`}>{analisis.valido ? 'Conexión válida' : 'Conexión con errores'}</span>
                <strong className="text-[#1E2A40]">{analisis.totalPaneles} paneles</strong>, {fmt(analisis.potenciaDc / 1000, 2)} kWp
                {nInv > 1 ? `, ${nInv} inversores = ${fmt(analisis.potenciaAc / 1000)} kW${es3f ? ' (trifásico)' : ''}` : ''}
                {analisis.relacionDcAc !== null ? `, paneles/inversor ${fmt(analisis.relacionDcAc * 100, 0)} %` : ''}
                {totalDistinto ? <span className="text-amber-700">. La cantidad de paneles indicada es {d.nPaneles}</span> : ''}
              </p>
            )}
          </Paso>

          <Paso n="4" titulo="Banco de baterías" ayuda="Reglas Sinergy: en 24 V siempre 2 baterías de 12,8 V en serie; en 48 V baterías de 51,2 V (5,1 kW recomendados la de 11 kWh, 7,5 kW la de 16 kWh).">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className={`${L} sm:col-span-2`}>Batería
                <select className={INPUT} aria-label="Batería" value={d.bateria} onChange={e => cambiarEquipo('bateria', e.target.value)}>
                  <option value="">Sin baterías</option>
                  {de('bateria').map(p => <option key={p.modelo} value={p.modelo}>{p.nombre}</option>)}
                </select>
              </label>
              <label className={L}>Cantidad
                <div className="flex gap-2">
                  <input className={INPUT} inputMode="numeric" aria-label="Cantidad de baterías" value={d.nBaterias} onChange={e => cambiar('nBaterias', e.target.value)} />
                  <button type="button" className={BOTON1} onClick={sugerirBanco}>Sugerir baterías</button>
                </div>
              </label>
            </div>
            {banco && (
              <p className="text-[13px] mt-3 mb-0 text-brand-text" data-testid="resumen-baterias">
                {banco.serie > 1 ? `${banco.cantidad} baterías = ${banco.grupos} grupo(s) de ${banco.serie} en serie. ` : ''}
                <strong className="text-[#1E2A40]">{fmt(banco.kwh, 2)} kWh útiles</strong>
                {banco.pBanco ? `, ${fmt(banco.pBanco / 1000)} kW recomendados` : banco.iDescarga ? `, entregan hasta ${banco.iDescarga} A${banco.iInversor ? ` (el inversor pide hasta ${banco.iInversor} A)` : ''}` : ''}
                {resultado?.bateriaNominal ? `. La cotización pide ${fmt(resultado.bateriaNominal, 2)} kWh` : ''}
                {resultado?.cargaContinua ? ` y ${fmt(resultado.cargaContinua / 1000)} kW continuos` : ''}
              </p>
            )}
          </Paso>

          {mats && (
            <Paso n="5" titulo="Armado en el techo y materiales" ayuda="Arme los paneles como van a quedar: el armado define rieles, empalmes, hangers y clamps. Ajústelo con la visita de campo." data-testid="materiales-ingenieria">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end mb-5">
                <label className={`${L} col-span-2 sm:col-span-1`}>Techo
                  <select className={INPUT} aria-label="Tipo de techo" value={pm.techo} onChange={e => cambiarMat('techo', e.target.value)}>
                    <option value="madera">Vigas de madera (hanger wood)</option>
                    <option value="metal">Estructura metálica (hanger bolt)</option>
                  </select>
                </label>
                <label className={L}>Paneles por fila (automático)
                  <input className={INPUT} inputMode="numeric" aria-label="Paneles por fila" value={pm.panelesPorFila} onChange={e => cambiarMat('panelesPorFila', e.target.value)} />
                </label>
                <label className={L}>Cable por panel (m)
                  <input className={INPUT} inputMode="decimal" value={pm.cablePorPanelM} onChange={e => cambiarMat('cablePorPanelM', e.target.value)} />
                </label>
                <label className={`${L} col-span-2 sm:col-span-1`}>¿Construir estructura?
                  <input className={INPUT} aria-label="Estructura adicional" value={pm.estructuraAdicional || ''} placeholder="Ej. pérgola de 6 × 4 m" onChange={e => cambiarMat('estructuraAdicional', e.target.value)} />
                </label>
              </div>
              <ArmadoPaneles
                armado={armadoActual}
                panel={panel}
                techo={pm.techo}
                nPaneles={num(d.nPaneles)}
                onChange={a => cambiarMat('armado', { ...a, automatico: false })}
                onUsarPaneles={n => sugerir(n)}
                onRearmar={armadoPropio ? () => cambiarMat('armado', null) : undefined}
              />
              <div className="overflow-x-auto mt-4">
                <table className="tabla">
                  <thead><tr><th>Material</th><th>Código</th><th>Cant.</th><th className="text-right">Unitario</th><th className="text-right">Total sin IVA</th><th className="text-right">Total con IVA</th></tr></thead>
                  <tbody>
                    {costoMats.lineas.map((l, i) => (
                      <tr key={i}>
                        <td>{l.concepto}</td><td className="text-brand-muted">{l.codigo}</td><td>{l.cantidad} {l.unidad}</td>
                        <td className="text-right">{pesos(l.unitario)}</td><td className="text-right">{pesos(l.total)}</td><td className="text-right">{pesos(l.totalIva ?? l.total)}</td>
                      </tr>
                    ))}
                    <tr className="total"><td colSpan={4}>Total materiales</td><td className="text-right">{pesos(costoMats.total)}</td><td className="text-right">{pesos(costoMats.totalIva)}</td></tr>
                  </tbody>
                </table>
              </div>
              <ul className="text-[12px] text-brand-muted m-0 mt-2 pl-4">{mats.notas.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </Paso>
          )}

          {costos && (
            <Paso n={mats ? '6' : '5'} titulo="Costo de equipos principales" ayuda="Precio variable de la lista 2027 (costo del proveedor con su utilidad). Solo lo ven Preventa y Admin; no se guarda en el proyecto." data-testid="costos-ingenieria">
              <div className="overflow-x-auto">
                <table className="tabla">
                  <thead>
                    <tr><th>Equipo</th><th>Código</th><th>Cant.</th><th className="text-right">Unitario</th><th className="text-right">Total sin IVA</th><th className="text-right">Total con IVA</th></tr>
                  </thead>
                  <tbody>
                    {costos.lineas.map((l, i) => (
                      <tr key={i}>
                        <td>{l.equipo}</td><td className="text-brand-muted">{l.codigo || '—'}</td><td>{l.cantidad}</td>
                        <td className="text-right">{pesos(l.unitario)}</td><td className="text-right">{pesos(l.total)}</td><td className="text-right">{pesos(l.totalIva ?? l.total)}</td>
                      </tr>
                    ))}
                    <tr className="total"><td colSpan={4}>Total equipos principales</td><td className="text-right">{pesos(costos.total)}</td><td className="text-right">{pesos(costos.totalIva)}</td></tr>
                    {costoMats && (
                      <tr className="total text-[14px]" data-testid="total-proyecto"><td colSpan={4}>Total equipos + materiales</td><td className="text-right">{pesos(costos.total + costoMats.total)}</td><td className="text-right">{pesos(costos.totalIva + costoMats.totalIva)}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {costos.sinPrecio.length > 0 && <p className="text-[12.5px] text-amber-700 mt-2 mb-0">Sin precio en la lista: {costos.sinPrecio.join(', ')}. Vincúlelo en Administración.</p>}
            </Paso>
          )}

          {venta && (
            <Paso
              n={String((mats ? 6 : 5) + 1)}
              titulo="Precio de venta"
              ayuda={kitIgual
                ? `Los equipos son los del Kit ${kit.codigo}: el precio es el del kit y solo sube por material medido por encima de lo considerado (con el margen) o por desplazamiento. El asesor solo ve el precio.`
                : 'Método de los kits 2027: (equipos y materiales a precio variable + otros materiales + mano de obra) ÷ (1 − margen), redondeado hacia arriba a $10.000. Arranca con los valores del kit de ese tamaño. El asesor solo ve el precio.'}
              data-testid="precio-venta"
            >
              {kitIgual && (
                <p className="text-[12.5px] text-[#0B5E3B] bg-[#D6F5E5] rounded-lg px-3 py-2 mt-0 mb-4" data-testid="precio-kit">
                  Mismos equipos del Kit {kit.codigo}: se respeta su precio de {pesos(kit.precio_contado)}. Si cambia paneles, inversor o baterías, el precio se calcula con el método.
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-start">
                <label className={L}>Margen (%)
                  <input className={INPUT} inputMode="decimal" aria-label="Margen" value={dado('margen') ? ajustes.margen : String(valores.margen * 100).replace('.', ',')}
                    onChange={e => setAjustes(a => ({ ...a, margen: e.target.value.replace(/[^\d,.]/g, '') }))} />
                  <span className="ayuda">{valores.regla}</span>
                </label>
                <label className={L}>Otros materiales ($)
                  <input className={INPUT} inputMode="numeric" aria-label="Otros materiales" value={Number(dado('otros') ? ajustes.otros : valores.otrosMateriales).toLocaleString('es-CO')}
                    onChange={e => setAjustes(a => ({ ...a, otros: soloDigitos(e.target.value) }))} />
                  <span className="ayuda">Kits: {pesos(PARAMETROS_VENTA.otrosMateriales.foc)} FOC, {pesos(PARAMETROS_VENTA.otrosMateriales.hibrido)} híbridos.</span>
                </label>
                <label className={L}>Mano de obra ($)
                  <input className={INPUT} inputMode="numeric" aria-label="Mano de obra" value={Number(dado('manoObra') ? ajustes.manoObra : valores.manoObra).toLocaleString('es-CO')}
                    onChange={e => setAjustes(a => ({ ...a, manoObra: soloDigitos(e.target.value) }))} />
                  <span className="ayuda">Kits: hasta 9 paneles {pesos(1448000)}, hasta 17 {pesos(2607000)}, más {pesos(3339000)}.</span>
                </label>
                <label className={L}>Financiación (%)
                  <input className={INPUT} inputMode="decimal" aria-label="Financiación" value={dado('financiacion') ? ajustes.financiacion : String(valores.financiacion * 100).replace('.', ',')}
                    onChange={e => setAjustes(a => ({ ...a, financiacion: e.target.value.replace(/[^\d,.]/g, '') }))} />
                  <span className="ayuda">Crédito = contado ÷ (1 − financiación).</span>
                </label>
              </div>
              {Object.values(ajustes).some(v => v !== undefined && v !== '') && (
                <button type="button" className="text-[12.5px] font-semibold text-brand-blue mt-3" onClick={() => setAjustes({})}>↺ Volver a los valores del kit</button>
              )}

              <MaterialPedido
                texto={material.texto}
                onTexto={t => setMaterial(m => ({ ...m, texto: t, correcciones: {} }))}
                deVisita={material.deVisita}
                valor={valorMaterial}
                precios={precios}
                considerado={paramVenta.otrosMateriales}
                onLinea={(i, cambio) => {
                  setMaterial(m => ({ ...m, correcciones: { ...m.correcciones, [i]: { ...(m.correcciones[i] || {}), ...('codigo' in cambio ? { codigo: cambio.codigo } : {}), ...('cantidad' in cambio ? { cantidad: cambio.cantidad } : {}) } } }));
                  if (cambio.aprender && cambio.codigo) guardarAlias(lineasMaterial[i]?.clave || claveMaterial(lineasMaterial[i]?.descripcion || ''), cambio.codigo);
                }}
                onAgregar={async (i, nuevo) => {
                  const usados = precios.map(p => p.codigo).filter(c => /^SG2\d{2}$/.test(c)).map(c => Number(c.slice(2)));
                  const codigo = `SG${Math.max(200, ...usados) + 1}`;
                  const { error: e } = await supabase.from('lista_precios').insert({
                    codigo, descripcion: nuevo.descripcion, categoria: nuevo.categoria,
                    precio_iva: nuevo.precioIva, precio: Math.round((nuevo.precioIva / 1.19) * 100) / 100, lleva_iva: true, activo: true,
                    nota: 'Agregado por Ingeniería desde el material pedido en campo.'
                  });
                  if (e) return { error: e.message };
                  await guardarAlias(lineasMaterial[i]?.clave, codigo);
                  setMaterial(m => ({ ...m, correcciones: { ...m.correcciones, [i]: { ...(m.correcciones[i] || {}), codigo } } }));
                  await catalogo.recargar?.();
                  return { codigo };
                }}
              />

              <label className={`${L} mt-4 max-w-xs`}>Desplazamiento ($)
                <input className={INPUT} inputMode="numeric" aria-label="Desplazamiento" value={desplazamiento ? Number(desplazamiento).toLocaleString('es-CO') : ''} placeholder="0"
                  onChange={e => setDesplazamiento(soloDigitos(e.target.value))} />
                <span className="ayuda">Transporte y viáticos; se suma al precio tal cual, sin margen.</span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_260px] gap-6 mt-5">
                <table className="tabla">
                  <tbody>
                    {venta.precioKit !== null && (
                      <>
                        <tr><td>Precio del Kit {kit.codigo}</td><td className="text-right whitespace-nowrap">{pesos(venta.precioKit)}</td></tr>
                        {venta.extraMaterial > 0 && <tr><td>Material por encima de lo considerado, con el margen</td><td className="text-right whitespace-nowrap">{pesos(venta.extraMaterial)}</td></tr>}
                      </>
                    )}
                    {venta.desplazamiento > 0 && <tr data-testid="fila-desplazamiento"><td>Desplazamiento</td><td className="text-right whitespace-nowrap">{pesos(venta.desplazamiento)}</td></tr>}
                    <tr><td>Equipos y materiales (precio variable)</td><td className="text-right whitespace-nowrap">{pesos(venta.equipos)}</td></tr>
                    <tr><td>Otros materiales{valorMaterial && valorMaterial.medido > paramVenta.otrosMateriales ? ' (medidos en campo)' : ''}</td><td className="text-right whitespace-nowrap">{pesos(venta.otros)}</td></tr>
                    <tr><td>Mano de obra</td><td className="text-right whitespace-nowrap">{pesos(venta.manoObra)}</td></tr>
                    <tr className="total"><td>Costo base</td><td className="text-right whitespace-nowrap">{pesos(venta.base)}</td></tr>
                    <tr><td>Comisión del asesor ({pct(PARAMETROS_VENTA.comision)})</td><td className="text-right whitespace-nowrap">{pesos(venta.comision)}</td></tr>
                    <tr className="total" data-testid="utilidad-venta"><td>Utilidad, como la calcula el Excel</td><td className="text-right whitespace-nowrap">{pesos(venta.utilidad)} ({pct(venta.pctUtilidad)})</td></tr>
                    <tr><td>Utilidad que ya traen los equipos (precio variable − costo del proveedor)</td><td className="text-right whitespace-nowrap">{pesos(venta.utilidadEquipos)}</td></tr>
                    <tr className="total" data-testid="margen-real"><td>Margen bruto real sobre el costo del proveedor</td><td className="text-right whitespace-nowrap">{pesos(venta.brutoReal)} ({pct(venta.pctBrutoReal)})</td></tr>
                    <tr><td>Después de la comisión</td><td className="text-right whitespace-nowrap">{pesos(venta.netoReal)} ({pct(venta.pctNetoReal)})</td></tr>
                  </tbody>
                </table>
                <div className="rounded-xl bg-[#F4F6FA] p-4 self-start">
                  <div className="text-[12.5px] text-brand-muted">Precio de contado</div>
                  <div className="text-[26px] font-bold text-[#1E2A40] cifra leading-tight" data-testid="precio-contado">{pesos(venta.contado)}</div>
                  <div className="text-[13px] text-[#1E2A40] mt-1">Crédito: <strong className="cifra">{pesos(venta.credito)}</strong></div>
                  {kit?.precio_contado ? (
                    <div className="text-[12.5px] text-brand-muted mt-3">
                      Kit {kit.codigo} cotizado: {pesos(kit.precio_contado)}
                      {venta.contado !== Number(kit.precio_contado) ? ` (${venta.contado > kit.precio_contado ? '+' : '−'}${pesos(Math.abs(venta.contado - kit.precio_contado))})` : ', igual'}
                    </div>
                  ) : null}
                </div>
              </div>
              {sinPrecioVenta.length > 0 && <p className="text-[12.5px] text-amber-700 mt-3 mb-0">Sin precio en la lista (el precio queda corto): {sinPrecioVenta.join(', ')}.</p>}
              {venta.sinCosto.length > 0 && <p className="text-[12.5px] text-brand-muted mt-2 mb-0">Sin costo del proveedor (el margen real los toma a precio variable): {venta.sinCosto.join(', ')}.</p>}
              <p className="text-[12px] text-brand-muted mt-2 mb-0">No incluye protecciones (breakers, DPS) ni estructura adicional, igual que los kits.</p>
            </Paso>
          )}

          <Paso n={String((mats ? 5 : 4) + (costos ? 1 : 0) + (venta ? 1 : 0) + 1)} titulo="Lo que verá el asesor" ayuda="Cambios frente a la cotización y equipos finales, sin precios de compra." data-testid="cambios-ingenieria">
            <ul className="text-[13px] text-brand-text m-0 pl-4">{cambiosInfo.cambios.map((c, i) => <li key={i}>{c}</li>)}</ul>
            <p className="text-[12.5px] font-semibold text-[#1E2A40] mt-3 mb-1">Equipos finales</p>
            <ul className="text-[13px] text-brand-text m-0 pl-4">{cambiosInfo.equipos.map((c, i) => <li key={i}>{c}</li>)}</ul>
            <label className={`${L} mt-4`}>Notas para el asesor y el cliente
              <textarea className={`${INPUT} min-h-[80px]`} aria-label="Notas de Ingeniería" value={d.notas || ''} placeholder="Ej. El techo solo permite 18 paneles; se cambia a 585 W. Se requiere breaker de 63 A en el tablero."
                onChange={e => cambiar('notas', e.target.value)} />
            </label>
          </Paso>
        </div>

        {/* ===== Placa del diseño ===== */}
        <aside className="mt-6 lg:mt-0 lg:sticky lg:top-[60px] lg:max-h-[calc(100vh-76px)] lg:overflow-y-auto space-y-4 pb-1">
          <div className="placa">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-white/75">Placa del diseño</span>
              {est
                ? <span className={`text-[11.5px] font-semibold px-2 py-0.5 rounded-full ${est.clase}`} data-testid="estado-ingenieria">{est.texto}</span>
                : <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-white/15 text-white">Sin guardar</span>}
            </div>
            <div className="text-[20px] font-bold leading-tight mt-2 mb-3 truncate">{proyectoId ? cliente || 'Cliente sin nombre' : 'Sin proyecto abierto'}</div>
            <ul className="placa-filas">
              <li><span>Paneles</span><span>{analisis ? analisis.totalPaneles : d.nPaneles} × {panel ? `${panel.specs.pmax} W` : '—'}</span></li>
              <li><span>Potencia</span><span>{analisis ? `${fmt(analisis.potenciaDc / 1000, 2)} kWp` : '—'}</span></li>
              <li><span>Inversor</span><span>{nInv > 1 ? `${nInv} × ` : ''}{inversor ? inversor.nombre : '—'}{es3f ? ' (3F)' : ''}</span></li>
              <li><span>Strings</span><span className={analisis?.valido ? '' : '!text-[#FFB4A1]'}>{analisis ? (analisis.valido ? 'Válidos' : 'Con errores') : '—'}</span></li>
              <li><span>Baterías</span><span>{bateria && banco ? `${d.nBaterias} × ${fmt(bateria.specs.kwh_util, 2)} kWh = ${fmt(banco.kwh, 1)} kWh` : 'Sin baterías'}</span></li>
              {mats && <li><span>Estructura</span><span>{mats.estructura.totales.rieles} rieles, {mats.estructura.totales.hangers} hangers</span></li>}
            </ul>
            {venta && venta.contado > 0 ? (
              <div className="mt-4 pt-3 border-t border-white/20">
                <div className="text-[12.5px] text-white/75">Precio de venta (contado)</div>
                <div className="placa-cifra" data-testid="placa-precio">{pesos(venta.contado)}</div>
                <ul className="placa-filas mt-2">
                  <li><span>Crédito</span><span>{pesos(venta.credito)}</span></li>
                  <li><span>Utilidad (como el Excel)</span><span>{pct(venta.pctUtilidad)}</span></li>
                  <li><span>Margen bruto real</span><span>{pct(venta.pctBrutoReal)}</span></li>
                  {kit?.precio_contado ? <li><span>Kit {kit.codigo} cotizado</span><span>{pesos(kit.precio_contado)}</span></li> : null}
                </ul>
              </div>
            ) : totalCostoIva !== null && (
              <div className="mt-4 pt-3 border-t border-white/20">
                <div className="text-[12.5px] text-white/75">Costo {costoMats ? 'equipos + materiales' : 'de equipos'} con IVA</div>
                <div className="placa-cifra">{pesos(totalCostoIva)}</div>
              </div>
            )}
          </div>

          <div className="hoja !p-4 space-y-2.5">
            <button type="button" disabled={!puedeAprobar || guardando} onClick={() => guardar('aprobado')}
              className="w-full text-sm font-semibold px-4 py-2.5 rounded-lg bg-[#0E7A4D] hover:bg-[#0B6340] text-white disabled:bg-[#C9D2DF]">
              {guardando ? 'Guardando…' : '✓ Aprobar diseño'}
            </button>
            <button type="button" disabled={!proyectoId || guardando} onClick={() => guardar('borrador')}
              className="w-full text-sm font-semibold px-4 py-2.5 rounded-lg border border-brand-blue text-brand-blue bg-white hover:bg-blue-50 disabled:opacity-40">
              Guardar borrador
            </button>
            {!puedeAprobar && proyectoId && <p className="text-[12px] text-brand-muted m-0">Para aprobar, corrija los avisos en rojo{totalDistinto || armadoDistinto ? ' y cuadre la cantidad de paneles' : ''}.</p>}
            {!proyectoId && <p className="text-[12px] text-brand-muted m-0">Abra un proyecto para poder guardar.</p>}
            {estado && (
              <p role="status" className={`text-[12.5px] m-0 ${estado.tipo === 'danger' ? 'text-brand-danger' : estado.tipo === 'success' ? 'text-[#0E7A4D] font-semibold' : 'text-amber-700'}`}>{estado.mensaje}</p>
            )}
            {d.aprobacion && (
              <p className="text-[12.5px] text-[#0B5E3B] m-0">Aprobado por <strong>{d.aprobacion.por}</strong>, {fecha(d.aprobacion.en)}</p>
            )}
            {Array.isArray(d.historial) && d.historial.length > 0 && (
              <details className="text-[12.5px]" data-testid="historial-ingenieria">
                <summary className="cursor-pointer text-brand-blue font-semibold">Historial ({d.historial.length})</summary>
                <ul className="m-0 mt-1.5 pl-4 space-y-1">
                  {[...d.historial].reverse().map((h, i) => (
                    <li key={i}><strong>{ESTADOS_ING[h.estado]?.texto || h.estado}</strong>, {h.por}, {fecha(h.en)}{h.cambios?.length ? `: ${h.cambios.join('; ')}` : ''}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {grupos.length > 0 && (
            <div className="hoja !p-4 space-y-3" data-testid="avisos-ingenieria">
              <h2 className="text-[14px] font-bold text-[#1E2A40] m-0">Avisos del diseño</h2>
              {grupos.map(g => (
                <div key={g.n}>
                  <div className="text-[12.5px] font-semibold text-[#1E2A40] mb-1.5">{TITULO[g.n]}</div>
                  <ul className="space-y-1.5 m-0 p-0 list-none">
                    {g.items.map((a, i) => <li key={i} className={`text-[12.5px] leading-snug pl-3 border-l-[3px] ${ESTILO[g.n]}`}>{a.texto}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
