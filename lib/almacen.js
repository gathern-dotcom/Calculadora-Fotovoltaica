'use client';

// Almacenamiento local en IndexedDB (más robusto que localStorage y admite
// fotos como Blob). Un solo almacén clave → valor.
const DB = 'sinergy-campo';
const STORE = 'kv';
let dbPromise = null;

function abrir() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(modo, fn) {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, modo);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const leer = clave => tx('readonly', s => s.get(clave));
export const escribir = (clave, valor) => tx('readwrite', s => s.put(valor, clave));
export const borrar = clave => tx('readwrite', s => s.delete(clave));
export const claves = () => tx('readonly', s => s.getAllKeys());

// Pide al navegador que no borre estos datos si falta espacio
export async function pedirPersistencia() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* no soportado */
  }
}
