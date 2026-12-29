'use client';

// =========================================================================
// Datos de las hojas de vida, con trabajo sin señal (como la visita técnica):
// los cambios se guardan primero en el celular y se suben cuando hay conexión.
//   hv:<id>        → { hoja, intervenciones, cambios, proyecto, guardadoEn }
//   hvcola:<id>    → [{ op: 'hoja'|'nueva'|'intervencion', … }] en orden
//   hvfoto:<local> → { localId, hojaId, blob, creadoEn }
//   hv-lista       → última lista con intervenciones
// La base de datos registra el historial; la app solo manda la observación.
// =========================================================================
import { supabase } from './supabase';
import { apiFetch } from './api';
import { leer, escribir, borrar, claves } from './almacen';
import { conTiempo, sinRed } from './sincronizacion';
import { comprimirImagen } from './fotos';
import { equiposDesdeProyecto, LISTAS, SECCIONES } from './hoja-vida';

const BUCKET = 'visitas';
const kHoja = id => `hv:${id}`;
const kCola = id => `hvcola:${id}`;
export const COLUMNAS_EDITABLES = [...SECCIONES.general.campos.map(c => c[0]), 'paneles', ...LISTAS, 'equipos_pendientes'];
const SELECT_LISTA = 'id, proyecto_id, cliente, ubicacion, direccion, tipo_sistema, kit_codigo, fecha_instalacion, estado_instalacion, equipos_pendientes, paneles, strings, seriales, inversores, baterias, version, actualizado_en, intervenciones(id, fecha, tipo, observacion, fallo, que_fallo, sistema_apagado, resuelta, anulada)';

export const esSinSenal = err =>
  sinRed() || err instanceof TypeError || /fetch|network|Failed|sin señal/i.test(err?.message || '');
const uuid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));

// ------------------------------------------------------------- lectura
export async function listarHojas() {
  try {
    if (sinRed()) throw new TypeError('sin señal');
    const { data, error } = await conTiempo(supabase.from('hojas_vida').select(SELECT_LISTA).order('cliente'), 9000);
    if (error) throw error;
    await escribir('hv-lista', { hojas: data, guardadoEn: Date.now() }).catch(() => null);
    return { hojas: await conCambiosLocales(data || []), sinSenal: false };
  } catch (err) {
    if (!esSinSenal(err)) throw err;
    const guardada = await leer('hv-lista').catch(() => null);
    if (!guardada) throw new Error('Sin señal y no hay hojas de vida guardadas en el celular.');
    return { hojas: await conCambiosLocales(guardada.hojas || []), sinSenal: true, guardadoEn: guardada.guardadoEn };
  }
}

// Lo que el celular tenga sin subir se muestra encima de lo del servidor
async function conCambiosLocales(hojas) {
  const out = [];
  for (const h of hojas) {
    const cola = (await leer(kCola(h.id)).catch(() => null)) || [];
    if (!cola.length) {
      out.push(h);
      continue;
    }
    const local = await leer(kHoja(h.id)).catch(() => null);
    out.push(local?.hoja ? { ...h, ...local.hoja, intervenciones: local.intervenciones || h.intervenciones, pendientes: cola.length } : { ...h, pendientes: cola.length });
  }
  return out;
}

export async function cargarHoja(id) {
  const cola = (await leer(kCola(id)).catch(() => null)) || [];
  try {
    if (sinRed()) throw new TypeError('sin señal');
    const [h, iv, cb] = await conTiempo(
      Promise.all([
        supabase.from('hojas_vida').select('*, proyectos(id, cliente, telefono, ubicacion, kit_codigo, parametros)').eq('id', id).maybeSingle(),
        supabase.from('intervenciones').select('*').eq('hoja_id', id).order('fecha', { ascending: false }).order('creado_en', { ascending: false }),
        supabase.from('hoja_vida_cambios').select('*').eq('hoja_id', id).order('id', { ascending: false })
      ]),
      9000
    );
    if (h.error) throw h.error;
    if (!h.data) throw new Error('No se encontró la hoja de vida.');
    if (iv.error) throw iv.error;
    if (cb.error) throw cb.error;
    const { proyectos: proyecto, ...hoja } = h.data;
    const reg = { hoja, intervenciones: iv.data || [], cambios: cb.data || [], proyecto, guardadoEn: Date.now() };
    if (cola.length) {
      // No se pisa lo que el técnico tenga sin subir
      const local = await leer(kHoja(id));
      return { ...reg, hoja: { ...hoja, ...(local?.hoja || {}) }, intervenciones: local?.intervenciones || reg.intervenciones, pendientes: cola, sinSenal: false };
    }
    await escribir(kHoja(id), reg).catch(() => null);
    return { ...reg, pendientes: [], sinSenal: false };
  } catch (err) {
    if (!esSinSenal(err)) throw err;
    const local = await leer(kHoja(id)).catch(() => null);
    if (!local) throw new Error('Sin señal y esta hoja de vida no está guardada en el celular. Ábrala una vez con señal o use "Preparar sin señal".');
    return { ...local, pendientes: cola, sinSenal: true };
  }
}

