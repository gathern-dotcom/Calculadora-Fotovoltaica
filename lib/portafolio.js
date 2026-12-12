'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { PARAMETROS_V5 } from './motor-v5';

// Portafolio vigente y parámetros del motor, desde Supabase (los edita admin).
// Si un parámetro no está en la tabla se usa el valor del Excel v5.
export function usePortafolio() {
  const [estado, setEstado] = useState({ kits: [], parametros: PARAMETROS_V5, cargando: true, error: null });

  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, error: null }));
    try {
      const [rk, rp] = await Promise.all([
        supabase.from('portafolio_kits').select('*').order('codigo'),
        supabase.from('parametros_motor').select('clave, valor')
      ]);
      if (rk.error) throw rk.error;
      if (rp.error) throw rp.error;
      if (!rk.data?.length) throw new Error('El portafolio está vacío. Ejecute la migración 004 en Supabase.');
      const parametros = { ...PARAMETROS_V5 };
      for (const { clave, valor } of rp.data || []) {
        if (clave in parametros && Number.isFinite(Number(valor))) parametros[clave] = Number(valor);
      }
      setEstado({ kits: rk.data, parametros, cargando: false, error: null });
    } catch (err) {
      setEstado(e => ({ ...e, cargando: false, error: err.message || 'No se pudo cargar el portafolio.' }));
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { ...estado, recargar: cargar };
}
