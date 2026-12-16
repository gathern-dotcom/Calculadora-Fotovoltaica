-- =========================================================================
-- Fase 5.3: precios 2027 (kits con paneles de 590 W)
-- Fuente: "Precios KITS Fotovoltaicos 2027 - Paneles de 590" (Excel de la Dirección).
-- 1. lista_precios: cada ítem guarda el costo del proveedor, la utilidad que
--    trae el "precio variable" y si lleva IVA. precio_iva = precio variable del
--    Excel (lo que suma el kit); precio = sin IVA. Los códigos FO que no están en
--    el Excel quedan inactivos (solo consulta).
-- 2. ingenieria_precios: margen, otros materiales, mano de obra y financiación
--    que Ingeniería usó para el precio de venta de un proyecto. Solo Preventa y
--    Admin; el asesor solo ve el precio resultante (parametros.ingenieria.precio).
-- 3. portafolio_kits: los 7 kits del Excel (Hogar Básico … Hogar Full ++).
-- Requiere 004 y 007. Se puede correr varias veces sin daño (vuelve a dejar los
-- valores del Excel en los ítems y kits que toca).
-- =========================================================================

-- ------------------------------------------------ 1. Lista de precios 2027
alter table public.lista_precios add column if not exists costo_proveedor numeric check (costo_proveedor is null or costo_proveedor >= 0);
alter table public.lista_precios add column if not exists utilidad numeric not null default 0 check (utilidad >= 0 and utilidad < 0.9);
alter table public.lista_precios add column if not exists lleva_iva boolean not null default false;
alter table public.lista_precios add column if not exists adicional numeric not null default 0 check (adicional >= 0);
alter table public.lista_precios add column if not exists nota text;

comment on column public.lista_precios.costo_proveedor is 'Costo del proveedor sin IVA y sin utilidad. Vacío = no se conoce (el margen real se calcula con el precio).';
comment on column public.lista_precios.utilidad is 'Utilidad incluida en el precio variable: precio variable = costo / (1 - utilidad) × IVA + adicional.';
comment on column public.lista_precios.adicional is 'Valor fijo que se suma sin utilidad (ej. tornillería del hanger).';

insert into public.lista_precios (codigo, descripcion, categoria, costo_proveedor, utilidad, lleva_iva, adicional, nota, precio_iva, precio, activo)
select v.codigo, v.descripcion, v.categoria, v.costo, v.utilidad, v.iva, v.adicional, v.nota,
       round(coalesce(v.costo / (1 - v.utilidad) * case when v.iva then 1.19 else 1 end + v.adicional, v.fijo), 2),
       round(coalesce(v.costo / (1 - v.utilidad) * case when v.iva then 1.19 else 1 end + v.adicional, v.fijo) / case when v.iva then 1.19 else 1 end, 2),
       true
