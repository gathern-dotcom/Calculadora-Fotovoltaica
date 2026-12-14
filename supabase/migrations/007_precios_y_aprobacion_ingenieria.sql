-- =========================================================================
-- Fase 4.2: lista de precios de compra + aprobación de Ingeniería
-- 1. lista_precios: ítems del proveedor (código FO…), precio sin IVA y con IVA.
--    Solo Preventa y Admin la leen; solo Admin la edita (Administración).
-- 2. catalogo_equipos.codigo_precio: vincula cada equipo técnico con su precio.
-- 3. Panel LUXEN 590 W (kits 02 y 06) con datos eléctricos del 585 W.
-- 4. Trigger en proyectos: solo Preventa/Admin cambian el diseño de Ingeniería;
--    la base de datos registra quién aprobó, cuándo y el historial, y si cambia
--    el kit de la cotización el diseño aprobado pasa a "revisar".
-- Requiere 005 y 006. Se puede correr varias veces sin daño.
-- =========================================================================

-- ------------------------------------------------------------ 1. Precios
create table if not exists public.lista_precios (
  codigo text primary key,
  descripcion text not null,
  categoria text not null default 'Otros',
  precio numeric check (precio is null or precio >= 0),          -- sin IVA
  precio_iva numeric check (precio_iva is null or precio_iva >= 0), -- con IVA
  activo boolean not null default true,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id)
);

drop trigger if exists lista_precios_actualizado_en on public.lista_precios;
create trigger lista_precios_actualizado_en
  before update on public.lista_precios
  for each row execute function public.tocar_portafolio();

alter table public.lista_precios enable row level security;
drop policy if exists precios_select on public.lista_precios;
create policy precios_select on public.lista_precios for select to authenticated
  using (public.rol_actual() in ('preventa', 'admin'));
