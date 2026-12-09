-- =========================================================================
-- FASE 2 — Visita técnica de campo (Infraestructura)
-- Requiere haber ejecutado 001_roles_rls_viabilidad.sql.
-- Ejecutar en Supabase → SQL Editor DESPUÉS de publicar la fase 2.
-- Se puede ejecutar más de una vez sin duplicar nada.
-- =========================================================================

-- 1. Una visita por proyecto. Checklist, cargas, datos del sitio,
--    adecuaciones y fotos se guardan como JSON para poder guardar
--    borradores parciales desde el celular.
create table if not exists public.visitas (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null unique references public.proyectos (id) on delete cascade,
  estado text not null default 'borrador' check (estado in ('borrador', 'enviada')),
  tecnico_id uuid references auth.users (id) default auth.uid(),
  tecnico_nombre text,
  fecha_visita date,
  checklist jsonb not null default '{}'::jsonb,
  cargas jsonb not null default '[]'::jsonb,
  datos_sitio jsonb not null default '{}'::jsonb,
  adecuaciones jsonb not null default '[]'::jsonb,
  fotos jsonb not null default '[]'::jsonb,
  resumen_cargas jsonb,
  resultado_sugerido text,
  concepto text check (concepto in (
    'Instalación 100% viable',
    'Viable con adecuaciones menores',
    'Viable con adecuaciones considerables',
    'No viable'
  )),
  observaciones text,
  enviada_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists visitas_estado_idx on public.visitas (estado);

drop trigger if exists visitas_actualizado_en on public.visitas;
create trigger visitas_actualizado_en
  before update on public.visitas
  for each row execute function public.tocar_actualizado_en();

alter table public.visitas enable row level security;

-- Todos los roles ven las visitas; Infraestructura, Preventa y admin las llenan
drop policy if exists visitas_select on public.visitas;
create policy visitas_select on public.visitas for select to authenticated
  using (public.rol_actual() is not null);

drop policy if exists visitas_insert on public.visitas;
create policy visitas_insert on public.visitas for insert to authenticated
  with check (public.rol_actual() in ('infraestructura', 'preventa', 'admin'));

-- Una visita enviada solo la reabre Preventa o admin
drop policy if exists visitas_update on public.visitas;
create policy visitas_update on public.visitas for update to authenticated
  using (
    public.rol_actual() in ('preventa', 'admin')
    or (public.rol_actual() = 'infraestructura' and estado = 'borrador')
  )
  with check (public.rol_actual() in ('infraestructura', 'preventa', 'admin'));

drop policy if exists visitas_delete on public.visitas;
create policy visitas_delete on public.visitas for delete to authenticated
  using (public.rol_actual() in ('preventa', 'admin'));

-- 2. Fotos en Supabase Storage (bucket privado "visitas")
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visitas', 'visitas', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists visitas_fotos_select on storage.objects;
create policy visitas_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'visitas' and public.rol_actual() is not null);

drop policy if exists visitas_fotos_insert on storage.objects;
create policy visitas_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'visitas' and public.rol_actual() in ('infraestructura', 'preventa', 'admin'));

drop policy if exists visitas_fotos_delete on storage.objects;
create policy visitas_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'visitas' and public.rol_actual() in ('infraestructura', 'preventa', 'admin'));
