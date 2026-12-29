-- =========================================================================
-- Fase 6: Hojas de vida de los sistemas instalados.
--   hojas_vida          un registro por sistema (nace sola al ganar el proyecto
--                       o se crea a mano para sistemas anteriores a la app)
--   intervenciones      instalación, preventivos y correctivos
--   hoja_vida_cambios   historial: quién, cuándo, qué cambió (antes → después),
--                       observación y versión. Lo llena la base de datos y no se
--                       puede editar ni borrar.
-- Reglas:
--   * Después de cerrar la instalación, todo cambio exige una observación.
--   * Las hojas de vida y las intervenciones no se borran (se anulan).
--   * Una intervención no puede tener fecha anterior a la instalación ni futura.
-- Lee: todos los roles. Escribe: infraestructura, preventa y admin.
-- Requiere 001–012. Se puede correr varias veces sin daño.
-- =========================================================================

create extension if not exists pgcrypto;

-- 1. Tablas --------------------------------------------------------------
create table if not exists public.hojas_vida (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid unique references public.proyectos (id) on delete set null,
  cliente text not null,
  ubicacion text,
  direccion text,
  tipo_sistema text,
  kit_codigo text,
  fecha_instalacion date,
  estado_instalacion text not null default 'por_instalar'
    check (estado_instalacion in ('por_instalar', 'en_instalacion', 'cerrada')),
  equipos_pendientes boolean not null default false,
  paneles jsonb not null default '{}'::jsonb,
  strings jsonb not null default '[]'::jsonb,
  seriales jsonb not null default '[]'::jsonb,
  inversores jsonb not null default '[]'::jsonb,
  baterias jsonb not null default '[]'::jsonb,
  estructura jsonb not null default '[]'::jsonb,
  cableado jsonb not null default '[]'::jsonb,
  fotos jsonb not null default '[]'::jsonb,
  notas text,
  version integer not null default 0,
  observacion_cambio text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid
);

create table if not exists public.intervenciones (
  id uuid primary key default gen_random_uuid(),
  hoja_id uuid not null references public.hojas_vida (id),
  fecha date not null,
  tipo text not null check (tipo in ('instalacion', 'preventivo', 'correctivo')),
  observacion text not null,
  fallo boolean not null default false,
  que_fallo text[] not null default '{}',
  sistema_apagado boolean not null default false,
  resuelta boolean not null default true,
  resuelta_en date,
  duracion_h numeric,
  temperatura numeric,
  radiacion numeric,
  tecnico text,
  fotos jsonb not null default '[]'::jsonb,
  anulada boolean not null default false,
  observacion_cambio text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now()
);
-- Aviso inmediato a Telegram (falla con el sistema apagado): una sola vez
alter table public.intervenciones add column if not exists avisado_en timestamptz;
create index if not exists intervenciones_hoja_idx on public.intervenciones (hoja_id, fecha desc);

create table if not exists public.hoja_vida_cambios (
  id bigint generated always as identity primary key,
  hoja_id uuid not null references public.hojas_vida (id),
  fecha timestamptz not null default now(),
  usuario uuid,
  usuario_nombre text,
  rol text,
  accion text not null,
  seccion text,
  detalle jsonb not null default '[]'::jsonb,
  observacion text,
  version integer not null
);
-- Llave foránea inmediata (una versión anterior de este archivo la dejaba diferida,
-- y en el editor de Supabase, que corre todo en una transacción, eso dejaba
-- revisiones pendientes que impedían los ALTER TABLE del final)
alter table public.hoja_vida_cambios drop constraint if exists hoja_vida_cambios_hoja_id_fkey;
alter table public.hoja_vida_cambios add constraint hoja_vida_cambios_hoja_id_fkey
  foreign key (hoja_id) references public.hojas_vida (id);
create index if not exists hoja_vida_cambios_hoja_idx on public.hoja_vida_cambios (hoja_id, fecha desc);

-- 2. Diferencias entre versiones (para el historial) ---------------------
-- Objeto contra objeto: una fila por campo que cambió.
create or replace function public.hv_diff_objeto(seccion text, item integer, a jsonb, b jsonb)
returns setof jsonb
language sql
immutable
as $$
  select jsonb_build_object('seccion', seccion, 'item', item, 'campo', k, 'antes', a -> k, 'despues', b -> k, 'tipo', 'cambio')
  from (
    select jsonb_object_keys(case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end) as k
    union
    select jsonb_object_keys(case when jsonb_typeof(b) = 'object' then b else '{}'::jsonb end)
  ) ks
  where k <> 'id' and (a -> k) is distinct from (b -> k)
