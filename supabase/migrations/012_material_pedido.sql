-- =========================================================================
-- Fase 5.8: material pedido en campo y extras del precio
-- 1. visitas.material_pedido: la lista de material como la mandan los técnicos
--    al grupo ("90m... fotovoltaico rojo", "2.... breaker de 40 amp 2 polos").
-- 2. material_alias: cómo llaman los técnicos a cada ítem de la lista de precios
--    (Ingeniería lo enseña una vez y la app lo reconoce la próxima).
-- 3. lista_precios: Preventa también puede agregar y corregir ítems (los
--    materiales eléctricos se cargan sobre la marcha).
-- 4. ingenieria_precios: material medido y desplazamiento del proyecto.
-- Requiere 002, 007 y 011. Se puede correr varias veces sin daño.
-- =========================================================================

alter table public.visitas add column if not exists material_pedido text;
comment on column public.visitas.material_pedido is 'Material pedido por el técnico, tal como lo escribe en el grupo de viabilidades.';

create table if not exists public.material_alias (
  texto text primary key,
  codigo text not null references public.lista_precios (codigo) on update cascade on delete cascade,
  creado_en timestamptz not null default now(),
  creado_por uuid references auth.users (id) default auth.uid()
);
comment on table public.material_alias is 'Texto normalizado del material pedido → código de la lista de precios.';

alter table public.material_alias enable row level security;
drop policy if exists material_alias_todo on public.material_alias;
create policy material_alias_todo on public.material_alias for all to authenticated
  using (public.rol_actual() in ('preventa', 'admin'))
  with check (public.rol_actual() in ('preventa', 'admin'));

drop policy if exists precios_write on public.lista_precios;
create policy precios_write on public.lista_precios for all to authenticated
  using (public.rol_actual() in ('preventa', 'admin'))
  with check (public.rol_actual() in ('preventa', 'admin'));

alter table public.ingenieria_precios add column if not exists material_texto text;
alter table public.ingenieria_precios add column if not exists material_lineas jsonb not null default '[]'::jsonb;
alter table public.ingenieria_precios add column if not exists desplazamiento numeric not null default 0 check (desplazamiento >= 0);
