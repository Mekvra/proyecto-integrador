# Portal ERP · MES · base de datos en Supabase

La página del portal (`web/src/pages/mes.astro` y `web/src/scripts/mes.ts`) usa Supabase para el inicio de sesión, los datos compartidos en tiempo real y los archivos.

## Qué representa

Según el documento de comunicación de datos ISA-95 de la empresa base (`01_transformacion-digital/arquitectura-isa95/`), Lácteos Altos de Teusacá ya tiene un ERP comercial (Siesa Enterprise) y no tiene MES ni conexión entre la planta y el ERP. El portal muestra los dos sistemas y lo que agrega Mekvra:

| Sistema | Nivel ISA-95 | Qué hace en el portal |
|---|---|---|
| ERP del cliente (simulado) | 4 | Pedidos y facturación, planeación, compras y pago de leche, inventarios con kardex, costos y talento humano |
| MES de Mekvra | 3 | Despacho de órdenes, planta en vivo, personal del turno, lotes y trazabilidad, calidad, mantenimiento y OEE |
| Integración ISA-95 | 3 ↔ 4 | `ProductionSchedule` y `Personnel` del ERP al MES; `ProductionPerformance` y `MaterialLot` del MES al ERP |
| Pasarela de planta | 2 | PLC y OPC UA simulados con `pg_cron` cada 30 s |

El ERP es una representación con datos ficticios, no el Siesa real. Todo lo que genera la pasarela queda con `origen = 'Simulación'` y la página lo marca SIM.

## Puesta en marcha (una sola vez, en este orden)

En **SQL Editor → New query**, pegar y ejecutar cada archivo:

1. `esquema.sql`: perfiles, lotes, paros, calidad, permisos y almacén de archivos.
2. `esquema-2-planta.sql`: máquinas, historial de estados y órdenes.
3. `esquema-3-pasarela.sql`: pasarela simulada con `pg_cron`.
4. `esquema-4-costos.sql`: supuestos de precios y consumos.
5. `esquema-5-usuarios.sql`: usuarios del equipo con nombre corto y acceso total.
6. `esquema-6-erp-integracion.sql`: códigos de máquinas del modelo físico ISA-88, ERP (datos maestros, pedidos, compras, inventarios, personal), integración ISA-95, permisos por área y cuatro días de historia. Es largo: si el editor se pone lento, se puede ejecutar por partes siguiendo los títulos `-- ====`.

Después:

- **Authentication → Sign In / Providers → Email**: desactivar *Allow new users to sign up*.
- **Project Settings → API**: copiar la *Project URL* y la clave *anon / publishable* en `web/src/data/mes.json`. Nunca usar la clave `service_role` en la página.

## Usuarios

- **Equipo de Mekvra**: `select public.crear_usuario('pablo', 'Pablo Arcila', 'Administrador');` en el SQL Editor. Entran con el nombre corto y llegan a la consola del integrador, desde donde abren el portal del cliente como cualquier rol.
- **Personal de la empresa**: talento humano abre la ficha del empleado y usa *Dar acceso*. El portal muestra una sola vez el usuario y la clave temporal. Para retirar a alguien se desactiva el acceso (queda su historial).
- Roles: `Operario`, `Supervisor`, `Calidad`, `Mantenimiento`, `Jefe de planta` (MES); `Gerencia`, `Planeación`, `Comercial`, `Compras`, `Finanzas`, `Talento humano` (ERP); `Administrador` (sistemas). Los permisos de escritura los aplica la base de datos (RLS); los salarios solo los leen talento humano, finanzas y gerencia.

## Pasarela

- Recargar la historia: `select public.sim_sembrar(11);` (11 días: alcanza para comparar 5 días con los 5 anteriores)
- Apagar o encender: desde la consola de Mekvra o `update public.simulacion set activa = false;`
