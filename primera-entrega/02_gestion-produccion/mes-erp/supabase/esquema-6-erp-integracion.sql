-- Lácteos Altos de Teusacá · sexta parte: ERP del cliente, personal e integración ISA-95 con el MES
-- Se ejecuta después de las partes 1 a 5, una sola vez, en Supabase → SQL Editor → Run.
--
-- Punto de partida (documento ISA-95 de la empresa base, 01_transformacion-digital/arquitectura-isa95/):
-- la empresa ya tiene un ERP comercial (Siesa Enterprise) con pedidos, compras, pago de leche, inventarios,
-- facturación electrónica, nómina y contabilidad; no tiene MES ni conexión entre la planta y el ERP, y el mismo
-- dato se digita tres veces. Aquí se representa ese ERP con sus datos maestros y transacciones (simulado: no es el
-- Siesa real) y se agrega la integración ISA-95 (IEC 62264) que entrega Mekvra: el ERP manda las órdenes al MES
-- (ProductionSchedule) y el personal (Personnel); el MES devuelve la producción real, los consumos y los lotes
-- liberados (ProductionPerformance, MaterialLot). Cada intercambio queda registrado en la tabla integracion.
--
-- También alinea los códigos de las máquinas del MES con el modelo físico ISA-88 del repositorio.
-- Personal, clientes y proveedores son ficticios. Todo lo que genera la pasarela queda con origen = 'Simulación'.

-- ================================================================ 1 · máquinas con los códigos del modelo físico
update public.ordenes set maquina = null where maquina is not null;
delete from public.maquinas where codigo not in ('U111', 'U201', 'U202', 'U211', 'U215', 'U216', 'U311', 'U312', 'U313', 'U341');
insert into public.maquinas (codigo, nombre, linea, etapa, posicion) values
  ('U122', 'Pasteurizador HTST', 'Recepción', 'Pasteurización', 2),
  ('U342', 'Envolvedora de estibas', 'Yogurts', 'Fin de línea', 11),
  ('U221A', 'Tina quesera A', 'Quesos', 'Cuajado', 1),
  ('U221B', 'Tina quesera B', 'Quesos', 'Cuajado', 2),
  ('U221C', 'Tina quesera C', 'Quesos', 'Cuajado', 3),
  ('U223', 'Hiladora-moldeadora', 'Quesos', 'Hilado', 4),
  ('U321', 'Empacadora al vacío', 'Quesos', 'Empaque', 5),
  ('U232', 'Planta UHT', 'Leche UHT', 'Esterilización', 1),
  ('U331', 'Envasadora aséptica', 'Leche UHT', 'Envasado', 2)
on conflict (codigo) do nothing;
update public.maquinas set nombre = 'Recepción de leche (U111/U112)' where codigo = 'U111';
update public.maquinas set nombre = 'Llenadora de potes (griego)' where codigo = 'U313';
update public.maquinas set nombre = 'Paletizado', etapa = 'Fin de línea', posicion = 10 where codigo = 'U341';

insert into public.sim_maquina (codigo, mtbf, mttr, senales, kw, gas_m3h, agua_m3h) values
  ('U122', 2200, 25, '[{"n":"Temperatura","u":"°C","sp":75.0,"r":0.25,"rep":24},{"n":"Caudal","u":"L/h","sp":18500,"r":250,"rep":0}]', 30, 22, 1.5),
  ('U342', 1500, 10, '[{"n":"Velocidad","u":"estibas/h","sp":14,"r":0.8,"rep":0}]', 3, 0, 0),
  ('U221A', 4000, 25, '[{"n":"Temperatura","u":"°C","sp":33,"r":0.3,"rep":18}]', 7.5, 3, 0.4),
  ('U221B', 4000, 25, '[{"n":"Temperatura","u":"°C","sp":33,"r":0.3,"rep":18}]', 7.5, 3, 0.4),
  ('U221C', 4000, 25, '[{"n":"Temperatura","u":"°C","sp":33,"r":0.3,"rep":18}]', 7.5, 3, 0.4),
  ('U223', 900, 20, '[{"n":"Temperatura","u":"°C","sp":78,"r":0.7,"rep":30}]', 30, 10, 1.2),
  ('U321', 700, 15, '[{"n":"Velocidad","u":"und/min","sp":30,"r":1.2,"rep":0}]', 11, 0, 0.1),
  ('U232', 1800, 30, '[{"n":"Temperatura","u":"°C","sp":137.5,"r":0.4,"rep":30},{"n":"Presión","u":"bar","sp":4.2,"r":0.08,"rep":1}]', 55, 38, 2.0),
  ('U331', 600, 15, '[{"n":"Velocidad","u":"env/min","sp":110,"r":2.5,"rep":0}]', 30, 0, 0.4)
on conflict (codigo) do update set mtbf = excluded.mtbf, mttr = excluded.mttr, senales = excluded.senales,
  kw = excluded.kw, gas_m3h = excluded.gas_m3h, agua_m3h = excluded.agua_m3h;
update public.sim_maquina set senales = '[{"n":"Velocidad","u":"estibas/h","sp":14,"r":0.8,"rep":0}]' where codigo = 'U341';
update public.sim_maquina set senales = '[{"n":"Caudal","u":"L/h","sp":32000,"r":500,"rep":0},{"n":"Temperatura","u":"°C","sp":4.0,"r":0.15,"rep":6}]' where codigo = 'U111';

-- ================================================================ 2 · usuarios: empresa, roles y acceso
alter table public.perfiles add column if not exists empresa text not null default 'Lácteos Altos de Teusacá';
alter table public.perfiles add column if not exists empleado bigint;
alter table public.perfiles add column if not exists activo boolean not null default true;
alter table public.perfiles alter column pleno set default false;
-- quienes existen hoy son el equipo de Mekvra (integrador), con acceso total
update public.perfiles set empresa = 'Mekvra', pleno = true where empleado is null;

alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check check (rol in (
  'Operario', 'Supervisor', 'Calidad', 'Mantenimiento', 'Jefe de planta',
  'Planeación', 'Gerencia', 'Comercial', 'Compras', 'Finanzas', 'Talento humano', 'Administrador'));

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select case when not activo then '' when pleno then 'Administrador' else rol end
                   from public.perfiles where id = auth.uid()), '')
$$;

create or replace function public.rol_en(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'Administrador' or public.mi_rol() = any (roles)
$$;

create or replace function public.nuevo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre, rol, empresa, empleado, pleno)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'nombre', split_part(new.email, '@', 1)),
          coalesce(new.raw_user_meta_data ->> 'rol', 'Operario'),
          coalesce(new.raw_user_meta_data ->> 'empresa', 'Lácteos Altos de Teusacá'),
          nullif(new.raw_user_meta_data ->> 'empleado', '')::bigint,
          coalesce((new.raw_user_meta_data ->> 'pleno')::boolean, false));
  return new;
end $$;

