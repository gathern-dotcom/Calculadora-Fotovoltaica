'use client';

// =========================================================================
// Trabajo sin señal: las visitas y fotos se guardan primero en el celular
// (IndexedDB) y se suben a Supabase cuando hay conexión.
//   visita:<proyectoId>  → { visita, proyecto, pendiente, envioPendiente, guardadoEn }
//   foto:<localId>       → { localId, proyectoId, categoria, blob, creadoEn }
//   lista-visitas        → última lista de proyectos con viabilidad solicitada
// =========================================================================
import { supabase } from './supabase';
import { apiFetch } from './api';
import { leer, escribir, borrar, claves } from './almacen';

export const CAMPOS_GUARDABLES = [
  'fecha_visita',
  'tecnico_nombre',
  'checklist',
  'cargas',
  'datos_sitio',
  'adecuaciones',
  'fotos',
  'firma',
  'concepto',
  'observaciones',
  'material_pedido'
];

const BUCKET = 'visitas';

// Sin señal, cada consulta a Supabase intenta primero renovar el acceso y puede
// tardar mucho: se corta a los `ms` y se trata como falta de señal.
export function sinRed() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
export function conTiempo(promesa, ms = 12000) {
  return Promise.race([
    promesa,
    new Promise((_, rej) => setTimeout(() => rej(new TypeError('Tiempo de espera agotado (sin señal)')), ms))
  ]);
}
const kVisita = id => `visita:${id}`;

export const leerVisitaLocal = proyectoId => leer(kVisita(proyectoId));

// edicion = true cuando el cambio lo hace el técnico (marca editadoEn); los
// parches de la sincronización no la marcan, así no pisan ediciones nuevas.
export async function guardarVisitaLocal(proyectoId, cambios, { edicion = false } = {}) {
  const actual = (await leer(kVisita(proyectoId))) || {};
  const nuevo = { ...actual, ...cambios, guardadoEn: Date.now() };
  if (edicion) nuevo.editadoEn = Date.now();
  await escribir(kVisita(proyectoId), nuevo);
  return nuevo;
}

async function parchearVisita(proyectoId, fn, flags = {}) {
  const actual = (await leer(kVisita(proyectoId))) || {};
  const nuevo = { ...actual, ...flags, visita: fn(actual.visita || {}), guardadoEn: Date.now() };
  await escribir(kVisita(proyectoId), nuevo);
  return nuevo;
}

export async function encolarFoto(proyectoId, categoria, blob) {
  const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await escribir(`foto:${localId}`, { localId, proyectoId, categoria, blob, creadoEn: Date.now() });
  return { categoria, localId, local: true, subida_en: null };
}

export const leerFotoLocal = localId => leer(`foto:${localId}`);
export const borrarFotoLocal = localId => borrar(`foto:${localId}`);

async function fotosEnCola(proyectoId) {
  const ks = (await claves()).filter(k => String(k).startsWith('foto:'));
  const fotos = await Promise.all(ks.map(k => leer(k)));
  return fotos.filter(f => f && (!proyectoId || f.proyectoId === proyectoId));
}

export async function contarPendientes() {
  const ks = await claves();
  let visitas = 0;
  for (const k of ks.filter(k => String(k).startsWith('visita:'))) {
    const r = await leer(k);
    if (r?.pendiente || r?.envioPendiente) visitas += 1;
  }
  const fotos = ks.filter(k => String(k).startsWith('foto:')).length;
  return { visitas, fotos };
}

// Sube fotos en cola, guarda la visita y, si quedó marcada, la envía a Preventa.
// Devuelve { ok, sinSenal, visita, enviada, mensaje }.
// Una sola sincronización a la vez por visita (autoguardado, regreso de señal y
// botón manual pueden coincidir): las llamadas simultáneas comparten resultado.
const enCurso = new Map();
export function sincronizarVisita(proyectoId) {
  if (!enCurso.has(proyectoId)) {
    enCurso.set(proyectoId, _sincronizarVisita(proyectoId).finally(() => enCurso.delete(proyectoId)));
  }
  return enCurso.get(proyectoId);
}

