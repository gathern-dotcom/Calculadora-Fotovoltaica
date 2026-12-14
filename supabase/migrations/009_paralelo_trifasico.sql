-- =========================================================================
-- Fase 4.5: inversores en paralelo y trifásico (solo Sosen y Deye)
-- paralelo_max: equipos iguales que se pueden poner en paralelo.
-- trifasico: 1 si arma trifásico 208/120 V con 3 equipos (uno por fase).
-- Fuentes:
--   Sosen SSE-HL8~15K-P2US-S, manual v1.05 cap. 6.9: hasta 6 en paralelo
--   (90 kW), banco de baterías común, diagramas 3 × 15 kW a 208/120 V.
--   Deye SUN-5~12K-SG02LP2-US-AM2/AM3, ficha oficial: hasta 16 en paralelo,
--   120/240 y 120/208 V.
--   FOC Energy: sin paralelo (regla Sinergy).
-- No pisa valores ya cambiados en Administración. Se puede correr varias veces.
-- Requiere 005 y 007.
-- =========================================================================

update public.catalogo_equipos set specs = specs || '{"paralelo_max":6,"trifasico":1}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL8K-P2SA' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":6,"trifasico":1}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL10K-P2SA' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":6,"trifasico":1}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL12K-P2SA' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":6,"trifasico":1}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL15K-P2SA' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":1,"trifasico":0}'::jsonb
where tipo = 'inversor' and modelo = 'FOC-3K-24' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":1,"trifasico":0}'::jsonb
where tipo = 'inversor' and modelo = 'FOC-5K-48' and not (specs ? 'paralelo_max');
update public.catalogo_equipos set specs = specs || '{"paralelo_max":1,"trifasico":0}'::jsonb
where tipo = 'inversor' and modelo = 'FOC-6.4K-48' and not (specs ? 'paralelo_max');

-- Deye 12 kW (está en la lista de precios, FO345). Datos de la ficha oficial
-- SUN-5~12K-SG02LP2-US-AM2/AM3: queda INACTIVO hasta verificar con la ficha del proveedor.
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas, activo, codigo_precio) values
  ('inversor', 'Deye', 'SUN-12K-SG02LP2-US-AM3', 'Deye híbrido 12 kW · 48 V (SG02LP2)',
   '{"familia":"deye","potencia_w":12000,"v_bateria":48,"mppts":3,"strings_por_mppt":2,"v_dc_max":500,"v_mppt_min":150,"v_mppt_max":425,"v_mppt_plena_min":200,"v_arranque":125,"i_mppt_max":26,"isc_mppt_max":44,"p_fv_max":15600,"i_bateria_max":250,"paralelo_max":16,"trifasico":1}',
   'ficha', 'Ficha oficial Deye SUN-5~12K-SG02LP2-US-AM2/AM3. Verificar con la ficha del proveedor antes de activar.', false, 'FO345')
on conflict (tipo, modelo) do nothing;
