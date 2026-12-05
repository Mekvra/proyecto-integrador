-- Al borrar un lote se revierten en el kardex todos los movimientos que generó (consumos de materiales y, si alcanzó a
-- liberarse, la entrada de producto terminado). Se ejecuta después de esquema-7-avisos-falla.sql.
create or replace function public.lote_borrado() returns trigger
language plpgsql security definer set search_path = public as $$
declare mv record;
begin
  for mv in select material, sum(cantidad) as cant from movimientos where documento = old.codigo group by material loop
    if mv.cant <> 0 then
      perform erp_mov(mv.material, -mv.cant, 'Ajuste', old.codigo, 'Reverso: lote borrado');
    end if;
  end loop;
  return old;
end $$;
drop trigger if exists lote_borrado on public.lotes;
create trigger lote_borrado after delete on public.lotes for each row execute function public.lote_borrado();

-- Reverso de la prueba de auditoría del 5-dic-2026 (lote YF-261205-001, 1 L, registrado, liberado y borrado a mano).
do $$
declare mv record;
begin
  if not exists (select 1 from lotes where codigo = 'YF-261205-001') then
    for mv in select material, sum(cantidad) as cant from movimientos where documento = 'YF-261205-001' and detalle not like 'Reverso%' group by material loop
      if mv.cant <> 0 then perform erp_mov(mv.material, -mv.cant, 'Ajuste', 'YF-261205-001', 'Reverso: lote borrado'); end if;
    end loop;
  end if;
end $$;