drop policy if exists precios_write on public.lista_precios;
create policy precios_write on public.lista_precios for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- Lista del proveedor (dic. 2026). Sin precio = el proveedor no lo cotizó.
insert into public.lista_precios (codigo, descripcion, categoria, precio, precio_iva) values
  ('FO334', 'Batería Smart-BCT-V-48-300', 'Baterías', 6759000, 8043210),
  ('FO335', 'Batería BCT-V-24-300', 'Baterías', 3338200, 3972458),
  ('FO336', 'Batería BCT-UU12-300', 'Baterías', 1567000, 1864730),
  ('FO337', 'Inversor tipo off-grid BCT-FXC-6KW', 'Inversores', 1883000, 1883000),
  ('FO338', 'Panel solar Luxen LNVU-585N, 585 W', 'Paneles', 429000, 510510),
  ('FO339', 'Panel solar Luxen LNVU-580ND, 580 W', 'Paneles', 425000, 505750),
  ('FO345', 'Inversor híbrido DeYe SUN-12K-SG02LP2-US-AM3, 12 kW', 'Inversores', 9266000, 9266000),
  ('FO347', 'Inversor tipo off-grid 5 kW', 'Inversores', null, null),
  ('FO348', 'Módulo de monitoreo WiFi para inversor off-grid', 'Monitoreo', null, null),
  ('FO354', 'Riel metálico de 2400 mm - RAIL', 'Estructura', 59000, 70210),
  ('FO355', 'Empalme unión de riel metálico - SPLICE RAIL', 'Estructura', 8200, 9758),
  ('FO356', 'Soporte final para panel de 35 mm - END CLAMP', 'Estructura', 2200, 2618),
  ('FO357', 'Soporte intermedio para panel de 35 mm - MID CLAMP', 'Estructura', 2100, 2499),
  ('FO358', 'Pie metálico + tornillo - L FOOT', 'Estructura', 5000, 5950),
  ('FO359', 'Perno de suspensión + tornillo estructura madera - HANGER WOOD', 'Estructura', 8200, 9758),
  ('FO360', 'Perno de suspensión + tornillo estructura metálica - HANGER BOLT', 'Estructura', 8200, 9758),
  ('FO361', 'Clip de conexión a tierra - GROUNDING CLIP', 'Estructura', 300, 357),
  ('FO362', 'Brazo ajustable para inclinación de paneles + soporte corto', 'Estructura', 58500, 69615),
  ('FO363', 'Panel solar Luxen LNVU-590N, 590 W', 'Paneles', 370000, 370000),
  ('FO364', 'Batería de litio 12 V, 100 A - 1,2 kW', 'Baterías', 877000, 1043630),
  ('FO365', 'Batería de litio 12 V, 200 A - 2,4 kW', 'Baterías', 1358000, 1616020),
  ('FO366', 'Batería de litio 48 V, 200 A - 10 kW', 'Baterías', 5284000, 6287960),
  ('FO367', 'Inversor FOC Energy VS3824AM6 3800 VA/3000 W 24 V split phase', 'Inversores', 1462000, 1462000),
  ('FO368', 'Inversor FOC Energy VS6348AM8 6300 VA/5000 W 48 V split phase', 'Inversores', 1776000, 1776000),
  ('FO369', 'Tornillo corto para estructura de madera de 80 mm', 'Estructura', 400, 476),
  ('FO370', 'Gancho para techo + tornillo estructura en teja - ROOF HOOK', 'Estructura', 17000, 20230),
  ('FO372', 'Cable fotovoltaico 6 mm rojo', 'Cable', 5400, 6426),
  ('FO373', 'Cable fotovoltaico 6 mm negro', 'Cable', 5400, 6426),
  ('FO374', 'Cable fotovoltaico 10 mm rojo', 'Cable', 11000, 13090),
  ('FO375', 'Cable fotovoltaico 10 mm negro', 'Cable', 11000, 13090),
  ('FO376', 'Caja combinadora 3 string, 1 salida (3 a 1)', 'Cajas combinadoras', 403500, 480165),
  ('FO377', 'Caja combinadora 2 string, 1 salida (2 a 1)', 'Cajas combinadoras', 322800, 384132),
  ('FO378', 'Caja combinadora 1 string, 1 salida (1 a 1)', 'Cajas combinadoras', 268700, 319753),
  ('FO379', 'Caja combinadora 3 string, 3 salidas (3 a 3)', 'Cajas combinadoras', 865600, 1030064),
  ('FO380', 'Caja combinadora 2 string, 2 salidas (2 a 2)', 'Cajas combinadoras', 586900, 698411),
  ('FO382', 'Inversor híbrido off-grid Felicity 1 kW, MPPT 900 W', 'Inversores', null, null),
  ('FO383', 'Caja combinadora 4 string, 1 salida (4 a 1)', 'Cajas combinadoras', 425500, 506345),
  ('FO384', 'Caja combinadora 5 string, 1 salida (5 a 1)', 'Cajas combinadoras', 488800, 581672),
  ('FO385', 'Inversor híbrido Sosen SSE-HL8K-P2SA-S, 8 kW', 'Inversores', 6437200, 6437200),
  ('FO386', 'Inversor híbrido Sosen SSE-HL12K-P2SA-S, 12 kW', 'Inversores', 7785900, 7785900),
  ('FO387', 'Inversor híbrido Sosen SSE-HL15K-P2SA-S, 15 kW', 'Inversores', 8153800, 8153800),
  ('FO390', 'Panel solar Luxen LNDT-625ND, 625 W bifacial', 'Paneles', 390900, 390900),
  ('FO392', 'Cable fotovoltaico 4 mm negro', 'Cable', 3600, 4284),
  ('FO393', 'Cable fotovoltaico 4 mm rojo', 'Cable', 3600, 4284),
  ('FO394', 'Cable fotovoltaico 25 mm negro', 'Cable', 24500, 29155),
  ('FO395', 'Cable fotovoltaico 25 mm rojo', 'Cable', 24500, 29155),
  ('FO399', 'Inversor FOC Energy VS8048AM8 8000 VA/6400 W 48 V split phase', 'Inversores', 2014700, 2014700),
  ('FO400', 'Inversor híbrido Sosen SSE-HL10K-P2SA-S, 10 kW', 'Inversores', 7485500, 7485500),
  ('FO401', 'Inversor híbrido DeYe SUN-8K-SG05LP2-US-SM2, 8 kW', 'Inversores', 7976900, 7976900)
on conflict (codigo) do nothing;

-- ------------------------------------------- 2. Vínculo catálogo → precio
alter table public.catalogo_equipos
  add column if not exists codigo_precio text references public.lista_precios (codigo) on update cascade on delete set null;

-- Panel de 590 W de los kits 02 y 06: sin ficha propia todavía
insert into public.catalogo_equipos (tipo, marca, modelo, nombre, specs, fuente, notas) values
  ('panel', 'LUXEN', 'LNVU-590N', 'LUXEN 590 W (144 celdas, datos del 585 W)',
   '{"pmax":590,"voc":51.70,"vmp":43.24,"isc":14.40,"imp":13.53,"coef_voc":-0.25,"coef_pmax":-0.29,"coef_isc":0.045,"largo_mm":2278,"ancho_mm":1134,"espesor_mm":30,"peso_kg":27.0,"fusible_serie_a":25,"v_sistema_max":1500}',
   'experiencia', 'Sin ficha del 590 W: usa los datos eléctricos del LNVU-585N. Reemplazar cuando llegue la ficha.')
on conflict (tipo, modelo) do nothing;