$$;

-- Lista contra lista: los elementos se emparejan por su "id" (lo pone la app).
create or replace function public.hv_diff_lista(seccion text, a jsonb, b jsonb)
returns setof jsonb
language sql
immutable
as $$
  with x as (select e, o::int as o from jsonb_array_elements(coalesce(a, '[]'::jsonb)) with ordinality t (e, o)),
       y as (select e, o::int as o from jsonb_array_elements(coalesce(b, '[]'::jsonb)) with ordinality t (e, o))
  select jsonb_build_object('seccion', seccion, 'item', y.o, 'tipo', 'agregado', 'despues', y.e)
    from y where not exists (select 1 from x where x.e ->> 'id' = y.e ->> 'id')
  union all
  select jsonb_build_object('seccion', seccion, 'item', x.o, 'tipo', 'quitado', 'antes', x.e)
    from x where not exists (select 1 from y where y.e ->> 'id' = x.e ->> 'id')
  union all
  select d
    from x join y on x.e ->> 'id' = y.e ->> 'id',
    lateral public.hv_diff_objeto(seccion, y.o, x.e, y.e) d
   where x.e is distinct from y.e
$$;

create or replace function public.hv_diff_hoja(a public.hojas_vida, b public.hojas_vida)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(d), '[]'::jsonb) from (
    select d from public.hv_diff_objeto(
      'general', null,
      jsonb_build_object('cliente', a.cliente, 'ubicacion', a.ubicacion, 'direccion', a.direccion, 'tipo_sistema', a.tipo_sistema,
                         'kit_codigo', a.kit_codigo, 'fecha_instalacion', a.fecha_instalacion, 'estado_instalacion', a.estado_instalacion, 'notas', a.notas),
      jsonb_build_object('cliente', b.cliente, 'ubicacion', b.ubicacion, 'direccion', b.direccion, 'tipo_sistema', b.tipo_sistema,
                         'kit_codigo', b.kit_codigo, 'fecha_instalacion', b.fecha_instalacion, 'estado_instalacion', b.estado_instalacion, 'notas', b.notas)
    ) d
    union all select d from public.hv_diff_objeto('paneles', null, a.paneles, b.paneles) d
    union all select d from public.hv_diff_lista('strings', a.strings, b.strings) d
    union all select d from public.hv_diff_lista('seriales', a.seriales, b.seriales) d
    union all select d from public.hv_diff_lista('inversores', a.inversores, b.inversores) d
    union all select d from public.hv_diff_lista('baterias', a.baterias, b.baterias) d
    union all select d from public.hv_diff_lista('estructura', a.estructura, b.estructura) d
    union all select d from public.hv_diff_lista('cableado', a.cableado, b.cableado) d
    union all select d from public.hv_diff_lista('fotos', a.fotos, b.fotos) d
  ) t
$$;

-- Quién hace el cambio
create or replace function public.hv_quien()
returns table (usuario uuid, nombre text, rol text)
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid(),
         coalesce((select coalesce(nullif(p.nombre, ''), p.email) from public.perfiles p where p.id = auth.uid()), 'Sistema'),
         public.rol_actual()
$$;

-- 3. Historial de la hoja de vida ----------------------------------------
create or replace function public.hv_registrar_hoja()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  dif jsonb;
  q record;
  obs text := nullif(btrim(coalesce(new.observacion_cambio, '')), '');
  secciones text[];
  accion text := 'editar';
begin
  select * into q from public.hv_quien();

  if tg_op = 'INSERT' then
    new.version := 0;
    return new; -- el historial de la creación lo escribe hv_registrar_creacion (después de insertar)
  end if;

  new.actualizado_en := now();
  new.observacion_cambio := null;
  -- version la maneja la base de datos
  new.version := old.version;
  dif := public.hv_diff_hoja(old, new);
  if jsonb_array_length(dif) = 0 then
    -- Solo la base de datos sube la versión sin cambios en la hoja (al registrar una intervención)
    if current_setting('hv.interno', true) = '1' then
      new.version := old.version + 1;
    end if;
    return new;
  end if;

  if old.estado_instalacion = 'cerrada' and obs is null then
    raise exception 'Escriba una observación que explique el cambio.' using errcode = 'P0001';
  end if;

  select array_agg(distinct x ->> 'seccion') into secciones from jsonb_array_elements(dif) x;
  if old.estado_instalacion <> 'cerrada' and new.estado_instalacion = 'cerrada' then
    accion := 'cerrar';
  elsif old.estado_instalacion = 'por_instalar' and new.estado_instalacion = 'en_instalacion' then
    accion := 'iniciar';
  end if;

  new.version := old.version + 1;
  new.actualizado_por := q.usuario;
  insert into public.hoja_vida_cambios (hoja_id, usuario, usuario_nombre, rol, accion, seccion, detalle, observacion, version)
  values (new.id, q.usuario, q.nombre, q.rol, accion,
          case when array_length(secciones, 1) = 1 then secciones[1] else 'varias' end,
          dif, obs, new.version);
  return new;
