// Escenarios de conexión del equipo. Ejecutar: node src/scripts/equipo-conexion.prueba.ts
import { estadoEquipo, type Msg } from './equipo-conexion.ts';

const T = 1_800_000_000_000;
let ok = 0, mal = 0;
const espera = (nombre: string, real: unknown, esperado: unknown) => {
  const bien = JSON.stringify(real) === JSON.stringify(esperado);
  bien ? ok++ : mal++;
  console.log(`${bien ? '✓' : '✗'} ${nombre}${bien ? '' : `  → obtuvo ${JSON.stringify(real)}, esperaba ${JSON.stringify(esperado)}`}`);
};
const luces = (m: Map<string, Msg>, broker = true) => Object.fromEntries(estadoEquipo(m, T, broker).map((s) => [s.id, s.luz]));
const mapa = (xs: [string, string, number, boolean][]) => new Map(xs.map(([k, v, hace, r]) => [k, { v, t: T - hace, r }]));

console.log('\nEscenario 1 · nadie conectado: solo hay valores retenidos de la sesión del 2 de diciembre');
espera('todos en rojo', luces(mapa([['MEVKRA/NX/Estado_PLC', '{"estado":"online"}', 1000, true], ['MEVKRA/NX/Cajas_U311', '0', 1000, true], ['MEVKRA/ABB/Estado', 'STOPPED', 1000, true]])),
  { pablo: 'off', david: 'off', daniel: 'off', luis: 'off' });

console.log('\nEscenario 2 · Pablo corre NX + PLC: llega Estado_PLC cada 5 s');
espera('Pablo en verde, los demás en rojo', luces(mapa([['MEVKRA/NX/Estado_PLC', '{"estado":"online"}', 3000, false], ['MEVKRA/NX/Banda_BC311_Velocidad', '700', 2000, false]])),
  { pablo: 'ok', david: 'off', daniel: 'off', luis: 'off' });

console.log('\nEscenario 3 · Pablo apagó hace 2 minutos');
espera('Pablo pasa a rojo', luces(mapa([['MEVKRA/NX/Estado_PLC', '{"estado":"online"}', 120000, false]])).pablo, 'off');

console.log('\nEscenario 4 · David corre RobotStudio: llegan los ángulos');
espera('David en verde', luces(mapa([['APM_ROBOT/J1', '12.5', 400, false]])).david, 'ok');
espera('o el PLC de Pablo confirma el enlace con RobotStudio', luces(mapa([['MEVKRA/NX/Robot_Enlace_ABB', '1', 2000, false]])).david, 'ok');
espera('un enlace retenido viejo no cuenta', luces(mapa([['MEVKRA/NX/Robot_Enlace_ABB', '1', 2000, true]])).david, 'off');

console.log('\nEscenario 4b · solo Pablo: su Node-RED repite las tomas APM_ROBOT/DI_* cada 1 s');
espera('Pablo verde y David sigue en rojo', luces(mapa([['APM_ROBOT/DI_VASOS', '0', 800, false], ['APM_ROBOT/DI_BOTEL', '0', 800, false]])), { pablo: 'ok', david: 'off', daniel: 'off', luis: 'off' });

console.log('\nEscenario 5 · Daniel con el SCADA abierto');
espera('con latido: verde', luces(mapa([['MEVKRA/SCADA/Estado', '{"estado":"online"}', 4000, false]])).daniel, 'ok');
espera('sin latido pero mandó arranque hace 3 min: ámbar', luces(mapa([['MEVKRA/NX/Boton_Arranque', '1', 180000, false]])).daniel, 'espera');
espera('una orden del SCADA no enciende a Pablo', luces(mapa([['MEVKRA/NX/Boton_Arranque', '1', 1000, false]])).pablo, 'off');
espera('cierra el SCADA: Estado offline en vivo lo pone en rojo', luces(mapa([['MEVKRA/SCADA/Latido', '1', 3000, false], ['MEVKRA/SCADA/Estado', 'offline', 500, false]])).daniel, 'off');
espera('vuelve a abrir: el latido posterior lo enciende', luces(mapa([['MEVKRA/SCADA/Estado', 'offline', 9000, false], ['MEVKRA/SCADA/Latido', '1', 1000, false]])).daniel, 'ok');
espera('turno y OEE también cuentan como señal', luces(mapa([['MEVKRA/SCADA/OEE', '{"oee":0.7}', 4000, false]])).daniel, 'ok');
espera('el turno aparece en el detalle', estadoEquipo(mapa([['MEVKRA/SCADA/Latido', '1', 1000, false], ['MEVKRA/SCADA/Turno', '{"operador":"Jorge Jaramillo"}', 99999, true]]), T, true)[2].detalle, 'latido hace 1 s · operador en turno: Jorge Jaramillo');