-- Solo se vincula lo que aún no tiene código (no pisa lo hecho en Administración)
update public.catalogo_equipos c set codigo_precio = v.codigo
from (values
  ('panel', 'LNVU-585N', 'FO338'),
  ('panel', 'LNVU-590N', 'FO363'),
  ('panel', 'LNDT-625N', 'FO390'),
  ('inversor', 'SSE-HL8K-P2SA', 'FO385'),
  ('inversor', 'SSE-HL10K-P2SA', 'FO400'),
  ('inversor', 'SSE-HL12K-P2SA', 'FO386'),
  ('inversor', 'SSE-HL15K-P2SA', 'FO387'),
  ('inversor', 'FOC-3K-24', 'FO367'),
  ('inversor', 'FOC-5K-48', 'FO368'),
  ('inversor', 'FOC-6.4K-48', 'FO399'),
  ('bateria', 'FOC-12V-200AH', 'FO365'),
  ('bateria', 'FOC-12V-300AH', 'FO336'),
  ('bateria', 'LC230-512', 'FO366'),
  ('bateria', 'LC300-512-314', 'FO334')
) as v (tipo, modelo, codigo)
where c.tipo = v.tipo and c.modelo = v.modelo and c.codigo_precio is null;

-- --------------------------------------- 3. Aprobación de Ingeniería
-- parametros.ingenieria la escribe solo Preventa/Admin. La versión evita que un
-- guardado de la cotización con una copia vieja pise el diseño. Quién aprobó,
-- cuándo y el historial los pone la base de datos (no se pueden falsear).
create or replace function public.version_diseno(d jsonb)
returns int
language sql
immutable
as $$
  select coalesce(nullif(regexp_replace(coalesce(d ->> 'version', ''), '\D', '', 'g'), '')::int, 0)
$$;

create or replace function public.proteger_ingenieria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rol text := public.rol_actual();
  ing_old jsonb := case when tg_op = 'UPDATE' then old.parametros -> 'ingenieria' end;
  ing_new jsonb := new.parametros -> 'ingenieria';
  quien text;
  nota text;
begin
  new.parametros := coalesce(new.parametros, '{}'::jsonb);

  if ing_new is not distinct from ing_old then
    null; -- sin cambios en el diseño
  elsif coalesce(rol, '') not in ('preventa', 'admin')
        or ing_new is null
        or public.version_diseno(ing_new) <= public.version_diseno(ing_old) then
    -- se conserva el diseño que había (o ninguno)
    if ing_old is null then
      new.parametros := new.parametros - 'ingenieria';
    else
      new.parametros := jsonb_set(new.parametros, '{ingenieria}', ing_old);
    end if;
  else
    select coalesce(nullif(p.nombre, ''), p.email, 'Usuario') into quien from public.perfiles p where p.id = auth.uid();
    quien := coalesce(quien, 'Usuario');
    ing_new := ing_new - 'aprobacion' - 'historial';
    if ing_new ->> 'estado' = 'aprobado' then
      ing_new := ing_new || jsonb_build_object('aprobacion', jsonb_build_object('por_id', auth.uid(), 'por', quien, 'en', now()));
    end if;
    ing_new := ing_new || jsonb_build_object('historial',
      coalesce(ing_old -> 'historial', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'estado', coalesce(ing_new ->> 'estado', 'borrador'),
        'por', quien,
        'en', now(),
        'cambios', coalesce(ing_new -> 'cambios', '[]'::jsonb),
        'notas', ing_new -> 'notas'
      )));
    new.parametros := jsonb_set(new.parametros, '{ingenieria}', ing_new);
  end if;

  -- Si la cotización cambia de kit después de aprobar, Ingeniería debe revisar
  if tg_op = 'UPDATE'
     and new.kit_codigo is distinct from old.kit_codigo
     and new.parametros -> 'ingenieria' ->> 'estado' = 'aprobado' then
    nota := format('La cotización cambió de kit (%s → %s): Ingeniería debe revisar el diseño.',
                   coalesce(old.kit_codigo, 'a la medida'), coalesce(new.kit_codigo, 'a la medida'));
    ing_new := (new.parametros -> 'ingenieria') || jsonb_build_object('estado', 'revisar');
    ing_new := ing_new || jsonb_build_object('historial',
      coalesce(ing_new -> 'historial', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'estado', 'revisar', 'por', 'Sistema', 'en', now(), 'cambios', jsonb_build_array(nota))));
    new.parametros := jsonb_set(new.parametros, '{ingenieria}', ing_new);
  end if;

  return new;
end;
$$;

drop trigger if exists proyectos_proteger_ingenieria on public.proyectos;
create trigger proyectos_proteger_ingenieria
  before insert or update on public.proyectos
  for each row execute function public.proteger_ingenieria();
