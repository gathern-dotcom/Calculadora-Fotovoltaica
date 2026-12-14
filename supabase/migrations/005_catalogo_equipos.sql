-- =========================================================================
-- Fase 4: Ingeniería a la medida — catálogo técnico de equipos
-- Datos de fichas técnicas (paneles LUXEN, Sosen P2SA, baterías LC) y
-- reglas de experiencia de Sinergy (FOC Energy).
-- precio_compra es opcional: se llena cuando el proveedor lo entregue.
-- Solo Preventa y Admin pueden leerlo (tiene costos); solo Admin lo edita.
-- Se puede correr varias veces sin daño.
-- =========================================================================

create table if not exists public.catalogo_equipos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('panel', 'inversor', 'bateria')),
  marca text not null,
  modelo text not null,
  nombre text not null,
  specs jsonb not null default '{}'::jsonb,
  fuente text not null default 'ficha' check (fuente in ('ficha', 'experiencia')),
  notas text,
  precio_compra numeric check (precio_compra is null or precio_compra >= 0),
  activo boolean not null default true,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id),
  unique (tipo, modelo)
);

drop trigger if exists catalogo_actualizado_en on public.catalogo_equipos;
create trigger catalogo_actualizado_en
  before update on public.catalogo_equipos
  for each row execute function public.tocar_portafolio();

alter table public.catalogo_equipos enable row level security;

drop policy if exists catalogo_select on public.catalogo_equipos;
create policy catalogo_select on public.catalogo_equipos for select to authenticated
  using (public.rol_actual() in ('preventa', 'admin'));
drop policy if exists catalogo_write on public.catalogo_equipos;
create policy catalogo_write on public.catalogo_equipos for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- ---------------------------------------------------------------- Paneles
-- Fichas LUXEN TOPCon Serie N5 (STC). Coeficientes en %/°C.
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas) values
  ('panel', 'LUXEN', 'LNVU-585N', 'LUXEN 585 W TOPCon (144 celdas)',
   '{"pmax":585,"voc":51.70,"vmp":43.24,"isc":14.40,"imp":13.53,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2278,"ancho_mm":1134,"espesor_mm":30,"peso_kg":27.0,"fusible_serie_a":25,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 585 W, 22,60 %'),
  ('panel', 'LUXEN', 'LNDT-605N', 'LUXEN 605 W TOPCon (132 celdas)',
   '{"pmax":605,"voc":47.85,"vmp":40.71,"isc":15.78,"imp":14.86,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2382,"ancho_mm":1134,"espesor_mm":35,"peso_kg":29.0,"fusible_serie_a":30,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 605–625 W'),
  ('panel', 'LUXEN', 'LNDT-610N', 'LUXEN 610 W TOPCon (132 celdas)',
   '{"pmax":610,"voc":48.04,"vmp":40.88,"isc":15.84,"imp":14.92,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2382,"ancho_mm":1134,"espesor_mm":35,"peso_kg":29.0,"fusible_serie_a":30,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 605–625 W'),
  ('panel', 'LUXEN', 'LNDT-615N', 'LUXEN 615 W TOPCon (132 celdas)',
   '{"pmax":615,"voc":48.24,"vmp":41.05,"isc":15.90,"imp":14.98,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2382,"ancho_mm":1134,"espesor_mm":35,"peso_kg":29.0,"fusible_serie_a":30,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 605–625 W'),
  ('panel', 'LUXEN', 'LNDT-620N', 'LUXEN 620 W TOPCon (132 celdas)',
   '{"pmax":620,"voc":48.43,"vmp":41.22,"isc":15.96,"imp":15.04,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2382,"ancho_mm":1134,"espesor_mm":35,"peso_kg":29.0,"fusible_serie_a":30,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 605–625 W'),
  ('panel', 'LUXEN', 'LNDT-625N', 'LUXEN 625 W TOPCon (132 celdas)',
   '{"pmax":625,"voc":48.63,"vmp":41.39,"isc":16.02,"imp":15.10,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2382,"ancho_mm":1134,"espesor_mm":35,"peso_kg":29.0,"fusible_serie_a":30,"v_sistema_max":1500}',
   'ficha', 'Ficha LUXPOWER Serie 5, 605–625 W')
on conflict (tipo, modelo) do nothing;

-- -------------------------------------------------------------- Inversores
-- Sosen SSE-HL8K~15K-P2SA (ficha técnica SA): 3 MPPT, 2 strings por MPPT.
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas) values
  ('inversor', 'Sosen', 'SSE-HL8K-P2SA', 'Sosen híbrido 8 kW · 48 V (P2SA)',
   '{"familia":"sosen","potencia_w":8000,"v_bateria":48,"mppts":3,"strings_por_mppt":2,"v_dc_max":525,"v_mppt_min":120,"v_mppt_max":480,"v_mppt_plena_min":120,"v_arranque":100,"i_mppt_max":26,"isc_mppt_max":39,"p_fv_max":12000,"i_bateria_max":167}',
   'ficha', 'Ficha SSE-HL8K~15K-P2SA'),
  ('inversor', 'Sosen', 'SSE-HL10K-P2SA', 'Sosen híbrido 10 kW · 48 V (P2SA)',
   '{"familia":"sosen","potencia_w":10000,"v_bateria":48,"mppts":3,"strings_por_mppt":2,"v_dc_max":525,"v_mppt_min":120,"v_mppt_max":480,"v_mppt_plena_min":120,"v_arranque":100,"i_mppt_max":26,"isc_mppt_max":39,"p_fv_max":15000,"i_bateria_max":210}',
   'ficha', 'Ficha SSE-HL8K~15K-P2SA'),
  ('inversor', 'Sosen', 'SSE-HL12K-P2SA', 'Sosen híbrido 12 kW · 48 V (P2SA)',
   '{"familia":"sosen","potencia_w":12000,"v_bateria":48,"mppts":3,"strings_por_mppt":2,"v_dc_max":525,"v_mppt_min":120,"v_mppt_max":480,"v_mppt_plena_min":120,"v_arranque":100,"i_mppt_max":26,"isc_mppt_max":39,"p_fv_max":18000,"i_bateria_max":250}',
   'ficha', 'Ficha SSE-HL8K~15K-P2SA'),
  ('inversor', 'Sosen', 'SSE-HL15K-P2SA', 'Sosen híbrido 15 kW · 48 V (P2SA)',
   '{"familia":"sosen","potencia_w":15000,"v_bateria":48,"mppts":3,"strings_por_mppt":2,"v_dc_max":525,"v_mppt_min":120,"v_mppt_max":480,"v_mppt_plena_min":195,"v_arranque":100,"i_mppt_max":26,"isc_mppt_max":39,"p_fv_max":22500,"i_bateria_max":250}',
   'ficha', 'Ficha SSE-HL8K~15K-P2SA. Potencia plena del MPPT desde 195 V'),