console.log('\nEscenario 6 · Luis corre Simulink');
espera('tronco cada 1 s: verde', luces(mapa([['MEVKRA/TRONCO/variables', '{}', 1000, false]])).luis, 'ok');
espera('solo yogurt cada 10 s: verde', luces(mapa([['MEVKRA/YOGUR/variables', '{}', 12000, false]])).luis, 'ok');

console.log('\nEscenario 7 · todo el equipo conectado a la vez');
espera('los cuatro en verde', luces(mapa([['MEVKRA/NX/Estado_PLC', '{}', 2000, false], ['APM_ROBOT/J2', '30', 300, false], ['MEVKRA/SCADA/Estado', '{}', 3000, false], ['MEVKRA/TRONCO/variables', '{}', 900, false]])),
  { pablo: 'ok', david: 'ok', daniel: 'ok', luis: 'ok' });

console.log('\nEscenario 9 · en línea, pero ¿en proceso o detenido?');
const proc = (m: Map<string, Msg>, c = new Map<string, number>()) => Object.fromEntries(estadoEquipo(m, T, true, c).map((x) => [x.id, x.proceso.texto]));
espera('Pablo en línea con la línea parada: Detenido', proc(mapa([['MEVKRA/NX/Estado_PLC', '{}', 2000, false], ['MEVKRA/NX/Produciendo', 'false', 2000, false]])).pablo, 'Detenido');
espera('Pablo produciendo a 1477 cajas/h', proc(mapa([['MEVKRA/NX/Estado_PLC', '{}', 2000, false], ['MEVKRA/NX/Produciendo', 'true', 2000, false], ['MEVKRA/NX/Receta_Activa', '1477', 2000, false]])).pablo, 'En proceso · 1477 cajas/h');
espera('paro de emergencia', proc(mapa([['MEVKRA/NX/Estado_PLC', '{}', 2000, false], ['MEVKRA/NX/Produciendo', 'true', 2000, false], ['MEVKRA/NX/Paro_Emergencia', 'true', 2000, false]])).pablo, 'Paro de emergencia');
espera('robot con ángulos que cambian: En movimiento', proc(mapa([['APM_ROBOT/J1', '10', 300, false]]), new Map([['APM_ROBOT/J1', T - 500]])).david, 'En movimiento');
espera('robot que publica pero no cambia: Quieto', proc(mapa([['APM_ROBOT/J1', '10', 300, false]]), new Map([['APM_ROBOT/J1', T - 60000]])).david, 'Quieto');
espera('Daniel ve la línea en proceso', proc(mapa([['MEVKRA/SCADA/Estado', '{}', 2000, false], ['MEVKRA/NX/Estado_PLC', '{}', 2000, false], ['MEVKRA/NX/Produciendo', 'true', 2000, false]])).daniel, 'Línea en proceso');
espera('Luis en incubación', proc(mapa([['MEVKRA/YOGUR/variables', '{"fase":2}', 3000, false]])).luis, 'En proceso · incubación');
espera('desconectado: sin estado de proceso', proc(mapa([])).pablo, '—');

console.log('\nEscenario 8 · el portal pierde el broker');
espera('todos en rojo aunque haya datos', luces(mapa([['MEVKRA/NX/Estado_PLC', '{}', 2000, false]]), false), { pablo: 'off', david: 'off', daniel: 'off', luis: 'off' });

console.log(`\n${ok} correctos · ${mal} con error`);
if (mal) process.exit(1);