async function _sincronizarVisita(proyectoId) {
  const reg = await leer(kVisita(proyectoId));
  if (!reg?.visita) return { ok: true };
  if (sinRed()) return { ok: false, sinSenal: true, visita: reg.visita, mensaje: 'Sin señal: queda guardado en el celular' };

  try {
    // 1. Fotos en cola: se suben y se reemplaza su referencia local por la ruta en Storage
    for (const f of await fotosEnCola(proyectoId)) {
      const path = `${proyectoId}/${f.categoria}-${f.creadoEn}.jpg`;
      const { error } = await conTiempo(supabase.storage.from(BUCKET).upload(path, f.blob, { contentType: 'image/jpeg', upsert: true }), 60000);
      if (error) throw error;
      await parchearVisita(proyectoId, v => ({
        ...v,
        fotos: (v.fotos || []).map(x =>
          x.localId === f.localId ? { categoria: f.categoria, path, localId: f.localId, subida_en: new Date().toISOString() } : x
        )
      }));
      await borrarFotoLocal(f.localId);
    }

    // 2. Datos de la visita (se toma la versión más reciente del celular)
    let actual = await leer(kVisita(proyectoId));
    if (actual.pendiente || actual.envioPendiente) {
      const marca = actual.editadoEn || 0;
      const v = actual.visita;
      const datos = Object.fromEntries(CAMPOS_GUARDABLES.map(k => [k, v[k] ?? null]));
      datos.fotos = (datos.fotos || []).filter(x => !x.local);
      const subir = d =>
        conTiempo(
          supabase
            .from('visitas')
            .upsert({ ...d, proyecto_id: proyectoId }, { onConflict: 'proyecto_id' })
            .select('id, estado, actualizado_en')
            .single()
        );
      let { data, error } = await subir(datos);
      // Sin la migración 012 la columna no existe: se guarda el resto de la visita
      if (error && /material_pedido/.test(error.message || '')) {
        const { material_pedido: _omitido, ...resto } = datos;
        ({ data, error } = await subir(resto));
      }
      if (error) throw error;
      const despues = await leer(kVisita(proyectoId));
      // Si el técnico editó mientras se subía, queda pendiente para la próxima vuelta
      actual = await parchearVisita(
        proyectoId,
        x => ({ ...x, id: data.id, estado: data.estado, actualizado_en: data.actualizado_en }),
        { pendiente: (despues.editadoEn || 0) > marca }
      );
    }

    // 3. Envío a Preventa
    if (actual.envioPendiente && !actual.pendiente) {
      const res = await conTiempo(
        apiFetch('/api/visita/enviar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitaId: actual.visita.id })
        }),
        30000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Faltan datos u otro rechazo: deja de reintentar y se le muestra al técnico
        const r = await guardarVisitaLocal(proyectoId, { envioPendiente: false, errorEnvio: data.error, pendientesEnvio: data.pendientes || [] });
        return { ok: false, visita: r.visita, mensaje: data.error, pendientes: data.pendientes };
      }
      const r = await parchearVisita(proyectoId, x => ({ ...x, estado: 'enviada', enviada_en: new Date().toISOString() }), {
        envioPendiente: false,
        errorEnvio: null
      });
      return { ok: true, visita: r.visita, enviada: true, mensaje: data.message };
    }

    return { ok: true, visita: actual.visita, pendiente: actual.pendiente };
  } catch (err) {
    const sinSenal = (typeof navigator !== 'undefined' && !navigator.onLine) || err instanceof TypeError || /fetch|network|Failed/i.test(err?.message || '');
    const r = await leer(kVisita(proyectoId));
    return { ok: false, sinSenal, visita: r?.visita, mensaje: sinSenal ? 'Sin señal: queda guardado en el celular' : err.message };
  }
}

export async function sincronizarTodo() {
  const ks = (await claves()).filter(k => String(k).startsWith('visita:'));
  const fotos = await fotosEnCola();
  const resultados = [];
  for (const k of ks) {
    const id = String(k).slice('visita:'.length);
    const r = await leer(k);
    if (r?.pendiente || r?.envioPendiente || fotos.some(f => f.proyectoId === id)) {
      resultados.push({ proyectoId: id, ...(await sincronizarVisita(id)) });
    }
  }
  return resultados;
}

// En la oficina, con señal: deja en el celular la app y los datos de las
// visitas pendientes para poder abrirlas en campo sin internet.
export async function prepararSinSenal(proyectos) {
  await escribir('lista-visitas', { proyectos, guardadoEn: Date.now() });
  const ids = proyectos.map(p => p.id);
  if (!ids.length) return 0;

  const { data: detalle, error: e1 } = await supabase
    .from('proyectos')
    .select('id, cliente, telefono, cedula, niu, ubicacion, kit_recomendado, equipos, notas_seguimiento, estado')
    .in('id', ids);
  if (e1) throw e1;
  const { data: visitas, error: e2 } = await supabase.from('visitas').select('*').in('proyecto_id', ids);
  if (e2) throw e2;

  for (const p of detalle || []) {
    const local = await leer(kVisita(p.id));
    const servidor = (visitas || []).find(v => v.proyecto_id === p.id) || null;
    // No se pisa lo que el técnico tenga sin subir
    const visita = local?.pendiente || local?.envioPendiente ? local.visita : servidor || local?.visita || null;
    await escribir(kVisita(p.id), { ...(local || {}), proyecto: p, visita, guardadoEn: local?.guardadoEn || Date.now() });
  }

  // Páginas en la caché del service worker
  // Se piden como páginas (Accept: text/html) para que el service worker las guarde con sus archivos
  await Promise.all(
    ['/visitas', ...ids.map(id => `/visitas/${id}`)].map(u =>
      fetch(u, { credentials: 'same-origin', headers: { Accept: 'text/html' } }).catch(() => null)
    )
  );
  // Da tiempo al service worker de terminar de guardar los archivos
  await new Promise(r => setTimeout(r, 1500));
  return ids.length;
}

export const leerListaLocal = () => leer('lista-visitas');
