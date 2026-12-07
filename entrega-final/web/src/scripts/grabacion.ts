// Registro de una sesión del gemelo digital: mientras el equipo opera, convierte los mensajes MQTT en vivo
// (contrato de tópicos del documento 20) en tramos de marcha y paro, eventos, cajas y OEE.
// Lógica pura para poder probarla: scripts/grabacion.prueba.ts

export type TipoEvento = 'inicio' | 'fin' | 'arranque' | 'paro' | 'receta' | 'emergencia' | 'emergencia-fin' | 'guarda' | 'guarda-fin'
  | 'plc-caido' | 'plc-vuelve' | 'robot' | 'robot-fin' | 'orden';
export interface Evento { t: number; tipo: TipoEvento; texto: string; topico?: string; valor?: string }
export interface Tramo { a: number; b: number | null; marcha: boolean; causa: string; enviado?: boolean }
export interface Sesion {
  id: string; inicio: number; fin: number | null;
  marcha: boolean | null; tramos: Tramo[]; eventos: Evento[];
  cajas0: Record<string, number | null>; cajas: Record<string, number | null>;
  robot: Record<string, number>; tomas: Record<string, boolean>;
  oee: { t: number; v: number }[]; recetas: number[];
  plc: boolean | null; plcT: number; emergencia: boolean; guardas: Record<string, boolean>; ultimaOrden: { t: number; k: string } | null;
  mensajes: number;
}
export interface Valor { v: string; t: number; r: boolean }

export const LINEAS = ['U311', 'U312', 'U313'] as const;
export const NOMBRE_LINEA: Record<string, string> = { U311: 'Vasos', U312: 'Botellas', U313: 'Potes' };
const GUARDAS: Record<string, string> = {
  Puerta_Llenadora_Cerrada: 'la guarda de la llenadora', Puerta_Encajonadora_Cerrada: 'la guarda de la encajonadora', Puerta_Cerradoras_Cerrada: 'la guarda de las cerradoras',
};
export const PLC_SILENCIO_MS = 15000; // Node-RED publica Estado_PLC cada 5 s (documento 20)
const NX = 'MEVKRA/NX/';
const si = (v: string | undefined) => v === '1' || v === 'true';
const num = (v: string | undefined) => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };
const hhmmss = (t: number) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function plcEnLinea(v: string | undefined): boolean | null {
  if (v == null) return null;
  try { const d = JSON.parse(v); if (d && typeof d === 'object') return d.estado === 'online'; } catch { /* texto plano */ }
  return v === 'online';
}
function oeeDe(v: string): number | null {
  try {
    const d = JSON.parse(v);
    const x = typeof d === 'number' ? d : Number(d?.oee ?? d?.OEE);
    if (!Number.isFinite(x)) return null;
    return x <= 1.5 ? x * 100 : x;
  } catch { return num(v) == null ? null : (num(v)! <= 1.5 ? num(v)! * 100 : num(v)!); }
}

const dos = (n: number) => String(n).padStart(2, '0');
const idSesion = (t: number) => { const d = new Date(t); return `G-${d.getFullYear()}${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}`; };
// arranca con la foto actual de los tags (incluidos los retenidos): así sabe si la línea ya venía andando
export function nuevaSesion(ahora: number, foto: Map<string, Valor>): Sesion {
  const g = (tag: string) => foto.get(NX + tag)?.v;
  const marcha = g('Produciendo') == null ? null : si(g('Produciendo'));
  const plcV = foto.get(NX + 'Estado_PLC');
  const plc = plcEnLinea(plcV?.v);
  const s: Sesion = {
    id: idSesion(ahora), inicio: ahora, fin: null,
    marcha, tramos: marcha == null ? [] : [{ a: ahora, b: null, marcha, causa: marcha ? 'En marcha' : 'Detenida al iniciar' }], eventos: [],
    cajas0: Object.fromEntries(LINEAS.map((l) => [l, num(g(`Cajas_${l}`))])), cajas: Object.fromEntries(LINEAS.map((l) => [l, num(g(`Cajas_${l}`))])),
    robot: Object.fromEntries(LINEAS.map((l) => [l, 0])), tomas: Object.fromEntries(LINEAS.map((l) => [l, si(g(`Sensor_Robot_${l}`))])),
    oee: [], recetas: num(g('Receta_Activa')) ? [num(g('Receta_Activa'))!] : [],
    plc: plc && plcV && !plcV.r ? true : plc, plcT: plcV && !plcV.r ? plcV.t : 0, emergencia: si(g('Paro_Emergencia')),
    guardas: Object.fromEntries(Object.keys(GUARDAS).map((k) => [k, g(k) == null ? true : si(g(k))])), ultimaOrden: null, mensajes: 0,
  };
  s.eventos.push({ t: ahora, tipo: 'inicio', texto: marcha == null ? 'Inicia la grabación · sin dato de la línea todavía' : `Inicia la grabación · línea ${marcha ? 'en marcha' : 'detenida'}` });
  return s;
}

