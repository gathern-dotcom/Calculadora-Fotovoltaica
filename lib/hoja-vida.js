// =========================================================================
// Hojas de vida de los sistemas instalados: campos, estado (semáforo),
// preventivos, fallas repetidas, garantías, faltantes, diferencias entre
// versiones (para mostrar el historial) y el resumen semanal de Telegram.
// Funciones puras: las usan la pantalla, la ruta del resumen y las pruebas.
// =========================================================================
import { MODELOS, panelDeKit, inversorDeKit, bateriaDeKit } from './propuesta.js';

export const MESES_PREVENTIVO = 6;
export const DIAS_AVISO_GARANTIA = 60;
export const DIAS_PREVENTIVO_PROXIMO = 15;

export const CONDICIONES = { nuevo: 'Nuevo', usado: 'Usado', usuario: 'Aportado por el usuario' };
export const ESTADOS_INSTALACION = { por_instalar: 'Por instalar', en_instalacion: 'En instalación', cerrada: 'Instalación cerrada' };
export const TIPOS_INTERVENCION = { instalacion: 'Instalación', preventivo: 'Preventivo', correctivo: 'Correctivo' };
export const FALLAS = {
  paneles: 'Paneles',
  inversor: 'Inversor',
  baterias: 'Baterías',
  cableado: 'Cableado',
  protecciones: 'Protecciones',
  estructura: 'Estructura',
  otro: 'Otro'
};