end;
$$;

-- La creación se registra después de insertar: con "on conflict do nothing" el
-- trigger BEFORE corre aunque la fila no se inserte.
create or replace function public.hv_registrar_creacion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
begin
  select * into q from public.hv_quien();
  insert into public.hoja_vida_cambios (hoja_id, usuario, usuario_nombre, rol, accion, seccion, detalle, observacion, version)
  values (new.id, q.usuario, q.nombre, q.rol, 'crear', 'general', '[]'::jsonb,
          coalesce(nullif(btrim(coalesce(new.observacion_cambio, '')), ''),
                   case when new.proyecto_id is not null then 'Creada al ganar el proyecto' else 'Sistema registrado a mano' end), 0);
  -- la observación de la creación no se arrastra al siguiente cambio
  if new.observacion_cambio is not null then
    update public.hojas_vida set observacion_cambio = null where id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists hojas_vida_creacion on public.hojas_vida;
create trigger hojas_vida_creacion
  after insert on public.hojas_vida
  for each row execute function public.hv_registrar_creacion();

drop trigger if exists hojas_vida_historial on public.hojas_vida;
create trigger hojas_vida_historial
  before insert or update on public.hojas_vida
  for each row execute function public.hv_registrar_hoja();

-- 4. Historial e integridad de las intervenciones ------------------------
create or replace function public.hv_registrar_intervencion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  h public.hojas_vida;
  q record;
  obs text := nullif(btrim(coalesce(new.observacion_cambio, '')), '');
  dif jsonb;
  v integer;
  hoy date := (now() at time zone 'America/Bogota')::date;
  campos text[] := array['fecha', 'tipo', 'observacion', 'fallo', 'que_fallo', 'sistema_apagado', 'resuelta', 'resuelta_en',
                         'duracion_h', 'temperatura', 'radiacion', 'tecnico', 'fotos', 'anulada'];
  a jsonb;
  b jsonb;
begin
  select * into h from public.hojas_vida where id = new.hoja_id;
  if h.id is null then
    raise exception 'La hoja de vida no existe.' using errcode = 'P0001';
  end if;
  if new.fecha > hoy then
    raise exception 'La fecha de la intervención no puede ser futura.' using errcode = 'P0001';
  end if;
  if h.fecha_instalacion is not null and new.fecha < h.fecha_instalacion then
    raise exception 'La fecha de la intervención (%) es anterior a la instalación (%).', new.fecha, h.fecha_instalacion
      using errcode = 'P0001';
  end if;
  if new.resuelta and new.fallo and new.tipo = 'correctivo' and new.resuelta_en is null then
    new.resuelta_en := new.fecha;
  end if;
  if not new.fallo then
    new.que_fallo := '{}';
    new.sistema_apagado := false;
    new.resuelta := true;
  end if;
  select * into q from public.hv_quien();
  new.observacion_cambio := null;

  if tg_op = 'INSERT' then
    perform set_config('hv.interno', '1', true);
    update public.hojas_vida set version = version + 1 where id = new.hoja_id returning version into v;
    perform set_config('hv.interno', '', true);
    b := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(campos) k);
    insert into public.hoja_vida_cambios (hoja_id, usuario, usuario_nombre, rol, accion, seccion, detalle, observacion, version)
    values (new.hoja_id, q.usuario, q.nombre, q.rol, 'agregar', 'intervenciones',
            jsonb_build_array(jsonb_build_object('seccion', 'intervenciones', 'tipo', 'agregado', 'despues', b || jsonb_build_object('id', new.id))),
            coalesce(obs, new.observacion), v);
    return new;
  end if;

  new.actualizado_en := now();
  a := (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(campos) k);
  b := (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(campos) k);
  select coalesce(jsonb_agg(d), '[]'::jsonb) into dif from public.hv_diff_objeto('intervenciones', null, a, b) d;
  if jsonb_array_length(dif) = 0 then
    return new;
  end if;
  if obs is null and (h.estado_instalacion = 'cerrada' or old.anulada is distinct from new.anulada) then
    raise exception 'Escriba una observación que explique el cambio.' using errcode = 'P0001';
  end if;
  perform set_config('hv.interno', '1', true);
  update public.hojas_vida set version = version + 1 where id = new.hoja_id returning version into v;
  perform set_config('hv.interno', '', true);
  insert into public.hoja_vida_cambios (hoja_id, usuario, usuario_nombre, rol, accion, seccion, detalle, observacion, version)
  values (new.hoja_id, q.usuario, q.nombre, q.rol, case when new.anulada and not old.anulada then 'anular' else 'editar' end,
          'intervenciones', (select jsonb_agg(x || jsonb_build_object('fecha_intervencion', new.fecha)) from jsonb_array_elements(dif) x), obs, v);
  return new;