from (values
  ('FO338', 'Panel solar Luxen LNVU-585N, 585 W (monofacial 585/590 W)', 'Paneles', 248000::numeric, 0.20, false, 0::numeric, null::text, null::numeric),
  ('FO363', 'Panel solar Luxen LNVU-590N, 590 W (monofacial 585/590 W)', 'Paneles', 248000, 0.20, false, 0, null, null),
  ('FO390', 'Panel solar Luxen LNDT-625N, 625 W monofacial', 'Paneles', 252963, 0.20, false, 0, null, null),
  ('SG101', 'Kit soporte techo para 2 paneles', 'Estructura', 125600, 0.20, false, 0, 'En el Excel es un valor digitado ($157.000); se asume el 20 % de utilidad como los accesorios.', null),
  ('FO354', 'Riel de aluminio 2,4 m - RAIL', 'Estructura', 32269, 0.20, true, 0, null, null),
  ('FO355', 'Empalme de riel - RAIL CONNECTOR', 'Estructura', 3926, 0.20, true, 0, null, null),
  ('FO356', 'End clamp', 'Estructura', 1320, 0.20, true, 0, null, null),
  ('FO357', 'Mid clamp', 'Estructura', 1281, 0.20, true, 0, null, null),
  ('FO360', 'L-foot + hanger bolt (estructura metálica)', 'Estructura', 4905, 0.20, true, 3300, null, null),
  ('FO359', 'Hanger wood + tornillo (vigas de madera)', 'Estructura', 4905, 0.20, true, 3300, 'El Excel no trae hanger wood: se usa el precio del L-foot + hanger bolt.', null),
  ('FO361', 'Clip de conexión a tierra - GROUNDING CLIP', 'Estructura', 153, 0.20, true, 0, null, null),
  ('FO367', 'Inversor FOC Energy 3 kW, 24 V, 120/240 V', 'Inversores', 877492, 0.20, false, 0, null, null),
  ('FO368', 'Inversor FOC Energy 5 kW, 48 V, 120/240 V', 'Inversores', 1065526, 0.20, false, 0, null, null),
  ('FO399', 'Inversor FOC Energy 6,4 kW, 48 V, 120/240 V', 'Inversores', 1208790, 0.20, false, 0, null, null),
  ('FO385', 'Inversor híbrido Sosen 8 kW, 48 V, 120/240 V', 'Inversores', 4827900, 0.15, false, 0, null, null),
  ('FO400', 'Inversor híbrido Sosen 10 kW, 48 V, 120/240 V', 'Inversores', 5614158, 0.15, false, 0, null, null),
  ('FO386', 'Inversor híbrido Sosen 12 kW, 48 V, 120/240 V', 'Inversores', 5839460, 0.15, false, 0, null, null),
  ('FO387', 'Inversor híbrido Sosen 15 kW, 48 V, 120/240 V', 'Inversores', 6115340, 0.15, false, 0, null, null),
  ('FO401', 'Inversor híbrido Deye 8 kW split phase 120/240 V', 'Inversores', null, 0, false, 0, 'Solo hay precio anterior en el Excel; sin costo actual del proveedor.', 7900000),
  ('FO345', 'Inversor híbrido Deye 12 kW split phase 120/240 V', 'Inversores', null, 0, false, 0, 'Solo hay precio anterior en el Excel; sin costo actual del proveedor.', 9700000),
  ('FO365', 'Batería LFP FOC Energy 12 V, 2,9 kWh', 'Baterías', 1109570, 0.15, true, 0, null, null),
  ('FO336', 'Batería LFP FOC Energy 12 V, 4 kWh', 'Baterías', 1143550, 0.15, true, 0, null, null),
  ('FO366', 'Batería LFP FOC Energy 51,2 V, 230 Ah, 11,7 kWh', 'Baterías', 4184180, 0.10, true, 0, null, null),
  ('FO334', 'Batería LFP FOC Energy 51,2 V, 314 Ah, 16 kWh', 'Baterías', 4997300, 0.10, true, 0, null, null),
  ('FO392', 'Cable fotovoltaico 4 mm negro', 'Cable', 2170, 0.20, true, 0, null, null),
  ('FO393', 'Cable fotovoltaico 4 mm rojo', 'Cable', 2170, 0.20, true, 0, null, null),
  ('FO372', 'Cable fotovoltaico 6 mm rojo', 'Cable', 3213, 0.20, true, 0, null, null),
  ('FO373', 'Cable fotovoltaico 6 mm negro', 'Cable', 3213, 0.20, true, 0, null, null),
  ('FO374', 'Cable fotovoltaico 10 mm rojo', 'Cable', 6622, 0.20, true, 0, null, null),
  ('FO375', 'Cable fotovoltaico 10 mm negro', 'Cable', 6622, 0.20, true, 0, null, null),
  ('SG102', 'Cable de batería 200 A', 'Cable', 30766, 0.20, true, 0, null, null),
  ('SG103', 'Cable de batería 100 A', 'Cable', 17165, 0.20, true, 0, null, null),
  ('FO380', 'Caja combinadora DC Suntree 2 entradas, 2 salidas (2 a 2)', 'Cajas combinadoras', 362686, 0.20, true, 0, null, null),
  ('FO379', 'Caja combinadora DC Suntree 3 entradas, 3 salidas (3 a 3)', 'Cajas combinadoras', 528357, 0.20, true, 0, null, null),
  ('FO378', 'Caja combinadora DC Suntree 1 entrada, 1 salida (1 a 1)', 'Cajas combinadoras', 161194, 0.20, true, 0, null, null),
  ('FO377', 'Caja combinadora DC Suntree 2 entradas, 1 salida (2 a 1)', 'Cajas combinadoras', 197014, 0.20, true, 0, null, null),
  ('FO376', 'Caja combinadora DC Suntree 3 entradas, 1 salida (3 a 1)', 'Cajas combinadoras', 268856, 0.20, true, 0, null, null),
  ('FO383', 'Caja combinadora DC Suntree 4 entradas, 1 salida (4 a 1)', 'Cajas combinadoras', 291094, 0.20, true, 0, null, null),
  ('FO384', 'Caja combinadora DC Suntree 5 entradas, 1 salida (5 a 1)', 'Cajas combinadoras', 293283, 0.20, true, 0, null, null),
  ('SG104', 'Caja combinadora DC FOC Energy 1 a 1', 'Cajas combinadoras', 160231, 0.20, true, 0, null, null),
  ('SG105', 'Caja combinadora DC FOC Energy 2 a 1', 'Cajas combinadoras', 186075, 0.20, true, 0, null, null),
  ('SG106', 'Caja combinadora DC FOC Energy 3 a 1', 'Cajas combinadoras', 206750, 0.20, false, 0, 'En el Excel esta caja no lleva IVA.', null)
) as v (codigo, descripcion, categoria, costo, utilidad, iva, adicional, nota, fijo)
on conflict (codigo) do update set
  descripcion = excluded.descripcion,
  categoria = excluded.categoria,
  costo_proveedor = excluded.costo_proveedor,
  utilidad = excluded.utilidad,
  lleva_iva = excluded.lleva_iva,
  adicional = excluded.adicional,
  nota = excluded.nota,
  precio = excluded.precio,
  precio_iva = excluded.precio_iva,
  activo = true;

