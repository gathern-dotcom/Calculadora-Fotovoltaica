-- =========================================================================
-- Fase 4.3: un proyecto del cotizador 2027 (motor v5) no puede pasar a
-- "ganado" si Ingeniería no ha aprobado el diseño.
-- El nombre empieza por "proyectos_z" para que corra DESPUÉS de
-- proyectos_proteger_ingenieria (los triggers BEFORE corren en orden
-- alfabético): así se evalúa el diseño real, no uno enviado por el navegador.
-- Los proyectos anteriores (sin motor v5) y los que ya están ganados no cambian.
-- Requiere 007. Se puede correr varias veces sin daño.
-- =========================================================================

create or replace function public.exigir_ingenieria_para_ganar()
returns trigger
language plpgsql
as $$
begin
  if new.estado = 'ganado'
     and (tg_op = 'INSERT' or old.estado is distinct from 'ganado')
     and new.motor = 'v5'
     and coalesce(new.parametros -> 'ingenieria' ->> 'estado', '') <> 'aprobado' then
    raise exception 'Ingeniería debe aprobar el diseño antes de marcar el proyecto como ganado.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists proyectos_zexigir_ingenieria on public.proyectos;
create trigger proyectos_zexigir_ingenieria
  before insert or update on public.proyectos
  for each row execute function public.exigir_ingenieria_para_ganar();
