-- Escenarios de falla con usuarios reales del portal. Al final lanza un error a propósito para deshacer todo:
-- el mensaje del error trae los resultados. No deja cambios en la base de datos.
do $t$
declare op uuid; mt uuid; r text := ''; e record; n int;
  ok text;
begin
  select id into op from perfiles where rol = 'Operario' limit 1;
  select id into mt from perfiles where rol = 'Mantenimiento' limit 1;
  if op is null or mt is null then raise exception 'Faltan perfiles de operario o de mantenimiento'; end if;

  -- E1 · el operario reporta una falla en U311 y la pasarela corre dos horas después
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true);
  update maquinas set estado = 'Falla', causa = 'Atasco' where codigo = 'U311';
  perform set_config('request.jwt.claims', '{}', true);
  perform sim_paso(now() + interval '2 hours', 0.5, true);
  select * into e from maquinas where codigo = 'U311';
  ok := case when e.estado = 'Falla' and e.actualizado_por = op then 'OK ' else 'MAL' end;
  r := r || format(E'\n%s E1 · la falla del operario sigue abierta tras la pasarela (estado %s)', ok, e.estado);
  select count(*) into n from eventos_maquina where maquina = 'U311' and estado = 'Falla' and autor = op and fin is null;
  r := r || format(E'\n%s E2 · el historial guarda la falla con el operario como autor', case when n = 1 then 'OK ' else 'MAL' end);

  -- E3 · mantenimiento la atiende; la pasarela no la devuelve a producción por su cuenta
  perform set_config('request.jwt.claims', json_build_object('sub', mt, 'role', 'authenticated')::text, true);
  update maquinas set estado = 'Mantenimiento', causa = 'Correctivo' where codigo = 'U311';
  perform set_config('request.jwt.claims', '{}', true);
  perform sim_paso(now() + interval '4 hours', 0.5, true);
  select * into e from maquinas where codigo = 'U311';
  r := r || format(E'\n%s E3 · en reparación hasta que mantenimiento cierre (estado %s)', case when e.estado = 'Mantenimiento' and e.actualizado_por = mt then 'OK ' else 'MAL' end, e.estado);

  -- E4 · mantenimiento la cierra
  perform set_config('request.jwt.claims', json_build_object('sub', mt, 'role', 'authenticated')::text, true);
  update maquinas set estado = 'En marcha', causa = 'Producción' where codigo = 'U311';
  perform set_config('request.jwt.claims', '{}', true);
  select * into e from maquinas where codigo = 'U311';
  r := r || format(E'\n%s E4 · cerrada por mantenimiento (estado %s)', case when e.estado = 'En marcha' and e.actualizado_por = mt then 'OK ' else 'MAL' end, e.estado);

  -- E5 · una falla de la pasarela (sin autor) se sigue cerrando sola al cumplir su tiempo
  update maquinas set estado = 'Falla', causa = 'Falla eléctrica' where codigo = 'U312';
  update sim_maquina set hasta = now() - interval '1 minute' where codigo = 'U312';
  perform sim_paso(now(), 0.5, true);
  select * into e from maquinas where codigo = 'U312';
  r := r || format(E'\n%s E5 · la falla de la pasarela se cierra sola (estado %s)', case when e.estado <> 'Falla' then 'OK ' else 'MAL' end, e.estado);

  raise exception 'RESULTADOS (todo se deshizo):%', r;
end $t$;