-- Lo que no está en el Excel queda solo para consulta
update public.lista_precios set activo = false
where codigo not in ('FO338','FO363','FO390','SG101','FO354','FO355','FO356','FO357','FO360','FO359','FO361','FO367','FO368','FO399',
  'FO385','FO400','FO386','FO387','FO401','FO345','FO365','FO336','FO366','FO334','FO392','FO393','FO372','FO373','FO374','FO375',
  'SG102','SG103','FO380','FO379','FO378','FO377','FO376','FO383','FO384','SG104','SG105','SG106');

-- ---------------------------------------- 2. Ajustes de precio por proyecto
create table if not exists public.ingenieria_precios (
  proyecto_id uuid primary key references public.proyectos (id) on delete cascade,
  margen numeric not null check (margen >= 0 and margen < 0.9),
  otros_materiales numeric not null default 0 check (otros_materiales >= 0),
  mano_obra numeric not null default 0 check (mano_obra >= 0),
  financiacion numeric not null default 0 check (financiacion >= 0 and financiacion < 0.5),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id) default auth.uid()
);

comment on table public.ingenieria_precios is 'Margen y costos indirectos con que Ingeniería calculó el precio de venta. Solo Preventa y Admin.';

drop trigger if exists ingenieria_precios_actualizado_en on public.ingenieria_precios;
create trigger ingenieria_precios_actualizado_en
  before update on public.ingenieria_precios
  for each row execute function public.tocar_portafolio();

alter table public.ingenieria_precios enable row level security;
drop policy if exists ingenieria_precios_todo on public.ingenieria_precios;
create policy ingenieria_precios_todo on public.ingenieria_precios for all to authenticated
  using (public.rol_actual() in ('preventa', 'admin'))
  with check (public.rol_actual() in ('preventa', 'admin'));

-- --------------------------------------------- 3. Portafolio 2027 (590 W)
update public.portafolio_kits k set
  nombre = v.nombre,
  paneles = v.paneles,
  panel_w = 590,
  inversor = v.inversor,
  inversor_kw = v.inversor_kw,
  baterias = v.baterias,
  kwh_bateria = v.kwh,
  precio_contado = v.contado,
  precio_financiado = round(v.contado / (1 - v.financiacion)),
  estado = 'Aprobado'
from (values
  ('03', 'Hogar Básico', 6, 'FOC Energy 6,4 kW · 48 V', 6.4, 1, 11.7, 22010000, 0.10),
  ('05', 'Hogar Básico 2', 9, 'FOC Energy 6,4 kW · 48 V', 6.4, 1, 11.7, 24550000, 0.09),
  ('06', 'Hogar Max', 12, 'FOC Energy 6,4 kW · 48 V', 6.4, 1, 16, 28200000, 0.085),
  ('07', 'Hogar Full', 14, 'Híbrido Sosen 8 kW · 48 V', 8, 2, 11.7, 42030000, 0.082),
  ('08', 'Hogar Full 2', 17, 'Híbrido Sosen 10 kW · 48 V', 10, 2, 11.7, 45430000, 0.08),
  ('09', 'Hogar Full +', 21, 'Híbrido Sosen 12 kW · 48 V', 12, 2, 16, 53010000, 0.079),
  ('10', 'Hogar Full ++', 30, 'Híbrido Sosen 15 kW · 48 V', 15, 3, 16, 68970000, 0.078)
) as v (codigo, nombre, paneles, inversor, inversor_kw, baterias, kwh, contado, financiacion)
where k.codigo = v.codigo;