end;
$$;

drop trigger if exists intervenciones_historial on public.intervenciones;
create trigger intervenciones_historial
  before insert or update on public.intervenciones
  for each row execute function public.hv_registrar_intervencion();

-- 5. No se borra nada ----------------------------------------------------
create or replace function public.hv_no_borrar()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name = 'hoja_vida_cambios' then
    raise exception 'El historial de cambios no se puede modificar ni borrar.' using errcode = 'P0001';
  elsif tg_table_name = 'intervenciones' then
    raise exception 'Las intervenciones no se borran: anúlela con una observación.' using errcode = 'P0001';
  end if;
  raise exception 'Las hojas de vida no se borran.' using errcode = 'P0001';
end;
$$;

drop trigger if exists hoja_vida_cambios_inmutable on public.hoja_vida_cambios;
create trigger hoja_vida_cambios_inmutable
  before update or delete on public.hoja_vida_cambios
  for each row execute function public.hv_no_borrar();
drop trigger if exists intervenciones_no_borrar on public.intervenciones;
create trigger intervenciones_no_borrar
  before delete on public.intervenciones
  for each row execute function public.hv_no_borrar();
drop trigger if exists hojas_vida_no_borrar on public.hojas_vida;
create trigger hojas_vida_no_borrar
  before delete on public.hojas_vida
  for each row execute function public.hv_no_borrar();

-- 6. La hoja de vida nace al ganar el proyecto ---------------------------
-- Estructura y cableado salen de los materiales del diseño aprobado (con la
-- descripción de la lista de precios); paneles, strings, inversores y baterías
-- los completa la app al abrirla por primera vez (equipos_pendientes).
create or replace function public.hv_materiales_diseno(p_parametros jsonb, p_categorias text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', substr(md5(l ->> 'codigo'), 1, 8),
           'codigo', l ->> 'codigo',
           'tipo', coalesce(lp.descripcion, l ->> 'descripcion', l ->> 'codigo'),
           'cantidad', (l ->> 'cantidad')::numeric,
           'condicion', 'nuevo'
         ) order by lp.categoria, lp.descripcion), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_parametros -> 'ingenieria' -> 'materiales' -> 'lineas', '[]'::jsonb)) l
  left join public.lista_precios lp on lp.codigo = l ->> 'codigo'
  where coalesce(lp.categoria, 'Otros') = any (p_categorias)
$$;

-- Material medido en campo (Ingeniería lo valoró en ingenieria_precios): se suma
-- al cableado y protecciones con lo que no estaba en el diseño.
create or replace function public.hv_material_campo(p_proyecto uuid, p_categorias text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', substr(md5('campo' || coalesce(m ->> 'codigo', '') || (m ->> 'linea')), 1, 8),
           'codigo', m ->> 'codigo',
           'tipo', lp.descripcion,
           'cantidad', (m ->> 'cantidad')::numeric,
           'condicion', 'nuevo',
           'origen', 'material medido en campo'
         )), '[]'::jsonb)
  from public.ingenieria_precios ip,
       jsonb_array_elements(coalesce(ip.material_lineas, '[]'::jsonb)) m
  join public.lista_precios lp on lp.codigo = m ->> 'codigo'
  where ip.proyecto_id = p_proyecto
    and lp.categoria = any (p_categorias)
    -- el cable fotovoltaico ya viene en el diseño
    and lp.codigo not in ('FO372', 'FO373', 'FO374', 'FO375', 'FO392', 'FO393')
