// ¿Está conectado cada compañero? Se decide solo con mensajes en vivo del broker (no con valores retenidos).
// Lógica pura para poder probarla: scripts/equipo-conexion.prueba.ts
export interface Msg { v: string; t: number; r: boolean }
export type Luz = 'ok' | 'espera' | 'off';
export interface Proceso { p: 'marcha' | 'parado' | 'alerta' | 'nd'; texto: string }
export interface Sistema { id: string; persona: string; sistema: string; luz: Luz; estado: string; detalle: string; ultimo: number | null; proceso: Proceso }
const FASES = ['llenado', 'incubación', 'corte y enfriamiento', 'listo para pulmón'];

export const VIVO_MS = 20000; // Node-RED publica Estado_PLC cada 5 s; 20 s sin nada vivo = desconectado
const COMANDO = /\/(Boton_[^/]*|[^/]*_Consigna|Receta_Cajas_Hora|Linea_U31\d_Elegida|Comando)$/;

function ultimoVivo(m: Map<string, Msg>, prefijos: string[], filtro: (k: string) => boolean = () => true) {
  let t: number | null = null;
  for (const [k, x] of m) if (!x.r && prefijos.some((p) => k.startsWith(p)) && filtro(k) && (t == null || x.t > t)) t = x.t;
  return t;
}
const hace = (ms: number) => (ms < 60000 ? `${Math.max(0, Math.round(ms / 1000))} s` : ms < 3600000 ? `${Math.round(ms / 60000)} min` : `${Math.round(ms / 3600000)} h`);

