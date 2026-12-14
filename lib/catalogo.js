'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { CONDICIONES_DEFECTO } from './ingenieria';

// Catálogo técnico (solo Preventa y Admin pueden leerlo: tiene precios de compra)
export function useCatalogo(habilitado) {
  const [estado, setEstado] = useState({ equipos: [], precios: [], condiciones: CONDICIONES_DEFECTO, cargando: false, error: null });

  const cargar = useCallback(async () => {
    if (!habilitado) return;
    setEstado(e => ({ ...e, cargando: true, error: null }));
    try {
      const [rc, rp, rl] = await Promise.all([
        supabase.from('catalogo_equipos').select('*').order('tipo').order('marca').order('modelo'),
        supabase.from('parametros_motor').select('clave, valor').in('clave', ['ing_temp_min', 'ing_temp_celda_max']),
        supabase.from('lista_precios').select('*').order('codigo')
      ]);
      if (rc.error) throw rc.error;
      if (!rc.data?.length) throw new Error('El catálogo de equipos está vacío. Ejecute la migración 005 en Supabase.');
      const p = Object.fromEntries((rp.data || []).map(x => [x.clave, Number(x.valor)]));
      setEstado({
        equipos: rc.data,
        // sin la migración 007 la lista no existe: Ingeniería funciona igual, sin costos
        precios: rl.error ? [] : rl.data || [],
        condiciones: {
          tMin: Number.isFinite(p.ing_temp_min) ? p.ing_temp_min : CONDICIONES_DEFECTO.tMin,
          tCeldaMax: Number.isFinite(p.ing_temp_celda_max) ? p.ing_temp_celda_max : CONDICIONES_DEFECTO.tCeldaMax
        },
        cargando: false,
        error: null
      });
    } catch (err) {
      setEstado(e => ({ ...e, cargando: false, error: err.message || 'No se pudo cargar el catálogo.' }));
    }
  }, [habilitado]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { ...estado, recargar: cargar };
}

// equiposDelKit vive en el motor (sin dependencias) para poder probarlo
export { equiposDelKit } from './ingenieria';
