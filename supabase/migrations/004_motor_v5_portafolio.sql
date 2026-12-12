-- =========================================================================
-- FASE 3 — Motor v5 y portafolio 2027
-- Portafolio y parámetros de cálculo centralizados (los edita solo admin),
-- y precio de la oferta calculado en la base de datos: el descuento nunca
-- supera el tope del kit aunque alguien manipule la app.
-- Valores tomados de la hoja Admin de Calculadora_Fotovoltaica_Sinergy_2027_v5.
-- Requiere 001. Se puede ejecutar más de una vez (no pisa precios ya editados).
-- =========================================================================

-- 1. Portafolio de kits
create table if not exists public.portafolio_kits (
  codigo text primary key,
  nombre text not null,
  paneles integer not null check (paneles > 0),
  panel_w numeric not null check (panel_w > 0),
  inversor text not null,
  inversor_kw numeric not null check (inversor_kw > 0),
  baterias integer not null check (baterias > 0),
  kwh_bateria numeric not null check (kwh_bateria > 0),
  precio_contado numeric check (precio_contado > 0),       -- vacío = kit no disponible
  precio_financiado numeric check (precio_financiado > 0),
  descuento_max numeric not null default 0 check (descuento_max >= 0 and descuento_max < 0.5),
  estado text not null default 'Por confirmar' check (estado in ('Aprobado', 'Por confirmar', 'No disponible')),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id) default auth.uid()
);

comment on table public.portafolio_kits is 'Portafolio vigente. Precios de venta al cliente con instalación incluida; sin costos de compra.';

insert into public.portafolio_kits
  (codigo, nombre, paneles, panel_w, inversor, inversor_kw, baterias, kwh_bateria, precio_contado, precio_financiado, descuento_max, estado)
values
  ('01', 'Esencial', 4, 625, 'FOC Energy 3 kW · 24 V', 3, 2, 2.9, null, null, 0, 'No disponible'),
  ('02', 'Esencial Plus', 6, 590, 'FOC Energy 3 kW · 24 V', 3, 2, 4, null, null, 0, 'No disponible'),
  ('03', 'Confort', 6, 625, 'FOC Energy 5 kW · 48 V', 5, 1, 11.7, 22020000, 24466667, 0.15, 'Por confirmar'),
  ('04', 'Confort Plus', 8, 625, 'FOC Energy 5 kW · 48 V', 5, 1, 11.7, null, null, 0, 'No disponible'),
  ('05', 'Confort Max', 9, 625, 'FOC Energy 6,4 kW · 48 V', 6.4, 1, 11.7, 24560000, 26989011, 0.15, 'Aprobado'),
  ('06', 'Avanzado', 12, 590, 'FOC Energy 6,4 kW · 48 V', 6.4, 1, 16, 28230000, 30852459, 0.075, 'Aprobado'),
  ('07', 'Avanzado Plus', 14, 625, 'Híbrido Sosen 8 kW · 48 V', 8, 2, 11.7, 42060000, 45816993, 0.03, 'Aprobado'),
  ('08', 'Premium', 17, 625, 'Híbrido Sosen 10 kW · 48 V', 10, 2, 11.7, 45460000, 49413043, 0.03, 'Aprobado'),
  ('09', 'Premium Plus', 21, 625, 'Híbrido Sosen 12 kW · 48 V', 12, 2, 16, 52640000, 57155266, 0.015, 'Aprobado'),
  ('10', 'Premium Movilidad', 30, 625, 'Híbrido Sosen 15 kW · 48 V', 15, 3, 16, 67970000, 73720174, 0, 'Por confirmar')
on conflict (codigo) do nothing;

-- Quién y cuándo cambió cada kit
create or replace function public.tocar_portafolio()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en = now();
  new.actualizado_por = auth.uid();
  return new;
end;
$$;

drop trigger if exists portafolio_actualizado_en on public.portafolio_kits;
create trigger portafolio_actualizado_en
  before update on public.portafolio_kits
  for each row execute function public.tocar_portafolio();

-- 2. Parámetros de cálculo (Admin!B20:B32)
create table if not exists public.parametros_motor (
  clave text primary key,
  valor numeric not null,
  descripcion text
);