// Campos de cada sección (orden de pantalla). tipo: texto | numero | fecha | condicion | sino
export const SECCIONES = {
  general: {
    titulo: 'Datos generales',
    campos: [
      ['cliente', 'Cliente'],
      ['ubicacion', 'Municipio'],
      ['direccion', 'Dirección'],
      ['tipo_sistema', 'Tipo de sistema'],
      ['kit_codigo', 'Kit'],
      ['fecha_instalacion', 'Fecha de instalación', 'fecha'],
      ['estado_instalacion', 'Estado de la instalación'],
      ['notas', 'Notas']
    ]
  },
  paneles: {
    titulo: 'Paneles',
    campos: [
      ['marca', 'Marca'],
      ['modelo', 'Modelo'],
      ['potencia_w', 'Potencia (W)', 'numero'],
      ['cantidad', 'Cantidad', 'numero'],
      ['garantia_anos', 'Garantía (años)', 'numero']
    ]
  },
  strings: {
    titulo: 'Strings',
    singular: 'String',
    campos: [
      ['n', 'N°', 'numero'],
      ['inversor', 'Inversor', 'numero'],
      ['mppt', 'MPPT', 'numero'],
      ['paneles', 'Paneles', 'numero'],
      ['tension_v', 'Tensión (V)', 'numero'],
      ['corriente_a', 'Corriente (A)', 'numero'],
      ['radiacion', 'Radiación (W/m²)', 'numero'],
      ['temperatura', 'Temp. (°C)', 'numero'],
      ['condicion', 'Equipo', 'condicion']
    ]
  },
  inversores: {
    titulo: 'Inversores',
    singular: 'Inversor',
    campos: [
      ['marca', 'Marca'],
      ['modelo', 'Modelo'],
      ['potencia_kw', 'Potencia (kW)', 'numero'],
      ['serial', 'N° de serie'],
      ['dc_v', 'Entrada DC (V)', 'numero'],
      ['dc_a', 'Entrada DC (A)', 'numero'],
      ['ac_in_v', 'Entrada AC (V)', 'numero'],
      ['ac_in_a', 'Entrada AC (A)', 'numero'],
      ['ac_out_v', 'Salida AC (V)', 'numero'],
      ['ac_out_a', 'Salida AC (A)', 'numero'],
      ['condicion', 'Equipo', 'condicion'],
      ['garantia_anos', 'Garantía (años)', 'numero']
    ]
  },
  baterias: {
    titulo: 'Baterías',
    singular: 'Batería',
    campos: [
      ['marca', 'Marca'],
      ['modelo', 'Modelo'],
      ['tension_v', 'Tensión (V)', 'numero'],
      ['ah', 'Capacidad (Ah)', 'numero'],
      ['kwh', 'Capacidad (kWh)', 'numero'],
      ['tecnologia', 'Tecnología'],
      ['serial', 'N° de serie'],
      ['ciclos', 'Ciclos', 'numero'],
      ['vida_util', 'Vida útil (años)', 'numero'],
      ['condicion', 'Equipo', 'condicion'],
      ['garantia_anos', 'Garantía (años)', 'numero']
    ]
  },
  seriales: {
    titulo: 'Seriales de paneles',
    singular: 'Panel',
    campos: [
      ['string', 'String', 'numero'],
      ['serial', 'Serial'],
      ['proveedor', 'Proveedor'],
      ['rayones', 'Con rayones', 'sino'],
      ['condicion', 'Equipo', 'condicion']
    ]
  },
  estructura: {
    titulo: 'Estructura y soportes',
    singular: 'Ítem',
    campos: [
      ['tipo', 'Tipo'],
      ['material', 'Material'],
      ['cantidad', 'Cantidad', 'numero'],
      ['fabricante', 'Fabricante'],
      ['condicion', 'Equipo', 'condicion']
    ]
  },
  cableado: {
    titulo: 'Cableado y protecciones',
    singular: 'Ítem',
    campos: [
      ['tipo', 'Tipo'],
      ['calibre', 'Calibre (AWG)'],
      ['capacidad', 'Capacidad'],
      ['norma', 'Certificación / norma'],
      ['longitud', 'Longitud (m)', 'numero'],
      ['cantidad', 'Cantidad', 'numero'],
      ['condicion', 'Equipo', 'condicion']
    ]
  },
  fotos: { titulo: 'Fotos', singular: 'Foto', campos: [['descripcion', 'Descripción'], ['path', 'Archivo']] },
  intervenciones: {
    titulo: 'Intervenciones',
    singular: 'Intervención',
    campos: [
      ['fecha', 'Fecha', 'fecha'],
      ['tipo', 'Tipo'],
      ['observacion', 'Observación'],
      ['fallo', 'Falló algo', 'sino'],
      ['que_fallo', 'Qué falló'],
      ['sistema_apagado', 'Se apagó el sistema', 'sino'],
      ['resuelta', 'Resuelta', 'sino'],
      ['resuelta_en', 'Resuelta el', 'fecha'],
      ['duracion_h', 'Duración (h)', 'numero'],
      ['temperatura', 'Temp. (°C)', 'numero'],
      ['radiacion', 'Radiación (W/m²)', 'numero'],
      ['tecnico', 'Técnico'],
      ['fotos', 'Fotos'],
      ['anulada', 'Anulada', 'sino']
    ]
  }
};
export const LISTAS = ['strings', 'inversores', 'baterias', 'seriales', 'estructura', 'cableado', 'fotos'];

export const nuevoId = () => Math.random().toString(36).slice(2, 10);
export const etiquetaVersion = v => `v1.${Number(v) || 0}`;