// por qué se detuvo la línea, con lo que se sabe en ese instante
function causaParo(s: Sesion, t: number): string {
  if (s.emergencia) return 'Paro de emergencia';
  const g = Object.entries(s.guardas).find(([, ok]) => !ok);
  if (g) return `Se abrió ${GUARDAS[g[0]]}`;
  if (s.plc === false) return 'Sin comunicación con el PLC';
  if (s.ultimaOrden && t - s.ultimaOrden.t < 4000 && /Boton_(Paro|Reposo)/.test(s.ultimaOrden.k)) return /Reposo/.test(s.ultimaOrden.k) ? 'Reposo desde el SCADA' : 'Paro desde el SCADA';
  return 'Paro de la línea';
}
function cambiarMarcha(s: Sesion, t: number, marcha: boolean, causa: string) {
  const abierto = s.tramos.at(-1);
  if (abierto && abierto.b == null) { if (abierto.marcha === marcha) return; abierto.b = t; }
  s.tramos.push({ a: t, b: null, marcha, causa });
  s.marcha = marcha;
}
// si la causa llega un instante después del paro (el PLC publica Produciendo antes que la emergencia), se corrige
function afinarCausa(s: Sesion, t: number) {
  const x = s.tramos.at(-1);
  if (x && !x.marcha && x.b == null && t - x.a < 3000) x.causa = causaParo(s, x.a);
}
const ev = (s: Sesion, e: Evento) => { s.eventos.push(e); if (s.eventos.length > 2000) s.eventos.splice(1, s.eventos.length - 2000); };