// ------------------------------------------------------------- escritura (primero en el celular)
async function encolar(id, op, aplicarLocal) {
  const local = (await leer(kHoja(id))) || {};
  const nuevo = aplicarLocal(local);
  await escribir(kHoja(id), { ...nuevo, guardadoEn: Date.now() });
  const cola = (await leer(kCola(id))) || [];
  cola.push({ ...op, creadoEn: Date.now() });
  await escribir(kCola(id), cola);
  return sincronizarHoja(id);
}

/** Guarda solo las columnas que cambiaron frente a `antes`. */
export function guardarHoja(id, antes, despues, observacion) {
  const datos = {};
  for (const k of COLUMNAS_EDITABLES) {
    if (JSON.stringify(antes?.[k] ?? null) !== JSON.stringify(despues?.[k] ?? null)) datos[k] = despues?.[k] ?? null;
  }
  if (!Object.keys(datos).length) return Promise.resolve({ ok: true, sinCambios: true });
  return encolar(id, { op: 'hoja', datos, observacion: observacion || null }, local => ({ ...local, hoja: { ...(local.hoja || {}), ...datos } }));
}

export function registrarIntervencion(hojaId, fila) {
  const nueva = { ...fila, id: fila.id || uuid(), hoja_id: hojaId };
  return encolar(hojaId, { op: 'nueva', fila: nueva }, local => ({
    ...local,
    intervenciones: [{ ...nueva, local: true }, ...(local.intervenciones || [])]
  }));
}

export function actualizarIntervencion(hojaId, intervencionId, cambios, observacion) {
  return encolar(hojaId, { op: 'intervencion', id: intervencionId, cambios, observacion }, local => ({
    ...local,
    intervenciones: (local.intervenciones || []).map(x => (x.id === intervencionId ? { ...x, ...cambios } : x))
  }));
}

/** Foto en cola: devuelve la referencia para guardar en la hoja o en la intervención. */
export async function encolarFotoHoja(hojaId, file, descripcion) {
  const blob = await comprimirImagen(file);
  const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await escribir(`hvfoto:${localId}`, { localId, hojaId, blob, creadoEn: Date.now() });
  return { id: localId, descripcion: descripcion || '', localId, local: true, tomada_en: new Date().toISOString() };
}
export const leerFotoHojaLocal = localId => leer(`hvfoto:${localId}`);

export async function urlsFotos(paths) {
  const validos = paths.filter(Boolean);
  if (!validos.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(validos, 3600);
  if (error) throw error;
  return Object.fromEntries((data || []).map(d => [d.path, d.signedUrl]));
}

// ------------------------------------------------------------- sincronización
const enCurso = new Map();
export function sincronizarHoja(id) {
  if (!enCurso.has(id)) enCurso.set(id, _sincronizar(id).finally(() => enCurso.delete(id)));
  return enCurso.get(id);
}

// Cambia la referencia local de una foto por su ruta en Storage, donde esté
function reemplazarFoto(valor, localId, path) {
  if (Array.isArray(valor)) return valor.map(v => reemplazarFoto(v, localId, path));
  if (valor && typeof valor === 'object') {
    if (valor.localId === localId && valor.local) {
      const { local: _l, ...resto } = valor;
      return { ...resto, path };
    }
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, reemplazarFoto(v, localId, path)]));
  }
  return valor;
}
const sinFotosLocales = v =>
  Array.isArray(v) ? v.filter(x => !(x && x.local && x.localId)).map(sinFotosLocales) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sinFotosLocales(x)])) : v;