// cambios: cuándo cambió por última vez el valor de cada tópico (para saber si el robot se está moviendo)
export function estadoEquipo(m: Map<string, Msg>, ahora: number, brokerOk: boolean, cambios: Map<string, number> = new Map()): Sistema[] {
  const base: Omit<Sistema, 'luz' | 'estado' | 'detalle' | 'ultimo' | 'proceso'>[] = [
    { id: 'pablo', persona: 'Pablo', sistema: 'NX MCD + PLC' },
    { id: 'david', persona: 'David', sistema: 'Robot ABB · RobotStudio' },
    { id: 'daniel', persona: 'Daniel', sistema: 'SCADA · Node-RED' },
    { id: 'luis', persona: 'Luis', sistema: 'Simulink · tronco y yogurt' },
  ];
  const ND: Proceso = { p: 'nd', texto: '—' };
  if (!brokerOk) return base.map((b) => ({ ...b, luz: 'off', estado: 'Sin broker', detalle: 'El portal no está conectado al broker MQTT', ultimo: null, proceso: ND }));
  const fresco = (t: number | null, ms = VIVO_MS) => t != null && ahora - t < ms;
  const out: Sistema[] = [];

  // Pablo: cualquier dato vivo de MEVKRA/NX que no sea una orden del SCADA (Estado_PLC llega cada 5 s) y las tomas
  // APM_ROBOT/DI_VASOS, DI_BOTEL y DI_POTES, que su Node-RED repite cada 1 s (documento de tags, tabla 21)
  const tNX = Math.max(ultimoVivo(m, ['MEVKRA/NX/'], (k) => !COMANDO.test(k)) ?? 0, ultimoVivo(m, ['APM_ROBOT/DI_']) ?? 0) || null;
  const plcRet = m.get('MEVKRA/NX/Estado_PLC');
  out.push({ ...base[0], ultimo: tNX,
    ...(fresco(tNX) ? { luz: 'ok', estado: 'En línea', detalle: `datos del PLC hace ${hace(ahora - tNX!)}` }
      : { luz: 'off', estado: 'Desconectado', detalle: tNX ? `último dato hace ${hace(ahora - tNX)}` : plcRet ? 'solo valores guardados de la última sesión' : 'sin datos' }) } as Sistema);

  // David: ángulos o estado del robot en vivo, o el PLC confirma que le llegan los ángulos de RobotStudio
  const tRob = ultimoVivo(m, ['APM_ROBOT/', 'MEVKRA/ABB/'], (k) => !k.startsWith('APM_ROBOT/DI_'));
  const enlace = m.get('MEVKRA/NX/Robot_Enlace_ABB');
  const enlaceOk = !!enlace && !enlace.r && fresco(enlace.t) && (enlace.v === '1' || enlace.v === 'true');
  out.push({ ...base[1], ultimo: tRob,
    ...(fresco(tRob) ? { luz: 'ok', estado: 'En línea', detalle: `robot hace ${hace(ahora - tRob!)}` }
      : enlaceOk ? { luz: 'ok', estado: 'En línea', detalle: 'el PLC recibe los ángulos de RobotStudio' }
        : { luz: 'off', estado: 'Desconectado', detalle: tRob ? `último dato hace ${hace(ahora - tRob)}` : 'sin datos de RobotStudio' }) } as Sistema);

  // Daniel: latido del SCADA en MEVKRA/SCADA/#; si no hay latido pero mandó órdenes hace poco, queda en ámbar
  // MEVKRA/SCADA/Estado = «offline» (última voluntad del SCADA al cerrarse) no cuenta como señal de vida y lo apaga al instante
  const est = m.get('MEVKRA/SCADA/Estado');
  const cerrado = !!est && !est.r && /offline/i.test(est.v);
  const tSc = ultimoVivo(m, ['MEVKRA/SCADA/'], (k) => k !== 'MEVKRA/SCADA/Estado' || !/offline/i.test(m.get(k)!.v));
  const tCmd = ultimoVivo(m, ['MEVKRA/NX/'], (k) => COMANDO.test(k));
  let operador = '';
  try { operador = String(JSON.parse(m.get('MEVKRA/SCADA/Turno')?.v ?? '{}').operador ?? '').trim(); } catch { /* sin JSON */ }
  out.push({ ...base[2], ultimo: tSc ?? tCmd,
    ...(cerrado && (tSc == null || est!.t >= tSc) ? { luz: 'off', estado: 'SCADA cerrado', detalle: `se desconectó hace ${hace(ahora - est!.t)}` }
      : fresco(tSc) ? { luz: 'ok', estado: 'En línea', detalle: `latido hace ${hace(ahora - tSc!)}${operador ? ` · operador en turno: ${operador}` : ''}` }
      : fresco(tCmd, 10 * 60000) ? { luz: 'espera', estado: 'Sin latido', detalle: `última orden hace ${hace(ahora - tCmd!)}` }
        : { luz: 'off', estado: 'Desconectado', detalle: tSc ? `último latido hace ${hace(ahora - tSc)}` : 'sin latido del SCADA' }) } as Sistema);

  // Luis: tronco cada 1 s o yogurt cada 10 s
  const tTr = ultimoVivo(m, ['MEVKRA/TRONCO/']), tYo = ultimoVivo(m, ['MEVKRA/YOGUR/']);
  const ok = fresco(tTr) || fresco(tYo, 40000);
  const ult = Math.max(tTr ?? 0, tYo ?? 0) || null;
  out.push({ ...base[3], ultimo: ult,
    ...(ok ? { luz: 'ok', estado: 'En línea', detalle: [fresco(tTr) ? 'tronco' : '', fresco(tYo, 40000) ? 'yogurt' : ''].filter(Boolean).join(' y ') + ' en vivo' }
      : { luz: 'off', estado: 'Desconectado', detalle: ult ? `último dato hace ${hace(ahora - ult)}` : 'sin datos de Simulink' }) } as Sistema);

  // estado del proceso de cada uno (solo si está en línea)
  const si = (k: string) => { const x = m.get(k)?.v; return x === '1' || x === 'true'; };
  const lineaViva = out[0].luz === 'ok';
  const linea = (): Proceso => si('MEVKRA/NX/Paro_Emergencia') ? { p: 'alerta', texto: 'Paro de emergencia' }
    : si('MEVKRA/NX/Produciendo') ? { p: 'marcha', texto: `En proceso${m.get('MEVKRA/NX/Receta_Activa')?.v && m.get('MEVKRA/NX/Receta_Activa')!.v !== '0' ? ` · ${m.get('MEVKRA/NX/Receta_Activa')!.v} cajas/h` : ''}` }
      : { p: 'parado', texto: 'Detenido' };
  out[0].proceso = lineaViva ? linea() : ND;
  const mov = Math.max(0, ...['J1', 'J2', 'J3', 'J4', 'Gripper'].map((j) => cambios.get(`APM_ROBOT/${j}`) ?? 0));
  out[1].proceso = out[1].luz !== 'ok' ? ND : si('APM_ROBOT/Emergencia') ? { p: 'alerta', texto: 'Emergencia del robot' }
    : ahora - mov < 3000 ? { p: 'marcha', texto: 'En movimiento' } : { p: 'parado', texto: 'Quieto' };
  out[2].proceso = out[2].luz === 'off' ? ND : lineaViva ? { ...linea(), texto: `Línea ${linea().p === 'marcha' ? 'en proceso' : linea().p === 'alerta' ? 'en paro de emergencia' : 'detenida'}` } : { p: 'nd', texto: 'Sin datos de la línea' };
  if (out[3].luz !== 'ok') out[3].proceso = ND;
  else {
    let fase = 0, desvio = false;
    try { fase = Number(JSON.parse(m.get('MEVKRA/YOGUR/variables')?.v ?? '{}').fase) || 0; } catch { /* sin JSON */ }
    try { desvio = Number(JSON.parse(m.get('MEVKRA/TRONCO/variables')?.v ?? '{}').FDV_1212) === 1; } catch { /* sin JSON */ }
    out[3].proceso = desvio ? { p: 'alerta', texto: 'Desviando leche · PCC-2' } : { p: 'marcha', texto: fase ? `En proceso · ${FASES[fase - 1] ?? `fase ${fase}`}` : 'En proceso' };
  }
  return out;
}
