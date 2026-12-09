-- =========================================================================
-- FASE 1 — Usuarios con rol, reglas de acceso (RLS) y seguimiento de viabilidad
-- Ejecutar en Supabase → SQL Editor DESPUÉS de publicar en Vercel la versión
-- con inicio de sesión. Antes de eso, la app actual (sin login) dejaría de
-- leer los proyectos.
-- Se puede ejecutar más de una vez sin duplicar nada.
-- =========================================================================

-- 1. Perfiles: un registro por usuario de Supabase Auth, con su rol
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  nombre text,
  rol text check (rol in ('comercial', 'infraestructura', 'preventa', 'admin')),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

comment on column public.perfiles.rol is
  'null = sin acceso hasta que un administrador asigne el rol';

-- Crea el perfil automáticamente cuando se agrega un usuario en Auth (sin rol)
create or replace function public.crear_perfil_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfiles (id, email, nombre)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'nombre', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public.crear_perfil_nuevo_usuario();

-- Perfiles de usuarios que ya existían antes de esta migración
insert into public.perfiles (id, email, nombre)
select u.id, u.email, split_part(u.email, '@', 1)
from auth.users u
on conflict (id) do nothing;

-- Rol del usuario que hace la consulta (null si no tiene o está inactivo)
create or replace function public.rol_actual()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.perfiles where id = auth.uid() and activo
$$;

-- 2. Campos nuevos en proyectos
alter table public.proyectos
  add column if not exists asesor_id uuid references auth.users (id) default auth.uid(),
  add column if not exists viabilidad_solicitada_en timestamptz,
  add column if not exists viabilidad_solicitada_por uuid references auth.users (id),
  add column if not exists actualizado_en timestamptz default now();

-- 3. Reglas de acceso (RLS)
alter table public.perfiles enable row level security;
alter table public.proyectos enable row level security;
alter table public.inventario enable row level security;

-- Perfiles: cada uno ve el suyo; admin y preventa ven todos; solo admin cambia roles
drop policy if exists perfiles_select on public.perfiles;
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = auth.uid() or public.rol_actual() in ('admin', 'preventa'));

drop policy if exists perfiles_update_admin on public.perfiles;
create policy perfiles_update_admin on public.perfiles for update to authenticated
  using (public.rol_actual() = 'admin')
  with check (public.rol_actual() = 'admin');

-- Proyectos: cualquier usuario con rol los ve y actualiza;
-- crean comercial, preventa y admin; borran solo preventa y admin
drop policy if exists proyectos_select on public.proyectos;
create policy proyectos_select on public.proyectos for select to authenticated
  using (public.rol_actual() is not null);

drop policy if exists proyectos_insert on public.proyectos;
create policy proyectos_insert on public.proyectos for insert to authenticated
  with check (public.rol_actual() in ('comercial', 'preventa', 'admin'));

drop policy if exists proyectos_update on public.proyectos;
create policy proyectos_update on public.proyectos for update to authenticated
  using (public.rol_actual() is not null)
  with check (public.rol_actual() is not null);

drop policy if exists proyectos_delete on public.proyectos;
create policy proyectos_delete on public.proyectos for delete to authenticated
  using (public.rol_actual() in ('preventa', 'admin'));

-- Inventario: todos los roles lo ven; solo preventa y admin lo modifican
drop policy if exists inventario_select on public.inventario;
create policy inventario_select on public.inventario for select to authenticated
  using (public.rol_actual() is not null);

drop policy if exists inventario_write on public.inventario;
create policy inventario_write on public.inventario for all to authenticated
  using (public.rol_actual() in ('preventa', 'admin'))
  with check (public.rol_actual() in ('preventa', 'admin'));

-- Sin políticas para el rol "anon": sin sesión no se lee ni se escribe nada.

-- 4. Mantener actualizado_en al día
create or replace function public.tocar_actualizado_en()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

drop trigger if exists proyectos_actualizado_en on public.proyectos;
create trigger proyectos_actualizado_en
  before update on public.proyectos
  for each row execute function public.tocar_actualizado_en();

-- =========================================================================
-- DESPUÉS DE EJECUTAR: asignar roles (reemplazar correos)
--   update public.perfiles set rol = 'admin'           where email = 'tu-correo@sinergy...';
--   update public.perfiles set rol = 'preventa'        where email = '...';
--   update public.perfiles set rol = 'comercial'       where email = '...';
--   update public.perfiles set rol = 'infraestructura' where email = '...';
-- =========================================================================
