'use client';

import { useEffect } from 'react';
import { pedirPersistencia } from '../lib/almacen';
import { sincronizarTodo } from '../lib/sincronizacion';

// Registra el service worker (solo en producción) y sincroniza lo pendiente
// cada vez que vuelve la señal.
export default function RegistrarSW() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    pedirPersistencia();
    const alVolver = () => sincronizarTodo().then(() => window.dispatchEvent(new Event('sinergy-sincronizado')));
    window.addEventListener('online', alVolver);
    return () => window.removeEventListener('online', alVolver);
  }, []);
  return null;
}