async function _sincronizar(id) {
  let cola = (await leer(kCola(id))) || [];
  if (!cola.length) return { ok: true };
  if (sinRed()) return { ok: false, sinSenal: true, mensaje: 'Sin señal: queda guardado en el celular.' };
  const avisos = [];
  try {
    // 1. Fotos
    const ks = (await claves()).filter(k => String(k).startsWith('hvfoto:'));
    for (const k of ks) {
      const f = await leer(k);
      if (!f || f.hojaId !== id) continue;
      const path = `hv/${id}/${f.localId}.jpg`;
      const { error } = await conTiempo(supabase.storage.from(BUCKET).upload(path, f.blob, { contentType: 'image/jpeg', upsert: true }), 60000);
      if (error) throw error;
      cola = cola.map(op => reemplazarFoto(op, f.localId, path));
      await escribir(kCola(id), cola);
      const local = await leer(kHoja(id));
      if (local) await escribir(kHoja(id), reemplazarFoto(local, f.localId, path));
      await borrar(k);
    }

    // 2. Cambios, en el orden en que se hicieron
    while (cola.length) {
      const op = cola[0];
      let error;
      if (op.op === 'hoja') {
        ({ error } = await conTiempo(
          supabase.from('hojas_vida').update({ ...sinFotosLocales(op.datos), observacion_cambio: op.observacion }).eq('id', id).select('id').single()
        ));
      } else if (op.op === 'nueva') {
        const { local: _l, ...fila } = sinFotosLocales(op.fila);
        ({ error } = await conTiempo(supabase.from('intervenciones').insert(fila).select('id').single()));
        if (!error && fila.fallo && fila.sistema_apagado) avisos.push(fila.id);
      } else if (op.op === 'intervencion') {
        ({ error } = await conTiempo(
          supabase.from('intervenciones').update({ ...sinFotosLocales(op.cambios), observacion_cambio: op.observacion }).eq('id', op.id).select('id').single()
        ));
      }
      if (error) {
        if (esSinSenal(error)) throw error;
        // Rechazo de la base de datos (fecha inválida, falta observación…): se deja de reintentar
        // y se le muestra a quien lo hizo para que lo corrija o lo descarte.
        cola[0] = { ...op, error: error.message };
        await escribir(kCola(id), cola);
        return { ok: false, mensaje: error.message, rechazado: true };
      }
      cola = cola.slice(1);
      await escribir(kCola(id), cola);
    }

    // 3. Aviso inmediato de fallas con el sistema apagado
    for (const intervencionId of avisos) {
      await apiFetch('/api/hojas-vida/aviso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intervencionId })
      }).catch(() => null);
    }
    return { ok: true, subido: true, avisos: avisos.length };
  } catch (err) {
    return { ok: false, sinSenal: esSinSenal(err), mensaje: esSinSenal(err) ? 'Sin señal: queda guardado en el celular.' : err.message };
  }
}

/** Descarta el primer cambio rechazado y recarga lo del servidor. */
export async function descartarRechazado(id) {
  const cola = (await leer(kCola(id))) || [];
  await escribir(kCola(id), cola.slice(1));
  if (cola.length <= 1) await borrar(kHoja(id)).catch(() => null);
}

export async function contarPendientesHojas() {
  const ks = (await claves()).filter(k => String(k).startsWith('hvcola:'));
  let n = 0;
  for (const k of ks) n += ((await leer(k)) || []).length;
  return n;
}

export async function sincronizarTodasLasHojas() {
  const ks = (await claves()).filter(k => String(k).startsWith('hvcola:'));
  const res = [];
  for (const k of ks) {
    const id = String(k).slice('hvcola:'.length);
    if (((await leer(k)) || []).length) res.push({ id, ...(await sincronizarHoja(id)) });
  }
  return res;
}

// ------------------------------------------------------------- equipos del diseño (primera apertura)
export async function completarEquiposSiFalta(reg) {
  const { hoja, proyecto } = reg;
  if (!hoja?.equipos_pendientes || !proyecto) return null;
  let kit = null;
  const codigo = hoja.kit_codigo || proyecto.kit_codigo;
  if (!(proyecto.parametros?.ingenieria?.estado === 'aprobado') && codigo) {
    const { data } = await supabase.from('portafolio_kits').select('*').eq('codigo', codigo).maybeSingle();
    kit = data;
  }
  const eq = equiposDesdeProyecto(proyecto, kit);
  if (!eq) return null;
  const despues = {
    ...hoja,
    ...eq,
    equipos_pendientes: false,
    // si alguien ya escribió algo a mano en una lista, se respeta
    ...Object.fromEntries(['strings', 'seriales', 'inversores', 'baterias'].filter(k => (hoja[k] || []).length).map(k => [k, hoja[k]]))
  };
  if (hoja.paneles?.marca) despues.paneles = hoja.paneles;
  return guardarHoja(hoja.id, hoja, despues, 'Equipos cargados del diseño aprobado');
}