// un mensaje del broker; los retenidos no cuentan (son la foto de otra sesión)
export function registrar(s: Sesion, k: string, v: string, t: number, r: boolean): boolean {
  if (s.fin != null || r) return false;
  s.mensajes++;
  if (k === 'MEVKRA/SCADA/OEE') { const o = oeeDe(v); if (o != null) { s.oee.push({ t, v: o }); return true; } return false; }
  if (k.startsWith('MEVKRA/SCADA/') || k === 'MEVKRA/ABB/Comando') { if (!/\/(Latido|Estado|Turno)$/.test(k)) { s.ultimaOrden = { t, k }; ev(s, { t, tipo: 'orden', texto: `Orden del SCADA · ${k.split('/').pop()!.replace(/_/g, ' ')} = ${v}`, topico: k, valor: v }); return true; } return false; }
  if (!k.startsWith(NX)) return false;
  const tag = k.slice(NX.length);
  if (tag === 'Estado_PLC') {
    const on = plcEnLinea(v); s.plcT = t;
    if (on != null && on !== s.plc) {
      if (s.plc != null || !on) ev(s, { t, tipo: on ? 'plc-vuelve' : 'plc-caido', texto: on ? 'Vuelve la comunicación con el PLC' : 'Se pierde la comunicación con el PLC', topico: k, valor: v });
      s.plc = on; if (!on) afinarCausa(s, t); return true;
    }
    s.plc = on ?? s.plc; return false;
  }
  if (/^Boton_|_Consigna$|^Receta_Cajas_Hora$|^Linea_U31\d_Elegida$/.test(tag)) {
    s.ultimaOrden = { t, k };
    ev(s, { t, tipo: 'orden', texto: `Orden del SCADA · ${tag.replace(/_Consigna$/, '').replace(/_/g, ' ')} = ${v}`, topico: k, valor: v });
    return true;
  }
  if (tag === 'Produciendo') {
    const m = si(v);
    if (m === s.marcha) return false;
    const causa = m ? 'En marcha' : causaParo(s, t);
    cambiarMarcha(s, t, m, causa);
    ev(s, { t, tipo: m ? 'arranque' : 'paro', texto: m ? 'Arranca la línea' : `Se detiene la línea · ${causa}`, topico: k, valor: v });
    return true;
  }
  if (tag === 'Receta_Activa') {
    const n = num(v);
    if (!n || n === s.recetas.at(-1)) return false;
    s.recetas.push(n);
    ev(s, { t, tipo: 'receta', texto: `Receta activa: ${n.toLocaleString('es-CO')} cajas/h`, topico: k, valor: v });
    return true;
  }
  if (tag === 'Paro_Emergencia') {
    const on = si(v);
    if (on === s.emergencia) return false;
    s.emergencia = on;
    ev(s, { t, tipo: on ? 'emergencia' : 'emergencia-fin', texto: on ? 'Paro de emergencia activado' : 'Paro de emergencia liberado', topico: k, valor: v });
    if (on) afinarCausa(s, t);
    return true;
  }
  if (tag in GUARDAS) {
    const ok = si(v);
    if (ok === s.guardas[tag]) return false;
    s.guardas[tag] = ok;
    ev(s, { t, tipo: ok ? 'guarda-fin' : 'guarda', texto: ok ? `Se cerró ${GUARDAS[tag]}` : `Se abrió ${GUARDAS[tag]}`, topico: k, valor: v });
    if (!ok) afinarCausa(s, t);
    return true;
  }
  const c = /^Cajas_(U31\d)$/.exec(tag);
  if (c) { const n = num(v); if (n == null) return false; if (s.cajas0[c[1]] == null) s.cajas0[c[1]] = n; s.cajas[c[1]] = n; return true; }
  const rb = /^Sensor_Robot_(U31\d)$/.exec(tag);
  if (rb) {
    const on = si(v), antes = s.tomas[rb[1]];
    s.tomas[rb[1]] = on;
    // flanco de bajada: el robot se llevó la caja de la toma
    if (antes && !on) { s.robot[rb[1]]++; return true; }
    return false;
  }
  if (tag === 'Robot_Enlace_ABB') {
    const on = si(v);
    const ult = [...s.eventos].reverse().find((e) => e.tipo === 'robot' || e.tipo === 'robot-fin');
    if ((ult?.tipo === 'robot') === on) return false;
    ev(s, { t, tipo: on ? 'robot' : 'robot-fin', texto: on ? 'RobotStudio enlazado: llegan los ángulos del robot' : 'RobotStudio deja de enviar ángulos', topico: k, valor: v });
    return true;
  }
  return false;
}

// cada segundo: si Node-RED deja de publicar Estado_PLC, el PLC se da por perdido
export function revisar(s: Sesion, ahora: number): boolean {
  if (s.fin != null || s.plc !== true || !s.plcT || ahora - s.plcT < PLC_SILENCIO_MS) return false;
  s.plc = false;
  ev(s, { t: ahora, tipo: 'plc-caido', texto: `Se pierde la comunicación con el PLC · ${Math.round(PLC_SILENCIO_MS / 1000)} s sin aviso de Node-RED` });
  return true;
}

export function terminar(s: Sesion, ahora: number) {
  if (s.fin != null) return;
  const x = s.tramos.at(-1);
  if (x && x.b == null) x.b = ahora;
  s.fin = ahora;
  ev(s, { t: ahora, tipo: 'fin', texto: 'Termina la grabación' });
}

