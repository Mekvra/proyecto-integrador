-- Avisos de falla: una falla o una reparación que registra una persona queda abierta hasta que mantenimiento la cierre.
-- Se ejecuta después de esquema-6-erp-integracion.sql (primera entrega). Luego, prueba-avisos-falla.sql.

-- 1 · Quién cambió el estado se conserva: la pasarela actualiza las señales cada 30 s y antes borraba el autor.
create or replace function public.maquina_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then
    new.desde := public.sim_reloj();
  end if;
  if tg_op = 'INSERT' or new.estado is distinct from old.estado or new.causa is distinct from old.causa
     or new.orden is distinct from old.orden then
    new.actualizado_por := auth.uid();
  else
    new.actualizado_por := old.actualizado_por;
  end if;
  return new;
end $$;

-- 2 · La pasarela solo cierra sus propias fallas; las que registra una persona esperan a mantenimiento.
do $do$
declare d text; bloque text := 'if m.hasta is null or t >= m.hasta then';
begin
  select pg_get_functiondef('public.sim_paso(timestamptz, numeric, boolean)'::regprocedure) into d;
  if position('espera a mantenimiento' in d) > 0 then raise notice 'sim_paso ya tenía el cambio'; return; end if;
  if (length(d) - length(replace(d, bloque, ''))) / length(bloque) <> 1 then
    raise exception 'sim_paso no tiene el bloque esperado';
  end if;
  d := replace(d, bloque, 'if m.estado in (''Falla'', ''Mantenimiento'') and m.actualizado_por is not null then
        null; -- espera a mantenimiento: la registró una persona
      elsif m.hasta is null or t >= m.hasta then');
  execute d;
end $do$;