// ------------------------------------------------------------- fechas
export function sumarMeses(fecha, meses) {
  if (!fecha) return null;
  const [a, m, d] = String(fecha).slice(0, 10).split('-').map(Number);
  const total = m - 1 + meses;
  const anio = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(d, ultimo))).toISOString().slice(0, 10);
}
export function diasEntre(desde, hasta) {
  const a = Date.parse(`${String(desde).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(hasta).slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fechaCorta(f, conAnio = true) {
  if (!f) return '—';
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return `${d} ${MESES[m - 1]}${conAnio ? ` ${a}` : ''}`;
}

// ------------------------------------------------------------- garantías
// Valores de Sinergy (dic. 2026); cada equipo puede tener su propio garantia_anos.
export function garantiaPorDefecto(tipo, marca = '') {
  const m = String(marca).toLowerCase();
  if (tipo === 'inversor') {
    if (m.includes('sosen') || m.includes('deye')) return 5;
    if (m.includes('foc')) return 3;
  }
  if (tipo === 'panel' && m.includes('luxen')) return 15;
  if (tipo === 'bateria' && m.includes('foc')) return 5;
  return null;
}

export function garantias(hoja, hoy) {
  const inicio = hoja?.fecha_instalacion;
  if (!inicio) return [];
  const lista = [];
  const agregar = (equipo, anos) => {
    const n = Number(anos);
    if (!(n > 0)) return;
    const vence = sumarMeses(inicio, Math.round(n * 12));
    lista.push({ equipo, anos: n, vence, dias: diasEntre(hoy, vence) });
  };
  const p = hoja.paneles || {};
  if (p.marca || p.modelo) agregar(`Paneles ${p.marca || ''}`.trim(), p.garantia_anos ?? garantiaPorDefecto('panel', p.marca));
  (hoja.inversores || []).forEach((x, i, arr) =>
    agregar(`Inversor ${x.marca || ''}${arr.length > 1 ? ` ${i + 1}` : ''}`.trim(), x.garantia_anos ?? garantiaPorDefecto('inversor', x.marca))
  );
  // Las baterías iguales se agrupan en una sola línea
  const bats = hoja.baterias || [];
  if (bats.length) {
    const b = bats[0];
    const anos = b.garantia_anos ?? garantiaPorDefecto('bateria', b.marca);
    agregar(`${bats.length === 1 ? 'Batería' : `${bats.length} baterías`} ${b.marca || ''}`.trim(), anos);
  }
  return lista;
}

// ------------------------------------------------------------- equipos desde el diseño aprobado
const numDe = (texto, re) => {
  const m = String(texto || '').match(re);
  return m ? Number(m[1].replace(',', '.')) : null;
};

/** Paneles, strings, seriales, inversores y baterías a partir del proyecto ganado. kit: fila de portafolio_kits si no hay diseño. */
export function equiposDesdeProyecto(proyecto, kit = null) {
  const ing = proyecto?.parametros?.ingenieria;
  let panelCod;
  let nPaneles = 0;
  let inversorCod;
  let nInv = 1;
  let bateriaCod;
  let nBat = 0;
  let cadenas = null; // [[[n…] por MPPT] por inversor]
  if (ing?.estado === 'aprobado' && ing.panel && ing.inversor) {
    panelCod = ing.panel;
    nPaneles = Number(ing.resumen?.totalPaneles || ing.nPaneles) || 0;
    inversorCod = ing.inversor;
    nInv = Math.max(1, Number(ing.nInversores) || 1);
    bateriaCod = ing.bateria || null;
    nBat = bateriaCod ? Number(ing.nBaterias) || 0 : 0;
    cadenas = ing.resumen?.strings || null;
  } else if (kit) {
    panelCod = panelDeKit(kit.panel_w);
    nPaneles = Number(kit.paneles) || 0;
    inversorCod = inversorDeKit(kit.inversor, kit.inversor_kw);
    bateriaCod = Number(kit.baterias) > 0 ? bateriaDeKit(kit.kwh_bateria) : null;
    nBat = Number(kit.baterias) || 0;
  } else {
    return null;
  }
  const P = MODELOS[panelCod] || { marca: '', ref: panelCod, w: null };
  const I = MODELOS[inversorCod] || { marca: '', ref: inversorCod, kw: null };
  const B = bateriaCod ? MODELOS[bateriaCod] || { marca: '', ref: bateriaCod, kwh: null } : null;

  const strings = [];
  if (Array.isArray(cadenas)) {
    cadenas.forEach((porMppt, i) =>
      (porMppt || []).forEach((lista, j) =>
        (lista || []).forEach(np => strings.push({ id: nuevoId(), n: strings.length + 1, inversor: i + 1, mppt: j + 1, paneles: Number(np) || 0, condicion: 'nuevo' }))
      )
    );
  }
  if (!strings.length && nPaneles) strings.push({ id: nuevoId(), n: 1, inversor: 1, mppt: 1, paneles: nPaneles, condicion: 'nuevo' });

  const seriales = [];
  strings.forEach(s => {
    for (let k = 0; k < s.paneles; k++) seriales.push({ id: nuevoId(), string: s.n, serial: '', proveedor: '', rayones: null, condicion: 'nuevo' });
  });

  const garInv = I.garantia ?? garantiaPorDefecto('inversor', I.marca);
  return {
    paneles: { marca: P.marca, modelo: P.ref, potencia_w: P.w, cantidad: nPaneles, garantia_anos: garantiaPorDefecto('panel', P.marca) },
    strings,
    seriales,
    inversores: Array.from({ length: nInv }, () => ({
      id: nuevoId(),
      marca: I.marca,
      modelo: I.ref,
      potencia_kw: I.kw ?? null,
      serial: '',
      condicion: 'nuevo',
      garantia_anos: garInv
    })),
    baterias: B
      ? Array.from({ length: nBat }, () => ({
          id: nuevoId(),
          marca: B.marca,
          modelo: B.ref,
          tension_v: numDe(B.ref, /(\d+(?:[.,]\d+)?)\s*V\b/),
          ah: numDe(B.ref, /(\d+(?:[.,]\d+)?)\s*Ah/i),
          kwh: B.kwh ?? null,
          tecnologia: 'LiFePO4',
          serial: '',
          ciclos: 0,
          condicion: 'nuevo',
          garantia_anos: garantiaPorDefecto('bateria', B.marca)
        }))
      : []
  };
}

export const capacidadW = hoja => {
  const p = hoja?.paneles || {};
  return Number(p.potencia_w) > 0 && Number(p.cantidad) > 0 ? Number(p.potencia_w) * Number(p.cantidad) : null;
};

// ------------------------------------------------------------- estado
const vigentes = intervenciones => (intervenciones || []).filter(x => !x.anulada);

export function proximoPreventivo(hoja, intervenciones) {
  const base = vigentes(intervenciones)
    .filter(x => x.tipo === 'preventivo' || x.tipo === 'instalacion')
    .map(x => x.fecha)
    .concat(hoja?.fecha_instalacion ? [hoja.fecha_instalacion] : [])
    .sort()
    .pop();
  return base ? sumarMeses(base, MESES_PREVENTIVO) : null;
}

export const fallasAbiertas = intervenciones =>
  vigentes(intervenciones).filter(x => x.tipo === 'correctivo' && x.fallo && !x.resuelta);

/** Misma falla (por categoría) dos o más veces en los últimos 12 meses */
export function fallasRepetidas(intervenciones, hoy) {
  const desde = sumarMeses(hoy, -12);
  const por = {};
  vigentes(intervenciones)
    .filter(x => x.fallo && x.fecha >= desde)
    .forEach(x => (x.que_fallo?.length ? x.que_fallo : ['otro']).forEach(c => (por[c] = [...(por[c] || []), x.fecha])));
  return Object.entries(por)
    .filter(([, fechas]) => fechas.length >= 2)
    .map(([categoria, fechas]) => {
      const f = [...fechas].sort();
      return { categoria, nombre: FALLAS[categoria] || categoria, veces: f.length, meses: Math.max(1, Math.round(diasEntre(f[0], f[f.length - 1]) / 30)), fechas: f };
    })
    .sort((a, b) => b.veces - a.veces);
}

/** Qué falta por llenar (seriales y medidas) */
export function faltantes(hoja) {
  if (!hoja) return [];
  const f = [];
  if (!hoja.fecha_instalacion && hoja.estado_instalacion !== 'por_instalar') f.push({ clave: 'fecha', texto: 'la fecha de instalación' });
  if (hoja.equipos_pendientes) f.push({ clave: 'equipos', texto: 'los equipos del diseño' });
  const vacio = v => v === null || v === undefined || String(v).trim() === '';
  const inv = (hoja.inversores || []).filter(x => vacio(x.serial)).length;
  if (inv) f.push({ clave: 'inversores', texto: `${inv === 1 ? 'el serial de 1 inversor' : `los seriales de ${inv} inversores`}` });
  const bat = (hoja.baterias || []).filter(x => vacio(x.serial)).length;
  if (bat) f.push({ clave: 'baterias', texto: `${bat === 1 ? 'el serial de 1 batería' : `los seriales de ${bat} baterías`}` });
  const pan = (hoja.seriales || []).filter(x => vacio(x.serial)).length;
  if (pan) f.push({ clave: 'seriales', texto: `${pan} ${pan === 1 ? 'serial' : 'seriales'} de paneles` });
  const str = (hoja.strings || []).filter(x => vacio(x.tension_v) || vacio(x.corriente_a)).length;
  if (str) f.push({ clave: 'strings', texto: `las medidas de ${str} ${str === 1 ? 'string' : 'strings'}` });
  return f;
}

/**
 * Semáforo de la hoja de vida.
 * nivel: falla (rojo) · alerta (ámbar) · instalacion (azul) · ok (verde)
 */
export function estadoHoja(hoja, intervenciones, hoy) {
  const abiertas = fallasAbiertas(intervenciones);
  const repetidas = fallasRepetidas(intervenciones, hoy);
  const proximo = hoja?.estado_instalacion === 'cerrada' ? proximoPreventivo(hoja, intervenciones) : null;
  const diasPreventivo = proximo ? diasEntre(hoy, proximo) : null;
  const gar = garantias(hoja, hoy);
  const porVencer = gar.filter(g => g.dias >= 0 && g.dias <= DIAS_AVISO_GARANTIA);
  const vencidas = gar.filter(g => g.dias < 0);
  const falt = hoja?.estado_instalacion === 'por_instalar' ? [] : faltantes(hoja);
  const alertas = [];

  abiertas.forEach(x =>
    alertas.push({
      nivel: 'falla',
      texto: `Falla abierta desde el ${fechaCorta(x.fecha)}: ${x.observacion}${x.sistema_apagado ? ' (sistema apagado)' : ''}`
    })
  );
  repetidas.forEach(r =>
    alertas.push({ nivel: 'falla', texto: `${r.nombre}: ${r.veces} fallas en ${r.meses} ${r.meses === 1 ? 'mes' : 'meses'}. Revise la causa de fondo.` })
  );
  if (diasPreventivo !== null && diasPreventivo < 0) alertas.push({ nivel: 'alerta', texto: `Preventivo vencido desde el ${fechaCorta(proximo)}` });
  else if (diasPreventivo !== null && diasPreventivo <= DIAS_PREVENTIVO_PROXIMO)
    alertas.push({ nivel: 'alerta', texto: `Preventivo el ${fechaCorta(proximo)} (en ${diasPreventivo} ${diasPreventivo === 1 ? 'día' : 'días'})` });
  porVencer.forEach(g => alertas.push({ nivel: 'alerta', texto: `Garantía de ${g.equipo} vence el ${fechaCorta(g.vence)}` }));
  if (falt.length && hoja?.estado_instalacion === 'cerrada') alertas.push({ nivel: 'alerta', texto: `Falta ${falt.map(x => x.texto).join(', ')}` });

  let nivel = 'ok';
  let etiqueta = proximo ? `Al día · próximo ${fechaCorta(proximo, false)}` : 'Al día';
  if (hoja?.estado_instalacion !== 'cerrada') {
    nivel = 'instalacion';
    etiqueta = ESTADOS_INSTALACION[hoja?.estado_instalacion] || 'Por instalar';
  }
  if (alertas.some(a => a.nivel === 'alerta') && nivel === 'ok') {
    nivel = 'alerta';
    etiqueta = diasPreventivo !== null && diasPreventivo < 0 ? 'Preventivo vencido' : diasPreventivo !== null && diasPreventivo <= DIAS_PREVENTIVO_PROXIMO ? 'Preventivo próximo' : porVencer.length ? 'Garantía por vencer' : 'Datos incompletos';
  }
  if (abiertas.length) {
    nivel = 'falla';
    etiqueta = abiertas.some(x => x.sistema_apagado) ? 'Sistema apagado' : 'Falla abierta';
  } else if (repetidas.length) {
    nivel = 'falla';
    etiqueta = 'Falla repetida';
  }
  return { nivel, etiqueta, alertas, proximo, diasPreventivo, garantias: gar, porVencer, vencidas, faltantes: falt, abiertas, repetidas };
}

// ------------------------------------------------------------- diferencias (igual que la base de datos)
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function diffObjeto(seccion, item, a = {}, b = {}) {
  const claves = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...claves]
    .filter(k => k !== 'id' && !igual(a?.[k], b?.[k]))
    .map(k => ({ seccion, item, campo: k, antes: a?.[k] ?? null, despues: b?.[k] ?? null, tipo: 'cambio' }));
}
function diffLista(seccion, a = [], b = []) {
  const out = [];
  (b || []).forEach((e, i) => {
    if (!(a || []).some(x => x.id === e.id)) out.push({ seccion, item: i + 1, tipo: 'agregado', despues: e });
  });
  (a || []).forEach((e, i) => {
    if (!(b || []).some(x => x.id === e.id)) out.push({ seccion, item: i + 1, tipo: 'quitado', antes: e });
  });
  (b || []).forEach((e, i) => {
    const x = (a || []).find(y => y.id === e.id);
    if (x && !igual(x, e)) out.push(...diffObjeto(seccion, i + 1, x, e));
  });
  return out;
}
const GENERALES = SECCIONES.general.campos.map(c => c[0]);
export function diffHoja(a, b) {
  const pick = h => Object.fromEntries(GENERALES.map(k => [k, h?.[k] ?? null]));
  return [
    ...diffObjeto('general', null, pick(a), pick(b)),
    ...diffObjeto('paneles', null, a?.paneles || {}, b?.paneles || {}),
    ...LISTAS.flatMap(s => diffLista(s, a?.[s] || [], b?.[s] || []))
  ];
}

// ------------------------------------------------------------- texto de un cambio
function etiquetaCampo(seccion, campo) {
  return (SECCIONES[seccion]?.campos.find(c => c[0] === campo) || [campo, campo])[1];
}
export function valorTexto(seccion, campo, v) {
  if (v === null || v === undefined || v === '') return '(vacío)';
  const def = SECCIONES[seccion]?.campos.find(c => c[0] === campo);
  const tipo = def?.[2];
  if (tipo === 'sino' || typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (tipo === 'condicion') return CONDICIONES[v] || v;
  if (tipo === 'fecha') return fechaCorta(v);
  if (campo === 'estado_instalacion') return ESTADOS_INSTALACION[v] || v;
  if (campo === 'tipo' && seccion === 'intervenciones') return TIPOS_INTERVENCION[v] || v;
  if (campo === 'que_fallo' && Array.isArray(v)) return v.map(c => FALLAS[c] || c).join(', ') || '(nada)';
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? 'elemento' : 'elementos'}`;
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'number') return v.toLocaleString('es-CO', { maximumFractionDigits: 2 });
  return String(v);
}
function nombreElemento(seccion, e) {
  if (!e) return '';
  if (seccion === 'intervenciones') return `${TIPOS_INTERVENCION[e.tipo] || 'Intervención'} del ${fechaCorta(e.fecha)}`;
  if (seccion === 'fotos') return e.descripcion || 'foto';
  if (seccion === 'strings') return `string ${e.n ?? ''}`.trim();
  if (seccion === 'estructura' || seccion === 'cableado') return e.tipo || 'ítem';
  if (e.serial) return `serial ${e.serial}`;
  return '';
}
export function describirCambio(d) {
  const sec = SECCIONES[d.seccion] || { titulo: d.seccion };
  const singular = (sec.singular || sec.titulo).toLowerCase();
  if (d.tipo === 'agregado') {
    const n = nombreElemento(d.seccion, d.despues);
    return `Se agregó ${d.seccion === 'intervenciones' ? 'la intervención' : singular}${n ? `: ${n}` : ''}`;
  }
  if (d.tipo === 'quitado') {
    const n = nombreElemento(d.seccion, d.antes);
    return `Se quitó ${singular}${n ? `: ${n}` : ''}`;
  }
  const donde = d.seccion === 'general' ? '' : d.seccion === 'paneles' ? 'Paneles · ' : d.seccion === 'intervenciones' ? `Intervención${d.fecha_intervencion ? ` del ${fechaCorta(d.fecha_intervencion)}` : ''} · ` : `${sec.singular || sec.titulo} ${d.item ?? ''} · `;
  return `${donde}${etiquetaCampo(d.seccion, d.campo)}: ${valorTexto(d.seccion, d.campo, d.antes)} → ${valorTexto(d.seccion, d.campo, d.despues)}`;
}

