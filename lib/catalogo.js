'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { CONDICIONES_DEFECTO } from './ingenieria';

// Catálogo técnico (solo Preventa y Admin pueden leerlo: tiene precios de compra)
export function useCatalogo(habilitado) {
  const [estado, setEstado] = useState({ equipos: [], condiciones: CONDICIONES_DEFECTO, cargando: false, error: null });

  const cargar = useCallback(async () => {
    if (!habilitado) return;
    setEstado(e => ({ ...e, cargando: true, error: null }));
    try {
      const [rc, rp] = await Promise.all([
        supabase.from('catalogo_equipos').select('*').order('tipo').order('marca').order('modelo'),
        supabase.from('parametros_motor').select('clave, valor').in('clave', ['ing_temp_min', 'ing_temp_celda_max'])
      ]);
      if (rc.error) throw rc.error;
      if (!rc.data?.length) throw new Error('El catálogo de equipos está vacío. Ejecute la migración 005 en Supabase.');
      const p = Object.fromEntries((rp.data || []).map(x => [x.clave, Number(x.valor)]));
      setEstado({
        equipos: rc.data,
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

// Equipos del catálogo que corresponden al kit cotizado (punto de partida del diseño)
export function equiposDelKit(kit, equipos) {
  const activos = equipos.filter(e => e.activo);
  const de = t => activos.filter(e => e.tipo === t);
  if (!kit) return {};
  const panel = de('panel').find(p => Number(p.specs.pmax) === Number(kit.panel_w)) || null;
  const kw = Number(kit.inversor_kw);
  const nombreInv = String(kit.inversor || '').toLowerCase();
  const inversores = de('inversor').filter(i => Number(i.specs.potencia_w) === Math.round(kw * 1000));
  const inversor =
    inversores.find(i => nombreInv.includes(String(i.marca).toLowerCase().split(' ')[0])) || inversores[0] || null;
  const vBat = inversor?.specs?.v_bateria || 48;
  const baterias = de('bateria').filter(b => b.specs.v_nominal === vBat);
  const objetivo = Number(kit.kwh_bateria) || 0;
  const bateria = objetivo
    ? baterias.reduce((mejor, b) => (!mejor || Math.abs(b.specs.kwh_util - objetivo) < Math.abs(mejor.specs.kwh_util - objetivo) ? b : mejor), null)
    : null;
  return { panel, inversor, bateria, nPaneles: Number(kit.paneles) || 0, nBaterias: Number(kit.baterias) || 0 };
}
