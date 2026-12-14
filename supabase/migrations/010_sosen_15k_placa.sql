-- =========================================================================
-- Fase 4.6: Sosen SSE-HL15K-P2SA-S según la placa del equipo instalado
-- (lote 8-oct-2025, RETIE/UL1741):
--   rango de voltaje operativo FV 120–520 V; corriente máx. de batería 275 A;
--   red 120/240 V y 208 V (confirma que sirve para trifásico con 3 equipos).
-- Decisión de Sinergy: el voltaje MÁXIMO de diseño se mantiene en 525 V
-- (manual), aunque la placa dice 550 V: deja margen de seguridad.
-- Solo el de 15 kW; los demás P2SA quedan como están hasta ver sus placas.
-- No pisa valores ya cambiados en Administración. Se puede correr varias veces.
-- =========================================================================

update public.catalogo_equipos set specs = specs || '{"v_mppt_max":520}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL15K-P2SA' and (specs ->> 'v_mppt_max')::numeric = 480;

update public.catalogo_equipos set specs = specs || '{"i_bateria_max":275}'::jsonb
where tipo = 'inversor' and modelo = 'SSE-HL15K-P2SA' and (specs ->> 'i_bateria_max')::numeric = 250;

update public.catalogo_equipos
set notas = 'Placa del equipo (lote oct-2025): FV 120–520 V operativo, máx. 550 V (se diseña con 525 V del manual), 26 A y 39 A por MPPT, batería 275 A, 120/240 V y 208 V.'
where tipo = 'inversor' and modelo = 'SSE-HL15K-P2SA' and notas = 'Ficha SSE-HL8K~15K-P2SA. Potencia plena del MPPT desde 195 V';