$$;

create or replace function public.hv_crear_desde_proyecto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'ganado' and (tg_op = 'INSERT' or old.estado is distinct from 'ganado') then
    insert into public.hojas_vida (proyecto_id, cliente, ubicacion, tipo_sistema, kit_codigo, equipos_pendientes, estructura, cableado)
    values (
      new.id,
      coalesce(nullif(btrim(new.cliente), ''), 'Sin nombre'),
      new.ubicacion,
      new.parametros -> 'entrada' ->> 'tipoSistema',
      coalesce(new.kit_codigo, new.parametros -> 'ingenieria' ->> 'kitCodigo'),
      true,
      public.hv_materiales_diseno(new.parametros, array['Estructura']),
      public.hv_materiales_diseno(new.parametros, array['Cable', 'Cajas combinadoras', 'Protecciones'])
        || public.hv_material_campo(new.id, array['Cable', 'Cajas combinadoras', 'Protecciones'])
    )
    on conflict (proyecto_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists proyectos_crear_hoja_vida on public.proyectos;
create trigger proyectos_crear_hoja_vida
  after insert or update of estado on public.proyectos
  for each row execute function public.hv_crear_desde_proyecto();


-- 7. Reglas de acceso -----------------------------------------------------
alter table public.hojas_vida enable row level security;
alter table public.intervenciones enable row level security;
alter table public.hoja_vida_cambios enable row level security;

drop policy if exists hojas_vida_select on public.hojas_vida;
create policy hojas_vida_select on public.hojas_vida for select to authenticated
  using (public.rol_actual() is not null);
drop policy if exists hojas_vida_insert on public.hojas_vida;
create policy hojas_vida_insert on public.hojas_vida for insert to authenticated
  with check (public.rol_actual() in ('preventa', 'admin'));
drop policy if exists hojas_vida_update on public.hojas_vida;
create policy hojas_vida_update on public.hojas_vida for update to authenticated
  using (public.rol_actual() in ('infraestructura', 'preventa', 'admin'))
  with check (public.rol_actual() in ('infraestructura', 'preventa', 'admin'));

drop policy if exists intervenciones_select on public.intervenciones;
create policy intervenciones_select on public.intervenciones for select to authenticated
  using (public.rol_actual() is not null);
drop policy if exists intervenciones_insert on public.intervenciones;
create policy intervenciones_insert on public.intervenciones for insert to authenticated
  with check (public.rol_actual() in ('infraestructura', 'preventa', 'admin'));
drop policy if exists intervenciones_update on public.intervenciones;
create policy intervenciones_update on public.intervenciones for update to authenticated
  using (public.rol_actual() in ('infraestructura', 'preventa', 'admin'))
  with check (public.rol_actual() in ('infraestructura', 'preventa', 'admin'));

-- El historial solo se lee; lo escriben los triggers (security definer)
drop policy if exists hoja_vida_cambios_select on public.hoja_vida_cambios;
create policy hoja_vida_cambios_select on public.hoja_vida_cambios for select to authenticated
  using (public.rol_actual() is not null);

-- Infraestructura necesita leer los proyectos ganados para completar los equipos
-- (la política de lectura de proyectos ya permite a todos los roles).

-- 8. Proyectos ya ganados antes de esta migración (al final, con todo lo demás listo)
insert into public.hojas_vida (proyecto_id, cliente, ubicacion, tipo_sistema, kit_codigo, equipos_pendientes, estructura, cableado, observacion_cambio)
select p.id, coalesce(nullif(btrim(p.cliente), ''), 'Sin nombre'), p.ubicacion,
       p.parametros -> 'entrada' ->> 'tipoSistema',
       coalesce(p.kit_codigo, p.parametros -> 'ingenieria' ->> 'kitCodigo'),
       true,
       public.hv_materiales_diseno(p.parametros, array['Estructura']),
       public.hv_materiales_diseno(p.parametros, array['Cable', 'Cajas combinadoras', 'Protecciones'])
         || public.hv_material_campo(p.id, array['Cable', 'Cajas combinadoras', 'Protecciones']),
       'Creada al activar las hojas de vida (proyecto ya ganado)'
from public.proyectos p
where p.estado = 'ganado'
on conflict (proyecto_id) do nothing;