// ------------------------------------------------------------- preparar sin señal
export async function prepararHojasSinSenal(ids) {
  for (const id of ids) {
    const r = await cargarHoja(id);
    if (r.sinSenal) throw new Error('Sin señal: no se pudo descargar.');
  }
  await Promise.all(
    ['/hojas-vida', ...ids.map(id => `/hojas-vida/${id}`)].map(u =>
      fetch(u, { credentials: 'same-origin', headers: { Accept: 'text/html' } }).catch(() => null)
    )
  );
  await new Promise(r => setTimeout(r, 1500));
  return ids.length;
}

/** Sistema instalado antes de la app (solo con señal). */
export async function crearHojaManual(datos, observacion) {
  const { data, error } = await supabase
    .from('hojas_vida')
    .insert({ ...datos, observacion_cambio: observacion || null })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

// ------------------------------------------------------------- importar desde Excel (solo con señal)
/**
 * Crea la hoja de vida de un archivo Excel ya revisado (ver lib/importar-hoja-excel.js).
 * Queda con la instalación cerrada, la intervención de instalación, las del Excel
 * y las fotos de evidencia. Todo queda en el historial como importado.
 */
export async function importarHojaExcel(d) {
  const origen = `Importada desde Excel v1.2 (${d.archivo})`;
  const limpiar = lista => (lista || []).map(({ nombre: _n, ...x }) => x);
  const id = await crearHojaManual(
    {
      cliente: d.cliente,
      ubicacion: d.ubicacion || null,
      direccion: d.direccion || null,
      tipo_sistema: d.tipo_sistema || null,
      fecha_instalacion: d.fecha_instalacion,
      estado_instalacion: 'en_instalacion',
      equipos_pendientes: false,
      paneles: d.paneles,
      strings: d.strings,
      inversores: d.inversores,
      baterias: d.baterias,
      estructura: d.estructura,
      cableado: d.cableado,
      seriales: limpiar(d.seriales)
    },
    origen
  );
  const pasos = [];
  try {
    const fotos = [];
    for (const [i, im] of (d.imagenes || []).entries()) {
      const ext = im.tipo === 'image/png' ? 'png' : im.tipo === 'image/gif' ? 'gif' : 'jpg';
      const path = `hv/${id}/excel-${i + 1}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, new Blob([im.datos], { type: im.tipo }), { contentType: im.tipo, upsert: true });
      if (error) throw new Error(`No se pudo subir la foto ${i + 1}: ${error.message}`);
      fotos.push({ id: Math.random().toString(36).slice(2, 10), descripcion: im.descripcion, path });
    }
    pasos.push('fotos');
    const { error: e1 } = await supabase
      .from('hojas_vida')
      .update({ estado_instalacion: 'cerrada', fotos, observacion_cambio: `${origen}: instalación cerrada` })
      .eq('id', id)
      .select('id')
      .single();
    if (e1) throw e1;
    pasos.push('cerrada');
    const filas = [
      { fecha: d.fecha_instalacion, tipo: 'instalacion', observacion: 'Instalación (registrada en la hoja de vida en Excel)' },
      ...d.intervenciones
        .filter(x => x.importar)
        .map(x => ({
          fecha: x.fecha,
          tipo: x.tipo,
          observacion: x.observacion,
          fallo: x.fallo,
          que_fallo: x.que_fallo,
          sistema_apagado: x.sistema_apagado,
          resuelta: x.fallo ? x.resuelta : true,
          duracion_h: x.duracion_h,
          temperatura: x.temperatura,
          radiacion: x.radiacion
        }))
    ];
    for (const f of filas) {
      const { error } = await supabase.from('intervenciones').insert({ ...f, hoja_id: id, observacion_cambio: origen }).select('id').single();
      if (error) throw error;
    }
    return { id };
  } catch (err) {
    // La hoja ya existe (no se borra): se informa para completarla a mano
    return { id, error: `Se creó la hoja, pero falló un paso (${err.message}). Ábrala para completarla.`, pasos };
  }
}