export const ACCIONES = {
  crear: 'Creó la hoja de vida',
  editar: 'Modificó',
  agregar: 'Agregó',
  anular: 'Anuló',
  iniciar: 'Inició la instalación',
  cerrar: 'Cerró la instalación'
};

// ------------------------------------------------------------- resumen semanal (Telegram)
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function fechaLarga(f) {
  const [a, m, d] = f.split('-').map(Number);
  return `${DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${d} de ${MESES_LARGOS[m - 1]}`;
}

/**
 * Líneas del resumen del lunes (HTML de Telegram) o null si no hay nada pendiente.
 * hojas: [{ ...hoja, intervenciones: [...] }]
 */
export function resumenSemanal(hojas, hoy, enlace) {
  const quien = h => `${esc(h.cliente)}${h.ubicacion ? ` (${esc(h.ubicacion)})` : ''}`;
  const grupos = { abiertas: [], repetidas: [], vencidos: [], semana: [], garantias: [], incompletas: [] };
  for (const h of hojas || []) {
    const e = estadoHoja(h, h.intervenciones || [], hoy);
    e.abiertas.forEach(x =>
      grupos.abiertas.push(`• ${quien(h)}: ${esc(x.observacion)}${x.sistema_apagado ? ', sistema apagado' : ''}, desde el ${fechaCorta(x.fecha, false)}`)
    );
    e.repetidas.forEach(r => grupos.repetidas.push(`• ${quien(h)}: ${esc(r.nombre.toLowerCase())}, ${r.veces} veces en ${r.meses} ${r.meses === 1 ? 'mes' : 'meses'}`));
    if (e.diasPreventivo !== null && e.diasPreventivo < 0) grupos.vencidos.push(`• ${quien(h)}: venció el ${fechaCorta(e.proximo, false)}`);
    else if (e.diasPreventivo !== null && e.diasPreventivo <= 6) grupos.semana.push(`• ${quien(h)}: ${fechaCorta(e.proximo, false)}`);
    e.porVencer.forEach(g => grupos.garantias.push(`• ${esc(h.cliente)}: ${esc(g.equipo)}, vence el ${fechaCorta(g.vence, false)}`));
    if (h.estado_instalacion !== 'por_instalar' && e.faltantes.length) grupos.incompletas.push(`• ${quien(h)}: falta ${esc(e.faltantes.map(x => x.texto).join(', '))}`);
  }
  const secciones = [
    ['⚠️', 'Fallas abiertas', grupos.abiertas],
    ['🔁', 'Fallas repetidas', grupos.repetidas],
    ['📅', 'Preventivos vencidos', grupos.vencidos],
    ['🗓️', 'Preventivos de esta semana', grupos.semana],
    ['🛡️', `Garantías que vencen en los próximos ${DIAS_AVISO_GARANTIA} días`, grupos.garantias],
    ['📝', 'Instalaciones sin completar', grupos.incompletas]
  ].filter(([, , l]) => l.length);
  if (!secciones.length) return null;
  const lineas = [`🔧 <b>Hojas de vida · ${fechaLarga(hoy)}</b>`];
  for (const [icono, titulo, l] of secciones) lineas.push('', `${icono} <b>${titulo} (${l.length})</b>`, ...l);
  if (enlace) lineas.push('', `Ver todo: ${esc(enlace)}`);
  return lineas;
}