export interface Resumen {
  dura: number; marcha: number; parada: number; sinDato: number; disponibilidad: number | null;
  paros: Tramo[]; cajas: Record<string, number>; totalCajas: number; robot: number; oee: number | null; oeeUlt: number | null; recetas: number[]; eventos: number;
}
export function resumen(s: Sesion, ahora: number): Resumen {
  const fin = s.fin ?? ahora, dura = Math.max(0, fin - s.inicio);
  let marcha = 0, parada = 0;
  s.tramos.forEach((x) => { const d = (x.b ?? fin) - x.a; if (x.marcha) marcha += d; else parada += d; });
  const cajas = Object.fromEntries(LINEAS.map((l) => [l, s.cajas[l] != null && s.cajas0[l] != null ? Math.max(0, s.cajas[l]! - s.cajas0[l]!) : 0]));
  const conDato = marcha + parada;
  return {
    dura, marcha, parada, sinDato: Math.max(0, dura - conDato), disponibilidad: conDato > 0 ? (marcha / conDato) * 100 : null,
    paros: s.tramos.filter((x) => !x.marcha && x.causa !== 'Detenida al iniciar'),
    cajas, totalCajas: Object.values(cajas).reduce((a, b) => a + b, 0), robot: Object.values(s.robot).reduce((a, b) => a + b, 0),
    oee: s.oee.length ? s.oee.reduce((a, x) => a + x.v, 0) / s.oee.length : null, oeeUlt: s.oee.at(-1)?.v ?? null,
    recetas: [...new Set(s.recetas)], eventos: s.eventos.length,
  };
}

// paros cerrados que se pueden pasar al MES (tabla paros: causa de la lista del MES y minutos > 0)
export const MIN_PARO_MS = 5000;
export function parosParaMes(s: Sesion) {
  return s.tramos.filter((x) => !x.marcha && x.b != null && !x.enviado && x.causa !== 'Detenida al iniciar' && x.b - x.a >= MIN_PARO_MS).map((x) => ({
    tramo: x,
    fila: {
      linea: 'Yogurts', equipo: 'U311 Llenadora de vasos',
      causa: /emergencia|guarda|PLC/i.test(x.causa) ? 'Falla' : 'Otra',
      minutos: Math.max(0.1, Math.round(((x.b! - x.a) / 60000) * 10) / 10),
      nota: `Gemelo digital · ${x.causa} · ${hhmmss(x.a)}–${hhmmss(x.b!)} · sesión ${s.id}`,
      origen: 'Gemelo digital',
    },
  }));
}

export function csvSesion(s: Sesion): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const fecha = (t: number) => new Date(t).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(',', '');
  const filas = [['Hora', 'Evento', 'Descripción', 'Tópico', 'Valor'].map(esc).join(';'),
    ...s.eventos.map((e) => [fecha(e.t), e.tipo, e.texto, e.topico ?? '', e.valor ?? ''].map(esc).join(';'))];
  const r = resumen(s, s.fin ?? Date.now());
  filas.push('', ['Resumen', ''].map(esc).join(';'),
    ...([['Sesión', s.id], ['Inicio', fecha(s.inicio)], ['Fin', s.fin ? fecha(s.fin) : 'en curso'], ['Minutos grabados', (r.dura / 60000).toFixed(1)],
      ['Minutos en marcha', (r.marcha / 60000).toFixed(1)], ['Minutos detenida', (r.parada / 60000).toFixed(1)], ['Paros', r.paros.length],
      ...LINEAS.map((l) => [`Cajas ${l}`, r.cajas[l]]), ['Cajas tomadas por el robot', r.robot],
      ['OEE promedio del SCADA (%)', r.oee == null ? '' : r.oee.toFixed(1)], ['Recetas usadas (cajas/h)', r.recetas.join(' · ')]] as [string, unknown][]).map((x) => x.map(esc).join(';')));
  return filas.join('\n');
}