-- los del equipo creados con crear_usuario (parte 5) quedan como integradores
create or replace function public.crear_usuario(usuario text, nombre text, rol text, clave text default null)
returns text language plpgsql security definer set search_path = public, extensions, auth as $$
declare uid uuid := gen_random_uuid(); correo text := lower(trim(usuario)) || '@mekvra.test';
begin
  clave := coalesce(clave, lower(trim(usuario)) || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0'));
  if length(clave) < 6 then raise exception 'La clave debe tener al menos 6 caracteres'; end if;
  if exists (select 1 from auth.users where email = correo) then raise exception 'Ya existe el usuario %', usuario; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', correo,
          crypt(clave, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
          jsonb_build_object('nombre', nombre, 'rol', rol, 'empresa', 'Mekvra', 'pleno', true), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', correo, 'email_verified', true),
          'email', now(), now(), now());
  return format('usuario: %s   ·   clave: %s   ·   %s (%s)', initcap(trim(usuario)), clave, nombre, rol);
end $$;
revoke execute on function public.crear_usuario(text, text, text, text) from public, anon, authenticated;

-- ================================================================ 3 · ERP: datos maestros
create table if not exists public.presentaciones (
  codigo text primary key,
  producto text not null,
  nombre text not null,
  unidades_caja int not null,
  l_por_caja numeric not null,   -- litros de producto por caja (quesos: litros de leche equivalentes)
  orden int not null default 0
);
insert into public.presentaciones (codigo, producto, nombre, unidades_caja, l_por_caja, orden) values
  ('YF150', 'YF · Yogurt con fresa', 'Vaso 150 g', 24, 3.6, 1),
  ('YF1000', 'YF · Yogurt con fresa', 'Botella 1 kg', 12, 12, 2),
  ('YF1750', 'YF · Yogurt con fresa', 'Botella 1,75 kg', 6, 10.5, 3),
  ('YN200', 'YN · Yogurt natural', 'Vaso 200 g', 24, 4.8, 4),
  ('YN1000', 'YN · Yogurt natural', 'Botella 1 kg', 12, 12, 5),
  ('YG150', 'YG · Yogurt griego', 'Vaso 150 g', 24, 3.6, 6),
  ('YG500', 'YG · Yogurt griego', 'Pote 500 g', 12, 6, 7),
  ('QM500', 'QM · Mozzarella', 'Bloque 500 g', 12, 60, 8),
  ('QQ500', 'QQ · Quesillo', 'Bloque 500 g', 12, 48, 9),
  ('QD400', 'QD · Doble crema', 'Bloque 400 g', 12, 43.2, 10),
  ('LE1000', 'LE · Leche entera', 'Caja 1 L', 12, 12, 11),
  ('LD1000', 'LD · Leche descremada', 'Caja 1 L', 12, 12, 12),
  ('LC200', 'LC · Leche con chocolate', 'Caja 200 mL', 24, 4.8, 13)
on conflict (codigo) do nothing;

create table if not exists public.clientes (
  codigo text primary key,
  nombre text not null,
  ciudad text not null,
  canal text not null
);
insert into public.clientes (codigo, nombre, ciudad, canal) values
  ('CL-01', 'Supermercados La Sabana', 'Bogotá', 'Autoservicio'),
  ('CL-02', 'Almacenes El Mirador', 'Chía', 'Autoservicio'),
  ('CL-03', 'Distribuidora Andina de Alimentos', 'Bogotá', 'Distribuidor'),
  ('CL-04', 'Distribuciones Guasca', 'Guasca', 'Distribuidor'),
  ('CL-05', 'Red de Tiendas Don Pacho', 'Zipaquirá', 'Tienda a tienda'),
  ('CL-06', 'Casino Institucional Sabana Norte', 'Cajicá', 'Institucional'),
  ('CL-07', 'Hoteles Montecielo', 'Bogotá', 'Hoteles y restaurantes'),
  ('CL-08', 'Colegio Campestre Los Nogales del Norte', 'Sopó', 'Institucional'),
  ('CL-09', 'Mercaya Express', 'Bogotá', 'Autoservicio'),
  ('CL-10', 'Panadería y Café La Colina', 'Tocancipá', 'Hoteles y restaurantes')
on conflict (codigo) do nothing;

create table if not exists public.proveedores (
  codigo text primary key,
  nombre text not null,
  tipo text not null,
  ciudad text not null
);
insert into public.proveedores (codigo, nombre, tipo, ciudad) values
  ('PL-01', 'Hacienda El Rosal', 'Leche cruda', 'Sopó'),
  ('PL-02', 'Finca La Esperanza', 'Leche cruda', 'Guatavita'),
  ('PL-03', 'Lechería San Isidro', 'Leche cruda', 'Tocancipá'),
  ('PL-04', 'Hacienda Teusacá', 'Leche cruda', 'La Calera'),
  ('PL-05', 'Cooperativa La Calera', 'Leche cruda', 'La Calera'),
  ('PL-06', 'Finca Los Alpes', 'Leche cruda', 'Guasca'),
  ('PI-01', 'Ingredientes Lácteos de Colombia', 'Insumos', 'Bogotá'),
  ('PI-02', 'Dulces y Azúcares del Centro', 'Insumos', 'Bogotá'),
  ('PI-03', 'Frutas de la Sabana', 'Insumos', 'Chía'),
  ('PI-04', 'Salinas del Norte', 'Insumos', 'Zipaquirá'),
  ('PE-01', 'Empaques Andinos', 'Empaques', 'Funza'),
  ('PE-02', 'Plásticos Cundinamarca', 'Empaques', 'Mosquera'),
  ('PE-03', 'Envases Asépticos del Norte', 'Empaques', 'Tocancipá'),
  ('PE-04', 'Cartones del Centro', 'Empaques', 'Bogotá'),
  ('PQ-01', 'Químicos Industriales de la Sabana', 'Químicos', 'Cota')
on conflict (codigo) do nothing;

create table if not exists public.materiales (
  codigo text primary key,
  nombre text not null,
  tipo text not null check (tipo in ('Materia prima', 'Insumo', 'Empaque', 'Químico', 'Producto terminado')),
  unidad text not null,
  stock numeric not null default 0,
  stock_inicial numeric not null default 0,
  minimo numeric not null default 0,
  costo numeric not null default 0,      -- COP por unidad (supuesto)
  proveedor text not null default '',
  orden int not null default 0
);
insert into public.materiales (codigo, nombre, tipo, unidad, stock_inicial, minimo, costo, proveedor, orden) values
  ('MP-LC', 'Leche cruda en silos', 'Materia prima', 'L', 180000, 90000, 1950, '', 1),
  ('MP-LP', 'Leche en polvo', 'Insumo', 'kg', 6000, 2500, 14500, 'PI-01', 2),
  ('MP-CU', 'Cultivos lácticos', 'Insumo', 'dosis', 300, 100, 85000, 'PI-01', 3),
  ('MP-CJ', 'Cuajo', 'Insumo', 'L', 120, 40, 98000, 'PI-01', 4),
  ('MP-AZ', 'Azúcar', 'Insumo', 'kg', 18000, 6000, 3900, 'PI-02', 5),
  ('MP-CA', 'Cacao en polvo', 'Insumo', 'kg', 1500, 600, 26000, 'PI-02', 6),
  ('MP-FR', 'Preparado de fresa', 'Insumo', 'kg', 9000, 4000, 9800, 'PI-03', 7),
  ('MP-SA', 'Sal', 'Insumo', 'kg', 4000, 1500, 1300, 'PI-04', 8),
  ('EM-VA', 'Vasos PP preformados', 'Empaque', 'u', 600000, 250000, 95, 'PE-01', 10),
  ('EM-FO', 'Tapas foil termosellables', 'Empaque', 'u', 600000, 250000, 38, 'PE-01', 11),
  ('EM-PO', 'Potes PP 500 g', 'Empaque', 'u', 30000, 12000, 310, 'PE-01', 12),
  ('EM-BO', 'Botellas PEAD con tapa', 'Empaque', 'u', 60000, 25000, 520, 'PE-02', 13),
  ('EM-BV', 'Bolsas para empaque al vacío', 'Empaque', 'u', 40000, 15000, 160, 'PE-02', 14),
  ('EM-FI', 'Film estirable', 'Empaque', 'kg', 900, 300, 11500, 'PE-02', 15),
  ('EM-AS', 'Envase aséptico 1 L', 'Empaque', 'u', 300000, 120000, 410, 'PE-03', 16),
  ('EM-AP', 'Envase aséptico 200 mL', 'Empaque', 'u', 200000, 80000, 230, 'PE-03', 17),
  ('EM-CJ', 'Cajas de cartón corrugado', 'Empaque', 'u', 40000, 15000, 1150, 'PE-04', 18),
  ('QC-NA', 'Soda cáustica (CIP)', 'Químico', 'kg', 3000, 1000, 4200, 'PQ-01', 20),
  ('QC-AN', 'Ácido nítrico (CIP)', 'Químico', 'kg', 1500, 500, 6100, 'PQ-01', 21),
  ('PT-YF', 'YF · Yogurt con fresa', 'Producto terminado', 'L', 25000, 12000, 3450, '', 30),
  ('PT-YN', 'YN · Yogurt natural', 'Producto terminado', 'L', 18000, 9000, 2950, '', 31),
  ('PT-YG', 'YG · Yogurt griego', 'Producto terminado', 'L', 6000, 3000, 6750, '', 32),
  ('PT-QM', 'QM · Mozzarella', 'Producto terminado', 'L', 30000, 15000, 2170, '', 33),
  ('PT-QQ', 'QQ · Quesillo', 'Producto terminado', 'L', 20000, 10000, 2170, '', 34),
  ('PT-QD', 'QD · Doble crema', 'Producto terminado', 'L', 18000, 9000, 2170, '', 35),
  ('PT-LE', 'LE · Leche entera', 'Producto terminado', 'L', 30000, 15000, 2700, '', 36),
  ('PT-LD', 'LD · Leche descremada', 'Producto terminado', 'L', 12000, 6000, 2700, '', 37),
  ('PT-LC', 'LC · Leche con chocolate', 'Producto terminado', 'L', 9000, 4500, 3050, '', 38)
on conflict (codigo) do nothing;
update public.materiales set stock = stock_inicial where stock = 0;

-- lista de materiales (BOM) por litro de producto; quesos por litro de leche
create table if not exists public.lista_materiales (
  producto text not null,
  material text not null references public.materiales (codigo) on delete cascade,
  por_litro numeric not null,
  primary key (producto, material)
);
insert into public.lista_materiales (producto, material, por_litro) values
  ('YF', 'MP-LC', 1.05), ('YF', 'MP-LP', 0.015), ('YF', 'MP-AZ', 0.08), ('YF', 'MP-FR', 0.12), ('YF', 'MP-CU', 0.001),
  ('YF', 'EM-VA', 3.0), ('YF', 'EM-FO', 3.0), ('YF', 'EM-BO', 0.25), ('YF', 'EM-CJ', 0.15), ('YF', 'EM-FI', 0.001),
  ('YN', 'MP-LC', 1.05), ('YN', 'MP-LP', 0.015), ('YN', 'MP-CU', 0.001),
  ('YN', 'EM-VA', 2.0), ('YN', 'EM-FO', 2.0), ('YN', 'EM-BO', 0.5), ('YN', 'EM-CJ', 0.12), ('YN', 'EM-FI', 0.001),
  ('YG', 'MP-LC', 3.0), ('YG', 'MP-CU', 0.001),
  ('YG', 'EM-VA', 2.4), ('YG', 'EM-PO', 0.8), ('YG', 'EM-FO', 3.2), ('YG', 'EM-CJ', 0.2), ('YG', 'EM-FI', 0.001),
  ('QM', 'MP-LC', 1.0), ('QM', 'MP-CJ', 0.0003), ('QM', 'MP-SA', 0.002), ('QM', 'EM-BV', 0.2), ('QM', 'EM-CJ', 0.017),
  ('QQ', 'MP-LC', 1.0), ('QQ', 'MP-CJ', 0.0003), ('QQ', 'MP-SA', 0.003), ('QQ', 'EM-BV', 0.25), ('QQ', 'EM-CJ', 0.021),
  ('QD', 'MP-LC', 1.0), ('QD', 'MP-CJ', 0.0003), ('QD', 'MP-SA', 0.002), ('QD', 'EM-BV', 0.28), ('QD', 'EM-CJ', 0.023),
  ('LE', 'MP-LC', 1.0), ('LE', 'EM-AS', 1.0), ('LE', 'EM-CJ', 0.083), ('LE', 'EM-FI', 0.001),
  ('LD', 'MP-LC', 1.05), ('LD', 'EM-AS', 1.0), ('LD', 'EM-CJ', 0.083), ('LD', 'EM-FI', 0.001),
  ('LC', 'MP-LC', 0.92), ('LC', 'MP-AZ', 0.06), ('LC', 'MP-CA', 0.015), ('LC', 'EM-AP', 5.0), ('LC', 'EM-CJ', 0.21)
on conflict (producto, material) do nothing;

-- personal (Talento humano en el ERP; el MES lo recibe como Personnel)
create table if not exists public.empleados (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  codigo text not null unique,
  nombre text not null,
  cargo text not null,
  area text not null,
  rol_sugerido text not null default 'Operario',
  linea text not null default '',
  puesto text not null default '',
  turno text not null default 'Administrativo' check (turno in ('Mañana', 'Tarde', 'Noche', 'Administrativo')),
  ingreso date not null default current_date,
  estado text not null default 'Activo' check (estado in ('Activo', 'Vacaciones', 'Incapacidad', 'Retirado'))
);
create table if not exists public.competencias (
  id bigint generated always as identity primary key,
  empleado bigint not null references public.empleados (id) on delete cascade,
  competencia text not null,
  vence date not null,
  unique (empleado, competencia)
);
create table if not exists public.nomina (
  empleado bigint primary key references public.empleados (id) on delete cascade,
  salario numeric not null check (salario > 0)
);
alter table public.perfiles drop constraint if exists perfiles_empleado_fkey;
alter table public.perfiles add constraint perfiles_empleado_fkey foreign key (empleado) references public.empleados (id) on delete set null;

-- ================================================================ 4 · ERP: transacciones
create sequence if not exists public.factura_seq;

create table if not exists public.pedidos (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  autor uuid default auth.uid() references auth.users (id),
  codigo text not null unique,
  cliente text not null references public.clientes (codigo),
  presentacion text not null references public.presentaciones (codigo),
  producto text not null,
  cajas int not null check (cajas > 0),
  litros numeric not null check (litros > 0),
  valor numeric not null default 0,
  entrega date not null,
  estado text not null default 'Recibido' check (estado in
    ('Recibido', 'Confirmado', 'En producción', 'Listo para despacho', 'Despachado', 'Facturado', 'Anulado')),
  orden text not null default '',
  factura text not null default '',
  despachado timestamptz,
  actualizado timestamptz not null default now(),
  origen text not null default 'Manual'
);
create index if not exists pedidos_estado on public.pedidos (estado);

create table if not exists public.compras (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  autor uuid default auth.uid() references auth.users (id),
  codigo text not null unique,
  proveedor text not null references public.proveedores (codigo),
  material text not null references public.materiales (codigo),
  cantidad numeric not null check (cantidad > 0),
  valor numeric not null default 0,
  entrega date not null default current_date + 1,
  estado text not null default 'Solicitada' check (estado in ('Solicitada', 'Aprobada', 'Recibida', 'Anulada')),
  actualizado timestamptz not null default now(),
  origen text not null default 'Manual'
);

create table if not exists public.movimientos (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  material text not null references public.materiales (codigo) on delete cascade,
  tipo text not null check (tipo in ('Entrada', 'Salida', 'Ajuste')),
  cantidad numeric not null,
  saldo numeric,
  documento text not null default '',
  detalle text not null default '',
  origen text not null default 'Manual'
);
create index if not exists movimientos_creado on public.movimientos (creado desc);

create table if not exists public.integracion (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  sentido text not null check (sentido in ('ERP → MES', 'MES → ERP')),
  mensaje text not null,
  objeto text not null default '',
  resumen text not null default '',
  detalle jsonb not null default '{}',
  origen text not null default 'Manual'
);
create index if not exists integracion_creado on public.integracion (creado desc);

-- ================================================================ 5 · reglas de negocio e integración (disparadores)
create or replace function public.erp_origen() returns text
language sql stable as $$ select coalesce(nullif(current_setting('app.origen', true), ''), 'Manual') $$;

create or replace function public.erp_mov(mat text, cant numeric, tipo text, doc text, det text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if cant = 0 then return; end if;
  insert into movimientos (creado, material, tipo, cantidad, documento, detalle, origen)
  values (sim_reloj(), mat, tipo, round(cant, 3), doc, det, erp_origen());
end $$;

create or replace function public.erp_msg(sentido text, mensaje text, objeto text, resumen text, detalle jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into integracion (creado, sentido, mensaje, objeto, resumen, detalle, origen)
  values (sim_reloj(), sentido, mensaje, objeto, resumen, detalle, erp_origen());
end $$;

-- saldo del kardex
create or replace function public.mov_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update materiales set stock = greatest(0, stock + new.cantidad) where codigo = new.material returning stock into new.saldo;
  return new;
end $$;
drop trigger if exists mov_antes on public.movimientos;
create trigger mov_antes before insert on public.movimientos for each row execute function public.mov_antes();

-- recepción de leche (MES, tronco común) → inventario y pago de leche en el ERP
create or replace function public.recepcion_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'Aceptada' then
    perform erp_mov('MP-LC', new.litros, 'Entrada', new.codigo, new.proveedor);
  end if;
  perform erp_msg('MES → ERP', 'MaterialLot', new.codigo,
    format('Cisterna %s de %s: %s L, grasa %s %%, antibióticos %s → %s', new.codigo, new.proveedor,
           to_char(new.litros, 'FM999G999'), new.grasa, lower(new.antibioticos), lower(new.estado)),
    jsonb_build_object('tipo', 'Recepción', 'litros', new.litros, 'grasa', new.grasa, 'acidez', new.acidez, 'estado', new.estado));
  return null;
end $$;
drop trigger if exists recepcion_despues on public.recepciones;
create trigger recepcion_despues after insert on public.recepciones for each row execute function public.recepcion_despues();

-- lote creado en el MES → consumos según la lista de materiales; liberado → entra a producto terminado
create or replace function public.lote_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare b record; pre text := left(new.producto, 2);
begin
  if tg_op = 'INSERT' then
    for b in select * from lista_materiales where producto = pre loop
      perform erp_mov(b.material, -new.litros * b.por_litro, 'Salida', new.codigo, 'Consumo del lote · orden ' || coalesce(nullif(new.orden, ''), '—'));
    end loop;
    perform erp_msg('MES → ERP', 'ProductionPerformance', new.codigo,
      format('Lote %s: %s L de %s y sus consumos (orden %s)', new.codigo, to_char(new.litros, 'FM999G999'),
             split_part(new.producto, ' · ', 2), coalesce(nullif(new.orden, ''), '—')),
      jsonb_build_object('litros', new.litros, 'orden', new.orden, 'producto', new.producto));
  elsif new.estado is distinct from old.estado and new.estado in ('Liberado', 'Retenido') then
    if new.estado = 'Liberado' then
      perform erp_mov('PT-' || pre, new.litros, 'Entrada', new.codigo, 'Lote liberado por calidad');
    end if;
    perform erp_msg('MES → ERP', 'MaterialLot', new.codigo,
      format('Lote %s %s: %s', new.codigo, lower(new.estado),
             case when new.estado = 'Liberado' then to_char(new.litros, 'FM999G999') || ' L disponibles para la venta'
                  else 'bloqueado, no se puede despachar' end),
      jsonb_build_object('estado', new.estado, 'litros', new.litros));
  end if;
  return null;
end $$;
drop trigger if exists lote_despues on public.lotes;
create trigger lote_despues after insert or update of estado on public.lotes for each row execute function public.lote_despues();

-- orden de producción: el ERP la libera al MES; el MES devuelve la producción real
create or replace function public.orden_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'Liberada' and (tg_op = 'INSERT' or old.estado is distinct from 'Liberada') then
    perform erp_msg('ERP → MES', 'ProductionSchedule', new.codigo,
      format('Orden %s: %s L de %s, %s, turno %s, prioridad %s', new.codigo, to_char(new.litros_plan, 'FM999G999'),
             split_part(new.producto, ' · ', 2), new.linea, lower(new.turno), lower(new.prioridad)),
      jsonb_build_object('litros_plan', new.litros_plan, 'linea', new.linea, 'producto', new.producto, 'fecha', new.fecha));
  elsif tg_op = 'UPDATE' and new.estado is distinct from old.estado and new.estado in ('En ejecución', 'Terminada') then
    perform erp_msg('MES → ERP', 'ProductionPerformance', new.codigo,
      case when new.estado = 'En ejecución' then format('Orden %s iniciada en %s', new.codigo, coalesce(new.maquina, '—'))
           else format('Orden %s terminada: %s de %s L (%s %%)', new.codigo, to_char(new.litros_real, 'FM999G999'),
                       to_char(new.litros_plan, 'FM999G999'), round(100 * new.litros_real / nullif(new.litros_plan, 0))) end,
      jsonb_build_object('estado', new.estado, 'litros_real', new.litros_real, 'maquina', new.maquina));
  end if;
  return null;
end $$;
drop trigger if exists orden_despues on public.ordenes;
create trigger orden_despues after insert or update of estado on public.ordenes for each row execute function public.orden_despues();

-- pedidos: fecha del último cambio y salida de producto terminado al despachar
create or replace function public.pedido_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then new.actualizado := sim_reloj(); end if;
  if new.estado = 'Despachado' and (tg_op = 'INSERT' or old.estado is distinct from 'Despachado') then new.despachado := sim_reloj(); end if;
  if new.estado = 'Facturado' and new.factura = '' then new.factura := 'FE-' || lpad(nextval('factura_seq')::text, 6, '0'); end if;
  return new;
end $$;
drop trigger if exists pedido_antes on public.pedidos;
create trigger pedido_antes before insert or update on public.pedidos for each row execute function public.pedido_antes();

create or replace function public.pedido_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'Despachado' and old.estado is distinct from 'Despachado' then
    perform erp_mov('PT-' || left(new.producto, 2), -new.litros, 'Salida', new.codigo, 'Despacho a ' || new.cliente);
  end if;
  return null;
end $$;
drop trigger if exists pedido_despues on public.pedidos;
create trigger pedido_despues after update of estado on public.pedidos for each row execute function public.pedido_despues();

-- compras: entrada al recibir
create or replace function public.compra_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.estado is distinct from old.estado then new.actualizado := sim_reloj(); end if;
  return new;
end $$;
drop trigger if exists compra_antes on public.compras;
create trigger compra_antes before insert or update on public.compras for each row execute function public.compra_antes();

create or replace function public.compra_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'Recibida' and old.estado is distinct from 'Recibida' then
    perform erp_mov(new.material, new.cantidad, 'Entrada', new.codigo, (select nombre from proveedores where codigo = new.proveedor));
  end if;
  return null;
end $$;
drop trigger if exists compra_despues on public.compras;
create trigger compra_despues after update of estado on public.compras for each row execute function public.compra_despues();

-- cada limpieza CIP gasta químicos
create or replace function public.cip_consumo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.causa = 'Limpieza CIP' then
    perform erp_mov('QC-NA', -6, 'Salida', new.maquina, 'Limpieza CIP');
    perform erp_mov('QC-AN', -3, 'Salida', new.maquina, 'Limpieza CIP');
  end if;
  return null;
end $$;
drop trigger if exists cip_consumo on public.eventos_maquina;
create trigger cip_consumo after insert on public.eventos_maquina for each row execute function public.cip_consumo();

-- personal: Talento humano (ERP) → MES
create or replace function public.empleado_despues() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.puesto is distinct from old.puesto or new.estado is distinct from old.estado or new.turno is distinct from old.turno then
    perform erp_msg('ERP → MES', 'Personnel', new.codigo,
      format('%s · %s · turno %s%s · %s', new.nombre, new.cargo, lower(new.turno),
             case when new.puesto <> '' then ' · puesto ' || new.puesto else '' end, lower(new.estado)),
      jsonb_build_object('cargo', new.cargo, 'turno', new.turno, 'puesto', new.puesto, 'estado', new.estado));
  end if;
  return null;
end $$;
drop trigger if exists empleado_despues on public.empleados;
create trigger empleado_despues after insert or update on public.empleados for each row execute function public.empleado_despues();

-- ================================================================ 6 · personal ficticio de la planta
select set_config('app.origen', 'Simulación', false);
insert into public.empleados (codigo, nombre, cargo, area, rol_sugerido, linea, puesto, turno, ingreso, estado) values
  ('LAT-001', 'Sergio Cárdenas Quintero', 'Supervisor de producción', 'Producción', 'Supervisor', '', '', 'Mañana', '2022-05-03'::date, 'Activo'),
  ('LAT-002', 'Carlos Pulido Melo', 'Analista de calidad', 'Calidad', 'Calidad', '', '', 'Mañana', '2021-11-13'::date, 'Activo'),
  ('LAT-003', 'Sandra Jiménez Hernández', 'Técnico de mantenimiento', 'Mantenimiento', 'Mantenimiento', '', '', 'Mañana', '2013-04-07'::date, 'Activo'),
  ('LAT-004', 'Gloria Castiblanco Chaparro', 'Operario de recepción de leche', 'Producción', 'Operario', 'Recepción', 'U111', 'Mañana', '2019-08-18'::date, 'Activo'),
  ('LAT-005', 'Andrea Velandia Jiménez', 'Operario de pasteurización', 'Producción', 'Operario', 'Recepción', 'U122', 'Mañana', '2024-12-06'::date, 'Activo'),
  ('LAT-006', 'Orlando Castiblanco Rodríguez', 'Operario de preparación', 'Producción', 'Operario', 'Yogurts', 'U201', 'Mañana', '2026-03-09'::date, 'Activo'),
  ('LAT-007', 'Paola Jiménez Hernández', 'Operario de fermentación', 'Producción', 'Operario', 'Yogurts', 'U211', 'Mañana', '2012-04-05'::date, 'Activo'),
  ('LAT-008', 'Óscar Romero Fonseca', 'Operario de llenado de vasos', 'Producción', 'Operario', 'Yogurts', 'U311', 'Mañana', '2025-07-22'::date, 'Vacaciones'),
  ('LAT-009', 'Diego Romero Sarmiento', 'Operario de llenado de botellas', 'Producción', 'Operario', 'Yogurts', 'U312', 'Mañana', '2024-09-13'::date, 'Activo'),
  ('LAT-010', 'Rodrigo Triana Prieto', 'Operario de llenado de griego', 'Producción', 'Operario', 'Yogurts', 'U313', 'Mañana', '2013-08-27'::date, 'Activo'),
  ('LAT-011', 'Jorge Jiménez Bermúdez', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Mañana', '2020-06-24'::date, 'Activo'),
  ('LAT-012', 'Ángela Ladino Torres', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Mañana', '2012-04-11'::date, 'Activo'),
  ('LAT-013', 'Fernando Romero Suárez', 'Operario de quesería', 'Producción', 'Operario', 'Quesos', 'U221', 'Mañana', '2024-12-28'::date, 'Activo'),
  ('LAT-014', 'Rodrigo Rodríguez Bohórquez', 'Operario de hilado', 'Producción', 'Operario', 'Quesos', 'U223', 'Mañana', '2012-04-26'::date, 'Activo'),
  ('LAT-015', 'Óscar Fonseca Barrera', 'Operario de empaque de quesos', 'Producción', 'Operario', 'Quesos', 'U321', 'Mañana', '2024-03-19'::date, 'Activo'),
  ('LAT-016', 'Iván Hernández Guerrero', 'Operario de planta UHT', 'Producción', 'Operario', 'Leche UHT', 'U232', 'Mañana', '2017-09-28'::date, 'Activo'),
  ('LAT-017', 'Ximena Quintero Bohórquez', 'Operario de envasado aséptico', 'Producción', 'Operario', 'Leche UHT', 'U331', 'Mañana', '2021-05-28'::date, 'Activo'),
  ('LAT-018', 'Camilo Melo Gómez', 'Montacarguista', 'Logística', 'Operario', '', 'Bodega', 'Mañana', '2022-01-23'::date, 'Activo'),
  ('LAT-019', 'Fernando Pinzón Guerrero', 'Supervisor de producción', 'Producción', 'Supervisor', '', '', 'Tarde', '2019-02-26'::date, 'Activo'),
  ('LAT-020', 'Felipe Cárdenas Hernández', 'Analista de calidad', 'Calidad', 'Calidad', '', '', 'Tarde', '2015-03-02'::date, 'Activo'),
  ('LAT-021', 'Raúl Sánchez Gómez', 'Técnico de mantenimiento', 'Mantenimiento', 'Mantenimiento', '', '', 'Tarde', '2021-01-23'::date, 'Activo'),
  ('LAT-022', 'Viviana Rodríguez Umaña', 'Operario de recepción de leche', 'Producción', 'Operario', 'Recepción', 'U111', 'Tarde', '2026-06-20'::date, 'Activo'),
  ('LAT-023', 'Germán Martínez Barrera', 'Operario de pasteurización', 'Producción', 'Operario', 'Recepción', 'U122', 'Tarde', '2024-11-06'::date, 'Activo'),
  ('LAT-024', 'Diego Cruz Villamil', 'Operario de preparación', 'Producción', 'Operario', 'Yogurts', 'U201', 'Tarde', '2013-03-21'::date, 'Activo'),
  ('LAT-025', 'Fabián Roa Riaño', 'Operario de fermentación', 'Producción', 'Operario', 'Yogurts', 'U211', 'Tarde', '2025-02-11'::date, 'Activo'),
  ('LAT-026', 'Carolina Roa Prieto', 'Operario de llenado de vasos', 'Producción', 'Operario', 'Yogurts', 'U311', 'Tarde', '2023-12-10'::date, 'Activo'),
  ('LAT-027', 'Sandra Prieto Quintero', 'Operario de llenado de botellas', 'Producción', 'Operario', 'Yogurts', 'U312', 'Tarde', '2024-08-12'::date, 'Vacaciones'),
  ('LAT-028', 'Nelson Melo Roa', 'Operario de llenado de griego', 'Producción', 'Operario', 'Yogurts', 'U313', 'Tarde', '2019-09-27'::date, 'Activo'),
  ('LAT-029', 'Raúl Rojas Moreno', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Tarde', '2014-02-07'::date, 'Activo'),
  ('LAT-030', 'Patricia Ladino Villamil', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Tarde', '2026-02-14'::date, 'Activo'),
  ('LAT-031', 'Gustavo Acosta Murcia', 'Operario de quesería', 'Producción', 'Operario', 'Quesos', 'U221', 'Tarde', '2021-08-18'::date, 'Activo'),
  ('LAT-032', 'Jorge Prieto Sánchez', 'Operario de hilado', 'Producción', 'Operario', 'Quesos', 'U223', 'Tarde', '2018-05-24'::date, 'Activo'),
  ('LAT-033', 'Adriana Ladino Moreno', 'Operario de empaque de quesos', 'Producción', 'Operario', 'Quesos', 'U321', 'Tarde', '2024-04-06'::date, 'Activo'),
  ('LAT-034', 'Camila Acosta Melo', 'Operario de planta UHT', 'Producción', 'Operario', 'Leche UHT', 'U232', 'Tarde', '2020-09-21'::date, 'Activo'),
  ('LAT-035', 'Orlando Triana Melo', 'Operario de envasado aséptico', 'Producción', 'Operario', 'Leche UHT', 'U331', 'Tarde', '2019-04-10'::date, 'Activo'),
  ('LAT-036', 'Camila Ladino Bohórquez', 'Montacarguista', 'Logística', 'Operario', '', 'Bodega', 'Tarde', '2022-01-16'::date, 'Activo'),
  ('LAT-037', 'Andrés Triana Gómez', 'Supervisor de producción', 'Producción', 'Supervisor', '', '', 'Noche', '2019-08-02'::date, 'Activo'),
  ('LAT-038', 'Adriana Garzón Salamanca', 'Analista de calidad', 'Calidad', 'Calidad', '', '', 'Noche', '2024-03-06'::date, 'Activo'),
  ('LAT-039', 'Rodrigo Sarmiento Chaparro', 'Técnico de mantenimiento', 'Mantenimiento', 'Mantenimiento', '', '', 'Noche', '2020-11-18'::date, 'Activo'),
  ('LAT-040', 'Nelson Gómez Rodríguez', 'Operario de recepción de leche', 'Producción', 'Operario', 'Recepción', 'U111', 'Noche', '2022-12-23'::date, 'Activo'),
  ('LAT-041', 'Viviana Pulido Tovar', 'Operario de pasteurización', 'Producción', 'Operario', 'Recepción', 'U122', 'Noche', '2012-09-19'::date, 'Activo'),
  ('LAT-042', 'Liliana Ladino Martínez', 'Operario de preparación', 'Producción', 'Operario', 'Yogurts', 'U201', 'Noche', '2019-02-17'::date, 'Activo'),
  ('LAT-043', 'Óscar Ramírez Sarmiento', 'Operario de fermentación', 'Producción', 'Operario', 'Yogurts', 'U211', 'Noche', '2026-01-11'::date, 'Activo'),
  ('LAT-044', 'Mauricio Riaño Cifuentes', 'Operario de llenado de vasos', 'Producción', 'Operario', 'Yogurts', 'U311', 'Noche', '2016-08-21'::date, 'Activo'),
  ('LAT-045', 'Adriana Torres Jiménez', 'Operario de llenado de botellas', 'Producción', 'Operario', 'Yogurts', 'U312', 'Noche', '2015-01-09'::date, 'Incapacidad'),
  ('LAT-046', 'Viviana Ramírez Forero', 'Operario de llenado de griego', 'Producción', 'Operario', 'Yogurts', 'U313', 'Noche', '2024-11-03'::date, 'Activo'),
  ('LAT-047', 'Sergio Pulido Bermúdez', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Noche', '2022-08-23'::date, 'Activo'),
  ('LAT-048', 'Jaime Cruz Bermúdez', 'Auxiliar de paletizado', 'Producción', 'Operario', 'Yogurts', 'U341', 'Noche', '2019-12-10'::date, 'Activo'),
  ('LAT-049', 'Esperanza Cifuentes Prieto', 'Operario de quesería', 'Producción', 'Operario', 'Quesos', 'U221', 'Noche', '2019-06-08'::date, 'Activo'),
  ('LAT-050', 'Alejandro Roa Riaño', 'Operario de hilado', 'Producción', 'Operario', 'Quesos', 'U223', 'Noche', '2018-03-14'::date, 'Activo'),
  ('LAT-051', 'Jorge Barrera Rodríguez', 'Operario de empaque de quesos', 'Producción', 'Operario', 'Quesos', 'U321', 'Noche', '2018-02-03'::date, 'Activo'),
  ('LAT-052', 'Lorena Castiblanco Umaña', 'Operario de planta UHT', 'Producción', 'Operario', 'Leche UHT', 'U232', 'Noche', '2014-10-28'::date, 'Activo'),
  ('LAT-053', 'Carolina Cárdenas Villamil', 'Operario de envasado aséptico', 'Producción', 'Operario', 'Leche UHT', 'U331', 'Noche', '2018-08-03'::date, 'Activo'),
  ('LAT-054', 'Liliana Fonseca Cifuentes', 'Montacarguista', 'Logística', 'Operario', '', 'Bodega', 'Noche', '2012-07-25'::date, 'Activo'),
  ('LAT-055', 'Sergio Ortiz Cruz', 'Gerente general', 'Gerencia', 'Gerencia', '', '', 'Administrativo', '2011-02-26'::date, 'Activo'),
  ('LAT-056', 'Paola Salamanca Ortiz', 'Jefe de producción', 'Producción', 'Jefe de planta', '', '', 'Administrativo', '2015-06-19'::date, 'Activo'),
  ('LAT-057', 'Lorena Murcia Ladino', 'Ingeniera de procesos', 'Producción', 'Jefe de planta', '', '', 'Administrativo', '2023-08-14'::date, 'Activo'),
  ('LAT-058', 'Lorena Bohórquez Murcia', 'Jefe de calidad', 'Calidad', 'Calidad', '', '', 'Administrativo', '2015-03-09'::date, 'Activo'),
  ('LAT-059', 'Nelson Guerrero Riaño', 'Jefe de mantenimiento', 'Mantenimiento', 'Mantenimiento', '', '', 'Administrativo', '2025-07-26'::date, 'Activo'),
  ('LAT-060', 'Santiago Moreno Acosta', 'Planeador de producción', 'Producción', 'Planeación', '', '', 'Administrativo', '2011-03-21'::date, 'Activo'),
  ('LAT-061', 'Beatriz Cárdenas Ladino', 'Coordinadora comercial', 'Comercial', 'Comercial', '', '', 'Administrativo', '2012-01-14'::date, 'Activo'),
  ('LAT-062', 'Felipe Ortiz Hernández', 'Asesor comercial', 'Comercial', 'Comercial', '', '', 'Administrativo', '2018-03-07'::date, 'Activo'),
  ('LAT-063', 'Viviana Garzón Rincón', 'Asesora comercial', 'Comercial', 'Comercial', '', '', 'Administrativo', '2026-03-09'::date, 'Activo'),
  ('LAT-064', 'Sergio Cifuentes Rodríguez', 'Analista de compras', 'Compras', 'Compras', '', '', 'Administrativo', '2023-03-22'::date, 'Activo'),
  ('LAT-065', 'Rodrigo Zambrano Roa', 'Almacenista', 'Logística', 'Compras', '', '', 'Administrativo', '2025-06-26'::date, 'Activo'),
  ('LAT-066', 'Orlando Pulido Forero', 'Coordinador de logística y despacho', 'Logística', 'Comercial', '', '', 'Administrativo', '2011-04-03'::date, 'Activo'),
  ('LAT-067', 'Juliana Suárez Hernández', 'Contadora', 'Finanzas', 'Finanzas', '', '', 'Administrativo', '2018-10-22'::date, 'Activo'),
  ('LAT-068', 'Beatriz Forero Barrera', 'Analista de costos', 'Finanzas', 'Finanzas', '', '', 'Administrativo', '2020-11-27'::date, 'Activo'),
  ('LAT-069', 'Óscar Gómez Forero', 'Jefe de talento humano', 'Talento humano', 'Talento humano', '', '', 'Administrativo', '2014-07-20'::date, 'Activo'),
  ('LAT-070', 'Diana Cruz Tovar', 'Auxiliar de nómina', 'Talento humano', 'Talento humano', '', '', 'Administrativo', '2021-09-17'::date, 'Activo'),
  ('LAT-071', 'Iván Melo Suárez', 'Administrador de sistemas', 'Tecnología', 'Administrador', '', '', 'Administrativo', '2021-04-13'::date, 'Activo')
on conflict (codigo) do nothing;

insert into public.nomina (empleado, salario) select e.id, v.s from (values
  ('LAT-001', 3400000),
  ('LAT-002', 2900000),
  ('LAT-003', 2800000),
  ('LAT-004', 1900000),
  ('LAT-005', 2000000),
  ('LAT-006', 1950000),
  ('LAT-007', 1950000),
  ('LAT-008', 1950000),
  ('LAT-009', 1950000),
  ('LAT-010', 1950000),
  ('LAT-011', 1750000),
  ('LAT-012', 1750000),
  ('LAT-013', 1950000),
  ('LAT-014', 1950000),
  ('LAT-015', 1850000),
  ('LAT-016', 2050000),
  ('LAT-017', 1950000),
  ('LAT-018', 1850000),
  ('LAT-019', 3400000),
  ('LAT-020', 2900000),
  ('LAT-021', 2800000),
  ('LAT-022', 1900000),
  ('LAT-023', 2000000),
  ('LAT-024', 1950000),
  ('LAT-025', 1950000),
  ('LAT-026', 1950000),
  ('LAT-027', 1950000),
  ('LAT-028', 1950000),
  ('LAT-029', 1750000),
  ('LAT-030', 1750000),
  ('LAT-031', 1950000),
  ('LAT-032', 1950000),
  ('LAT-033', 1850000),
  ('LAT-034', 2050000),
  ('LAT-035', 1950000),
  ('LAT-036', 1850000),
  ('LAT-037', 3400000),
  ('LAT-038', 2900000),
  ('LAT-039', 2800000),
  ('LAT-040', 1900000),
  ('LAT-041', 2000000),
  ('LAT-042', 1950000),
  ('LAT-043', 1950000),
  ('LAT-044', 1950000),
  ('LAT-045', 1950000),
  ('LAT-046', 1950000),
  ('LAT-047', 1750000),
  ('LAT-048', 1750000),
  ('LAT-049', 1950000),
  ('LAT-050', 1950000),
  ('LAT-051', 1850000),
  ('LAT-052', 2050000),
  ('LAT-053', 1950000),
  ('LAT-054', 1850000),
  ('LAT-055', 14500000),
  ('LAT-056', 8200000),
  ('LAT-057', 5600000),
  ('LAT-058', 6800000),
  ('LAT-059', 6600000),
  ('LAT-060', 4800000),
  ('LAT-061', 6200000),
  ('LAT-062', 3300000),
  ('LAT-063', 3300000),
  ('LAT-064', 3900000),
  ('LAT-065', 2600000),
  ('LAT-066', 4100000),
  ('LAT-067', 6000000),
  ('LAT-068', 4300000),
  ('LAT-069', 6400000),
  ('LAT-070', 2700000),
  ('LAT-071', 5200000)
) as v(c, s) join public.empleados e on e.codigo = v.c on conflict (empleado) do nothing;

insert into public.competencias (empleado, competencia, vence) select e.id, v.n, current_date + v.d from (values
  ('LAT-001', 'BPM · manipulación de alimentos', 694),
  ('LAT-001', 'HACCP', 213),
  ('LAT-001', 'Liderazgo de turno', 41),
  ('LAT-002', 'BPM · manipulación de alimentos', 633),
  ('LAT-002', 'Análisis fisicoquímico', 677),
  ('LAT-002', 'Microbiología de alimentos', 114),
  ('LAT-003', 'BPM · manipulación de alimentos', 134),
  ('LAT-003', 'Electricidad industrial (RETIE)', 642),
  ('LAT-003', 'Trabajo seguro en alturas', 358),
  ('LAT-004', 'BPM · manipulación de alimentos', 168),
  ('LAT-004', 'Operación U111', 414),
  ('LAT-005', 'BPM · manipulación de alimentos', 193),
  ('LAT-005', 'Operación U122', 145),
  ('LAT-005', 'Sistemas a presión y vapor', 277),
  ('LAT-005', 'Limpieza CIP', 25),
  ('LAT-006', 'BPM · manipulación de alimentos', 256),
  ('LAT-006', 'Operación U201', 382),
  ('LAT-006', 'Limpieza CIP', 240),
  ('LAT-007', 'BPM · manipulación de alimentos', 410),
  ('LAT-007', 'Operación U211', -39),
  ('LAT-007', 'Limpieza CIP', 324),
  ('LAT-008', 'BPM · manipulación de alimentos', 551),
  ('LAT-008', 'Operación U311', 533),
  ('LAT-008', 'Operación U312', 541),
  ('LAT-009', 'BPM · manipulación de alimentos', 478),
  ('LAT-009', 'Operación U312', 494),
  ('LAT-009', 'Operación U313', 339),
  ('LAT-010', 'BPM · manipulación de alimentos', 583),
  ('LAT-010', 'Operación U313', 243),
  ('LAT-011', 'BPM · manipulación de alimentos', 175),
  ('LAT-011', 'Operación U341', 645),
  ('LAT-011', 'Levantamiento manual de cargas', 121),
  ('LAT-012', 'BPM · manipulación de alimentos', 17),
  ('LAT-012', 'Operación U341', 229),
  ('LAT-012', 'Levantamiento manual de cargas', 685),
  ('LAT-013', 'BPM · manipulación de alimentos', 547),
  ('LAT-013', 'Operación U221', 466),
  ('LAT-014', 'BPM · manipulación de alimentos', 382),
  ('LAT-014', 'Operación U223', 611),
  ('LAT-015', 'BPM · manipulación de alimentos', 436),
  ('LAT-015', 'Operación U321', 408),
  ('LAT-016', 'BPM · manipulación de alimentos', -87),
  ('LAT-016', 'Operación U232', 415),
  ('LAT-016', 'Sistemas a presión y vapor', 159),
  ('LAT-016', 'Limpieza CIP', -68),
  ('LAT-017', 'BPM · manipulación de alimentos', 337),
  ('LAT-017', 'Operación U331', 536),
  ('LAT-018', 'BPM · manipulación de alimentos', 535),
  ('LAT-018', 'Operación de montacargas', 208),
  ('LAT-019', 'BPM · manipulación de alimentos', 235),
  ('LAT-019', 'HACCP', 314),
  ('LAT-019', 'Liderazgo de turno', 270),
  ('LAT-020', 'BPM · manipulación de alimentos', 501),
  ('LAT-020', 'Análisis fisicoquímico', 514),
  ('LAT-020', 'Microbiología de alimentos', 221),
  ('LAT-021', 'BPM · manipulación de alimentos', 328),
  ('LAT-021', 'Electricidad industrial (RETIE)', 198),
  ('LAT-021', 'Trabajo seguro en alturas', 124),
  ('LAT-022', 'BPM · manipulación de alimentos', 69),
  ('LAT-022', 'Operación U111', 151),
  ('LAT-023', 'BPM · manipulación de alimentos', -34),
  ('LAT-023', 'Operación U122', -8),
  ('LAT-023', 'Sistemas a presión y vapor', 7),
  ('LAT-023', 'Limpieza CIP', 400),
  ('LAT-024', 'BPM · manipulación de alimentos', 561),
  ('LAT-024', 'Operación U201', 60),
  ('LAT-024', 'Limpieza CIP', 550),
  ('LAT-025', 'BPM · manipulación de alimentos', 112),
  ('LAT-025', 'Operación U211', 105),
  ('LAT-025', 'Limpieza CIP', 672),
  ('LAT-026', 'BPM · manipulación de alimentos', 506),
  ('LAT-026', 'Operación U311', 612),
  ('LAT-026', 'Operación U312', 156),
  ('LAT-027', 'BPM · manipulación de alimentos', 374),
  ('LAT-027', 'Operación U312', 624),
  ('LAT-027', 'Operación U313', 107),
  ('LAT-028', 'BPM · manipulación de alimentos', 200),
  ('LAT-028', 'Operación U313', -5),
  ('LAT-029', 'BPM · manipulación de alimentos', -43),
  ('LAT-029', 'Operación U341', 168),
  ('LAT-029', 'Levantamiento manual de cargas', 307),
  ('LAT-030', 'BPM · manipulación de alimentos', 675),
  ('LAT-030', 'Operación U341', 675),
  ('LAT-030', 'Levantamiento manual de cargas', 482),
  ('LAT-031', 'BPM · manipulación de alimentos', 561),
  ('LAT-031', 'Operación U221', 19),
  ('LAT-032', 'BPM · manipulación de alimentos', 258),
  ('LAT-032', 'Operación U223', 5),
  ('LAT-033', 'BPM · manipulación de alimentos', -30),
  ('LAT-033', 'Operación U321', 418),
  ('LAT-034', 'BPM · manipulación de alimentos', -81),
  ('LAT-034', 'Operación U232', 138),
  ('LAT-034', 'Sistemas a presión y vapor', 640),
  ('LAT-034', 'Limpieza CIP', 689),
  ('LAT-035', 'BPM · manipulación de alimentos', 657),
  ('LAT-035', 'Operación U331', 421),
  ('LAT-036', 'BPM · manipulación de alimentos', 298),
  ('LAT-036', 'Operación de montacargas', 240),
  ('LAT-037', 'BPM · manipulación de alimentos', 12),
  ('LAT-037', 'HACCP', 294),
  ('LAT-037', 'Liderazgo de turno', 463),
  ('LAT-038', 'BPM · manipulación de alimentos', 688),
  ('LAT-038', 'Análisis fisicoquímico', 433),
  ('LAT-038', 'Microbiología de alimentos', 561),
  ('LAT-039', 'BPM · manipulación de alimentos', 491),
  ('LAT-039', 'Electricidad industrial (RETIE)', -28),
  ('LAT-039', 'Trabajo seguro en alturas', 415),
  ('LAT-040', 'BPM · manipulación de alimentos', 475),
  ('LAT-040', 'Operación U111', 168),
  ('LAT-041', 'BPM · manipulación de alimentos', 621),
  ('LAT-041', 'Operación U122', 226),
  ('LAT-041', 'Sistemas a presión y vapor', 449),
  ('LAT-041', 'Limpieza CIP', 97),
  ('LAT-042', 'BPM · manipulación de alimentos', 6),
  ('LAT-042', 'Operación U201', 325),
  ('LAT-042', 'Limpieza CIP', 464),
  ('LAT-043', 'BPM · manipulación de alimentos', 125),
  ('LAT-043', 'Operación U211', 335),
  ('LAT-043', 'Limpieza CIP', 17),
  ('LAT-044', 'BPM · manipulación de alimentos', 128),
  ('LAT-044', 'Operación U311', 286),
  ('LAT-044', 'Operación U312', 290),
  ('LAT-045', 'BPM · manipulación de alimentos', 4),
  ('LAT-045', 'Operación U312', 482),
  ('LAT-045', 'Operación U313', 7),
  ('LAT-046', 'BPM · manipulación de alimentos', 479),
  ('LAT-046', 'Operación U313', 242),
  ('LAT-047', 'BPM · manipulación de alimentos', 138),
  ('LAT-047', 'Operación U341', 539),
  ('LAT-047', 'Levantamiento manual de cargas', 532),
  ('LAT-048', 'BPM · manipulación de alimentos', 260),
  ('LAT-048', 'Operación U341', 93),
  ('LAT-048', 'Levantamiento manual de cargas', 570),
  ('LAT-049', 'BPM · manipulación de alimentos', 510),
  ('LAT-049', 'Operación U221', 561),
  ('LAT-050', 'BPM · manipulación de alimentos', -82),
  ('LAT-050', 'Operación U223', 67),
  ('LAT-051', 'BPM · manipulación de alimentos', 90),
  ('LAT-051', 'Operación U321', 166),
  ('LAT-052', 'BPM · manipulación de alimentos', 416),
  ('LAT-052', 'Operación U232', 471),
  ('LAT-052', 'Sistemas a presión y vapor', 226),
  ('LAT-052', 'Limpieza CIP', 624),
  ('LAT-053', 'BPM · manipulación de alimentos', 116),
  ('LAT-053', 'Operación U331', 619),
  ('LAT-054', 'BPM · manipulación de alimentos', 433),
  ('LAT-054', 'Operación de montacargas', 631),
  ('LAT-056', 'BPM · manipulación de alimentos', 594),
  ('LAT-057', 'BPM · manipulación de alimentos', 287),
  ('LAT-058', 'BPM · manipulación de alimentos', 7),
  ('LAT-058', 'Análisis fisicoquímico', 14),
  ('LAT-058', 'Microbiología de alimentos', 413),
  ('LAT-059', 'BPM · manipulación de alimentos', 359),
  ('LAT-059', 'Electricidad industrial (RETIE)', 72),
  ('LAT-059', 'Trabajo seguro en alturas', 56),
  ('LAT-060', 'BPM · manipulación de alimentos', 113),
  ('LAT-065', 'BPM · manipulación de alimentos', 260),
  ('LAT-066', 'BPM · manipulación de alimentos', 280)
) as v(c, n, d) join public.empleados e on e.codigo = v.c on conflict (empleado, competencia) do nothing;

-- supuestos del ERP para el pago de leche y la nómina (editables por finanzas)
insert into public.parametros (clave, grupo, nombre, valor, unidad, orden) values
  ('pago_grasa', 'Pago de leche', 'Bonificación por cada 0,1 % de grasa sobre 3,4 %', 25, 'COP/L', 40),
  ('pago_acidez', 'Pago de leche', 'Descuento si la acidez pasa de 0,16 %', 60, 'COP/L', 41),
  ('factor_nomina', 'Nómina', 'Factor prestacional y aportes sobre el salario', 1.52, '×', 50)
on conflict (clave) do nothing;
select set_config('app.origen', '', false);

-- ================================================================ 7 · permisos (RLS): cada área escribe lo suyo
do $$
declare t text;
begin
  foreach t in array array['presentaciones', 'clientes', 'proveedores', 'materiales', 'lista_materiales', 'empleados',
                           'competencias', 'nomina', 'pedidos', 'compras', 'movimientos', 'integracion'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: leer" on public.%1$s', t);
    if t <> 'nomina' then
      execute format('create policy "%1$s: leer" on public.%1$s for select to authenticated using (public.mi_rol() <> %2$L)', t, '');
    end if;
  end loop;
end $$;

-- salarios: solo talento humano, finanzas y gerencia
drop policy if exists "nomina: leer" on public.nomina;
create policy "nomina: leer" on public.nomina for select to authenticated using (public.rol_en('Talento humano', 'Finanzas', 'Gerencia'));
drop policy if exists "nomina: editar" on public.nomina;
create policy "nomina: editar" on public.nomina for all to authenticated using (public.rol_en('Talento humano')) with check (public.rol_en('Talento humano'));

drop policy if exists "clientes: editar" on public.clientes;
create policy "clientes: editar" on public.clientes for all to authenticated using (public.rol_en('Comercial')) with check (public.rol_en('Comercial'));
drop policy if exists "proveedores: editar" on public.proveedores;
create policy "proveedores: editar" on public.proveedores for all to authenticated using (public.rol_en('Compras')) with check (public.rol_en('Compras'));
drop policy if exists "presentaciones: editar" on public.presentaciones;
create policy "presentaciones: editar" on public.presentaciones for all to authenticated using (public.rol_en('Comercial', 'Planeación')) with check (public.rol_en('Comercial', 'Planeación'));
drop policy if exists "materiales: editar" on public.materiales;
create policy "materiales: editar" on public.materiales for update to authenticated using (public.rol_en('Compras', 'Planeación', 'Finanzas'));
drop policy if exists "lista_materiales: editar" on public.lista_materiales;
create policy "lista_materiales: editar" on public.lista_materiales for all to authenticated using (public.rol_en('Planeación', 'Jefe de planta')) with check (public.rol_en('Planeación', 'Jefe de planta'));

drop policy if exists "pedidos: crear" on public.pedidos;
create policy "pedidos: crear" on public.pedidos for insert to authenticated with check (public.rol_en('Comercial', 'Gerencia'));
drop policy if exists "pedidos: avanzar" on public.pedidos;
create policy "pedidos: avanzar" on public.pedidos for update to authenticated using (public.rol_en('Comercial', 'Planeación', 'Gerencia', 'Finanzas'));

drop policy if exists "compras: crear" on public.compras;
create policy "compras: crear" on public.compras for insert to authenticated with check (public.rol_en('Compras'));
drop policy if exists "compras: avanzar" on public.compras;
create policy "compras: avanzar" on public.compras for update to authenticated using (public.rol_en('Compras', 'Finanzas', 'Gerencia'));

drop policy if exists "movimientos: ajustar" on public.movimientos;
create policy "movimientos: ajustar" on public.movimientos for insert to authenticated with check (tipo = 'Ajuste' and public.rol_en('Compras', 'Jefe de planta'));

drop policy if exists "empleados: editar" on public.empleados;
create policy "empleados: editar" on public.empleados for all to authenticated using (public.rol_en('Talento humano')) with check (public.rol_en('Talento humano'));
drop policy if exists "competencias: editar" on public.competencias;
create policy "competencias: editar" on public.competencias for all to authenticated using (public.rol_en('Talento humano')) with check (public.rol_en('Talento humano'));

-- las órdenes las crea la planeación (ERP); el MES las ejecuta
drop policy if exists "ordenes: planear" on public.ordenes;
create policy "ordenes: planear" on public.ordenes for insert to authenticated
  with check (autor = auth.uid() and public.rol_en('Planeación', 'Jefe de planta'));
drop policy if exists "ordenes: borrar" on public.ordenes;
create policy "ordenes: borrar" on public.ordenes for delete to authenticated using (public.rol_en('Planeación', 'Jefe de planta'));
drop policy if exists "parametros: editar" on public.parametros;
create policy "parametros: editar" on public.parametros for update to authenticated using (public.rol_en('Finanzas', 'Gerencia'));

-- quien tenga el acceso desactivado no lee nada de la planta
do $$
declare t text;
begin
  foreach t in array array['maquinas', 'eventos_maquina', 'ordenes', 'lotes', 'paros', 'calidad', 'recepciones', 'lecturas', 'parametros'] loop
    execute format('drop policy if exists "%1$s: leer" on public.%1$s', t);
    execute format('create policy "%1$s: leer" on public.%1$s for select to authenticated using (public.mi_rol() <> %2$L)', t, '');
  end loop;
end $$;

-- ================================================================ 8 · funciones para la página
-- Talento humano da acceso a un empleado: crea su usuario y devuelve la clave temporal (solo se muestra una vez)
create or replace function public.alta_usuario(p_empleado bigint, p_usuario text, p_rol text)
returns json language plpgsql security definer set search_path = public, extensions, auth as $$
declare e public.empleados; uid uuid := gen_random_uuid(); u text; correo text; clave text;
begin
  if auth.uid() is not null and not public.rol_en('Talento humano') then raise exception 'Solo talento humano o el administrador dan acceso'; end if;
  if p_rol = 'Administrador' and auth.uid() is not null and public.mi_rol() <> 'Administrador' then raise exception 'Solo el administrador crea administradores'; end if;
  select * into e from empleados where id = p_empleado;
  if e.id is null then raise exception 'No existe el empleado'; end if;
  if exists (select 1 from perfiles where empleado = p_empleado) then raise exception '% ya tiene usuario', e.nombre; end if;
  u := regexp_replace(translate(lower(trim(p_usuario)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9.]', '', 'g');
  if length(u) < 3 then raise exception 'El usuario debe tener al menos 3 letras'; end if;
  correo := u || '@lat.test';
  if exists (select 1 from auth.users where email in (correo, u || '@mekvra.test')) then raise exception 'Ya existe el usuario %', u; end if;
  clave := 'Lat-' || lpad(floor(random() * 1000000)::int::text, 6, '0');
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', correo,
          crypt(clave, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
          jsonb_build_object('nombre', e.nombre, 'rol', p_rol, 'empresa', 'Lácteos Altos de Teusacá', 'empleado', e.id), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', correo, 'email_verified', true),
          'email', now(), now(), now());
  return json_build_object('usuario', initcap(u), 'clave', clave, 'nombre', e.nombre, 'rol', p_rol);
end $$;
revoke execute on function public.alta_usuario(bigint, text, text) from public, anon;
grant execute on function public.alta_usuario(bigint, text, text) to authenticated;

-- desactivar o reactivar el acceso de un usuario (no se borra: queda su historial)
create or replace function public.cambiar_acceso(p_perfil uuid, p_activo boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.rol_en('Talento humano') then raise exception 'Solo talento humano o el administrador cambian accesos'; end if;
  if p_perfil = auth.uid() then raise exception 'No puedes desactivar tu propio acceso'; end if;
  update perfiles set activo = p_activo where id = p_perfil;
  update auth.users set banned_until = case when p_activo then null else 'infinity'::timestamptz end where id = p_perfil;
end $$;
revoke execute on function public.cambiar_acceso(uuid, boolean) from public, anon;
grant execute on function public.cambiar_acceso(uuid, boolean) to authenticated;

-- el supervisor asigna el puesto del turno (MES · gestión del personal)
create or replace function public.asignar_puesto(p_empleado bigint, p_puesto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.rol_en('Supervisor', 'Jefe de planta', 'Talento humano') then raise exception 'Solo supervisión asigna puestos'; end if;
  update empleados set puesto = coalesce(p_puesto, '') where id = p_empleado;
end $$;
revoke execute on function public.asignar_puesto(bigint, text) from public, anon;
grant execute on function public.asignar_puesto(bigint, text) to authenticated;

-- ================================================================ 9 · pasarela: planta con los códigos nuevos + ERP
create or replace function public.sim_paso(t timestamptz, dt numeric, con_senales boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  c record; o public.ordenes; m record; p record; s record;
  rec text; n int; prods text[]; lotado numeric; tam numeric;
  activa boolean; nuevo text; ncausa text; corriendo boolean; arr jsonb; prev float; v float; objetivo float; vel float;
  leche numeric; prob numeric;
begin
  perform set_config('app.reloj', t::text, true);
  perform set_config('app.origen', 'Simulación', true);

  -- 1 · recepción: cisternas de 18.000 a 20.000 L, unas 7 a 8 por día (menos si los silos están llenos)
  select stock into leche from materiales where codigo = 'MP-LC';
  prob := dt / 190 * (case when coalesce(leche, 0) > 240000 then 0.2 else 1 end);
  if random() < prob then
    n := (select count(*) from recepciones where codigo like 'RL-' || sim_dia(t) || '-%') + 1;
    insert into recepciones (creado, autor, codigo, proveedor, litros, temperatura, acidez, grasa, antibioticos, estado, origen)
    select t, null, 'RL-' || sim_dia(t) || '-' || lpad(n::text, 2, '0'),
      (array['Hacienda El Rosal', 'Finca La Esperanza', 'Lechería San Isidro', 'Hacienda Teusacá', 'Cooperativa La Calera', 'Finca Los Alpes'])[1 + floor(random() * 6)::int],
      round((18000 + random() * 2000)::numeric, -2), round((3.3 + random() * 1.3)::numeric, 1),
      round((0.14 + random() * 0.03)::numeric, 3), round((3.3 + random() * 0.5)::numeric, 2), ab, case when ab = 'Positivo' then 'Rechazada' else 'Aceptada' end, 'Simulación'
    from (select case when random() < 0.02 then 'Positivo' else 'Negativo' end as ab) x;
  end if;
  select codigo into rec from recepciones where estado = 'Aceptada' order by creado desc limit 1;

  -- 2 · planeación del ERP: órdenes planeadas que se liberan al MES; el ERP cierra las terminadas
  update ordenes set estado = 'Liberada' where origen = 'Simulación' and estado = 'Planeada' and creado <= t - interval '45 minutes';
  update ordenes set estado = 'Cerrada' where origen = 'Simulación' and estado = 'Terminada' and fin <= t - interval '2 hours';
  for c in select * from (values ('Yogurts', 3), ('Quesos', 1), ('Leche UHT', 1)) as x(linea, cola) loop
    if (select count(*) from ordenes where linea = c.linea and estado in ('Planeada', 'Liberada')) < c.cola then
      prods := case c.linea when 'Yogurts' then array['YF · Yogurt con fresa', 'YN · Yogurt natural', 'YG · Yogurt griego']
                            when 'Quesos' then array['QM · Mozzarella', 'QQ · Quesillo', 'QD · Doble crema']
                            else array['LE · Leche entera', 'LE · Leche entera', 'LD · Leche descremada', 'LC · Leche con chocolate'] end;
      n := (select count(*) from ordenes where codigo like 'OP-' || sim_dia(t) || '-%') + 1;
      insert into ordenes (creado, autor, codigo, linea, producto, litros_plan, fecha, turno, prioridad, estado, origen)
      values (t, null, 'OP-' || sim_dia(t) || '-' || lpad(n::text, 2, '0'), c.linea, prods[1 + floor(random() * array_length(prods, 1))::int],
              round(((case c.linea when 'Yogurts' then 5000 when 'Quesos' then 9000 else 12000 end) + random() * 5000)::numeric, -2),
              (t at time zone 'America/Bogota')::date, sim_turno(t), case when random() < 0.12 then 'Alta' else 'Normal' end, 'Planeada', 'Simulación');
    end if;
  end loop;

  -- 3 · puestos que ejecutan órdenes (llenadoras y cuellos de cada línea)
  for c in select * from (values ('U311', 'Yogurts', 'YF', 25), ('U312', 'Yogurts', 'YN', 15), ('U313', 'Yogurts', 'YG', 10),
                                 ('U223', 'Quesos', '', 44), ('U331', 'Leche UHT', '', 38)) as x(maq, linea, pre, tasa) loop
    select * into o from ordenes where maquina = c.maq and estado = 'En ejecución' limit 1;
    select * into m from maquinas where codigo = c.maq;
    if o.id is null then
      if m.estado in ('Falla', 'Mantenimiento', 'Cambio', 'Limpieza') then continue; end if;
      select * into o from ordenes where linea = c.linea and estado = 'Liberada' and (c.pre = '' or left(producto, 2) = c.pre)
        order by case prioridad when 'Urgente' then 0 when 'Alta' then 1 else 2 end, id limit 1;
      if o.id is null then continue; end if;
      update ordenes set estado = 'En ejecución', inicio = t, maquina = c.maq where id = o.id;
      update maquinas set estado = 'Cambio', causa = 'Cambio de producto', orden = o.codigo where codigo = c.maq;
      update sim_maquina set hasta = t + make_interval(mins => (12 + random() * 15)::int) where codigo = c.maq;
    elsif m.estado = 'En marcha' then
      update ordenes set litros_real = litros_real + round((c.tasa * dt * (0.86 + random() * 0.18))::numeric, 0)
        where id = o.id returning * into o;
      tam := case c.linea when 'Yogurts' then 2000 when 'Quesos' then 2500 else 3000 end;
      select coalesce(sum(litros), 0) into lotado from lotes where orden = o.codigo;
      while o.litros_real - lotado >= tam loop
        perform sim_nuevo_lote(t, o, tam, rec);
        lotado := lotado + tam;
      end loop;
      if o.litros_real >= o.litros_plan then
        if o.litros_real - lotado > 0 then perform sim_nuevo_lote(t, o, o.litros_real - lotado, rec); end if;
        update ordenes set estado = 'Terminada', fin = t where id = o.id;
        update maquinas set estado = 'Parada', causa = 'Sin orden', orden = '' where codigo = c.maq;
      end if;
    end if;
  end loop;

  -- 4 · estados de las máquinas y señales
  for m in select mq.*, sm.mtbf, sm.mttr, sm.senales as def, sm.hasta, sm.ultima_cip
           from maquinas mq join sim_maquina sm using (codigo) loop
    activa := case when m.codigo in ('U311', 'U312', 'U313', 'U223', 'U331') then m.orden <> ''
                   when m.codigo = 'U216' then exists (select 1 from maquinas where codigo = 'U313' and orden <> '')
                   when m.linea = 'Recepción' then true
                   else exists (select 1 from ordenes where linea = m.linea and estado = 'En ejecución') end;
    nuevo := null; ncausa := null;
    if m.estado in ('Falla', 'Mantenimiento', 'Cambio', 'Limpieza') then
      if m.hasta is null or t >= m.hasta then
        if m.estado = 'Limpieza' then update sim_maquina set ultima_cip = t where codigo = m.codigo; end if;
        if activa then nuevo := 'En marcha'; ncausa := 'Producción'; else nuevo := 'Parada'; ncausa := 'Sin orden'; end if;
      end if;
    elsif m.estado = 'En marcha' then
      if not activa then
        nuevo := 'Parada'; ncausa := 'Sin orden';
      elsif random() < dt / m.mtbf then
        nuevo := 'Falla';
        ncausa := (array['Falla mecánica', 'Falla eléctrica', 'Falla de instrumentación', 'Atasco'])[1 + floor(random() * 4)::int];
        update sim_maquina set hasta = t + make_interval(secs => (m.mttr * 60 * (0.4 + random() * 1.2))::int) where codigo = m.codigo;
      elsif t - coalesce(m.ultima_cip, t) > interval '10 hours' and random() < dt / 60 then
        nuevo := 'Limpieza'; ncausa := 'Limpieza CIP';
        update sim_maquina set hasta = t + make_interval(mins => (30 + random() * 20)::int) where codigo = m.codigo;
      end if;
    elsif m.estado = 'Parada' then
      if activa and (m.causa in ('Sin orden', 'Fin de turno') or t - m.desde > interval '20 minutes') then
        nuevo := 'En marcha'; ncausa := 'Producción';
      end if;
    end if;

    if con_senales then
      corriendo := coalesce(nuevo, m.estado) = 'En marcha';
      arr := '[]'::jsonb;
      vel := 0;
      for s in select e.value as d, e.ordinality - 1 as i from jsonb_array_elements(m.def) with ordinality e loop
        prev := coalesce((m.senales -> s.i::int ->> 'v')::float, (s.d ->> 'rep')::float);
        if s.d ->> 'n' = 'pH' then
          v := case when corriendo then 4.55 + 2.0 * exp(-((extract(epoch from t) / 60)::numeric % 300) / 70.0) + 0.01 * sim_gauss()
                    else prev + (6.6 - prev) * least(1, dt / 30) end;
        elsif s.d ->> 'n' = 'Velocidad' or (s.d ->> 'rep')::float = 0 then
          v := case when corriendo then (s.d ->> 'sp')::float + (s.d ->> 'r')::float * sim_gauss() else 0 end;
        else
          objetivo := case when corriendo then (s.d ->> 'sp')::float else (s.d ->> 'rep')::float end;
          v := prev + (objetivo - prev) * least(1, dt / 6) + case when corriendo then 0.6 * (s.d ->> 'r')::float * sim_gauss() else 0 end;
        end if;
        if s.d ->> 'n' = 'Velocidad' then vel := v; if s.d ->> 'u' like '%/h' then vel := v / 60; end if; end if;
        arr := arr || jsonb_build_object('n', s.d ->> 'n', 'u', s.d ->> 'u',
          'v', round(v::numeric, case when abs(v) >= 1000 then 0 when abs(v) >= 100 then 1 else 2 end));
      end loop;
      update maquinas set estado = coalesce(nuevo, estado), causa = coalesce(ncausa, causa), senales = arr,
        contador = contador + case when corriendo then round((vel * dt)::numeric, 2) else 0 end, lectura = t
        where codigo = m.codigo;
      if not exists (select 1 from lecturas where maquina = m.codigo and ts > t - interval '110 seconds') then
        insert into lecturas (maquina, ts, valores) values (m.codigo, t, arr);
      end if;
    elsif nuevo is not null then
      update maquinas set estado = nuevo, causa = ncausa where codigo = m.codigo;
    end if;
  end loop;

  -- 5 · calidad: controles a los 25 min, decisión a los 70 min
  for p in select * from lotes where origen = 'Simulación' and estado = 'En proceso' and creado <= t - interval '25 minutes' loop
    if p.linea = 'Yogurts' then
      perform sim_prueba(t, p.codigo, 'pH', 4.5, 0.035, 4.4, 4.6, 2);
      perform sim_prueba(t, p.codigo, 'Acidez (% ácido láctico)', 0.9, 0.03, 0.8, 1.0, 2);
      perform sim_prueba(t, p.codigo, 'Temperatura (°C)', 4.4, 0.45, 2, 6, 1);
      if left(p.producto, 2) = 'YF' then perform sim_prueba(t, p.codigo, 'Peso de llenado (g)', 150.8, 0.9, 148, 154, 1);
      elsif left(p.producto, 2) = 'YN' then perform sim_prueba(t, p.codigo, 'Peso de llenado (g)', 1004, 2.4, 995, 1012, 0);
      else perform sim_prueba(t, p.codigo, 'Peso de llenado (g)', 502, 1.4, 497, 508, 1); end if;
    elsif p.linea = 'Quesos' then
      perform sim_prueba(t, p.codigo, 'pH', 5.25, 0.045, 5.1, 5.4, 2);
      perform sim_prueba(t, p.codigo, 'Grasa (%)', 20, 0.6, 18, 22, 1);
      perform sim_prueba(t, p.codigo, 'Sólidos (%)', 47.5, 0.8, 45, 50, 1);
      perform sim_prueba(t, p.codigo, 'Temperatura (°C)', 4.4, 0.45, 2, 6, 1);
    else
      perform sim_prueba(t, p.codigo, 'pH', 6.7, 0.025, 6.6, 6.8, 2);
      if left(p.producto, 2) = 'LE' then perform sim_prueba(t, p.codigo, 'Grasa (%)', 3.1, 0.035, 3.0, 3.2, 2);
      elsif left(p.producto, 2) = 'LD' then perform sim_prueba(t, p.codigo, 'Grasa (%)', 0.3, 0.06, 0.1, 0.5, 2);
      else perform sim_prueba(t, p.codigo, 'Grasa (%)', 1.5, 0.035, 1.4, 1.6, 2); end if;
      perform sim_prueba(t, p.codigo, 'Sólidos (%)', 12.2, 0.25, 11.5, 13, 1);
      insert into calidad (creado, autor, lote, prueba, valor, resultado, nota, origen)
      values (t, null, p.codigo, 'Microbiología', case when random() < 0.995 then 'Estéril' else 'No estéril' end, 'Aprobado', 'Incubación 7 días a 30 °C', 'Simulación');
      update calidad set resultado = 'Rechazado' where lote = p.codigo and prueba = 'Microbiología' and valor = 'No estéril';
    end if;
    update lotes set estado = 'Terminado' where id = p.id;
  end loop;
  update lotes l set estado = case when exists (select 1 from calidad q where q.lote = l.codigo and q.resultado <> 'Aprobado') then 'Retenido' else 'Liberado' end
    where origen = 'Simulación' and estado = 'Terminado' and creado <= t - interval '70 minutes';

  -- 6 · limpieza del historial de señales
  if con_senales and random() < 0.02 then delete from lecturas where ts < t - interval '1 day'; end if;
end $$;

-- ERP simulado: pedidos de clientes, despacho y facturación; compras automáticas cuando un material baja del mínimo
create or replace function public.sim_erp(t timestamptz, dt numeric)
returns void language plpgsql security definer set search_path = public as $$
declare pr record; cl record; p record; mt record; n int; cajas int; disp numeric; oc text; pre text;
begin
  perform set_config('app.reloj', t::text, true);
  perform set_config('app.origen', 'Simulación', true);

  -- la demanda se reparte según lo que hay en bodega (muestreo ponderado), para que el inventario no se dispare
  if random() < dt / 14 then
    select pz.* into pr from presentaciones pz join materiales mz on mz.codigo = 'PT-' || left(pz.producto, 2)
      order by -ln(greatest(random(), 1e-9)) / greatest(mz.stock / greatest(mz.minimo, 1), 0.05) limit 1;
    select * into cl from clientes order by random() limit 1;
    cajas := greatest(10, round((20 + random() * 110) * case cl.canal when 'Distribuidor' then 2.0 when 'Autoservicio' then 1.3
                                                                       when 'Tienda a tienda' then 0.5 else 0.7 end))::int;
    n := (select count(*) from pedidos where codigo like 'PV-' || sim_dia(t) || '-%') + 1;
    insert into pedidos (creado, autor, codigo, cliente, presentacion, producto, cajas, litros, valor, entrega, estado, origen)
    values (t, null, 'PV-' || sim_dia(t) || '-' || lpad(n::text, 3, '0'), cl.codigo, pr.codigo, pr.producto, cajas, cajas * pr.l_por_caja,
            round(cajas * pr.l_por_caja * coalesce((select valor from parametros where clave = 'precio_' || left(pr.producto, 2)), 0), -2),
            (t at time zone 'America/Bogota')::date + 1 + floor(random() * 3)::int, 'Recibido', 'Simulación');
  end if;
  update pedidos set estado = 'Confirmado' where origen = 'Simulación' and estado = 'Recibido' and creado <= t - interval '25 minutes';

  for p in select * from pedidos where origen = 'Simulación' and estado in ('Confirmado', 'En producción') order by entrega, id limit 60 loop
    pre := left(p.producto, 2);
    disp := coalesce((select stock from materiales where codigo = 'PT-' || pre), 0)
          - coalesce((select sum(litros) from pedidos where estado = 'Listo para despacho' and left(producto, 2) = pre), 0);
    if disp >= p.litros then
      update pedidos set estado = 'Listo para despacho' where id = p.id;
    elsif p.estado = 'Confirmado' then
      select codigo into oc from ordenes where left(producto, 2) = pre and estado in ('Planeada', 'Liberada', 'En ejecución') order by id desc limit 1;
      if oc is not null then update pedidos set estado = 'En producción', orden = oc where id = p.id; end if;
    end if;
  end loop;
  update pedidos set estado = 'Despachado' where origen = 'Simulación' and estado = 'Listo para despacho' and actualizado <= t - interval '90 minutes';
  update pedidos set estado = 'Facturado' where origen = 'Simulación' and estado = 'Despachado' and actualizado <= t - interval '2 hours';

  for mt in select * from materiales where tipo <> 'Producto terminado' and codigo <> 'MP-LC' and stock < minimo loop
    if not exists (select 1 from compras where material = mt.codigo and estado in ('Solicitada', 'Aprobada')) then
      n := (select count(*) from compras where codigo like 'OC-' || sim_dia(t) || '-%') + 1;
      insert into compras (creado, autor, codigo, proveedor, material, cantidad, valor, entrega, estado, origen)
      values (t, null, 'OC-' || sim_dia(t) || '-' || lpad(n::text, 2, '0'), mt.proveedor, mt.codigo, mt.minimo * 2,
              round(mt.minimo * 2 * mt.costo, -2), (t at time zone 'America/Bogota')::date + 1, 'Solicitada', 'Simulación');
    end if;
  end loop;
  update compras set estado = 'Aprobada' where origen = 'Simulación' and estado = 'Solicitada' and actualizado <= t - interval '40 minutes';
  update compras set estado = 'Recibida' where origen = 'Simulación' and estado = 'Aprobada' and actualizado <= t - interval '5 hours';
end $$;

create or replace function public.sim_tic() returns void
language plpgsql security definer set search_path = public as $$
declare s record; dt numeric;
begin
  select * into s from simulacion where id = 1;
  if not found or not s.activa then return; end if;
  dt := least(5, greatest(0.1, extract(epoch from now() - coalesce(s.ultimo, now() - interval '30 seconds')) / 60));
  perform sim_paso(now(), dt, true);
  perform sim_erp(now(), dt);
  update simulacion set ultimo = now() where id = 1;
end $$;

create or replace function public.sim_sembrar(dias int default 4) returns text
language plpgsql security definer set search_path = public as $$
declare t0 timestamptz := date_trunc('minute', now()) - make_interval(days => dias); t timestamptz;
begin
  perform set_config('app.reloj', t0::text, true);
  perform set_config('app.origen', 'Simulación', true);
  delete from eventos_maquina;
  delete from lecturas;
  delete from movimientos;
  delete from integracion where mensaje <> 'Personnel';
  delete from pedidos where origen = 'Simulación';
  delete from compras where origen = 'Simulación';
  delete from calidad where origen = 'Simulación';
  delete from lotes where origen = 'Simulación';
  delete from ordenes where origen = 'Simulación';
  delete from recepciones where origen = 'Simulación';
  update materiales set stock = stock_inicial;
  update integracion set creado = t0 where mensaje = 'Personnel';
  update maquinas set estado = 'Parada', causa = 'Sin orden', orden = '', contador = 0, senales = '[]', desde = t0;
  delete from eventos_maquina;
  insert into eventos_maquina (maquina, estado, causa, orden, inicio, origen)
    select codigo, 'Parada', 'Sin orden', '', t0, 'Simulación' from maquinas;
  update sim_maquina set hasta = null, ultima_cip = t0 - random() * interval '9 hours';
  t := t0;
  while t < now() - interval '3 hours' loop
    perform sim_paso(t, 4, false);
    perform sim_erp(t, 4);
    t := t + interval '4 minutes';
  end loop;
  while t < now() loop
    perform sim_paso(t, 1, true);
    perform sim_erp(t, 1);
    t := t + interval '1 minute';
  end loop;
  update simulacion set activa = true, ultimo = now() where id = 1;
  return format('%s recepciones, %s órdenes, %s lotes, %s pedidos, %s compras, %s movimientos, %s mensajes ERP–MES',
    (select count(*) from recepciones), (select count(*) from ordenes), (select count(*) from lotes),
    (select count(*) from pedidos), (select count(*) from compras), (select count(*) from movimientos), (select count(*) from integracion));
end $$;

revoke execute on function public.sim_paso(timestamptz, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.sim_erp(timestamptz, numeric) from public, anon, authenticated;
revoke execute on function public.sim_tic() from public, anon, authenticated;
revoke execute on function public.sim_sembrar(int) from public, anon, authenticated;
revoke execute on function public.erp_mov(text, numeric, text, text, text) from public, anon, authenticated;
revoke execute on function public.erp_msg(text, text, text, text, jsonb) from public, anon, authenticated;

-- ================================================================ 10 · tiempo real
do $$
declare t text;
begin
  foreach t in array array['pedidos', 'compras', 'materiales', 'movimientos', 'integracion', 'empleados', 'competencias'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ================================================================ 11 · historia de 4 días con la planta y el ERP
select public.sim_sembrar(4);
