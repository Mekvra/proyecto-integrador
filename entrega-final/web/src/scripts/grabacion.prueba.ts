// Escenarios de la grabación de una sesión del gemelo. Ejecutar: node src/scripts/grabacion.prueba.ts
import { nuevaSesion, registrar, revisar, terminar, resumen, parosParaMes, type Valor } from './grabacion.ts';

const T = 1_800_000_000_000;
let ok = 0, mal = 0;
const espera = (nombre: string, real: unknown, esperado: unknown) => {
  const bien = JSON.stringify(real) === JSON.stringify(esperado);
  bien ? ok++ : mal++;
  console.log(`${bien ? '✓' : '✗'} ${nombre}${bien ? '' : `  → obtuvo ${JSON.stringify(real)}, esperaba ${JSON.stringify(esperado)}`}`);
};
const foto = (xs: [string, string, boolean][]) => new Map<string, Valor>(xs.map(([k, v, r]) => [`MEVKRA/NX/${k}`, { v, t: T - 1000, r }]));
const NX = (s: any, tag: string, v: string, seg: number, r = false) => registrar(s, `MEVKRA/NX/${tag}`, v, T + seg * 1000, r);

console.log('\nEscenario 1 · se graba con la línea detenida, arranca, para con emergencia y vuelve');
{
  const s = nuevaSesion(T, foto([['Produciendo', '0', true], ['Cajas_U311', '77', true], ['Cajas_U312', '30', true], ['Estado_PLC', '{"estado":"online"}', true]]));
  espera('arranca detenida', s.marcha, false);
  NX(s, 'Estado_PLC', '{"estado":"online"}', 1);
  NX(s, 'Receta_Activa', '900', 2);
  NX(s, 'Produciendo', '1', 3);
  for (let i = 1; i <= 10; i++) NX(s, 'Cajas_U311', String(77 + i), 3 + i * 6);
  NX(s, 'Sensor_Robot_U311', '1', 20); NX(s, 'Sensor_Robot_U311', '0', 24);
  NX(s, 'Produciendo', '0', 70);
  NX(s, 'Paro_Emergencia', '1', 70.5);
  NX(s, 'Paro_Emergencia', '0', 100);
  NX(s, 'Produciendo', '1', 103);
  registrar(s, 'MEVKRA/SCADA/OEE', '{"oee":72.5}', T + 110_000, false);
  terminar(s, T + 130_000);
  const r = resumen(s, T + 130_000);
  espera('cajas U311 desde que empezó la grabación', r.cajas.U311, 10);
  espera('cajas U312 sin cambio', r.cajas.U312, 0);
  espera('una caja tomada por el robot', r.robot, 1);
  espera('un paro, con la causa que llegó medio segundo después', r.paros.map((x) => x.causa), ['Paro de emergencia']);
  espera('marcha 67 + 27 s', Math.round(r.marcha / 1000), 94);
  espera('receta', r.recetas, [900]);
  espera('OEE', r.oee, 72.5);
  const p = parosParaMes(s);
  espera('el paro pasa al MES como Falla de 0,6 min', p.map((x) => [x.fila.causa, x.fila.minutos]), [['Falla', 0.6]]);
  p.forEach((x) => (x.tramo.enviado = true));
  espera('no se envía dos veces', parosParaMes(s).length, 0);
}

console.log('\nEscenario 2 · los retenidos no cuentan y el PLC se calla');
{
  const s = nuevaSesion(T, foto([['Produciendo', '1', false], ['Estado_PLC', '{"estado":"online"}', false]]));
  espera('retenido ignorado', NX(s, 'Produciendo', '0', 1, true), false);
  espera('sigue en marcha', s.marcha, true);
  espera('a los 10 s el PLC sigue bien', revisar(s, T + 10_000), false);
  espera('a los 16 s sin aviso se da por perdido', revisar(s, T + 16_000), true);
  NX(s, 'Produciendo', '0', 17);
  espera('el paro se atribuye al PLC', s.tramos.at(-1)!.causa, 'Sin comunicación con el PLC');
}

console.log('\nEscenario 3 · paro desde el SCADA y guarda abierta');
{
  const s = nuevaSesion(T, foto([['Produciendo', '1', false]]));
  NX(s, 'Boton_Paro', '1', 5); NX(s, 'Produciendo', '0', 5.4);
  espera('paro del operador', s.tramos.at(-1)!.causa, 'Paro desde el SCADA');
  NX(s, 'Produciendo', '1', 20);
  NX(s, 'Puerta_Llenadora_Cerrada', '0', 30); NX(s, 'Produciendo', '0', 30.2);
  espera('guarda', s.tramos.at(-1)!.causa, 'Se abrió la guarda de la llenadora');
  terminar(s, T + 32_000);
  espera('el paro de 1,8 s no pasa al MES; el de 14,6 s sí, como Otra', parosParaMes(s).map((x) => x.fila.causa), ['Otra']);
}

console.log(`\n${ok} bien, ${mal} mal`);
if (mal) process.exit(1);
