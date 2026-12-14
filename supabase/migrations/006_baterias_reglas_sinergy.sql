-- =========================================================================
-- Fase 4.1: baterías con las reglas de la dimensionadora anterior
-- - 24 V (inversor de 3 kW): siempre 2 baterías de 12,8 V en serie (2,9 o 4 kWh)
-- - 48 V (5 kW o más): baterías de 51,2 V; potencia recomendada por batería
--   5,1 kW (11 kWh) y 7,5 kW (16 kWh), según la experiencia de Sinergy
-- - Las LC de 25,6 V y las de 5 y 14,3 kWh no se usan: quedan inactivas
-- Se puede correr varias veces sin daño. Requiere la 005.
-- =========================================================================

-- Baterías de 12,8 V (FOC Energy) para sistemas de 24 V
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas) values
  ('bateria', 'FOC Energy', 'FOC-12V-200AH', 'LFP FOC Energy 12,8 V · 2,56 kWh (200 Ah, "2,9 kWh")',
   '{"kwh_util":2.56,"v_nominal":12,"permite_serie":true,"p_recomendada_w":2500,"max_paralelo":1}',
   'experiencia', 'Regla Sinergy: en 24 V siempre 2 en serie (un grupo de 2,5 kW recomendados)'),
  ('bateria', 'FOC Energy', 'FOC-12V-300AH', 'LFP FOC Energy 12,8 V · 3,84 kWh (300 Ah, "4 kWh")',
   '{"kwh_util":3.84,"v_nominal":12,"permite_serie":true,"p_recomendada_w":2500,"max_paralelo":1}',
   'experiencia', 'Regla Sinergy: en 24 V siempre 2 en serie (un grupo de 2,5 kW recomendados)')
on conflict (tipo, modelo) do nothing;

-- Baterías de 51,2 V: nombre como se conocen en Sinergy y potencia recomendada por batería
update public.catalogo_equipos set
  nombre = 'LFP 51,2 V · 11,78 kWh (230 Ah, "11 kWh")',
  specs = specs || '{"p_recomendada_w":5100}'::jsonb,
  notas = 'Regla Sinergy: 5,1 kW recomendados por batería (ficha LC230: 5 kW)'
where tipo = 'bateria' and modelo = 'LC230-512' and not (specs ? 'p_recomendada_w'); -- no pisa cambios hechos en Administración

update public.catalogo_equipos set
  nombre = 'LFP 51,2 V · 16,08 kWh (314 Ah, "16 kWh")',
  specs = specs || '{"p_recomendada_w":7500}'::jsonb,
  notas = 'Regla Sinergy: 7,5 kW recomendados por batería (ficha LC300: 8 kW)'
where tipo = 'bateria' and modelo = 'LC300-512-314' and not (specs ? 'p_recomendada_w'); -- no pisa cambios hechos en Administración

update public.catalogo_equipos set
  specs = specs || '{"p_recomendada_w":2500}'::jsonb,
  notas = 'Ficha LC100 512: 2,5 kW recomendados'
where tipo = 'bateria' and modelo = 'LC100-512' and not (specs ? 'p_recomendada_w'); -- no pisa cambios hechos en Administración

update public.catalogo_equipos set
  specs = specs || '{"p_recomendada_w":7168}'::jsonb,
  notas = 'Ficha LC300 512 (280 Ah): 7,2 kW recomendados'
where tipo = 'bateria' and modelo = 'LC300-512-280' and not (specs ? 'p_recomendada_w'); -- no pisa cambios hechos en Administración

-- Sinergy usa solo 12,8 V (en pares) y 51,2 V de 11 y 16 kWh: las demás LC quedan inactivas
-- (el administrador puede activarlas si se empiezan a comprar)
update public.catalogo_equipos set activo = false
where tipo = 'bateria' and modelo in ('LC100-256', 'LC230-256', 'LC300-256', 'LC100-512', 'LC300-512-280');
