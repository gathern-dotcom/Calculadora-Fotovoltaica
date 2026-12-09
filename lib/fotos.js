'use client';

import { supabase } from './supabase';

const BUCKET = 'visitas';

// Reduce la foto antes de subirla (lado mayor 1600 px, JPEG 80 %):
// una foto de celular de 4–8 MB queda en ~300–600 KB, clave con señal débil en campo.
export async function comprimirImagen(file, ladoMax = 1600, calidad = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const escala = Math.min(1, ladoMax / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', calidad));
    return blob || file;
  } catch {
    return file; // si el navegador no puede procesarla, se sube la original
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function subirFoto(proyectoId, categoria, file) {
  const blob = await comprimirImagen(file);
  const path = `${proyectoId}/${categoria}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false
  });
  if (error) throw error;
  return { categoria, path, subida_en: new Date().toISOString() };
}

export async function borrarFoto(path) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}

// Enlaces temporales (1 hora) para ver las fotos del bucket privado
export async function urlsFirmadas(paths) {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  if (error) throw error;
  return Object.fromEntries((data || []).map(d => [d.path, d.signedUrl]));
}
