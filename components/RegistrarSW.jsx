'use client';

import { useEffect } from 'react';
import { pedirPersistencia } from '../lib/almacen';
import { sincronizarTodo } from '../lib/sincronizacion';
import { sincronizarTodasLasHojas } from '../lib/hojas-vida-datos';

// Registra el service worker (solo en producción) y sincroniza lo pendiente
// cada vez que vuelve la señal.
export default function RegistrarSW() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    pedirPersistencia();
    const alVolver = () =>
      Promise.all([sincronizarTodo(), sincronizarTodasLasHojas().catch(() => null)]).then(() => window.dispatchEvent(new Event('sinergy-sincronizado')));
    window.addEventListener('online', alVolver);
    return () => window.removeEventListener('online', alVolver);
  }, []);
  return null;
}