insert into public.parametros_motor (clave, valor, descripcion) values
  ('generacion_kwp_mes', 105.6, 'Generación de referencia (kWh/mes por kWp), radiación de Pitalito'),
  ('area_panel_m2', 3, 'Área por panel (m²)'),
  ('dod', 0.9, 'Profundidad de descarga útil LFP'),
  ('eficiencia', 0.92, 'Eficiencia batería e inversor'),
  ('margen_aislado', 0.2, 'Margen de sobredimensionamiento aislado'),
  ('carga_continua', 0.8, 'Carga continua máxima del inversor'),
  ('capacidad_arranque', 2, 'Capacidad de arranque del inversor (veces la nominal)'),
  ('arranque_motores', 3, 'Arranque de motores (veces la nominal)'),
  ('fraccion_nocturna', 0.5, 'Fracción nocturna del consumo sin listado de equipos'),
  ('distancia_max_m', 25, 'Distancia máxima paneles a inversor sin cálculo especial (m)')
on conflict (clave) do nothing;

alter table public.portafolio_kits enable row level security;
alter table public.parametros_motor enable row level security;

drop policy if exists portafolio_select on public.portafolio_kits;
create policy portafolio_select on public.portafolio_kits for select to authenticated
  using (public.rol_actual() is not null);
drop policy if exists portafolio_write on public.portafolio_kits;
create policy portafolio_write on public.portafolio_kits for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

drop policy if exists parametros_select on public.parametros_motor;
create policy parametros_select on public.parametros_motor for select to authenticated
  using (public.rol_actual() is not null);
drop policy if exists parametros_write on public.parametros_motor;
create policy parametros_write on public.parametros_motor for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- 3. Campos de la oferta en proyectos
alter table public.proyectos
  add column if not exists motor text,                       -- 'v5' para cotizaciones con el portafolio 2027
  add column if not exists kit_codigo text references public.portafolio_kits (codigo),
  add column if not exists forma_pago text check (forma_pago in ('Contado', 'Financiado')),
  add column if not exists descuento_pct numeric not null default 0 check (descuento_pct >= 0),
  add column if not exists descuento_autorizacion text;

comment on column public.proyectos.precio_equipos is 'v5: precio de contado de lista del kit (sin costos de compra)';
comment on column public.proyectos.precio_final is 'v5: precio de venta al cliente, calculado por la base de datos';

-- 4. Precio de la oferta calculado en la base de datos
-- Solo actúa en cotizaciones v5 (kit_codigo con valor). Los proyectos
-- anteriores no se tocan. El precio se fija al cotizar: si Dirección cambia
-- después el portafolio, una cotización existente conserva su precio hasta
-- que se cambie su kit, forma de pago o descuento.
create or replace function public.calcular_precio_oferta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  k public.portafolio_kits%rowtype;
  recalcular boolean;
begin
  if new.kit_codigo is null then
    return new;
  end if;

  recalcular := tg_op = 'INSERT'
    or new.kit_codigo is distinct from old.kit_codigo
    or new.forma_pago is distinct from old.forma_pago
    or new.descuento_pct is distinct from old.descuento_pct;

  if not recalcular then
    -- Nadie cambia los precios a mano sin cambiar kit, forma de pago o descuento
    new.precio_equipos := old.precio_equipos;
    new.precio_final := old.precio_final;
    new.precio_con_descuento := old.precio_con_descuento;
    new.descuento_autorizacion := coalesce(new.descuento_autorizacion, old.descuento_autorizacion);
    return new;
  end if;

  select * into k from public.portafolio_kits where codigo = new.kit_codigo;
  if not found then
    raise exception 'El kit % no existe en el portafolio.', new.kit_codigo;
  end if;

  new.forma_pago := coalesce(new.forma_pago, 'Contado');
  new.precio_equipos := k.precio_contado;

  if new.forma_pago = 'Financiado' then
    if coalesce(new.descuento_pct, 0) > 0 then
      raise exception 'El descuento no aplica a ventas financiadas.';
    end if;
    new.descuento_pct := 0;
    new.precio_final := k.precio_financiado;
  else
    if coalesce(new.descuento_pct, 0) > k.descuento_max + 0.00001 then
      raise exception 'Descuento de % %% supera el máximo autorizado para % (% %%).',
        round(new.descuento_pct * 100, 1), k.nombre, round(k.descuento_max * 100, 1);
    end if;
    if coalesce(new.descuento_pct, 0) > 0 and coalesce(trim(new.descuento_autorizacion), '') = '' then
      raise exception 'Hay descuento sin autorización escrita registrada.';
    end if;
    new.precio_final := case when k.precio_contado is null then null
                             else round(k.precio_contado * (1 - coalesce(new.descuento_pct, 0)), -3) end;
  end if;
  new.precio_con_descuento := new.precio_final;
  return new;
end;
$$;

drop trigger if exists proyectos_precio_oferta on public.proyectos;
create trigger proyectos_precio_oferta
  before insert or update on public.proyectos
  for each row execute function public.calcular_precio_oferta();