-- FOC Energy: la ficha no es confiable; se usan las reglas de experiencia de Sinergy
-- (strings de longitud fija y máximo de paneles). Los datos de ficha quedan como referencia.
  ('inversor', 'FOC Energy', 'FOC-3K-24', 'FOC Energy 3 kW · 24 V',
   '{"familia":"foc","potencia_w":3000,"v_bateria":24,"mppts":1,"serie":2,"max_paneles":5,"p_fv_max":3200,"ficha":{"v_dc_max":150,"v_mppt_min":30,"v_mppt_max":150}}',
   'experiencia', 'Regla Sinergy: strings de 2 paneles, máx. 5 paneles. Ficha: Voc máx. 150 V (no confiable)'),
  ('inversor', 'FOC Energy', 'FOC-5K-48', 'FOC Energy 5 kW · 48 V',
   '{"familia":"foc","potencia_w":5000,"v_bateria":48,"mppts":1,"serie":2,"max_paneles":10,"p_fv_max":6400,"ficha":{"v_dc_max":150,"v_mppt_min":60,"v_mppt_max":150}}',
   'experiencia', 'Regla Sinergy: strings de 2 paneles, máx. 10 paneles. Ficha: Voc máx. 150 V (no confiable)'),
  ('inversor', 'FOC Energy', 'FOC-6.4K-48', 'FOC Energy 6,4 kW · 48 V',
   '{"familia":"foc","potencia_w":6400,"v_bateria":48,"mppts":1,"serie":3,"max_paneles":12,"p_fv_max":6400,"ficha":{"v_dc_max":150,"v_mppt_min":60,"v_mppt_max":150}}',
   'experiencia', 'Regla Sinergy: strings de 3 paneles, máx. 12 paneles. Ficha: Voc máx. 150 V (no confiable)')
on conflict (tipo, modelo) do nothing;

-- ---------------------------------------------------------------- Baterías
-- Serie LC LiFePO4 (manual): capacidad útil, corriente continua máx., hasta 15 en paralelo.
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas) values
  ('bateria', 'LC', 'LC100-256', 'LiFePO4 LC100 · 25,6 V · 2,56 kWh',
   '{"kwh_util":2.56,"v_nominal":24,"i_carga_max":100,"i_descarga_max":100,"max_paralelo":15}', 'ficha', null),
  ('bateria', 'LC', 'LC230-256', 'LiFePO4 LC230 · 25,6 V · 5,89 kWh',
   '{"kwh_util":5.888,"v_nominal":24,"i_carga_max":200,"i_descarga_max":200,"max_paralelo":15}', 'ficha', null),
  ('bateria', 'LC', 'LC300-256', 'LiFePO4 LC300 · 25,6 V · 7,17 kWh',
   '{"kwh_util":7.168,"v_nominal":24,"i_carga_max":200,"i_descarga_max":200,"max_paralelo":15}', 'ficha', null),
  ('bateria', 'LC', 'LC100-512', 'LiFePO4 LC100 · 51,2 V · 5,12 kWh',
   '{"kwh_util":5.12,"v_nominal":48,"i_carga_max":100,"i_descarga_max":100,"max_paralelo":15}', 'ficha', null),
  ('bateria', 'LC', 'LC230-512', 'LiFePO4 LC230 · 51,2 V · 11,78 kWh',
   '{"kwh_util":11.776,"v_nominal":48,"i_carga_max":200,"i_descarga_max":200,"max_paralelo":15}', 'ficha', null),
  ('bateria', 'LC', 'LC300-512-280', 'LiFePO4 LC300 · 51,2 V · 14,34 kWh',
   '{"kwh_util":14.336,"v_nominal":48,"i_carga_max":200,"i_descarga_max":200,"max_paralelo":15}', 'ficha', 'Variante de 14.336 Wh'),
  ('bateria', 'LC', 'LC300-512-314', 'LiFePO4 LC300 · 51,2 V · 16,08 kWh',
   '{"kwh_util":16.076,"v_nominal":48,"i_carga_max":200,"i_descarga_max":200,"max_paralelo":15}', 'ficha', 'Variante de 16.076 Wh')
on conflict (tipo, modelo) do nothing;

-- ------------------------------------------------------ Parámetros de diseño
insert into public.parametros_motor (clave, valor, descripcion) values
  ('ing_temp_min', 5, 'Temperatura mínima de diseño del sitio (°C), editable por proyecto'),
  ('ing_temp_celda_max', 70, 'Temperatura máxima de celda en operación (°C)')
on conflict (clave) do nothing;
