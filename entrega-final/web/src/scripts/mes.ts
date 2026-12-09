// MES de Lácteos Altos de Teusacá: lógica de la plataforma (Supabase).
// Vistas por nivel de la pirámide ISA-95: piso de planta (operario), operaciones (supervisor, calidad,
// mantenimiento), gestión de planta (jefe) y negocio (gerencia). Todo sale de los registros de la base de datos;
// lo que genera la pasarela simulada viene marcado con origen = 'Simulación' y se muestra con la etiqueta SIM.
// Los textos se pintan con textContent (sin HTML de usuarios).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { tipoAviso, puedeAtender, estadosPermitidos, type TipoAviso } from './avisos';
import { estadoEquipo, type Sistema } from './equipo-conexion';
import { leerOee, leerTurno } from './scada-oee';
import { nuevaSesion, registrar as grRegistrar, revisar as grRevisar, terminar as grTerminar, resumen as grResumen, parosParaMes, csvSesion, LINEAS as GR_LINEAS, NOMBRE_LINEA as GR_NOMBRE, type Sesion, type TipoEvento } from './grabacion';

type Fila = Record<string, any>;
// Ningún vacío se pinta como texto: append, prepend y replaceChildren ignoran null, undefined y false
// (sin esto el navegador escribe «null» cuando una parte de la ventana no aplica al rol).
for (const m of ['append', 'prepend', 'replaceChildren'] as const) {
  const original = Element.prototype[m] as (...x: (Node | string)[]) => void;
  (Element.prototype as any)[m] = function (this: Element, ...xs: unknown[]) { return original.apply(this, xs.filter((x) => x != null && x !== false) as (Node | string)[]); };
}
type Kid = Node | string | number | null | undefined | false | Kid[];

// ---------------------------------------------------------------- utilidades
function h(tag: string, p: Record<string, any> = {}, ...kids: Kid[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'required' || k === 'hidden' || k === 'selected') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  const add = (c: Kid) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : String(c));
  };
  kids.forEach(add);
  return el;
}
const svgNS = 'http://www.w3.org/2000/svg';
function s(tag: string, attrs: Record<string, any> = {}, ...kids: (Node | string | null | false)[]): SVGElement {
  const el = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, String(v));
  }
  kids.forEach((c) => c && el.append(c));
  return el;
}

const miles = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('es-CO', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
const pct = (x: number | null) => (x == null || !Number.isFinite(x) ? '—' : `${miles(x * 100, 1)} %`);
function cop(n: number | null) {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n), sg = n < 0 ? '−' : '';
  if (a >= 1e6) return `${sg}$ ${miles(a / 1e6, a >= 1e8 ? 0 : 1)} M`;
  return `${sg}$ ${miles(a)}`;
}
const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const hora = (iso: string | number) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function dur(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (ms < 60000) return `${Math.max(0, Math.floor(ms / 1000))} s`;
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60);
  if (hh < 24) return `${hh} h ${String(m % 60).padStart(2, '0')} min`;
  return `${Math.floor(hh / 24)} d ${hh % 24} h`;
}
const inicioDia = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');

function turnoDe(d = new Date()) {
  const hh = d.getHours();
  if (hh >= 6 && hh < 14) return { nombre: 'Mañana', ini: 6, fin: 14 };
  if (hh >= 14 && hh < 22) return { nombre: 'Tarde', ini: 14, fin: 22 };
  return { nombre: 'Noche', ini: 22, fin: 6 };
}
function finTurno(d = new Date()) {
  const t = turnoDe(d);
  const f = new Date(d);
  f.setHours(t.fin, 0, 0, 0);
  if (f.getTime() <= d.getTime()) f.setDate(f.getDate() + 1);
  return f.getTime();
}

// Números que cuentan hasta su valor (recuerdan el último valor de cada indicador).
const ultimos = new Map<string, number>();
function contar(el: HTMLElement, clave: string, valor: number | null, fmt: (n: number) => string) {
  if (valor == null || !Number.isFinite(valor)) { el.textContent = '—'; return; }
  const desde = ultimos.get(clave) ?? 0;
  ultimos.set(clave, valor);
  if (reducido.matches || desde === valor) { el.textContent = fmt(valor); return; }
  const t0 = performance.now(), dura = desde === 0 ? 1100 : 600;
  const paso = (t: number) => {
    const k = Math.min(1, (t - t0) / dura), e = 1 - Math.pow(2, -10 * k);
    el.textContent = fmt(desde + (valor - desde) * (k >= 1 ? 1 : e));
    if (k < 1 && el.isConnected) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

// ---------------------------------------------------------------- catálogos
const LINEAS = ['Yogurts', 'Quesos', 'Leche UHT'];
const LINEAS_PLANTA = ['Recepción', ...LINEAS];
const PRODUCTOS: Record<string, string[]> = {
  Yogurts: ['YF · Yogurt con fresa', 'YN · Yogurt natural', 'YG · Yogurt griego'],
  Quesos: ['QM · Mozzarella', 'QQ · Quesillo', 'QD · Doble crema'],
  'Leche UHT': ['LE · Leche entera', 'LD · Leche descremada', 'LC · Leche con chocolate'],
};
// Colores de las líneas (validados para daltonismo en claro y oscuro): frambuesa, ámbar y azul.
const COLOR_LINEA: Record<string, string> = { Yogurts: 'var(--viz-y)', Quesos: 'var(--viz-q)', 'Leche UHT': 'var(--viz-l)' };
const ESTADOS = ['En marcha', 'Parada', 'Cambio', 'Limpieza', 'Falla', 'Mantenimiento'] as const;
const CLASE: Record<string, string> = {
  'En marcha': 'e-marcha', Parada: 'e-parada', Cambio: 'e-cambio', Limpieza: 'e-limpieza', Falla: 'e-falla', Mantenimiento: 'e-mant',
};
const CAUSAS_ESTADO: Record<string, string[]> = {
  'En marcha': ['Producción'],
  Parada: ['Sin orden', 'Fin de turno', 'Falta de material', 'Falta de personal', 'Espera de calidad'],
  Cambio: ['Cambio de formato', 'Cambio de producto'],
  Limpieza: ['Limpieza CIP', 'Limpieza manual'],
  Falla: ['Falla mecánica', 'Falla eléctrica', 'Falla de instrumentación', 'Atasco'],
  Mantenimiento: ['Preventivo', 'Correctivo', 'Calibración'],
};
const NO_PROGRAMADO = new Set(['Sin orden', 'Fin de turno']);
const CAUSAS_PARO = ['Falla', 'Cambio de formato', 'Limpieza CIP', 'Falta de material', 'Mantenimiento', 'Otra'];
const PRUEBAS = ['pH', 'Acidez (% ácido láctico)', 'Grasa (%)', 'Sólidos (%)', 'Temperatura (°C)', 'Peso de llenado (g)', 'Antibióticos', 'Microbiología', 'Sensorial'];
const ESTADOS_ORDEN = ['Planeada', 'Liberada', 'En ejecución', 'Terminada', 'Cerrada'];
// Roles del portal: los del MES (nivel 3 y 2) y los del ERP (nivel 4). El administrador es el de sistemas de la empresa.
const ROLES_MES = ['Operario', 'Supervisor', 'Calidad', 'Mantenimiento', 'Jefe de planta'];
const ROLES_ERP = ['Gerencia', 'Planeación', 'Comercial', 'Compras', 'Finanzas', 'Talento humano'];
const ROLES = [...ROLES_MES, ...ROLES_ERP, 'Administrador'];
const PLANEAN = ['Planeación', 'Jefe de planta', 'Administrador'];
const DISPONEN = ['Calidad', 'Jefe de planta', 'Administrador'];
// Puestos que ejecutan órdenes y su capacidad (L/min), la misma que usa la pasarela. Códigos del modelo físico ISA-88.
const CUELLOS: Record<string, { linea: string; tasa: number }> = {
  U311: { linea: 'Yogurts', tasa: 25 }, U312: { linea: 'Yogurts', tasa: 15 }, U313: { linea: 'Yogurts', tasa: 10 },
  U223: { linea: 'Quesos', tasa: 44 }, U331: { linea: 'Leche UHT', tasa: 38 },
};
// Leche que recibe cada línea al día en el estado actual (documento 11): capacidad para la planeación.
const CAPACIDAD: Record<string, number> = { Yogurts: 59961, Quesos: 44119, 'Leche UHT': 47186 };
const lineaDe = (producto: string) => (producto.startsWith('Y') ? 'Yogurts' : producto.startsWith('Q') ? 'Quesos' : 'Leche UHT');
const PRODUCTOS_TODOS = Object.values(PRODUCTOS).flat();
// Pirámide ISA-95 del portal
const NIVELES = [
  { n: 4, c: 'Negocio', t: 'Negocio · ERP', roles: ['Gerencia', 'Planeación', 'Comercial', 'Compras', 'Finanzas', 'Talento humano'], quien: 'Gerencia, planeación, comercial, compras, finanzas y talento humano' },
  { n: 3, c: 'Gestión', t: 'Gestión de planta · MES', roles: ['Jefe de planta'], quien: 'Jefe de producción' },
  { n: 3, c: 'Operación', t: 'Operaciones · MES', roles: ['Supervisor', 'Calidad', 'Mantenimiento'], quien: 'Supervisión, calidad y mantenimiento' },
  { n: 2, c: 'Piso', t: 'Piso de planta', roles: ['Operario'], quien: 'Operarios' },
];
type Modulo = 'erp' | 'mes' | 'mekvra';
const MODULOS: Record<Modulo, { t: string; sub: string }> = {
  erp: { t: 'ERP', sub: 'Nivel 4' },
  mes: { t: 'MES', sub: 'Nivel 3' },
  mekvra: { t: 'Mekvra', sub: 'Soporte' },
};

const ICONOS: Record<string, string> = {
  gemelo: 'M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0M12 12v9M2 12a10 10 0 0 1 20 0',
  inicio: 'M4 11l8-7l8 7v9h-5v-6H9v6H4z',
  planta: 'M3 21V10l5 3V10l5 3V6l8 4v11z',
  turno: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zm0 4v5l3 2',
  maquinas: 'M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.1V4a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11h.1a2 2 0 0 1 0 4z',
  ordenes: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  lotes: 'M4 8l8-4l8 4l-8 4zM4 8v8l8 4l8-4V8M12 12v8',
  calidad: 'M9 12l2 2l4-4M12 3l7 3v5c0 5-3 8-7 10c-4-2-7-5-7-10V6z',
  mantenimiento: 'M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3l5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5l-2-.5l-.5-2z',
  indicadores: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  negocio: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  archivos: 'M4 4h6l2 2h8v14H4zM12 10v6M9 13l3 3l3-3',
  usuarios: 'M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7.5M22 21c0-3-1.5-5-4-5.7',
  tablero: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  pedidos: 'M6 6h15l-1.5 9h-12zM6 6L5 3H2M9 20a1 1 0 1 0 0-2a1 1 0 0 0 0 2zM18 20a1 1 0 1 0 0-2a1 1 0 0 0 0 2z',
  planeacion: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M8 14h3M8 17h6',
  compras: 'M3 7l9-4l9 4l-9 4zM3 7v10l9 4l9-4V7M7.5 9v4',
  inventario: 'M3 21V8l9-5l9 5v13M7 21v-8h10v8M7 17h10',
  personal: 'M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7M17 8l1.5 1.5L21 7',
  cuadrilla: 'M7 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM17 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM2 20c0-3 2.2-5 5-5s5 2 5 5M12 20c0-3 2.2-5 5-5s5 2 5 5',
  integracion: 'M4 7h12l-3-3M20 17H8l3 3M4 7v4M20 17v-4',
  consola: 'M3 4h18v12H3zM8 20h8M12 16v4M7 9l2 2l-2 2M11 13h4',
};

interface Vista { id: string; mod: Modulo; titulo: string; grupo: string; roles: string[]; montar: (c: HTMLElement) => void; refrescar: () => void }

// ---------------------------------------------------------------- arranque
const raiz = document.querySelector<HTMLElement>('[data-mes]')!;
const pantallaLogin = raiz.querySelector<HTMLElement>('[data-vista="login"]')!;
const pantallaApp = raiz.querySelector<HTMLElement>('[data-vista="app"]')!;
const loginMsg = raiz.querySelector<HTMLElement>('[data-login-msg]')!;
const cont = raiz.querySelector<HTMLElement>('[data-cont]')!;
const menu = raiz.querySelector<HTMLElement>('[data-menu]')!;
const tituloEl = raiz.querySelector<HTMLElement>('[data-titulo]')!;
const grupoEl = raiz.querySelector<HTMLElement>('[data-grupo]')!;
const acciones = raiz.querySelector<HTMLElement>('[data-acciones]')!;
const avisoEl = raiz.querySelector<HTMLElement>('[data-aviso]')!;
const simEl = raiz.querySelector<HTMLElement>('[data-sim]')!;
const piramideEl = raiz.querySelector<HTMLElement>('[data-piramide]')!;
const dialogo = raiz.querySelector<HTMLDialogElement>('[data-dialogo]')!;

const url = raiz.dataset.url, key = raiz.dataset.key;
const sb: SupabaseClient | null = url && key ? createClient(url, key) : null;

const TABLAS = ['maquinas', 'eventos_maquina', 'ordenes', 'lotes', 'paros', 'calidad', 'perfiles', 'recepciones', 'lecturas', 'simulacion', 'sim_maquina', 'parametros',
  'pedidos', 'compras', 'materiales', 'movimientos', 'integracion', 'empleados', 'competencias', 'nomina', 'clientes', 'proveedores', 'presentaciones', 'lista_materiales'];
// tablas que no cambian en vivo (datos maestros) o que no hace falta escuchar
const SIN_VIVO = new Set(['clientes', 'proveedores', 'presentaciones', 'lista_materiales', 'nomina']);
const D: Record<string, Fila[]> = Object.fromEntries([...TABLAS, 'archivos'].map((t) => [t, []]));
let yo = '';
let miRol = '';
let miEmpresa = '';
let pleno = false; // acceso total: puede todo, conserva su rol para la pantalla de inicio
let rolVista = '';
let modulo: Modulo = 'mes';
let vista: Vista | null = null;
const esMekvra = () => miEmpresa === 'Mekvra';
let trazaPendiente = '';
let montada = '';
const nombre = (id: string | null) => (id ? D.perfiles.find((p) => p.id === id)?.nombre ?? '—' : 'Pasarela');
const puede = (roles: string[]) => pleno || roles.includes(miRol);
const esSim = (f: Fila) => f.origen === 'Simulación';
const tagSim = (f: Fila) => (esSim(f) ? h('span', { class: 'sim', title: 'Generado por la pasarela simulada' }, 'SIM') : null);
const P = (k: string) => Number(D.parametros.find((p) => p.clave === k)?.valor ?? 0);
const simActiva = () => Boolean(D.simulacion[0]?.activa);

let avisoT = 0;
function aviso(t: string, error = false) {
  avisoEl.textContent = t;
  avisoEl.toggleAttribute('data-error', error);
  avisoEl.hidden = false;
  clearTimeout(avisoT);
  avisoT = window.setTimeout(() => (avisoEl.hidden = true), error ? 9000 : 3500);
}

// ---------------------------------------------------------------- datos
// Supabase entrega máximo 1.000 filas por consulta: se leen por páginas.
async function paginas(mk: () => any, max = 40000) {
  let out: Fila[] = [];
  for (let i = 0; i < max; i += 1000) {
    const { data, error } = await mk().range(i, i + 999);
    if (error) return { data: null, error };
    out = out.concat(data ?? []);
    if (!data || data.length < 1000) break;
  }
  return { data: out, error: null };
}
async function cargar(t: string) {
  if (!sb) return;
  let q: () => any;
  const hace = (ms: number) => new Date(Date.now() - ms).toISOString();
  if (t === 'maquinas') q = () => sb.from(t).select('*').order('posicion');
  else if (t === 'eventos_maquina') q = () => sb.from(t).select('*').or(`fin.is.null,fin.gte.${hace(31 * 864e5)}`).order('inicio').order('id');
  else if (t === 'ordenes') q = () => sb.from(t).select('*').order('fecha', { ascending: false }).order('id', { ascending: false });
  else if (t === 'perfiles') q = () => sb.from(t).select('*').order('creado');
  else if (t === 'lecturas') q = () => sb.from(t).select('*').gte('ts', hace(3 * 36e5)).order('ts').order('id');
  else if (t === 'simulacion') q = () => sb.from(t).select('*');
  else if (t === 'sim_maquina') q = () => sb.from(t).select('*');
  else if (t === 'parametros') q = () => sb.from(t).select('*').order('orden');
  else if (t === 'materiales') q = () => sb.from(t).select('*').order('orden');
  else if (t === 'movimientos') q = () => sb.from(t).select('*').gte('creado', hace(8 * 864e5)).order('creado', { ascending: false }).order('id', { ascending: false });
  else if (t === 'integracion') q = () => sb.from(t).select('*').gte('creado', hace(8 * 864e5)).order('creado', { ascending: false }).order('id', { ascending: false });
  else if (t === 'pedidos') q = () => sb.from(t).select('*').or(`creado.gte.${hace(35 * 864e5)},estado.not.in.(Facturado,Anulado)`).order('creado', { ascending: false }).order('id', { ascending: false });
  else if (t === 'empleados') q = () => sb.from(t).select('*').order('codigo');
  else if (t === 'competencias') q = () => sb.from(t).select('*').order('id');
  else if (t === 'nomina') q = () => sb.from(t).select('*').order('empleado');
  else if (['clientes', 'proveedores', 'presentaciones'].includes(t)) q = () => sb.from(t).select('*').order(t === 'presentaciones' ? 'orden' : 'codigo');
  else if (t === 'lista_materiales') q = () => sb.from(t).select('*').order('producto').order('material');
  else if (t === 'archivos') {
    const { data, error } = await sb.storage.from('mes-archivos').list('', { limit: 300, sortBy: { column: 'created_at', order: 'desc' } });
    if (!error) D.archivos = (data ?? []).filter((o) => o.name !== '.emptyFolderPlaceholder') as Fila[];
    return;
  } else q = () => sb.from(t).select('*').order('creado', { ascending: false }).order('id', { ascending: false });
  const { data, error } = await paginas(q, ['lotes', 'calidad', 'paros'].includes(t) ? 8000 : 40000);
  if (error) { if (['maquinas', 'ordenes', 'lotes', 'calidad', 'perfiles'].includes(t)) aviso(`No se pudo leer ${t}: ${error.message}`, true); return; }
  D[t] = data ?? [];
}

let refrescoT = 0;
function programarRefresco() {
  if (refrescoT) return;
  refrescoT = window.setTimeout(() => {
    refrescoT = 0;
    if (!dialogo.open && vista && montada === vista.id) {
      try { vista.refrescar(); } catch (e) { console.warn(e); }
    }
    pintarSim();
    pulsoVivo();
  }, 700);
}
// avisos al cambiar el estado de una máquina (por tiempo real o por recarga, lo que llegue primero)
function transicion(antes: string, n: Fila) {
  if (n.estado === 'Falla' && antes !== 'Falla') setTimeout(() => avisoFalla(n), 0);
  if (n.estado !== 'Falla' && antes === 'Falla') setTimeout(() => fallaResuelta(n), 0);
  if (antes === 'Mantenimiento' && n.estado !== 'Mantenimiento') setTimeout(() => fallaResuelta(n), 0);
}
async function recargar(t: string) {
  const antes = t === 'maquinas' ? new Map(D.maquinas.map((m) => [m.codigo, m.estado])) : null;
  await cargar(t);
  if (antes) D.maquinas.forEach((m) => antes.has(m.codigo) && antes.get(m.codigo) !== m.estado && transicion(antes.get(m.codigo)!, m));
  if (t === 'perfiles') revisarRol();
  programarRefresco();
}
// Tiempo real: cada cambio llega con la fila nueva y se aplica sin volver a leer la tabla.
const PK: Record<string, string> = { maquinas: 'codigo', sim_maquina: 'codigo', parametros: 'clave', materiales: 'codigo' };
const ASC = new Set(['eventos_maquina', 'lecturas', 'maquinas', 'perfiles', 'parametros', 'materiales', 'empleados', 'competencias']);
// Los despachos, compras, lotes liberados y recepciones mueven el inventario dentro de la base de datos (disparadores);
// esos movimientos no siempre llegan por tiempo real, así que se vuelven a leer el kardex y las existencias.
let invT = 0;
function refrescarInventario() {
  clearTimeout(invT);
  invT = window.setTimeout(() => { recargar('movimientos'); recargar('materiales'); }, 1500);
}
function aplicar(t: string, pl: any) {
  if (['pedidos', 'compras', 'lotes', 'recepciones'].includes(t)) refrescarInventario();
  const pk = PK[t] ?? 'id';
  if (pl.eventType === 'DELETE') {
    const k = pl.old?.[pk];
    D[t] = D[t].filter((r) => r[pk] !== k);
  } else {
    const n = pl.new;
    const i = D[t].findIndex((r) => r[pk] === n[pk]);
    if (t === 'maquinas') {
      transicion(i >= 0 ? D[t][i].estado : '', n);
    }
    if (i >= 0) D[t][i] = n;
    else if (ASC.has(t)) D[t].push(n);
    else D[t].unshift(n);
  }
  if (t === 'lecturas' && D.lecturas.length > 9000) D.lecturas = D.lecturas.slice(-7000);
  if (t === 'movimientos' && D.movimientos.length > 12000) D.movimientos = D.movimientos.slice(0, 10000);
  if (t === 'perfiles') revisarRol();
  programarRefresco();
}
function revisarRol() {
  const p = D.perfiles.find((x) => x.id === yo);
  if (p && !pantallaApp.hidden) pintarUsuario();
  if (p && p.activo === false) { aviso('Tu acceso fue desactivado. Habla con talento humano.', true); setTimeout(() => sb?.auth.signOut().then(() => location.reload()), 2500); return; }
  if (p && (p.rol !== miRol || Boolean(p.pleno) !== pleno)) { miRol = p.rol; pleno = Boolean(p.pleno) || p.rol === 'Administrador'; rolVista = p.rol; pintarUsuario(); pintarMenu(); irA(vista?.id ?? ''); }
}

async function guardar(p: PromiseLike<{ error: any }>, ok: string, ...tablas: string[]) {
  const { error } = await p;
  if (error) { aviso(`No se guardó: ${error.message}`, true); return false; }
  aviso(ok);
  tablas.forEach(recargar);
  if (tablas.some((t) => ['pedidos', 'compras', 'lotes', 'recepciones'].includes(t))) refrescarInventario();
  return true;
}

// ---------------------------------------------------------------- tiempos de máquina
function tiempos(maq: string | null, a: number, b: number) {
  const est: Record<string, number> = {};
  const causa: Record<string, number> = {};
  const fallas: number[] = [];
  let noProg = 0, cips = 0;
  for (const e of D.eventos_maquina) {
    if (maq && e.maquina !== maq) continue;
    const ini = Date.parse(e.inicio);
    const i = Math.max(a, ini);
    const f = Math.min(b, e.fin ? Date.parse(e.fin) : Date.now());
    if (f <= i) continue;
    est[e.estado] = (est[e.estado] ?? 0) + (f - i);
    if (e.estado !== 'En marcha') causa[e.causa || e.estado] = (causa[e.causa || e.estado] ?? 0) + (f - i);
    if (e.estado === 'Parada' && NO_PROGRAMADO.has(e.causa)) noProg += f - i;
    if (ini >= a && ini < b) {
      if (e.estado === 'Falla') fallas.push((e.fin ? Date.parse(e.fin) : Date.now()) - ini);
      if (e.causa === 'Limpieza CIP') cips++;
    }
  }
  const total = Object.values(est).reduce((x, y) => x + y, 0);
  const marcha = est['En marcha'] ?? 0;
  const programado = total - noProg;
  return { est, causa, fallas, cips, total, marcha, programado, disp: programado > 60000 ? marcha / programado : null };
}
function tira(maq: string, a: number, b: number, clase = 'tira') {
  const el = h('div', { class: clase, role: 'img', 'aria-label': `Historial de estados de ${maq}` });
  for (const e of D.eventos_maquina) {
    if (e.maquina !== maq) continue;
    const i = Math.max(a, Date.parse(e.inicio));
    const f = Math.min(b, e.fin ? Date.parse(e.fin) : Date.now());
    if (f <= i) continue;
    el.append(h('i', {
      class: CLASE[e.estado],
      style: `left:${((i - a) / (b - a)) * 100}%;width:${Math.max(0.15, ((f - i) / (b - a)) * 100)}%`,
      title: `${e.estado}${e.causa ? ` · ${e.causa}` : ''} · ${hora(i)}–${hora(f)} (${dur(f - i)})`,
    }));
  }
  return el;
}

// ---------------------------------------------------------------- economía (supuestos editables en «parametros»)
function economia(a: number, b: number) {
  const ls = D.lotes.filter((l) => { const t = Date.parse(l.creado); return t >= a && t < b; });
  const pre = (l: Fila) => String(l.producto).slice(0, 2);
  const precio = (l: Fila) => P(`precio_${pre(l)}`);
  const lechePorL = (l: Fila) => (pre(l) === 'YG' ? P('leche_YG') : l.linea === 'Quesos' ? 1 : P('leche_otros'));
  const otrosPorL = (l: Fila) => (pre(l) === 'YF' ? P('otros_YF') : l.linea === 'Yogurts' ? P('otros_Y') : l.linea === 'Quesos' ? P('otros_Q') : P('otros_L'));
  const buenos = ls.filter((l) => l.estado !== 'Retenido');
  const retenidos = ls.filter((l) => l.estado === 'Retenido');
  const litros = ls.reduce((x, l) => x + Number(l.litros), 0);
  const ingresos = buenos.reduce((x, l) => x + Number(l.litros) * precio(l), 0);
  const lecheL = ls.reduce((x, l) => x + Number(l.litros) * lechePorL(l), 0);
  const costoLeche = lecheL * P('leche');
  const costoOtros = ls.reduce((x, l) => x + Number(l.litros) * otrosPorL(l), 0);
  let kwh = 0, kwhReposo = 0, gas = 0, agua = 0, cips = 0;
  for (const m of D.maquinas) {
    const sm = D.sim_maquina.find((x) => x.codigo === m.codigo);
    if (!sm) continue;
    const t = tiempos(m.codigo, a, b);
    const hm = t.marcha / 36e5, hr = (t.total - t.marcha) / 36e5;
    kwh += hm * Number(sm.kw); kwhReposo += hr * Number(sm.kw) * 0.15;
    gas += hm * Number(sm.gas_m3h);
    agua += hm * Number(sm.agua_m3h) + t.cips * 8;
    cips += t.cips;
  }
  const costoEnergia = (kwh + kwhReposo) * P('energia');
  const costoGas = gas * P('gas');
  const costoAgua = agua * P('agua') + cips * P('cip');
  const costos = costoLeche + costoOtros + costoEnergia + costoGas + costoAgua;
  const margen = ingresos - costos;
  // pérdidas en pesos
  const costoVarL = (l: Fila) => lechePorL(l) * P('leche') + otrosPorL(l);
  const perdRetenidos = retenidos.reduce((x, l) => x + Number(l.litros) * costoVarL(l), 0);
  const margenL: Record<string, number> = {};
  for (const ln of LINEAS) {
    const xs = ls.filter((l) => l.linea === ln);
    const lt = xs.reduce((x, l) => x + Number(l.litros), 0);
    margenL[ln] = lt ? xs.reduce((x, l) => x + Number(l.litros) * (precio(l) - costoVarL(l)), 0) / lt : 0;
  }
  const perdCausa: Record<string, number> = {};
  for (const [cod, c] of Object.entries(CUELLOS)) {
    const t = tiempos(cod, a, b);
    for (const [causa, ms] of Object.entries(t.causa)) {
      if (NO_PROGRAMADO.has(causa)) continue;
      perdCausa[causa] = (perdCausa[causa] ?? 0) + (ms / 60000) * c.tasa * Math.max(0, margenL[c.linea]);
    }
  }
  const perdParos = Object.values(perdCausa).reduce((x, y) => x + y, 0);
  const perdReposo = kwhReposo * P('energia');
  const porLinea = LINEAS.map((ln) => {
    const xs = ls.filter((l) => l.linea === ln);
    const ing = xs.filter((l) => l.estado !== 'Retenido').reduce((x, l) => x + Number(l.litros) * precio(l), 0);
    const cv = xs.reduce((x, l) => x + Number(l.litros) * costoVarL(l), 0);
    return { linea: ln, litros: xs.reduce((x, l) => x + Number(l.litros), 0), ingresos: ing, costo: cv, margen: ing - cv };
  });
  return {
    ls, litros, ingresos, lecheL, costoLeche, costoOtros, kwh: kwh + kwhReposo, kwhReposo, gas, agua, cips, costoEnergia, costoGas, costoAgua,
    costos, margen, perdRetenidos, perdParos, perdReposo, perdCausa, perdidas: perdRetenidos + perdParos + perdReposo, porLinea,
    retenidosL: retenidos.reduce((x, l) => x + Number(l.litros), 0),
  };
}

// ---------------------------------------------------------------- piezas de interfaz
const chip = (estado: string, texto = estado) => h('span', { class: `chip ${CLASE[estado] ?? ''}` }, texto);
const chipOrden = (e: string) => h('span', { class: `chip o-${e.toLowerCase().replace(/[^a-z]/g, '')}` }, e);
const chipLote = (e: string) => h('span', { class: `chip l-${e.toLowerCase().replace(/[^a-z]/g, '')}` }, e);
const vivo = (desde: string) => h('span', { class: 'vivo', 'data-desde': desde }, dur(Date.now() - Date.parse(desde)));
const vacio = (t: string) => h('p', { class: 'vacio' }, t);
const tarjeta = (titulo: string | null, ...kids: Kid[]) => h('section', { class: 'm-card' }, titulo ? h('h3', { class: 'm-card-t mono' }, titulo) : null, ...kids);
// Tarjeta de indicador: etiqueta, número grande, variación frente al periodo anterior y mini tendencia.
interface KpiExtra { delta?: number | null; puntos?: boolean; invertir?: boolean; serie?: number[]; icono?: string; antes?: string }
const KPI_ICO: Record<string, string> = {
  dinero: 'M12 3v18M16.5 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7',
  pedido: 'M6 6h15l-1.5 9h-12zM6 6L5 3H2M9 20.5a1 1 0 1 0 0-2a1 1 0 0 0 0 2zM18 20.5a1 1 0 1 0 0-2a1 1 0 0 0 0 2z',
  reloj: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 2',
  alerta: 'M12 4l9 16H3zM12 10v4M12 17v.5',
  margen: 'M4 19l6-6l4 4l6-8M14 9h6v6',
  caja: 'M3 7l9-4l9 4l-9 4zM3 7v10l9 4l9-4V7M12 11v10',
  gota: 'M12 3c0 0-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z',
  rayo: 'M13 3L5 13h6l-1 8l8-10h-6z',
  personas: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M21 20c0-2.6-1.4-4.6-3.5-5.5',
  check: 'M5 12l4.5 4.5L19 7',
  fabrica: 'M3 21V10l5 3V10l5 3V6l8 4v11z',
  engranaje: 'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
};
function deltaChip(x: KpiExtra) {
  if (x.delta == null || !Number.isFinite(x.delta)) return null;
  const d = x.delta;
  const plano = Math.abs(d) < (x.puntos ? 0.001 : 0.005);
  const bueno = x.invertir ? d < 0 : d > 0;
  const txt = x.puntos ? `${miles(Math.abs(d) * 100, 1)} pts` : `${miles(Math.abs(d) * 100, 1)} %`;
  return h('span', { class: `delta ${plano ? 'igual' : bueno ? 'sube' : 'baja'}`, title: x.antes ? `Periodo anterior: ${x.antes}` : 'Frente al periodo anterior' },
    plano ? '→ igual' : `${d > 0 ? '↑' : '↓'} ${txt}`);
}
let sparkN = 0;
function kpiSpark(serie: number[]) {
  const vs = serie.filter((v) => Number.isFinite(v));
  if (vs.length < 2) return null;
  const W = 200, H = 40, mn = Math.min(...vs), mx = Math.max(...vs), r = mx - mn || 1;
  const pts = vs.map((v, i) => [(i / (vs.length - 1)) * W, H - 4 - ((v - mn) / r) * (H - 10)] as [number, number]);
  const linea = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const id = `kg${++sparkN}`;
  const [ux, uy] = pts[pts.length - 1];
  return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'kpi-spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: '0%', class: 'ks-a' }), s('stop', { offset: '100%', class: 'ks-b' }))),
    s('path', { d: `${linea}L${W},${H}L0,${H}Z`, fill: `url(#${id})` }),
    s('path', { d: linea, class: 'ks-l' }),
    s('circle', { cx: ux, cy: uy, r: 2.6, class: 'ks-p' }));
}
// ícono según lo que mide la tarjeta (para no repetirlo en cada vista)
const ICO_AUTO: [RegExp, string][] = [
  [/margen/i, 'margen'], [/falla|atrasad|rechaz|retenid|vencid|alerta|bajo el|perdid|pérdida/i, 'alerta'], [/venta|ingreso|pagar|costo|nómina|valor/i, 'dinero'],
  [/pedido|compra|despacho/i, 'pedido'], [/leche|agua/i, 'gota'], [/energ|gas/i, 'rayo'], [/person|empleado|usuario|novedad/i, 'personas'],
  [/liberad|aprobad|cumplimiento|disponib|oee|calidad|cubiert|entregas/i, 'check'], [/mttr|mtbf|tiempo|retraso|turno/i, 'reloj'],
  [/mantenimiento|máquina|marcha|engranaje/i, 'engranaje'], [/inventario|existenc|material|movimiento|silo/i, 'caja'],
  [/producción|producido|litros|lote|orden|control|mensaje/i, 'fabrica'],
];
function kpiCaja(etq: string, b: HTMLElement, sub: Kid, clase: string, x: KpiExtra = {}) {
  const ico = x.icono ?? ICO_AUTO.find(([r]) => r.test(etq))?.[1];
  return h('div', { class: `kpi ${clase}${x.serie ? ' con-spark' : ''}` },
    h('div', { class: 'kpi-cab' },
      ico ? h('span', { class: 'kpi-ico' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: KPI_ICO[ico] ?? ico }))) : null,
      h('span', { class: 'kpi-etq' }, etq), deltaChip(x)),
    b, sub ? h('small', {}, sub) : null, x.serie ? kpiSpark(x.serie) : null);
}
function kpi(etq: string, valor: string, sub = '', clase = '', x: KpiExtra = {}) {
  return kpiCaja(etq, h('b', {}, valor), sub, clase, x);
}
function kpiN(clave: string, etq: string, valor: number | null, fmt: (n: number) => string, sub: Kid = '', clase = '', x: KpiExtra = {}) {
  const b = h('b', {}, '—');
  contar(b, clave, valor, fmt);
  return kpiCaja(etq, b, sub, clase, x);
}
// variación relativa entre dos valores (null si no hay base)
const variacion = (ahora: number | null, antes: number | null) => (ahora == null || antes == null || !Number.isFinite(antes) || Math.abs(antes) < 1e-9 ? null : (ahora - antes) / Math.abs(antes));
function campo(etq: string, control: HTMLElement, ancho = '') {
  return h('label', { class: `campo ${ancho}` }, h('span', { class: 'mono' }, etq), control);
}
function sel(name: string, opciones: (string | [string, string])[], valor?: string) {
  return h('select', { name }, opciones.map((o) => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v, selected: v === valor }, t);
  })) as HTMLSelectElement;
}
const inp = (name: string, p: Record<string, any> = {}) => h('input', { name, ...p }) as HTMLInputElement;
const boton = (t: string, onclick: (e: Event) => void, clase = 'm-btn sec') => h('button', { type: 'button', class: clase, onclick }, t);
function opcionesActualizar(sl: HTMLSelectElement, opciones: (string | [string, string])[]) {
  const v = sl.value;
  sl.replaceChildren(...opciones.map((o) => {
    const [val, t] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: val, selected: val === v }, t);
  }));
}
function tabla(cols: [string, string, ((f: Fila) => Kid)?][], filas: Fila[], extra?: (f: Fila) => Kid, alClic?: (f: Fila, tr: HTMLElement) => void, max = 400) {
  if (!filas.length) return vacio('Sin registros todavía.');
  const vis = filas.slice(0, max);
  return h('div', { class: 'm-tabla' }, h('table', {},
    h('thead', {}, h('tr', {}, cols.map(([, t]) => h('th', {}, t)), extra ? h('th', {}) : null)),
    h('tbody', {}, vis.map((f) => {
      const tr = h('tr', alClic ? { class: 'clic', tabindex: 0 } : {},
        cols.map(([k, , fn]) => h('td', { 'data-k': k }, fn ? fn(f) : String(f[k] ?? ''))),
        extra ? h('td', { class: 'acc' }, extra(f)) : null);
      if (alClic) {
        tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('button')) alClic(f, tr); });
        tr.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') alClic(f, tr); });
      }
      return tr;
    })),
  ), filas.length > max ? h('p', { class: 'sub mono pie-tabla' }, `Mostrando ${max} de ${miles(filas.length)}. Exporta el CSV para verlos todos.`) : null);
}
function csv(nombreArchivo: string, cols: [string, string][], filas: Fila[]) {
  // fechas en hora local y formato legible (no ISO en UTC)
  const legible = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)
    ? new Date(v).toLocaleString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : v;
  const esc = (v: unknown) => `"${String(legible(v) ?? '').replace(/"/g, '""')}"`;
  const txt = [cols.map(([, n]) => esc(n)).join(';'), ...filas.map((f) => cols.map(([k]) => esc(k === 'autor' ? nombre(f.autor) : f[k])).join(';'))].join('\n');
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' })), download: `${nombreArchivo}_${hoyISO()}.csv` }) as HTMLAnchorElement;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function borrarPropio(t: string, f: Fila) {
  if (!f.autor || f.autor !== yo) return null;
  return boton('Borrar', async () => {
    if (!confirm('¿Borrar este registro? No se puede deshacer.')) return;
    guardar(sb!.from(t).delete().eq('id', f.id), 'Registro borrado.', t);
  }, 'm-btn mini peligro');
}
// acumulado = pareto (pérdidas); sin acumulado, cada fila muestra su parte del total (lo que entiende alguien del negocio)
function barras(datos: [string, number][], fmt: (n: number) => string, color = 'var(--viz-acento)', acumulado = true) {
  if (!datos.length) return vacio('Sin datos en el periodo.');
  const max = Math.max(...datos.map(([, v]) => v));
  const total = datos.reduce((x, [, v]) => x + v, 0);
  let acum = 0;
  return h('ol', { class: 'pareto' }, datos.map(([k, v], i) => {
    acum += v;
    return h('li', { style: `--i:${i}` },
      h('span', { class: 'p-k' }, k),
      h('span', { class: 'p-bar' }, h('i', { style: `width:${(v / max) * 100}%;background:${color}` })),
      h('span', { class: 'p-v mono' }, fmt(v)),
      h('span', { class: 'p-a mono' }, `${Math.round(((acumulado ? acum : v) / total) * 100)} %`));
  }));
}
function spark(codigo: string, idx = 0, w = 120, hh = 28) {
  const xs = D.lecturas.filter((l) => l.maquina === codigo);
  const vals = xs.map((l) => Number(l.valores?.[idx]?.v)).filter((v) => Number.isFinite(v));
  if (vals.length < 2) return null;
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(hh - 3 - ((v - mn) / r) * (hh - 6)).toFixed(1)}`).join(' ');
  return s('svg', { viewBox: `0 0 ${w} ${hh}`, class: 'spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('polyline', { points: `0,${hh} ${pts} ${w},${hh}`, class: 'spark-a' }), s('polyline', { points: pts, class: 'spark-l' }));
}
function senalTxt(m: Fila, i = 0) {
  const x = m.senales?.[i];
  if (!x) return '';
  return `${miles(Number(x.v), Math.abs(x.v) >= 100 ? 0 : Math.abs(x.v) >= 10 ? 1 : 2)} ${x.u}`.trim();
}

// ---------------------------------------------------------------- diálogo de estado de máquina
function abrirMaquina(codigo: string) {
  const m = D.maquinas.find((x) => x.codigo === codigo);
  if (!m) return;
  let estado: string = m.estado;
  const causa = sel('causa', CAUSAS_ESTADO[estado], m.causa);
  const ordenesLinea = () => [['', '— Sin orden —'] as [string, string], ...D.ordenes
    .filter((o) => o.linea === m.linea && ['Liberada', 'En ejecución'].includes(o.estado))
    .map((o) => [o.codigo, `${o.codigo} · ${o.producto} · ${miles(o.litros_plan)} L`] as [string, string])];
  const orden = sel('orden', ordenesLinea(), m.orden);
  const permitidos = estadosPermitidos(rolVista, m.estado, ESTADOS);
  const bloqueado = !permitidos.length;
  const botones = h('div', { class: 'estados-btn' }, ESTADOS.map((e) => h('button', {
    type: 'button', class: `est-btn ${CLASE[e]}`, 'aria-pressed': String(e === estado), disabled: !permitidos.includes(e),
    onclick: (ev: Event) => {
      estado = e;
      botones.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
      opcionesActualizar(causa, CAUSAS_ESTADO[e]);
      causa.value = CAUSAS_ESTADO[e][0];
    },
  }, h('i', {}), e)));
  const hoy0 = inicioDia();
  const t = tiempos(codigo, hoy0, Date.now());
  const senales = (m.senales ?? []) as Fila[];
  dialogo.replaceChildren(h('form', { method: 'dialog', class: 'dlg' },
    h('header', {},
      h('div', {}, h('span', { class: 'mono gold' }, `${m.codigo} · ${m.linea} · ${m.etapa}`), h('h3', {}, m.nombre)),
      h('button', { type: 'submit', value: 'cancelar', class: 'cerrar', 'aria-label': 'Cerrar' }, '×')),
    h('div', { class: 'dlg-ahora' }, chip(m.estado), h('span', {}, m.causa), h('span', { class: 'mono' }, 'hace ', vivo(m.desde))),
    (() => {
      const ops = D.empleados.filter((e) => e.puesto === codigo && e.turno === turnoDe().nombre);
      return ops.length ? h('p', { class: 'dlg-nota mono' }, 'A cargo en este turno: ', ops.map((e) => `${e.nombre}${e.estado !== 'Activo' ? ` (${e.estado.toLowerCase()})` : ''}`).join(', ')) : null;
    })(),
    senales.length ? h('div', { class: 'dlg-senales' }, senales.map((x, i) => h('div', {}, h('span', { class: 'mono' }, x.n), h('b', {}, senalTxt(m, i)), spark(codigo, i, 160, 30)))) : null,
    tira(codigo, hoy0, Date.now(), 'tira grande'),
    h('p', { class: 'dlg-nota mono' }, `Hoy: ${pct(t.disp)} en marcha del tiempo programado · ${t.fallas.length} fallas · ${t.cips} limpiezas CIP`),
    h('span', { class: 'mono etq' }, 'Nuevo estado'),
    botones,
    bloqueado ? h('p', { class: 'dlg-espera' }, m.estado === 'Falla' ? 'Falla reportada. Mantenimiento ya fue notificado y es quien la atiende y la cierra.' : `En reparación por ${nombre(m.actualizado_por)}. Mantenimiento devolverá la máquina a producción.`) : null,
    bloqueado ? null : h('div', { class: 'm-form' }, campo('Causa', causa), campo('Orden en la máquina', orden)),
    h('footer', {},
      h('button', { type: 'submit', value: 'cancelar', class: 'm-btn sec' }, bloqueado ? 'Cerrar' : 'Cancelar'),
      bloqueado ? null : h('button', { type: 'button', class: 'm-btn', onclick: async () => {
        const ok = await guardar(sb!.from('maquinas').update({ estado, causa: causa.value, orden: orden.value }).eq('codigo', codigo),
          `${codigo}: ${estado} · ${causa.value}`, 'maquinas', 'eventos_maquina');
        if (ok) dialogo.close();
      } }, 'Registrar cambio'))));
  dialogo.showModal();
}
async function cambiarEstado(codigo: string, estado: string, causa: string, orden?: string) {
  const cambio: Fila = { estado, causa };
  if (orden !== undefined) cambio.orden = orden;
  return guardar(sb!.from('maquinas').update(cambio).eq('codigo', codigo), `${codigo}: ${estado} · ${causa}`, 'maquinas', 'eventos_maquina');
}

// ================================================================= VISTAS
// ---------- Planta en vivo: sinóptico, líneas, actividad
const POS: Record<string, [number, number]> = {
  U111: [10, 160], U122: [120, 160],
  U201: [250, 40], U202: [350, 40], U211: [450, 40], U215: [550, 40],
  U311: [670, 20], U312: [670, 72], U216: [550, 124], U313: [670, 124], U341: [790, 72], U342: [904, 72],
  U221A: [330, 196], U221B: [330, 246], U221C: [330, 296], U223: [470, 246], U321: [610, 246],
  U232: [470, 330], U331: [610, 330],
};
const ARISTAS: [string, string][] = [
  ['U111', 'U122'], ['U122', 'U201'], ['U122', 'U221A'], ['U122', 'U221B'], ['U122', 'U221C'], ['U122', 'U232'],
  ['U201', 'U202'], ['U202', 'U211'], ['U211', 'U215'], ['U215', 'U311'], ['U215', 'U312'], ['U215', 'U216'], ['U216', 'U313'],
  ['U311', 'U341'], ['U312', 'U341'], ['U313', 'U341'], ['U341', 'U342'],
  ['U221A', 'U223'], ['U221B', 'U223'], ['U221C', 'U223'], ['U223', 'U321'], ['U232', 'U331'],
];
const NW = 88, NH = 42;
function sinoptico() {
  const est = (c: string) => D.maquinas.find((m) => m.codigo === c);
  const svg = s('svg', { viewBox: '0 0 1000 384', class: 'sinoptico', role: 'img', 'aria-label': 'Sinóptico de la planta en vivo' });
  const fase = `${-((performance.now() % 1200) / 1200) * 1.2}s`;
  [['RECEPCIÓN Y PASTEURIZACIÓN', 10, 150], ['YOGURTS', 250, 30], ['QUESOS', 330, 186], ['LECHE UHT', 470, 320]].forEach(([t, x, y]) =>
    svg.append(s('text', { x, y, class: 'sn-linea' }, t as string)));
  for (const [a, b] of ARISTAS) {
    const pa = POS[a], pb = POS[b];
    if (!pa || !pb) continue;
    const x1 = pa[0] + NW, y1 = pa[1] + NH / 2, x2 = pb[0], y2 = pb[1] + NH / 2, mx = (x1 + x2) / 2;
    const on = est(a)?.estado === 'En marcha' && est(b)?.estado === 'En marcha';
    svg.append(s('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: `sn-tubo${on ? ' on' : ''}`, style: on ? `animation-delay:${fase}` : null }));
  }
  for (const m of D.maquinas) {
    const p = POS[m.codigo];
    if (!p) continue;
    const g = s('g', { class: `sn-nodo ${CLASE[m.estado]}`, transform: `translate(${p[0]},${p[1]})`, tabindex: 0, role: 'button', 'aria-label': `${m.codigo} ${m.nombre}: ${m.estado}`,
      onclick: () => abrirMaquina(m.codigo), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') abrirMaquina(m.codigo); } },
      s('title', {}, `${m.codigo} · ${m.nombre}\n${m.estado} · ${m.causa}${m.orden ? `\nOrden ${m.orden}` : ''}`),
      s('rect', { width: NW, height: NH, rx: 5, class: 'sn-caja' }),
      s('rect', { width: 3, height: NH, rx: 1.5, class: 'sn-barra' }),
      s('circle', { cx: NW - 10, cy: 11, r: 3.5, class: 'sn-luz' }),
      s('text', { x: 10, y: 17, class: 'sn-cod' }, m.codigo),
      s('text', { x: 10, y: 33, class: 'sn-val' }, senalTxt(m) || m.estado));
    svg.append(g);
  }
  return svg;
}
function lineaCard(ln: string) {
  const hoy0 = inicioDia();
  const ords = D.ordenes.filter((o) => o.linea === ln && o.estado === 'En ejecución');
  const ls = D.lotes.filter((l) => l.linea === ln && Date.parse(l.creado) >= hoy0);
  const litros = ls.reduce((x, l) => x + Number(l.litros), 0);
  const ultimo = D.lotes.find((l) => l.linea === ln);
  // producción por hora (hoy)
  const porHora = Array.from({ length: 24 }, (_, i) => ls.filter((l) => new Date(l.creado).getHours() === i).reduce((x, l) => x + Number(l.litros), 0));
  const mx = Math.max(1, ...porHora), ahoraH = new Date().getHours();
  const ms = D.maquinas.filter((m) => m.linea === ln);
  return h('article', { class: 'lin-card', style: `--c:${COLOR_LINEA[ln]}` },
    h('header', {}, h('h3', {}, ln), h('span', { class: 'mono' }, `${ms.filter((m) => m.estado === 'En marcha').length}/${ms.length} en marcha`)),
    h('div', { class: 'lin-num' }, h('b', { 'data-n': `l-${ln}` }, miles(litros)), h('span', { class: 'mono' }, ' L hoy · ', `${ls.length} lotes`)),
    h('div', { class: 'lin-horas', 'aria-label': 'Litros por hora hoy' }, porHora.map((v, i) => h('i', { class: i === ahoraH ? 'ahora' : i > ahoraH ? 'fut' : '', style: `height:${Math.max(2, (v / mx) * 100)}%;--d:${i * 18}ms`, title: `${String(i).padStart(2, '0')}:00 · ${miles(v)} L` }))),
    h('div', { class: 'lin-ords' }, ords.length ? ords.map((o) => {
      const cu = CUELLOS[o.maquina ?? ''];
      const m = D.maquinas.find((x) => x.codigo === o.maquina);
      const corre = m?.estado === 'En marcha' && cu;
      const p = Math.min(1, Number(o.litros_real) / Number(o.litros_plan));
      return h('div', { class: 'lin-ord' },
        h('div', { class: 'lin-ord-top' }, h('b', { class: 'mono' }, o.codigo), tagSim(o), m ? chip(m.estado, `${m.codigo} · ${m.estado}`) : null),
        h('span', { class: 'sub' }, o.producto),
        h('div', { class: 'prog' }, h('i', { style: `width:${p * 100}%`, 'data-prog': '', 'data-base': o.litros_real, 'data-plan': o.litros_plan, 'data-tasa': corre ? cu!.tasa : 0, 'data-t0': D.simulacion[0]?.ultimo ?? '' }),
          h('span', { class: 'mono', 'data-prog-t': '' }, `${miles(o.litros_real)} / ${miles(o.litros_plan)} L`)));
    }) : vacio('Sin orden en ejecución.')),
    ultimo ? h('button', { type: 'button', class: 'lin-lote', onclick: () => { trazaPendiente = ultimo.codigo; location.hash = '#lotes'; } },
      h('span', { class: 'mono' }, 'Último lote'), h('b', { class: 'mono' }, ultimo.codigo), chipLote(ultimo.estado), h('span', { class: 'arrow' }, 'Trazar →')) : null);
}
const vistosFeed = new Set<string>();
function actividad() {
  const it: { k: string; t: number; tipo: string; c: string; x: Kid; sim: boolean }[] = [];
  D.eventos_maquina.slice(-60).forEach((e) => it.push({ k: `e${e.id}`, t: Date.parse(e.inicio), tipo: e.maquina, c: CLASE[e.estado], x: [`${e.estado}`, h('span', { class: 'sub' }, ` · ${e.causa}`)], sim: esSim(e) }));
  D.lotes.slice(0, 20).forEach((l) => it.push({ k: `l${l.id}`, t: Date.parse(l.creado), tipo: 'Lote', c: 'f-lote', x: [h('b', { class: 'mono' }, l.codigo), ` · ${miles(l.litros)} L · `, l.producto.split(' · ')[1] ?? l.producto], sim: esSim(l) }));
  D.calidad.slice(0, 20).filter((q) => q.resultado !== 'Aprobado' || Math.random() < 1).slice(0, 12).forEach((q) => it.push({ k: `q${q.id}`, t: Date.parse(q.creado), tipo: 'Calidad', c: q.resultado === 'Aprobado' ? 'e-marcha' : 'e-falla', x: [h('b', { class: 'mono' }, q.lote), ` · ${q.prueba}: ${q.valor} · ${q.resultado}`], sim: esSim(q) }));
  D.recepciones.slice(0, 8).forEach((r) => it.push({ k: `r${r.id}`, t: Date.parse(r.creado), tipo: 'Leche', c: r.estado === 'Aceptada' ? 'e-limpieza' : 'e-falla', x: [h('b', { class: 'mono' }, r.codigo), ` · ${miles(r.litros)} L · ${r.proveedor}${r.estado === 'Rechazada' ? ' · rechazada' : ''}`], sim: esSim(r) }));
  D.ordenes.slice(0, 15).forEach((o) => it.push({ k: `o${o.id}${o.estado}`, t: Date.parse(o.fin ?? o.inicio ?? o.creado), tipo: 'Orden', c: 'f-orden', x: [h('b', { class: 'mono' }, o.codigo), ` · ${o.estado} · ${o.producto.split(' · ')[1] ?? o.producto}`], sim: esSim(o) }));
  const top = it.filter((x) => Number.isFinite(x.t)).sort((a, b) => b.t - a.t).slice(0, 28);
  const primera = vistosFeed.size === 0;
  const ul = h('ol', { class: 'actividad' }, top.map((x) => {
    const nuevo = !primera && !vistosFeed.has(x.k);
    vistosFeed.add(x.k);
    return h('li', { class: `${x.c}${nuevo ? ' nuevo' : ''}` }, h('span', { class: 'mono a-t' }, hora(x.t)), h('i', {}), h('div', {}, h('span', { class: 'mono a-tipo' }, x.tipo, x.sim ? h('span', { class: 'sim' }, 'SIM') : null), h('div', {}, x.x)));
  }));
  return top.length ? ul : vacio('Sin actividad todavía.');
}
const vPlanta: Vista = {
  id: 'planta', mod: 'mes', titulo: 'Planta en vivo', grupo: 'Piso de planta', roles: [...ROLES_MES, 'Planeación'],
  montar(c) {
    c.append(h('div', { 'data-p-kpi': '' }),
      h('div', { class: 'planta-grid' },
        h('section', { class: 'm-card sn-card' }, h('div', { class: 'm-card-cab' }, h('h3', { class: 'm-card-t mono' }, 'Sinóptico de la planta'),
          h('div', { class: 'leyenda' }, ESTADOS.map((e) => h('span', { class: CLASE[e] }, h('i', {}), e)))),
          h('div', { class: 'sn-scroll', 'data-p-sn': '' }), h('p', { class: 'nota mono' }, 'Las tuberías se animan cuando las dos máquinas están en marcha. Clic en una máquina para ver sus señales o cambiar su estado.')),
        h('aside', { class: 'm-card act-card' }, h('div', { class: 'm-card-cab' }, h('h3', { class: 'm-card-t mono' }, 'Actividad en vivo'), h('span', { class: 'en-vivo mono' }, h('span', { class: 'pulse', 'data-live': '' }), 'tiempo real')), h('div', { 'data-p-act': '' }))),
      h('div', { class: 'lineas-grid', 'data-p-lin': '' }),
      h('details', { class: 'm-card detalle', open: true }, h('summary', { class: 'm-card-t mono' }, 'Máquinas: estado, señal principal y tendencia de 3 h'), h('div', { 'data-p-maq': '' })));
  },
  refrescar() {
    const c = cont;
    const hoy0 = inicioDia();
    const cuenta = (e: string) => D.maquinas.filter((m) => m.estado === e).length;
    const t = tiempos(null, hoy0, Date.now());
    const lsHoy = D.lotes.filter((l) => Date.parse(l.creado) >= hoy0);
    const litrosHoy = lsHoy.reduce((x, l) => x + Number(l.litros), 0);
    const leche = D.recepciones.filter((r) => Date.parse(r.creado) >= hoy0 && r.estado === 'Aceptada').reduce((x, r) => x + Number(r.litros), 0);
    const disp = lsHoy.filter((l) => ['Liberado', 'Retenido'].includes(l.estado));
    const lib = disp.filter((l) => l.estado === 'Liberado').length;
    const metaHoy = P('meta_dia') * ((Date.now() - hoy0) / 864e5);
    c.querySelector('[data-p-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('p-litros', 'Producción hoy', litrosHoy, (n) => `${miles(n)} L`, metaHoy ? `${pct(litrosHoy / metaHoy)} de la meta a esta hora` : `${lsHoy.length} lotes`, 'k-oee'),
      kpiN('p-marcha', 'En marcha', cuenta('En marcha'), (n) => `${Math.round(n)} / ${D.maquinas.length}`, 'máquinas ahora mismo', 'k-marcha'),
      kpiN('p-disp', 'Disponibilidad hoy', t.disp, (n) => pct(n), 'en marcha / tiempo programado'),
      kpiN('p-falla', 'Fallas abiertas', cuenta('Falla'), (n) => String(Math.round(n)), cuenta('Falla') ? 'mantenimiento avisado' : 'sin fallas', cuenta('Falla') ? 'k-falla' : ''),
      kpiN('p-cal', 'Lotes liberados', disp.length ? lib / disp.length : null, (n) => pct(n), `${lib} de ${disp.length} decididos hoy`),
      kpiN('p-leche', 'Leche recibida hoy', leche, (n) => `${miles(n)} L`, `${D.recepciones.filter((r) => Date.parse(r.creado) >= hoy0).length} cisternas`)));
    c.querySelector('[data-p-sn]')!.replaceChildren(sinoptico());
    c.querySelector('[data-p-act]')!.replaceChildren(actividad());
    c.querySelector('[data-p-lin]')!.replaceChildren(...LINEAS.map(lineaCard));
    c.querySelector('[data-p-maq]')!.replaceChildren(...LINEAS_PLANTA.map((l) => {
      const ms = D.maquinas.filter((m) => m.linea === l);
      return ms.length ? h('section', { class: 'linea' }, h('header', {}, h('h3', {}, l)), h('div', { class: 'maqs' }, ms.map(tileMaquina))) : '';
    }));
  },
};
function tileMaquina(m: Fila) {
  const vel = (m.senales ?? []).find((x: Fila) => x.n === 'Velocidad');
  const porMin = vel ? (String(vel.u).endsWith('/h') ? Number(vel.v) / 60 : Number(vel.v)) : 0;
  return h('button', { type: 'button', class: `maq ${CLASE[m.estado]}`, onclick: () => abrirMaquina(m.codigo) },
    h('span', { class: 'maq-top' }, h('span', { class: 'mono' }, m.codigo), chip(m.estado)),
    h('span', { class: 'maq-n' }, m.nombre),
    h('span', { class: 'maq-c' }, m.causa || '—', m.orden ? h('span', { class: 'mono' }, ` · ${m.orden}`) : null),
    h('span', { class: 'maq-fila' }, h('span', { class: 'maq-t mono' }, vivo(m.desde)), h('span', { class: 'maq-s mono' }, senalTxt(m))),
    spark(m.codigo),
    vel ? h('span', { class: 'maq-cont mono' }, 'Contador ', h('b', { 'data-contador': '', 'data-base': m.contador, 'data-vel': m.estado === 'En marcha' ? porMin : 0, 'data-t0': m.lectura ?? '' }, miles(Number(m.contador))), ` ${String(vel.u).split('/')[0]}`) : null,
    tira(m.codigo, inicioDia(), Date.now()));
}

// ---------- Mi turno (operario)
let miMaquina = (() => { try { return localStorage.getItem('mes-maquina') ?? ''; } catch { return ''; } })();
const vTurno: Vista = {
  id: 'turno', mod: 'mes', titulo: 'Mi turno', grupo: 'Piso de planta', roles: ['Operario', 'Supervisor', 'Jefe de planta'],
  montar(c) {
    if (!D.maquinas.some((m) => m.codigo === miMaquina)) miMaquina = D.maquinas.find((m) => m.codigo === 'U311')?.codigo ?? D.maquinas[0]?.codigo ?? '';
    const sm = sel('maquina', D.maquinas.map((m) => [m.codigo, `${m.codigo} · ${m.nombre}`] as [string, string]), miMaquina);
    sm.addEventListener('change', () => { miMaquina = sm.value; try { localStorage.setItem('mes-maquina', miMaquina); } catch {} vTurno.refrescar(); });
    const fl = h('form', { class: 'm-form' }) as HTMLFormElement;
    const lOrden = sel('orden', []);
    const lLitros = inp('litros', { type: 'number', min: 1, step: 'any', required: true, inputmode: 'decimal' });
    const lCodigo = inp('codigo', { required: true, autocomplete: 'off' });
    fl.append(campo('Orden', lOrden), campo('Lote', lCodigo), campo('Litros', lLitros), h('button', { class: 'm-btn', type: 'submit' }, 'Registrar lote'));
    fl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const o = D.ordenes.find((x) => x.codigo === lOrden.value);
      const m = D.maquinas.find((x) => x.codigo === miMaquina);
      const linea = o?.linea ?? (LINEAS.includes(m?.linea) ? m!.linea : 'Yogurts');
      if (await guardar(sb!.from('lotes').insert({ linea, producto: o?.producto ?? PRODUCTOS[linea][0], codigo: lCodigo.value.trim(), litros: Number(lLitros.value), orden: lOrden.value, estado: 'En proceso', recepcion: D.recepciones.find((r) => r.estado === 'Aceptada')?.codigo ?? '' }), 'Lote registrado.', 'lotes')) fl.reset();
    });
    const fp = h('form', { class: 'm-form' }) as HTMLFormElement;
    const pCausa = sel('causa', CAUSAS_PARO), pMin = inp('minutos', { type: 'number', min: 1, step: 'any', required: true, inputmode: 'decimal' }), pNota = inp('nota', { placeholder: 'Opcional' });
    fp.append(campo('Causa', pCausa), campo('Minutos', pMin), campo('Nota', pNota), h('button', { class: 'm-btn sec', type: 'submit' }, 'Registrar paro'));
    fp.addEventListener('submit', async (e) => {
      e.preventDefault();
      const m = D.maquinas.find((x) => x.codigo === miMaquina);
      if (await guardar(sb!.from('paros').insert({ linea: m?.linea ?? '', equipo: `${m?.codigo} ${m?.nombre}`, causa: pCausa.value, minutos: Number(pMin.value), nota: pNota.value }), 'Paro registrado.', 'paros')) fp.reset();
    });
    c.append(h('div', { class: 'turno-grid' },
      h('div', { class: 'turno-col' },
        tarjeta('Mi equipo', campo('Máquina a cargo', sm), h('div', { 'data-t-maq': '' })),
        tarjeta('Órdenes de mi línea', h('div', { 'data-t-ord': '' }))),
      h('div', { class: 'turno-col' },
        tarjeta('Turno', h('div', { 'data-t-turno': '' })),
        tarjeta('Registrar lote', fl, h('p', { class: 'nota mono' }, 'El lote queda “En proceso” hasta que Calidad lo libere.')),
        tarjeta('Registrar paro corto', fp, h('p', { class: 'nota mono' }, 'Para paros que no se marcaron en la máquina (microparos, esperas).')),
        tarjeta('Mis registros de hoy', h('div', { 'data-t-mios': '' })))));
    (c as any)._lOrden = lOrden;
    (c as any)._lCodigo = lCodigo;
  },
  refrescar() {
    const c = cont;
    const m = D.maquinas.find((x) => x.codigo === miMaquina);
    const tn = turnoDe();
    const iniT = new Date(); if (tn.nombre === 'Noche' && iniT.getHours() < 6) iniT.setDate(iniT.getDate() - 1); iniT.setHours(tn.ini, 0, 0, 0);
    const tt = m ? tiempos(m.codigo, iniT.getTime(), Date.now()) : null;
    c.querySelector('[data-t-turno]')!.replaceChildren(h('div', { class: 'turno-info' },
      h('b', {}, tn.nombre), h('span', { class: 'mono' }, `${String(tn.ini).padStart(2, '0')}:00 – ${String(tn.fin).padStart(2, '0')}:00`),
      h('span', { class: 'mono' }, 'Faltan ', h('span', { 'data-hasta': String(finTurno()) }, dur(finTurno() - Date.now())))),
      m && tt ? h('div', { class: 'kpis mini' },
        kpi('En marcha', dur(tt.marcha)), kpi('Disponibilidad', pct(tt.disp)), kpi('Fallas', String(tt.fallas.length)),
        kpi('Producido', `${miles(Number(m.contador))}`, 'contador de la máquina')) : null);
    if (m) {
      const acc = (t: string, e: string, ca: string, cl: string) => h('button', { type: 'button', class: `accion ${cl}`, disabled: m.estado === e && m.causa === ca, onclick: () => cambiarEstado(m.codigo, e, ca) }, h('i', {}), t);
      c.querySelector('[data-t-maq]')!.replaceChildren(
        h('div', { class: `mi-maq ${CLASE[m.estado]}` },
          h('div', {}, h('span', { class: 'mono' }, `${m.codigo} · ${m.linea}`), h('b', {}, m.estado), h('span', {}, m.causa, m.orden ? ` · ${m.orden}` : '')),
          h('span', { class: 'mi-maq-t mono' }, vivo(m.desde))),
        (m.senales ?? []).length ? h('div', { class: 'dlg-senales' }, (m.senales as Fila[]).map((x, i) => h('div', {}, h('span', { class: 'mono' }, x.n), h('b', {}, senalTxt(m, i)), spark(m.codigo, i, 160, 30)))) : null,
        tira(m.codigo, inicioDia(), Date.now(), 'tira grande'),
        h('div', { class: 'acciones' },
          acc('Arrancar', 'En marcha', 'Producción', 'e-marcha'),
          acc('Parar', 'Parada', 'Fin de turno', 'e-parada'),
          acc('Cambio de formato', 'Cambio', 'Cambio de formato', 'e-cambio'),
          acc('Limpieza CIP', 'Limpieza', 'Limpieza CIP', 'e-limpieza'),
          acc('Reportar falla', 'Falla', 'Falla mecánica', 'e-falla'),
          h('button', { type: 'button', class: 'accion otra', onclick: () => abrirMaquina(m.codigo) }, 'Otro…')));
    }
    const linea = m?.linea;
    const ords = D.ordenes.filter((o) => o.linea === linea && ['Liberada', 'En ejecución'].includes(o.estado));
    c.querySelector('[data-t-ord]')!.replaceChildren(ords.length ? h('ul', { class: 'lista' }, ords.map((o) => h('li', {},
      h('div', {}, h('b', { class: 'mono' }, o.codigo), ' ', chipOrden(o.estado), tagSim(o), o.prioridad !== 'Normal' ? h('span', { class: `chip p-${o.prioridad.toLowerCase()}` }, o.prioridad) : null,
        h('div', { class: 'sub' }, `${o.producto} · ${miles(o.litros_plan)} L · ${o.turno}${o.maquina ? ` · ${o.maquina}` : ''}`), progreso(o)),
      h('div', { class: 'btns' }, o.estado === 'Liberada'
        ? boton('Iniciar aquí', async () => {
          if (await guardar(sb!.from('ordenes').update({ estado: 'En ejecución', inicio: new Date().toISOString(), maquina: m!.codigo }).eq('id', o.id), `${o.codigo} en ejecución.`, 'ordenes'))
            cambiarEstado(m!.codigo, 'En marcha', 'Producción', o.codigo);
        }, 'm-btn mini')
        : terminarOrden(o))))) : vacio(linea && LINEAS.includes(linea) ? 'No hay órdenes liberadas para esta línea.' : 'Esta máquina es de recepción: no lleva órdenes de producto.'));
    const lo = (c as any)._lOrden as HTMLSelectElement;
    opcionesActualizar(lo, [['', '— Sin orden —'], ...D.ordenes.filter((o) => ['En ejecución', 'Liberada', 'Terminada'].includes(o.estado)).map((o) => [o.codigo, `${o.codigo} · ${o.producto}`] as [string, string])]);
    const lc = (c as any)._lCodigo as HTMLInputElement;
    if (!lc.value) lc.placeholder = sugerirLote(D.ordenes.find((o) => o.codigo === lo.value)?.producto ?? '');
    lo.onchange = () => { lc.placeholder = sugerirLote(D.ordenes.find((o) => o.codigo === lo.value)?.producto ?? ''); lc.value = lc.placeholder; };
    const hoy0 = inicioDia();
    const mios = [
      ...D.lotes.filter((f) => f.autor === yo && Date.parse(f.creado) >= hoy0).map((f) => ({ t: Date.parse(f.creado), x: `Lote ${f.codigo} · ${miles(f.litros)} L`, borrar: f.estado === 'En proceso' ? borrarPropio('lotes', f) : null })),
      ...D.paros.filter((f) => f.autor === yo && Date.parse(f.creado) >= hoy0).map((f) => ({ t: Date.parse(f.creado), x: `Paro ${f.equipo} · ${f.causa} · ${f.minutos} min`, borrar: borrarPropio('paros', f) })),
      ...D.eventos_maquina.filter((f) => f.autor === yo && Date.parse(f.inicio) >= hoy0).map((f) => ({ t: Date.parse(f.inicio), x: `${f.maquina} → ${f.estado} · ${f.causa}`, borrar: null as HTMLElement | null })),
    ].sort((a, b) => b.t - a.t);
    c.querySelector('[data-t-mios]')!.replaceChildren(mios.length ? h('ul', { class: 'feed' }, mios.slice(0, 15).map((r) => h('li', { class: r.borrar ? 'con-acc' : '' }, h('span', { class: 'mono' }, hora(r.t)), h('span', {}, r.x), r.borrar))) : vacio('Aún no has registrado nada hoy.'));
  },
};
function sugerirLote(producto: string) {
  const pre = producto.slice(0, 2) || 'LT';
  const d = hoyISO().slice(2).replace(/-/g, '');
  const n = D.lotes.filter((l) => String(l.codigo).startsWith(`${pre}-${d}`)).length + 1;
  return `${pre}-${d}-${String(n).padStart(3, '0')}`;
}
function progreso(o: Fila) {
  const p = Math.min(1, Number(o.litros_real) / Number(o.litros_plan));
  return h('div', { class: 'prog', title: `${miles(o.litros_real)} de ${miles(o.litros_plan)} L` }, h('i', { style: `width:${p * 100}%` }), h('span', { class: 'mono' }, `${miles(o.litros_real)} / ${miles(o.litros_plan)} L`));
}
// puesto que ejecuta cada producto (el mismo reparto de la pasarela)
function puestoDe(producto: string) {
  const p = producto.slice(0, 2);
  return p === 'YF' ? 'U311' : p === 'YN' ? 'U312' : p === 'YG' ? 'U313' : p.startsWith('Q') ? 'U223' : 'U331';
}
function iniciarOrden(o: Fila) {
  const mq = puestoDe(o.producto);
  return boton(`Iniciar en ${mq}`, async () => {
    const ocupada = D.ordenes.find((x) => x.maquina === mq && x.estado === 'En ejecución');
    if (ocupada) return aviso(`${mq} ya ejecuta ${ocupada.codigo}. Termínala primero.`, true);
    if (await guardar(sb!.from('ordenes').update({ estado: 'En ejecución', inicio: new Date().toISOString(), maquina: mq }).eq('id', o.id), `${o.codigo} en ejecución en ${mq}.`, 'ordenes'))
      cambiarEstado(mq, 'Cambio', 'Cambio de producto', o.codigo);
  }, 'm-btn mini');
}
function terminarOrden(o: Fila) {
  const lit = D.lotes.filter((l) => l.orden === o.codigo).reduce((x, l) => x + Number(l.litros), 0);
  return boton('Terminar', async () => {
    const v = prompt(`Litros producidos en ${o.codigo} (lotes registrados: ${miles(lit)} L)`, String(lit || o.litros_plan));
    if (v == null) return;
    const n = Number(v.replace(',', '.'));
    if (!(n >= 0)) return aviso('Cantidad no válida.', true);
    await guardar(sb!.from('ordenes').update({ estado: 'Terminada', litros_real: n, fin: new Date().toISOString() }).eq('id', o.id), `${o.codigo} terminada.`, 'ordenes');
    if (o.maquina) {
      const m = D.maquinas.find((x) => x.codigo === o.maquina);
      if (m && m.orden === o.codigo) cambiarEstado(m.codigo, 'Parada', 'Sin orden', '');
    }
  }, 'm-btn mini');
}

// ---------- Órdenes
const vOrdenes: Vista = {
  id: 'ordenes', mod: 'mes', titulo: 'Despacho de órdenes', grupo: 'Producción', roles: ['Supervisor', 'Jefe de planta', 'Planeación'],
  montar(c) {
    c.append(h('p', { class: 'flujo-nota' }, h('span', { class: 'sis-chip erp' }, 'ERP'), ' La planeación crea las órdenes en el ERP y las envía al MES (mensaje ',
      h('b', { class: 'mono' }, 'ProductionSchedule'), '). Aquí supervisión las ejecuta en las máquinas, y al terminar el MES devuelve lo producido (',
      h('b', { class: 'mono' }, 'ProductionPerformance'), ') sin que nadie lo digite. ', h('a', { href: '#integracion' }, 'Ver la integración →')));
    const filtro = sel('linea', [['', 'Todas las líneas'], ...LINEAS.map((l) => [l, l] as [string, string])]);
    filtro.addEventListener('change', () => vOrdenes.refrescar());
    c.append(h('div', { class: 'barra' }, campo('Línea', filtro), h('div', { 'data-o-kpi': '', class: 'barra-kpi mono' })), h('div', { class: 'kanban', 'data-o-kan': '' }));
    (c as any)._filtro = filtro;
  },
  refrescar() {
    const c = cont;
    const l = ((c as any)._filtro as HTMLSelectElement).value;
    const os = D.ordenes.filter((o) => !l || o.linea === l);
    const hoy = os.filter((o) => o.fecha === hoyISO());
    c.querySelector('[data-o-kpi]')!.textContent = `Hoy: ${hoy.length} órdenes · ${miles(hoy.reduce((x, o) => x + Number(o.litros_plan), 0))} L planeados · ${miles(hoy.reduce((x, o) => x + Number(o.litros_real), 0))} L producidos`;
    const TITULO: Record<string, string> = { Liberada: 'Recibidas del ERP', 'En ejecución': 'En ejecución', Terminada: 'Reportadas al ERP', Cerrada: 'Cerradas por el ERP' };
    const ejecutan = puede(['Supervisor', 'Jefe de planta']);
    const planeadas = os.filter((o) => o.estado === 'Planeada').length;
    c.querySelector('[data-o-kan]')!.replaceChildren(...ESTADOS_ORDEN.filter((e) => e !== 'Planeada').map((e) => {
      const lista = os.filter((o) => o.estado === e);
      const visibles = ['Cerrada', 'Terminada'].includes(e) ? lista.slice(0, 8) : lista;
      return h('section', { class: 'col' },
        h('header', {}, chipOrden(e), h('span', { class: 'col-t' }, TITULO[e]), h('span', { class: 'mono' }, String(lista.length))),
        e === 'Liberada' && planeadas ? h('p', { class: 'sub mono' }, `${planeadas} más en planeación (ERP), aún no enviadas`) : null,
        visibles.length ? visibles.map((o) => h('article', { class: `ord p-${o.prioridad.toLowerCase()}` },
          h('div', { class: 'ord-top' }, h('b', { class: 'mono' }, o.codigo), h('span', {}, tagSim(o), o.prioridad !== 'Normal' ? h('span', { class: `chip p-${o.prioridad.toLowerCase()}` }, o.prioridad) : null)),
          h('span', {}, o.producto),
          h('span', { class: 'sub mono' }, `${o.linea} · ${o.fecha} · ${o.turno}${o.maquina ? ` · ${o.maquina}` : ''}`),
          progreso(o),
          h('div', { class: 'btns' },
            e === 'En ejecución' && ejecutan ? terminarOrden(o) : null,
            e === 'Liberada' && ejecutan ? iniciarOrden(o) : null))) : vacio('—'),
        lista.length > visibles.length ? h('p', { class: 'sub mono' }, `y ${lista.length - visibles.length} más`) : null);
    }));
  },
};

// ---------- Lotes y trazabilidad
const vLotes: Vista = {
  id: 'lotes', mod: 'mes', titulo: 'Lotes y trazabilidad', grupo: 'Producción', roles: ['Supervisor', 'Calidad', 'Jefe de planta', 'Comercial'],
  montar(c) {
    if (puede(['Supervisor', 'Calidad', 'Jefe de planta'])) {
      const f = h('form', { class: 'm-form' }) as HTMLFormElement;
      const linea = sel('linea', LINEAS), prod = sel('producto', PRODUCTOS.Yogurts), orden = sel('orden', []);
      const codigo = inp('codigo', { required: true, autocomplete: 'off' });
      linea.addEventListener('change', () => { opcionesActualizar(prod, PRODUCTOS[linea.value]); prod.value = PRODUCTOS[linea.value][0]; codigo.value = sugerirLote(prod.value); });
      prod.addEventListener('change', () => (codigo.value = sugerirLote(prod.value)));
      orden.addEventListener('change', () => {
        const o = D.ordenes.find((x) => x.codigo === orden.value);
        if (o) { linea.value = o.linea; opcionesActualizar(prod, PRODUCTOS[o.linea]); prod.value = o.producto; codigo.value = sugerirLote(o.producto); }
      });
      codigo.value = sugerirLote(prod.value);
      f.append(campo('Orden', orden), campo('Línea', linea), campo('Producto', prod), campo('Lote', codigo),
        campo('Litros', inp('litros', { type: 'number', min: 1, step: 'any', required: true, inputmode: 'decimal' })),
        campo('Nota', inp('nota', { placeholder: 'Opcional' })), h('button', { class: 'm-btn', type: 'submit' }, 'Registrar lote'));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fila = Object.fromEntries(new FormData(f)) as Fila;
        fila.litros = Number(fila.litros);
        fila.recepcion = D.recepciones.find((r) => r.estado === 'Aceptada')?.codigo ?? '';
        if (await guardar(sb!.from('lotes').insert(fila), `Lote ${fila.codigo} registrado.`, 'lotes')) { (f.querySelector('[name=litros]') as HTMLInputElement).value = ''; setTimeout(() => (codigo.value = sugerirLote(prod.value)), 600); }
      });
      c.append(h('details', { class: 'm-card' }, h('summary', { class: 'm-card-t mono' }, 'Registrar lote a mano'), f));
      (c as any)._orden = orden;
    }
    const buscar = inp('buscar', { type: 'search', placeholder: 'Lote, producto, orden o finca' });
    buscar.addEventListener('input', () => vLotes.refrescar());
    c.append(h('div', { 'data-l-kpi': '' }), h('div', { class: 'barra' }, campo('Buscar', buscar, 'ancho'), boton('Exportar CSV', () => csv('mes_lotes', [['creado', 'Fecha'], ['codigo', 'Lote'], ['linea', 'Línea'], ['producto', 'Producto'], ['orden', 'Orden'], ['recepcion', 'Leche'], ['litros', 'Litros'], ['estado', 'Estado'], ['origen', 'Origen'], ['autor', 'Registró'], ['nota', 'Nota']], D.lotes))),
      h('div', { class: 'lotes-grid' }, h('div', { 'data-l-tabla': '' }), h('aside', { class: 'm-card traza', 'data-l-traza': '' }, vacio('Elige un lote para ver su trazabilidad completa: de la finca al lote liberado.'))));
    (c as any)._buscar = buscar;
  },
  refrescar() {
    const c = cont;
    const o = (c as any)._orden as HTMLSelectElement | undefined;
    if (o) opcionesActualizar(o, [['', '— Sin orden —'], ...D.ordenes.filter((x) => !['Cerrada', 'Planeada'].includes(x.estado)).slice(0, 60).map((x) => [x.codigo, `${x.codigo} · ${x.producto}`] as [string, string])]);
    const hoy0 = inicioDia();
    const est = (e: string) => D.lotes.filter((l) => l.estado === e).length;
    c.querySelector('[data-l-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('l-hoy', 'Lotes hoy', D.lotes.filter((l) => Date.parse(l.creado) >= hoy0).length, (n) => String(Math.round(n))),
      kpiN('l-proc', 'En proceso', est('En proceso') + est('Terminado'), (n) => String(Math.round(n)), 'esperando calidad'),
      kpiN('l-lib', 'Liberados', est('Liberado'), (n) => miles(n), 'en los registros cargados', 'k-marcha'),
      kpiN('l-ret', 'Retenidos', est('Retenido'), (n) => String(Math.round(n)), 'fuera de especificación', est('Retenido') ? 'k-falla' : '')));
    const q = ((c as any)._buscar as HTMLInputElement).value.trim().toLowerCase();
    const finca = (l: Fila) => D.recepciones.find((r) => r.codigo === l.recepcion)?.proveedor ?? '';
    const filas = D.lotes.filter((l) => !q || [l.codigo, l.producto, l.orden, l.linea, l.recepcion, finca(l)].join(' ').toLowerCase().includes(q));
    c.querySelector('[data-l-tabla]')!.replaceChildren(tabla([
      ['creado', 'Fecha', (f) => fecha(f.creado)], ['codigo', 'Lote', (f) => [h('b', { class: 'mono' }, f.codigo), tagSim(f)]], ['producto', 'Producto'],
      ['orden', 'Orden', (f) => h('span', { class: 'mono' }, f.orden || '—')], ['litros', 'Litros', (f) => miles(f.litros)], ['estado', 'Estado', (f) => chipLote(f.estado)],
    ], filas, (f) => [
      puede(DISPONEN) && f.estado !== 'Liberado' ? boton('Liberar', () => disponer(f, 'Liberado'), 'm-btn mini') : null,
      puede(DISPONEN) && f.estado !== 'Retenido' ? boton('Retener', () => disponer(f, 'Retenido'), 'm-btn mini sec') : null,
      f.estado === 'En proceso' ? borrarPropio('lotes', f) : null,
    ], (f) => trazar(f), 150));
    if (trazaPendiente) {
      const l = D.lotes.find((x) => x.codigo === trazaPendiente);
      trazaPendiente = '';
      if (l) { trazar(l); c.querySelector('[data-l-traza]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } else if (!c.querySelector('.traza-cab') && filas[0]) trazar(filas[0]);
  },
};
function disponer(f: Fila, estado: string) {
  return guardar(sb!.from('lotes').update({ estado }).eq('id', f.id), `${f.codigo}: ${estado}.`, 'lotes');
}
function trazar(l: Fila) {
  const o = D.ordenes.find((x) => x.codigo === l.orden);
  const r = D.recepciones.find((x) => x.codigo === l.recepcion);
  const pruebas = D.calidad.filter((x) => x.lote === l.codigo);
  const ev = o ? D.eventos_maquina.filter((e) => e.orden === o.codigo) : [];
  const hermanos = o ? D.lotes.filter((x) => x.orden === o.codigo).length : 0;
  const destinos = o ? D.pedidos.filter((p) => p.orden === o.codigo || (l.estado === 'Liberado' && p.producto === l.producto && ['Despachado', 'Facturado', 'Listo para despacho'].includes(p.estado) && Date.parse(p.actualizado) >= Date.parse(l.creado) && Date.parse(p.actualizado) < Date.parse(l.creado) + 2 * 864e5)) : [];
  const ok = (b: boolean) => (b ? 'hecho' : '');
  const cadena = h('ol', { class: 'cadena' }, [
    ['Finca', ok(!!r)], ['Recepción', ok(!!r)], ['Pasteurización', ok(!!r)], ['Orden', ok(!!o)], ['Producción', ok(ev.length > 0 || !!o)],
    ['Lote', 'hecho'], ['Calidad', ok(pruebas.length > 0)], [l.estado === 'Retenido' ? 'Retenido' : 'Liberado', l.estado === 'Liberado' ? 'hecho' : l.estado === 'Retenido' ? 'malo' : ''],
    ['Cliente', ok(destinos.some((p) => ['Despachado', 'Facturado'].includes(p.estado)))],
  ].map(([t, c], i) => h('li', { class: c, style: `--i:${i}`, title: t }, h('i', {}), h('span', { class: 'mono' }, t))));
  const etapas = [...cadena.children] as HTMLElement[];
  const hechas = etapas.filter((e) => e.classList.contains('hecho')).length;
  const falta = etapas.filter((e) => !e.classList.contains('hecho')).map((e) => e.title);
  const resumenCadena = h('p', { class: 'cadena-res' }, h('b', {}, `${hechas} de ${etapas.length} etapas`), falta.length ? ` · falta: ${falta.join(', ')}` : ' · completa, de la finca al cliente');
  const paso = (t: string, ...kids: Kid[]) => h('li', {}, h('span', { class: 'mono gold' }, t), h('div', {}, ...kids));
  cont.querySelector('[data-l-traza]')?.replaceChildren(
    h('h3', { class: 'm-card-t mono' }, 'Trazabilidad del lote'),
    h('div', { class: 'traza-cab' }, h('b', { class: 'mono' }, l.codigo), h('span', {}, tagSim(l), chipLote(l.estado))),
    h('p', { class: 'sub' }, `${l.producto} · ${miles(l.litros)} L · ${fecha(l.creado)}`),
    cajaDelLote(l, o, r),
    cadena, resumenCadena,
    h('ol', { class: 'traza-pasos' },
      paso('Leche cruda', r ? [h('b', {}, r.codigo), ` · ${r.proveedor}`, h('div', { class: 'sub' }, `${miles(r.litros)} L · ${r.temperatura} °C · acidez ${r.acidez} % · grasa ${r.grasa} % · antibióticos ${r.antibioticos}`)] : 'Sin recepción asociada'),
      paso('Pasteurización', r ? `U122 · HTST 75 °C / 15 s, desvío bajo 72 °C (PCC-2) · cisterna ${r.codigo}` : '—'),
      paso('Orden de producción', o ? [h('b', {}, o.codigo), ` · ${miles(o.litros_plan)} L plan · `, chipOrden(o.estado), h('div', { class: 'sub' }, `${hermanos} lotes de esta orden · ${o.turno}`)] : 'Sin orden asociada'),
      paso('Máquinas', ev.length ? h('ul', {}, [...new Set(ev.map((e) => e.maquina))].map((mq) => {
        const es = ev.filter((e) => e.maquina === mq);
        const marcha = es.filter((e) => e.estado === 'En marcha').reduce((x, e) => x + ((e.fin ? Date.parse(e.fin) : Date.now()) - Date.parse(e.inicio)), 0);
        const fallas = es.filter((e) => e.estado === 'Falla').length;
        return h('li', {}, `${mq} · ${dur(marcha)} en marcha${fallas ? ` · ${fallas} ${fallas === 1 ? 'falla' : 'fallas'} durante la orden` : ''}`);
      })) : 'Sin eventos de máquina con esta orden'),
      paso('Registro', `${fecha(l.creado)} · ${nombre(l.autor)}`, l.nota ? h('div', { class: 'sub' }, l.nota) : null),
      paso('Personal a cargo', operariosDe(o).length ? operariosDe(o).map((e) => h('div', {}, h('b', {}, e.nombre), h('span', { class: 'sub' }, ` · ${e.cargo} · ${e.puesto}`))) : 'Sin asignación registrada'),
      paso('Controles de calidad', pruebas.length ? h('ul', { class: 'pruebas' }, pruebas.map((p) => h('li', {}, h('span', {}, p.prueba), h('b', { class: 'mono' }, p.valor), chipLote(p.resultado)))) : 'Pendientes'),
      paso('Destino (pedidos del ERP)', destinos.length ? h('ul', {}, destinos.slice(0, 8).map((p) => h('li', {}, h('b', { class: 'mono' }, p.codigo), ` · ${cliente(p.cliente)} · ${presentacion(p.presentacion)} × ${miles(p.cajas)} · `, chipPedido(p.estado)))) : 'Aún sin pedido asignado: el lote queda en bodega para la venta')));
}
// quién operó la orden: los empleados del puesto en el turno de la orden (dato de Talento humano en el ERP)
function operariosDe(o: Fila | undefined) {
  if (!o?.maquina) return [];
  return D.empleados.filter((e) => e.puesto === o.maquina && e.turno === o.turno);
}

// ---------- Calidad
const vCalidad: Vista = {
  id: 'calidad', mod: 'mes', titulo: 'Calidad', grupo: 'Calidad y mantenimiento', roles: ['Calidad', 'Supervisor', 'Jefe de planta'],
  montar(c) {
    const f = h('form', { class: 'm-form' }) as HTMLFormElement;
    const lote = inp('lote', { list: 'mes-lotes', required: true, autocomplete: 'off', placeholder: 'Código del lote' });
    f.append(campo('Lote', lote), h('datalist', { id: 'mes-lotes' }), campo('Prueba', sel('prueba', PRUEBAS)), campo('Valor', inp('valor', { required: true, autocomplete: 'off' })),
      campo('Resultado', sel('resultado', ['Aprobado', 'Rechazado', 'En revisión'])), campo('Nota', inp('nota', { placeholder: 'Opcional' })), h('button', { class: 'm-btn', type: 'submit' }, 'Registrar control'));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await guardar(sb!.from('calidad').insert(Object.fromEntries(new FormData(f))), 'Control registrado.', 'calidad')) (f.querySelector('[name=valor]') as HTMLInputElement).value = '';
    });
    c.append(h('div', { 'data-c-kpi': '' }), h('div', { class: 'dos' }, tarjeta('Lotes por disponer', h('div', { 'data-c-pend': '' })), tarjeta('Registrar control', f)),
      tarjeta('Recepción de leche cruda', h('div', { 'data-c-rec': '' })),
      h('div', { class: 'barra' }, h('h3', { class: 'm-card-t mono' }, 'Controles registrados'), boton('Exportar CSV', () => csv('mes_calidad', [['creado', 'Fecha'], ['lote', 'Lote'], ['prueba', 'Prueba'], ['valor', 'Valor'], ['resultado', 'Resultado'], ['origen', 'Origen'], ['autor', 'Registró'], ['nota', 'Nota']], D.calidad))),
      h('div', { 'data-c-tabla': '' }));
  },
  refrescar() {
    const c = cont;
    c.querySelector('#mes-lotes')?.replaceChildren(...D.lotes.slice(0, 200).map((l) => h('option', { value: l.codigo }, l.producto)));
    const d30 = Date.now() - 30 * 864e5;
    const cs = D.calidad.filter((x) => Date.parse(x.creado) >= d30);
    const ap = cs.filter((x) => x.resultado === 'Aprobado').length;
    const pend = D.lotes.filter((l) => ['En proceso', 'Terminado'].includes(l.estado));
    const rec = D.recepciones;
    c.querySelector('[data-c-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('c-hoy', 'Controles hoy', D.calidad.filter((x) => Date.parse(x.creado) >= inicioDia()).length, (n) => String(Math.round(n))),
      kpiN('c-ap', 'Aprobados · 30 días', cs.length ? ap / cs.length : null, pct, `${miles(ap)} de ${miles(cs.length)} controles`, 'k-marcha'),
      kpiN('c-pend', 'Lotes por disponer', pend.length, (n) => String(Math.round(n)), 'en proceso o terminados', pend.length ? 'k-cambio' : ''),
      kpiN('c-rec', 'Leche rechazada', rec.filter((r) => r.estado === 'Rechazada').length, (n) => String(Math.round(n)), `de ${rec.length} cisternas (antibióticos)`)));
    c.querySelector('[data-c-pend]')!.replaceChildren(pend.length ? h('ul', { class: 'lista' }, pend.slice(0, 12).map((l) => {
      const ps = D.calidad.filter((x) => x.lote === l.codigo);
      return h('li', {}, h('div', {}, h('b', { class: 'mono' }, l.codigo), ' ', chipLote(l.estado), tagSim(l), h('div', { class: 'sub' }, `${l.producto} · ${miles(l.litros)} L · ${ps.length} controles${ps.some((p) => p.resultado !== 'Aprobado') ? ' · con desviaciones' : ''}`)),
        puede(DISPONEN) ? h('div', { class: 'btns' }, boton('Liberar', () => disponer(l, 'Liberado'), 'm-btn mini'), boton('Retener', () => disponer(l, 'Retenido'), 'm-btn mini sec')) : null);
    })) : vacio('No hay lotes esperando decisión.'));
    c.querySelector('[data-c-rec]')!.replaceChildren(tabla([
      ['creado', 'Fecha', (r) => fecha(r.creado)], ['codigo', 'Cisterna', (r) => [h('b', { class: 'mono' }, r.codigo), tagSim(r)]], ['proveedor', 'Finca'],
      ['litros', 'Litros', (r) => miles(r.litros)], ['temperatura', 'T (°C)'], ['acidez', 'Acidez (%)'], ['grasa', 'Grasa (%)'],
      ['antibioticos', 'Antibióticos', (r) => chipLote(r.antibioticos === 'Negativo' ? 'Aprobado' : 'Rechazado')], ['estado', 'Estado', (r) => chipLote(r.estado === 'Aceptada' ? 'Liberado' : 'Retenido')],
    ], rec, undefined, undefined, 15));
    c.querySelector('[data-c-tabla]')!.replaceChildren(tabla([
      ['creado', 'Fecha', (f) => fecha(f.creado)], ['lote', 'Lote', (f) => [h('b', { class: 'mono' }, f.lote), tagSim(f)]], ['prueba', 'Prueba'], ['valor', 'Valor'],
      ['resultado', 'Resultado', (f) => chipLote(f.resultado)], ['autor', 'Registró', (f) => nombre(f.autor)], ['nota', 'Nota'],
    ], D.calidad, (f) => borrarPropio('calidad', f), undefined, 120));
  },
};

// ---------- Mantenimiento
const vMant: Vista = {
  id: 'mantenimiento', mod: 'mes', titulo: 'Mantenimiento', grupo: 'Calidad y mantenimiento', roles: ['Mantenimiento', 'Supervisor', 'Jefe de planta'],
  montar(c) {
    c.append(h('div', { 'data-m-kpi': '' }), tarjeta('Atención inmediata', h('div', { 'data-m-alertas': '' })),
      h('div', { class: 'dos' }, tarjeta('Tiempo perdido por causa · 5 días', h('div', { 'data-m-pareto': '' })), tarjeta('Paros cortos registrados a mano · 14 días', h('div', { 'data-m-paros': '' }))),
      tarjeta('Plan preventivo · próximos 14 días', h('div', { 'data-m-pm': '' })),
      tarjeta('Confiabilidad por máquina · 5 días · toca una fila para ver su hoja de vida', h('div', { 'data-m-tabla': '' })));
  },
  refrescar() {
    const c = cont;
    const a = Date.now() - 5 * 864e5, b = Date.now();
    const filas = D.maquinas.map((m) => {
      const t = tiempos(m.codigo, a, b);
      const tf = t.est['Falla'] ?? 0;
      return { m, t, nf: t.fallas.length, tf, mttr: t.fallas.length ? t.fallas.reduce((x, y) => x + y, 0) / t.fallas.length : null, mtbf: t.fallas.length ? t.marcha / t.fallas.length : null };
    });
    const nf = filas.reduce((x, f) => x + f.nf, 0);
    const todas = filas.flatMap((f) => f.t.fallas);
    const marcha = filas.reduce((x, f) => x + f.t.marcha, 0);
    c.querySelector('[data-m-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('m-ab', 'Fallas abiertas', D.maquinas.filter((m) => m.estado === 'Falla').length, (n) => String(Math.round(n)), '', D.maquinas.some((m) => m.estado === 'Falla') ? 'k-falla' : ''),
      kpiN('m-mant', 'En mantenimiento', D.maquinas.filter((m) => m.estado === 'Mantenimiento').length, (n) => String(Math.round(n))),
      kpiN('m-nf', 'Fallas · 5 días', nf, (n) => String(Math.round(n))),
      kpi('MTTR', todas.length ? dur(todas.reduce((x, y) => x + y, 0) / todas.length) : '—', 'tiempo medio para reparar'),
      kpi('MTBF', nf ? dur(marcha / nf) : '—', 'tiempo en marcha entre fallas')));
    const al = D.maquinas.filter((m) => ['Falla', 'Mantenimiento'].includes(m.estado)).sort((x, y) => Date.parse(x.desde) - Date.parse(y.desde));
    c.querySelector('[data-m-alertas]')!.replaceChildren(al.length ? h('ul', { class: 'lista' }, al.map((m) => h('li', { class: `alerta ${CLASE[m.estado]}` },
      h('div', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre} `, chip(m.estado), h('div', { class: 'sub' }, `${m.causa} · ${m.linea} · hace `, vivo(m.desde))),
      h('div', { class: 'btns' },
        m.estado === 'Falla' && puedeAtender(rolVista) ? boton('Atender', () => cambiarEstado(m.codigo, 'Mantenimiento', 'Correctivo'), 'm-btn mini sec') : null,
        puedeAtender(rolVista) ? boton('Reparada · arrancar', () => cambiarEstado(m.codigo, 'En marcha', 'Producción'), 'm-btn mini') : boton('Ver', () => abrirMaquina(m.codigo), 'm-btn mini sec'))))) : vacio('Ninguna máquina en falla ni en mantenimiento.'));
    const causas: Record<string, number> = {};
    filas.forEach((f) => Object.entries(f.t.causa).forEach(([k, v]) => { if (!NO_PROGRAMADO.has(k)) causas[k] = (causas[k] ?? 0) + v; }));
    c.querySelector('[data-m-pareto]')!.replaceChildren(barras(Object.entries(causas).sort((x, y) => y[1] - x[1]).slice(0, 8), (v) => dur(v)));
    const pc: Record<string, number> = {};
    D.paros.filter((p) => Date.parse(p.creado) >= Date.now() - 14 * 864e5).forEach((p) => (pc[p.causa] = (pc[p.causa] ?? 0) + Number(p.minutos)));
    c.querySelector('[data-m-paros]')!.replaceChildren(barras(Object.entries(pc).sort((x, y) => y[1] - x[1]), (v) => `${miles(v)} min`, 'var(--viz-neutro-f)'));
    c.querySelector('[data-m-tabla]')!.replaceChildren(tabla([
      ['codigo', 'Máquina', (f) => [h('b', { class: 'mono' }, f.m.codigo), ` ${f.m.nombre}`]], ['estado', 'Ahora', (f) => chip(f.m.estado)],
      ['disp', 'Disponibilidad', (f) => pct(f.t.disp)], ['nf', 'Fallas', (f) => String(f.nf)], ['tf', 'Tiempo en falla', (f) => (f.tf ? dur(f.tf) : '—')],
      ['mttr', 'MTTR', (f) => (f.mttr == null ? '—' : dur(f.mttr))], ['mtbf', 'MTBF', (f) => (f.mtbf == null ? '—' : dur(f.mtbf))],
      ['tira', 'Últimos 5 días', (f) => tira(f.m.codigo, a, b)],
    ], filas.sort((x, y) => y.nf - x.nf || y.tf - x.tf) as unknown as Fila[], undefined, (f) => verMaquina(f.m.codigo)));
    const prox = D.maquinas.map((m) => ({ m, pm: planPM(m) })).filter((x) => x.pm.faltan < 14 * 864e5).sort((x, y) => x.pm.proximo - y.pm.proximo);
    c.querySelector('[data-m-pm]')!.replaceChildren(prox.length ? h('ul', { class: 'lista mq-plan' }, prox.map(({ m, pm }) => h('li', { class: pm.estado === 'proximo' ? 'alerta e-cambio' : '' },
      h('div', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre}`, h('div', { class: 'sub' }, `${diaCorto(pm.proximo)} · cada ${pm.frec} días · ${pm.tareas.length} tareas · área ${m.linea}`)),
      h('div', { class: 'btns' }, h('span', { class: 'mono sub' }, `en ${Math.max(0, Math.ceil(pm.faltan / 864e5))} d`), boton('Hoja de vida', () => verMaquina(m.codigo), 'm-btn mini sec'))))) : vacio('Ningún preventivo en los próximos 14 días.'));
  },
};

// ---------- Indicadores (jefe de planta)
let periodo = 1;
function segmentos(valor: number, cambiar: (d: number) => void) {
  const per = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Periodo' }, [[1, 'Hoy'], [5, '5 días'], [30, '30 días']].map(([d, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(d === valor), onclick: (e: Event) => { per.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); cambiar(d as number); } }, t as string)));
  return per;
}
function rangoDe(dias: number) {
  const b = Date.now();
  return { a: dias === 1 ? inicioDia() : inicioDia() - (dias - 1) * 864e5, b };
}
const vInd: Vista = {
  id: 'indicadores', mod: 'mes', titulo: 'Desempeño y OEE', grupo: 'Gestión de planta', roles: ['Supervisor', 'Jefe de planta', 'Planeación'],
  montar(c) {
    c.append(h('div', { class: 'barra' }, segmentos(periodo, (d) => { periodo = d; vInd.refrescar(); }), h('p', { class: 'nota mono' }, 'OEE = disponibilidad × cumplimiento del plan × calidad, con los registros del MES.')),
      h('div', { 'data-i-kpi': '' }),
      h('div', { class: 'dos' }, tarjeta('Litros por día y línea', h('div', { 'data-i-litros': '' })), tarjeta('Pérdidas de tiempo por causa', h('div', { 'data-i-pareto': '' }))),
      tarjeta('Estados de las máquinas hoy', h('div', { 'data-i-gantt': '' })),
      tarjeta('Resumen por línea', h('div', { 'data-i-lineas': '' })));
  },
  refrescar() {
    const c = cont;
    const { a, b } = rangoDe(periodo);
    const t = tiempos(null, a, b);
    const os = D.ordenes.filter((o) => o.fin && Date.parse(o.fin) >= a);
    const plan = os.reduce((x, o) => x + Number(o.litros_plan), 0), real = os.reduce((x, o) => x + Number(o.litros_real), 0);
    const cumpl = plan ? Math.min(1, real / plan) : null;
    const ls = D.lotes.filter((l) => Date.parse(l.creado) >= a);
    const dispuestos = ls.filter((l) => ['Liberado', 'Retenido'].includes(l.estado));
    const lib = dispuestos.filter((l) => l.estado === 'Liberado').reduce((x, l) => x + Number(l.litros), 0);
    const tot = dispuestos.reduce((x, l) => x + Number(l.litros), 0);
    const cal = tot ? lib / tot : null;
    const oee = t.disp != null && cumpl != null && cal != null ? t.disp * cumpl * cal : null;
    const perd = Object.entries(t.causa).filter(([k]) => !NO_PROGRAMADO.has(k)).reduce((x, [, v]) => x + v, 0);
    c.querySelector('[data-i-kpi]')!.replaceChildren(h('div', { class: 'kpis grandes' },
      kpiN('i-oee', 'OEE', oee, pct, oee == null ? 'faltan datos de algún factor' : 'disponibilidad × cumplimiento × calidad', 'k-oee'),
      kpiN('i-disp', 'Disponibilidad', t.disp, pct, 'en marcha / tiempo programado'),
      kpiN('i-cum', 'Cumplimiento del plan', cumpl, pct, `${miles(real)} de ${miles(plan)} L en órdenes terminadas`),
      kpiN('i-cal', 'Calidad', cal, pct, `${miles(lib)} L liberados de ${miles(tot)} L`),
      kpiN('i-lit', 'Litros registrados', ls.reduce((x, l) => x + Number(l.litros), 0), (n) => miles(n), `${ls.length} lotes`),
      kpi('Tiempo perdido', perd ? dur(perd) : '—', 'fallas, cambios, limpiezas, esperas'),
      kpiN('i-ord', 'Órdenes terminadas', os.length, (n) => String(Math.round(n))),
      kpiN('i-ret', 'Retenidos', ls.filter((l) => l.estado === 'Retenido').length, (n) => String(Math.round(n)), 'lotes del periodo')));
    const dias = Math.max(periodo, 7);
    const d0 = inicioDia() - (dias - 1) * 864e5;
    const porDia = Array.from({ length: dias }, (_, i) => {
      const x0 = d0 + i * 864e5;
      const r: Record<string, number> = {};
      D.lotes.filter((l) => { const tt = Date.parse(l.creado); return tt >= x0 && tt < x0 + 864e5; }).forEach((l) => (r[l.linea] = (r[l.linea] ?? 0) + Number(l.litros)));
      return { x0, r, tot: Object.values(r).reduce((p, q) => p + q, 0) };
    });
    c.querySelector('[data-i-litros]')!.replaceChildren(barrasDia(porDia.map((d) => ({ x0: d.x0, partes: LINEAS.map((l) => [l, d.r[l] ?? 0] as [string, number]) })), (v) => `${miles(v)} L`),
      leyendaLineas());
    c.querySelector('[data-i-pareto]')!.replaceChildren(barras(Object.entries(t.causa).filter(([k]) => !NO_PROGRAMADO.has(k)).sort((x, y) => y[1] - x[1]).slice(0, 8), (v) => dur(v)));
    const h0 = inicioDia(), h1 = h0 + 864e5;
    const ahora = ((Date.now() - h0) / 864e5) * 100;
    c.querySelector('[data-i-gantt]')!.replaceChildren(h('div', { class: 'gantt' },
      h('div', { class: 'g-horas mono' }, h('span', {}), h('div', {}, [0, 3, 6, 9, 12, 15, 18, 21].map((x) => h('span', { style: `left:${(x / 24) * 100}%` }, `${String(x).padStart(2, '0')}h`)))),
      D.maquinas.map((m) => h('div', { class: 'g-fila' }, h('span', { class: 'mono', title: m.nombre }, m.codigo),
        h('div', { class: 'g-pista' }, tira(m.codigo, h0, h1, 'tira g'), h('b', { class: 'g-ahora', style: `left:${ahora}%` }))))),
    h('div', { class: 'leyenda' }, ESTADOS.map((e) => h('span', { class: CLASE[e] }, h('i', {}), e))));
    c.querySelector('[data-i-lineas]')!.replaceChildren(tabla([
      ['linea', 'Línea'], ['disp', 'Disponibilidad'], ['litros', 'Litros'], ['lotes', 'Lotes'], ['ordenes', 'Órdenes terminadas'], ['cal', 'Calidad'],
    ], LINEAS.map((l) => {
      const ms = D.maquinas.filter((m) => m.linea === l).map((m) => tiempos(m.codigo, a, b));
      const mar = ms.reduce((x, y) => x + y.marcha, 0), pr = ms.reduce((x, y) => x + y.programado, 0);
      const lsl = ls.filter((x) => x.linea === l), dsp = lsl.filter((x) => ['Liberado', 'Retenido'].includes(x.estado));
      const lt = dsp.reduce((x, y) => x + Number(y.litros), 0);
      return {
        linea: l, disp: pct(pr > 60000 ? mar / pr : null), litros: miles(lsl.reduce((x, y) => x + Number(y.litros), 0)), lotes: String(lsl.length),
        ordenes: String(os.filter((o) => o.linea === l).length), cal: pct(lt ? dsp.filter((x) => x.estado === 'Liberado').reduce((x, y) => x + Number(y.litros), 0) / lt : null),
      };
    })));
  },
};
// ---------------------------------------------------------------- gráficas: tooltip compartido
const tip = h('div', { class: 'viz-tip', role: 'tooltip', hidden: true });
document.body.append(tip);
function mostrarTip(e: MouseEvent | FocusEvent, titulo: string, filas: [string, string, string?][], total?: string) {
  tip.replaceChildren(h('b', {}, titulo), ...filas.map(([c, k, v]) => h('div', { class: 'vt-fila' }, c ? h('i', { style: `--c:${c}` }) : h('i', { class: 'vacia' }), h('span', {}, k), h('span', { class: 'mono' }, v ?? ''))),
    total ? h('div', { class: 'vt-total' }, h('span', {}, 'Total'), h('span', { class: 'mono' }, total)) : null);
  tip.hidden = false;
  const r = (e.currentTarget as Element).getBoundingClientRect();
  const x = 'clientX' in e && e.clientX ? e.clientX : r.left + r.width / 2;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = `${Math.min(window.innerWidth - tw - 8, Math.max(8, x - tw / 2))}px`;
  tip.style.top = `${Math.max(8, r.top - th - 10)}px`;
}
const ocultarTip = () => (tip.hidden = true);
window.addEventListener('scroll', ocultarTip, { passive: true });
// rectángulo con las esquinas de arriba redondeadas (el extremo del dato), base recta sobre el eje
function barraRedonda(x: number, y: number, w: number, hh: number, r = 4) {
  const rr = Math.min(r, w / 2, hh);
  return `M${x},${y + hh}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + hh}Z`;
}
// escala con números redondos para el eje
function tope(max: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, max))));
  const m = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * p >= max) ?? 10;
  return m * p;
}
const corto = (fmt: (n: number) => string) => (v: number) => fmt(v).replace(/\$ /, '$').replace(/ L$/, '');
// barras apiladas por día: segmentos separados por 2 px, extremo redondeado, total encima y detalle al pasar el mouse
function barrasDia(dias: { x0: number; partes: [string, number][] }[], fmt: (n: number) => string, colores: Record<string, string> = COLOR_LINEA) {
  const totales = dias.map((d) => d.partes.reduce((x, [, v]) => x + Math.max(0, v), 0));
  const max = tope(Math.max(1, ...totales));
  const W = 640, H = 236, izq = 46, abajo = 26, arriba = 22, bw = (W - izq - 4) / dias.length, alto = H - abajo - arriba;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graf crece', role: 'img', 'aria-label': 'Barras por día' });
  [0, 0.25, 0.5, 0.75, 1].forEach((k) => {
    const y = H - abajo - k * alto;
    svg.append(s('line', { x1: izq, x2: W, y1: y, y2: y, class: k === 0 ? 'g-base' : 'g-rej' }));
    if (k === 0 || k === 0.5 || k === 1) svg.append(s('text', { x: izq - 8, y: y + 3.5, 'text-anchor': 'end', class: 'g-txt' }, corto(fmt)(max * k)));
  });
  const etiqueta = (x0: number) => new Date(x0).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' }).replace('.', '');
  const mostrarTotales = dias.length <= 10;
  dias.forEach((d, i) => {
    const x = izq + i * bw + bw * 0.2, w = bw * 0.6;
    let y = H - abajo;
    const g = s('g', { class: 'col-dia', style: `--d:${i * 45}ms`, tabindex: 0 });
    g.append(s('rect', { x: izq + i * bw, y: arriba - 6, width: bw, height: alto + 6, class: 'g-hit' }));
    const partes = d.partes.filter(([, v]) => v > 0);
    partes.forEach(([l, v], k) => {
      const hh = (v / max) * alto;
      const ultima = k === partes.length - 1;
      const top = y - hh;
      const hv = Math.max(0.5, hh - (ultima ? 0 : 2)); // 2 px de separación con el segmento de arriba
      g.append(ultima ? s('path', { d: barraRedonda(x, top, w, hh), style: `fill:${colores[l] ?? 'var(--viz-acento)'}` })
        : s('rect', { x, y: top + (hh - hv), width: w, height: hv, style: `fill:${colores[l] ?? 'var(--viz-acento)'}` }));
      y = top;
    });
    if (mostrarTotales && totales[i] > 0) g.append(s('text', { x: x + w / 2, y: y - 6, 'text-anchor': 'middle', class: 'g-total' }, corto(fmt)(totales[i])));
    const ver = (e: Event) => mostrarTip(e as MouseEvent, etiqueta(d.x0), [...d.partes].reverse().filter(([, v]) => v > 0).map(([l, v]) => [colores[l] ?? 'var(--viz-acento)', l, fmt(v)] as [string, string, string]), d.partes.length > 1 ? fmt(totales[i]) : undefined);
    g.addEventListener('mouseenter', ver);
    g.addEventListener('mousemove', ver);
    g.addEventListener('focus', ver);
    g.addEventListener('mouseleave', ocultarTip);
    g.addEventListener('blur', ocultarTip);
    svg.append(g);
    if (dias.length <= 10 || i % Math.ceil(dias.length / 10) === 0) svg.append(s('text', { x: izq + i * bw + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'g-txt' }, etiqueta(d.x0)));
  });
  return svg;
}
// leyenda de las líneas de producción
const leyendaLineas = (extra?: Kid) => h('div', { class: 'leyenda' }, LINEAS.map((l) => h('span', { style: `--c:${COLOR_LINEA[l]}` }, h('i', {}), l)), extra ?? null);

// costo de la nómina en un periodo (salario × factor prestacional; solo lo ven talento humano, finanzas y gerencia)
function nominaPeriodo(dias: number) {
  if (!D.nomina.length) return null;
  const activos = new Set(D.empleados.filter((e) => e.estado !== 'Retirado').map((e) => e.id));
  return D.nomina.filter((n) => activos.has(n.empleado)).reduce((x, n) => x + Number(n.salario), 0) * (P('factor_nomina') || 1) * (dias / 30);
}
// ---------- Costos y rentabilidad (ERP · finanzas): pesos, márgenes, pérdidas y consumos
let periodoN = 5;
const vNegocio: Vista = {
  id: 'finanzas', mod: 'erp', titulo: 'Costos y rentabilidad', grupo: 'Finanzas y personas', roles: ['Finanzas', 'Gerencia'],
  montar(c) {
    c.append(h('div', { class: 'barra' }, segmentos(periodoN, (d) => { periodoN = d; vNegocio.refrescar(); }),
      h('p', { class: 'nota mono' }, 'Pesos colombianos con la producción y los consumos que el MES reporta al ERP y los precios supuestos de abajo (editables por finanzas).')),
      h('div', { 'data-n-resumen': '' }),
      h('div', { 'data-n-kpi': '' }),
      h('div', { class: 'dos' }, tarjeta('A dónde va cada peso vendido', h('div', { 'data-n-cascada': '' })), tarjeta('Margen por día', h('div', { 'data-n-dias': '' }))),
      h('div', { class: 'dos' }, tarjeta('Ingresos y margen por línea', h('div', { 'data-n-lineas': '' })), tarjeta('Dónde se pierde la plata', h('div', { 'data-n-perd': '' }))),
      tarjeta('Consumos e intensidad', h('div', { 'data-n-cons': '' })),
      h('details', { class: 'm-card' }, h('summary', { class: 'm-card-t mono' }, 'Supuestos de precios y costos'), h('div', { 'data-n-param': '' })));
  },
  refrescar() {
    const c = cont;
    const { a, b } = rangoDe(periodoN);
    const e = economia(a, b);
    const dias = (b - a) / 864e5;
    const meta = P('meta_dia') * dias;
    const mPct = e.ingresos ? e.margen / e.ingresos : null;
    const causa = (Object.entries(e.perdCausa).sort((x, y) => y[1] - x[1])[0]?.[0] ?? 'paros').replace(/^Paro: /, '');
    const avance = meta ? Math.min(1, e.litros / meta) : 0;
    c.querySelector('[data-n-resumen]')!.replaceChildren(h('section', { class: 'insight' },
      h('div', { class: 'ins-txt' },
        h('span', { class: 'ins-et' }, h('i', {}), periodoN === 1 ? 'Resumen de hoy' : `Resumen · últimos ${periodoN} días`),
        h('h2', {}, 'Quedan ', h('b', { class: e.margen >= 0 ? 'pos' : 'neg' }, cop(e.margen)), ' de margen, el ', h('b', {}, pct(mPct)), ' de lo vendido.'),
        h('p', {}, 'Es lo que sobra de las ventas después de pagar leche, insumos, energía, gas y agua.'))));
    const nomina = nominaPeriodo(dias);
    c.querySelector('[data-n-kpi]')!.replaceChildren(
      h('div', { class: 'kpi-grupo' }, h('h3', {}, 'Dinero del periodo'), h('div', { class: 'kpis grandes' },
        kpiN('n-ing', 'Ventas', e.ingresos, cop, 'producción liberada × precio', 'k-oee'),
        kpiN('n-cos', 'Costo variable', e.costos, cop, `${cop(e.litros ? e.costos / e.litros : null)} por litro producido`),
        kpiN('n-mar', 'Margen de contribución', e.margen, cop, `${pct(mPct)} de las ventas`, e.margen >= 0 ? 'k-marcha' : 'k-falla'),
        nomina != null ? kpiN('n-nom', 'Nómina del periodo', nomina, cop, `después de nómina quedan ${cop(e.margen - nomina)}`, e.margen - nomina >= 0 ? '' : 'k-falla') : null,
        kpiN('n-per', 'Pérdidas evitables', e.perdidas, cop, `paros, lotes retenidos y equipos encendidos sin producir`, 'k-falla'))),
      h('div', { class: 'kpi-grupo' }, h('h3', {}, 'Planta y consumos'), h('div', { class: 'kpis grandes' },
        kpiCaja('Producción', h('b', {}, `${miles(e.litros)} L`), h('span', { class: 'kpi-meta' }, h('span', { class: 'ins-barra' }, h('i', { style: `width:${Math.min(100, meta ? (e.litros / meta) * 100 : 0)}%` })), `${pct(meta ? e.litros / meta : null)} de la meta de ${miles(meta)} L`), '', { icono: 'fabrica' }),
        kpiN('n-lec', 'Leche cruda usada', e.lecheL, (n) => `${miles(n)} L`, `cuesta ${cop(e.costoLeche)}`),
        kpiN('n-kwh', 'Energía', e.kwh, (n) => `${miles(n)} kWh`, `cuesta ${cop(e.costoEnergia)}`),
        kpiN('n-agua', 'Agua', e.agua, (n) => `${miles(n, 0)} m³`, `${e.cips} limpiezas CIP`))));
    // a dónde va cada peso vendido: dona con el margen al centro y leyenda corta
    const ing = Math.max(1, e.ingresos);
    const partes: [string, number, string][] = [
      ['Leche cruda', e.costoLeche, 'var(--rep-leche)'],
      ['Insumos y empaque', e.costoOtros, 'var(--rep-ins)'],
      ['Energía, gas y agua', e.costoEnergia + e.costoGas + e.costoAgua, 'var(--rep-serv)'],
      ['Margen', Math.max(0, e.margen), 'var(--viz-pos)'],
    ];
    const R = 54, C = 2 * Math.PI * R, hueco = 2.5;
    let off = 0;
    const dona = s('svg', { viewBox: '0 0 140 140', class: 'dona', role: 'img', 'aria-label': partes.map(([t, v]) => `${t} ${miles((v / ing) * 100, 0)} %`).join(', ') },
      s('circle', { cx: 70, cy: 70, r: R, class: 'dona-fondo' }),
      ...partes.filter(([, v]) => v > 0).map(([t, v, col]) => {
        const largo = Math.max(0.5, (v / ing) * C - hueco);
        const arco = s('circle', { cx: 70, cy: 70, r: R, style: `stroke:${col}`, 'stroke-dasharray': `${largo} ${C - largo}`, 'stroke-dashoffset': String(-off), transform: 'rotate(-90 70 70)' }, s('title', {}, `${t}: ${cop(v)} (${miles((v / ing) * 100, 1)} %)`));
        off += (v / ing) * C;
        return arco;
      }));
    c.querySelector('[data-n-cascada]')!.replaceChildren(h('div', { class: 'dona-caja' },
      h('div', { class: 'dona-fig' }, dona, h('div', { class: 'dona-centro' }, h('b', { class: e.margen >= 0 ? '' : 'neg' }, pct(e.margen / ing)), h('span', {}, 'margen'))),
      h('ul', { class: 'dona-ley' }, partes.map(([t, v, col]) => h('li', { style: `--c:${col}` }, h('i', {}), h('span', {}, t), h('b', {}, `${miles((v / ing) * 100, 0)} %`), h('small', { class: 'mono' }, cop(v)))),
        h('li', { class: 'dona-total' }, h('span', {}, 'Ventas'), h('b', {}, cop(e.ingresos))))));
    // margen por día
    const nd = Math.max(periodoN, 5);
    const d0 = inicioDia() - (nd - 1) * 864e5;
    const porDia = Array.from({ length: nd }, (_, i) => {
      const x0 = d0 + i * 864e5;
      const ed = economia(x0, Math.min(Date.now(), x0 + 864e5));
      return { x0, partes: [['Costo', ed.costos], ['Margen', Math.max(0, ed.margen)]] as [string, number][] };
    });
    c.querySelector('[data-n-dias]')!.replaceChildren(barrasDia(porDia, cop, { Costo: 'var(--viz-neutro)', Margen: 'var(--viz-acento)' }),
      h('div', { class: 'leyenda' }, h('span', { style: '--c:var(--viz-neutro)' }, h('i', {}), 'Costo variable'), h('span', { style: '--c:var(--viz-acento)' }, h('i', {}), 'Margen'), h('span', { class: 'leyenda-n' }, 'Costo variable + margen = ingresos del día.')));
    // por línea
    const maxL = Math.max(1, ...e.porLinea.map((x) => x.ingresos));
    c.querySelector('[data-n-lineas]')!.replaceChildren(h('ul', { class: 'neg-lineas' }, e.porLinea.map((x, i) => h('li', { style: `--c:${COLOR_LINEA[x.linea]};--i:${i}` },
      h('div', { class: 'nl-cab' }, h('b', {}, x.linea), h('span', { class: 'mono' }, `${miles(x.litros)} L`)),
      h('div', { class: 'nl-barra' }, h('i', { class: 'nl-ing', style: `width:${(x.ingresos / maxL) * 100}%` }), h('i', { class: 'nl-mar', style: `width:${(Math.max(0, x.margen) / maxL) * 100}%` })),
      h('div', { class: 'nl-num mono' }, h('span', {}, 'Ingresos ', h('b', {}, cop(x.ingresos))), h('span', {}, 'Margen ', h('b', {}, cop(x.margen)), ` · ${pct(x.ingresos ? x.margen / x.ingresos : null)}`))))));
    // pérdidas
    const perd: [string, number][] = [
      ...Object.entries(e.perdCausa).map(([k, v]) => [`Paro: ${k}`, v] as [string, number]),
      ['Lotes retenidos', e.perdRetenidos], ['Energía con máquinas detenidas', e.perdReposo],
    ];
    c.querySelector('[data-n-perd]')!.replaceChildren(barras(perd.filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).slice(0, 8), cop, 'var(--viz-perdida)'),
      h('p', { class: 'nota mono' }, 'Paros: margen que se dejó de ganar en las llenadoras y cuellos de línea. Retenidos: costo de leche e insumos de lotes que no se venden.'));
    // consumos
    const porMil = (v: number) => (e.litros ? (v / e.litros) * 1000 : null);
    c.querySelector('[data-n-cons]')!.replaceChildren(h('div', { class: 'consumos' },
      [['Leche cruda', `${miles(e.lecheL)} L`, `${miles(e.litros ? e.lecheL / e.litros : 0, 2)} L por litro de producto`, cop(e.costoLeche)],
        ['Energía eléctrica', `${miles(e.kwh)} kWh`, `${miles(porMil(e.kwh) ?? 0, 1)} kWh por 1.000 L · ${miles(e.kwhReposo)} kWh en reposo`, cop(e.costoEnergia)],
        ['Gas natural', `${miles(e.gas)} m³`, `${miles(porMil(e.gas) ?? 0, 1)} m³ por 1.000 L`, cop(e.costoGas)],
        ['Agua', `${miles(e.agua)} m³`, `${miles(e.litros ? (e.agua * 1000) / e.litros : 0, 2)} L de agua por litro · ${e.cips} CIP`, cop(e.costoAgua)],
      ].map(([t, v, sub, $]) => h('div', { class: 'consumo' }, h('span', { class: 'mono' }, t), h('b', {}, v), h('small', {}, sub), h('span', { class: 'mono gold' }, $)))));
    // supuestos
    const editable = puede(['Finanzas', 'Gerencia']);
    const grupos = [...new Set(D.parametros.map((p) => p.grupo))];
    c.querySelector('[data-n-param]')!.replaceChildren(D.parametros.length ? h('div', { class: 'params' }, grupos.map((g) => h('fieldset', {}, h('legend', { class: 'mono' }, g),
      D.parametros.filter((p) => p.grupo === g).map((p) => {
        const x = inp(p.clave, { type: 'number', step: 'any', min: 0, value: p.valor, disabled: !editable, 'aria-label': p.nombre });
        x.addEventListener('change', () => guardar(sb!.from('parametros').update({ valor: Number(x.value) }).eq('clave', p.clave), `${p.nombre}: ${x.value} ${p.unidad}`, 'parametros'));
        return h('label', { class: 'param' }, h('span', {}, p.nombre), h('span', { class: 'param-v' }, x, h('small', { class: 'mono' }, p.unidad)));
      })))) : vacio('Faltan los parámetros: ejecuta esquema-4-costos.sql.'));
  },
};

// ---------- Archivos
const vArchivos: Vista = {
  id: 'archivos', mod: 'mes', titulo: 'Documentos', grupo: 'Gestión de planta', roles: ROLES,
  montar(c) {
    const f = h('form', { class: 'subir' }) as HTMLFormElement;
    const file = inp('archivo', { type: 'file', multiple: true, required: true });
    f.append(h('label', { class: 'soltar' }, file, h('b', {}, 'Elegir archivos'), h('span', { class: 'mono' }, 'Planos, actas, recetas, reportes · hasta 50 MB')), h('button', { class: 'm-btn', type: 'submit' }, 'Subir'));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      for (const x of Array.from(file.files ?? [])) {
        const n = `${Date.now()}_${x.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]/g, '_')}`;
        const { error } = await sb!.storage.from('mes-archivos').upload(n, x);
        aviso(error ? `No se subió ${x.name}: ${error.message}` : `Subido: ${x.name}`, !!error);
      }
      f.reset();
      recargar('archivos');
    });
    c.append(tarjeta('Subir', f), h('div', { 'data-a-lista': '' }));
  },
  refrescar() {
    cont.querySelector('[data-a-lista]')!.replaceChildren(tabla([
      ['name', 'Archivo', (o) => h('b', {}, String(o.name).replace(/^\d+_/, ''))],
      ['created_at', 'Subido', (o) => (o.created_at ? fecha(o.created_at) : '')],
      ['size', 'Tamaño', (o) => (o.metadata?.size ? `${miles(Math.max(1, o.metadata.size / 1024))} KB` : '')],
    ], D.archivos, (o) => [
      boton('Descargar', async () => {
        const { data, error } = await sb!.storage.from('mes-archivos').createSignedUrl(o.name, 120, { download: String(o.name).replace(/^\d+_/, '') });
        if (error) return aviso(`No se pudo descargar: ${error.message}`, true);
        location.href = data.signedUrl;
      }, 'm-btn mini sec'),
      boton('Borrar', async () => {
        if (!confirm('¿Borrar este archivo? Solo puedes borrar los que subiste tú.')) return;
        const { data, error } = await sb!.storage.from('mes-archivos').remove([o.name]);
        if (error || !data?.length) return aviso('No se pudo borrar: solo quien lo subió puede hacerlo.', true);
        aviso('Archivo borrado.'); recargar('archivos');
      }, 'm-btn mini peligro'),
    ]));
  },
};

// ================================================================= ERP del cliente (nivel 4) · ERP propio de la empresa (simulado)
function cliente(c: string) { return D.clientes.find((x) => x.codigo === c)?.nombre ?? c; }
function presentacion(c: string) {
  const p = D.presentaciones.find((x) => x.codigo === c);
  return p ? `${String(p.producto).split(' · ')[1] ?? p.producto} · ${p.nombre}` : c;
}
function material(c: string) { return D.materiales.find((x) => x.codigo === c); }
function proveedor(c: string) { return D.proveedores.find((x) => x.codigo === c)?.nombre ?? c; }
const COLOR_DOC: Record<string, string> = {
  Recibido: 'var(--granite)', Confirmado: 'var(--est-limpieza)', 'En producción': 'var(--est-marcha)', 'Listo para despacho': 'var(--gold)',
  Despachado: 'var(--erp)', Facturado: 'var(--cream-40)', Anulado: 'var(--est-falla)', Anulada: 'var(--est-falla)',
  Solicitada: 'var(--granite)', Aprobada: 'var(--est-limpieza)', Recibida: 'var(--est-marcha)',
  Activo: 'var(--est-marcha)', Vacaciones: 'var(--est-limpieza)', Incapacidad: 'var(--est-cambio)', Retirado: 'var(--granite)',
};
function chipPedido(e: string, t = e) { return h('span', { class: 'chip', style: `--c:${COLOR_DOC[e] ?? 'var(--granite)'}` }, t); }
const ESTADOS_PEDIDO = ['Recibido', 'Confirmado', 'En producción', 'Listo para despacho', 'Despachado', 'Facturado'];
const ABIERTO = (p: Fila) => !['Despachado', 'Facturado', 'Anulado'].includes(p.estado);
const atrasado = (p: Fila) => ABIERTO(p) && p.entrega < hoyISO();
const diaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function sugerirCodigo(pre: string, filas: Fila[], ancho = 3) {
  const d = hoyISO().slice(2).replace(/-/g, '');
  return `${pre}-${d}-${String(filas.filter((x) => String(x.codigo).startsWith(`${pre}-${d}`)).length + 1).padStart(ancho, '0')}`;
}
// producto terminado libre: en bodega menos lo ya reservado para despacho
function disponiblePT(pre: string) {
  const st = Number(material(`PT-${pre}`)?.stock ?? 0);
  return st - D.pedidos.filter((p) => p.estado === 'Listo para despacho' && String(p.producto).startsWith(pre)).reduce((x, p) => x + Number(p.litros), 0);
}
const fechaCorta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
const nota = (...kids: Kid[]) => h('p', { class: 'flujo-nota' }, ...kids);
const sis = (s: 'erp' | 'mes') => h('span', { class: `sis-chip ${s}` }, s.toUpperCase());

// ---------- Tablero gerencial
let periodoT = 5;
let tabAten = 'atr';
// medidor semicircular de rayitas (lo cumplido en el acento, lo que falta tenue)
function medidor(frac: number | null, sub: string) {
  const W = 240, H = 132, cx = 120, cy = 120, r1 = 90, r2 = 110, n = 44;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'medidor', role: 'img', 'aria-label': `${pct(frac)} a tiempo` });
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (1 - i / n), c2 = Math.cos(a), s2 = Math.sin(a);
    const largo = i % 11 === 0 ? 0 : 7;
    svg.append(s('line', { x1: cx + (r1 + largo) * c2, y1: cy - (r1 + largo) * s2, x2: cx + r2 * c2, y2: cy - r2 * s2, class: frac != null && i / n <= frac + 1e-9 ? 'med-on' : 'med-off' }));
  }
  return h('div', { class: 'med-caja' }, svg, h('div', { class: 'med-centro' }, h('b', {}, frac == null ? '—' : miles(frac * 100, frac < 1 && frac > 0.95 ? 1 : 0), h('small', {}, frac == null ? '' : '%')), h('span', { class: 'mono' }, sub)));
}
// columnas segmentadas (embudo): cada columna son rayitas llenas hasta el valor
function columnas(datos: [string, number, number][]) {
  if (!datos.some(([, v]) => v > 0)) return vacio('No hay pedidos abiertos.');
  const max = Math.max(...datos.map(([, v]) => v)), N = 16;
  return h('div', { class: 'columnas' }, datos.map(([k, v, n]) => {
    const llenas = v ? Math.max(1, Math.round((v / max) * N)) : 0;
    return h('div', { class: 'col', title: `${k}: ${miles(v)} L en ${n} pedidos` },
      h('span', { class: 'col-v mono' }, `${miles(v / 1000, 1)} k L`),
      h('div', { class: 'col-rayas' }, Array.from({ length: N }, (_, i) => h('i', { class: N - i <= llenas ? 'on' : '' }))),
      h('span', { class: 'col-k' }, k), h('span', { class: 'col-n mono' }, `${n} ${n === 1 ? 'pedido' : 'pedidos'}`));
  }));
}
const vTablero: Vista = {
  id: 'tablero', mod: 'erp', titulo: 'Tablero gerencial', grupo: 'Gerencia', roles: ['Gerencia', 'Finanzas'],
  montar(c) {
    acciones.replaceChildren(segmentos(periodoT, (d) => { periodoT = d; vTablero.refrescar(); }));
    const cab = (t: string, sub: string, ...extra: Kid[]) => h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, t), h('p', { class: 'card-s' }, sub)), ...extra);
    c.append(h('div', { class: 'bento' },
      h('div', { class: 'b-12', 'data-tb-kpi': '' }),
      h('section', { class: 'm-card b-8' }, cab('Ventas por día y línea', 'Facturado cada día · ERP', leyendaLineas()), h('div', { class: 'card-stats', 'data-tb-stats': '' }), h('div', { 'data-tb-ventas': '' })),
      h('section', { class: 'm-card b-4' }, cab('Entregas a tiempo', 'Despachos del periodo frente a la fecha pactada'), h('div', { 'data-tb-gauge': '' })),
      h('section', { class: 'm-card b-4' }, cab('Dónde están los pedidos', 'Litros por entregar en cada etapa'), h('div', { 'data-tb-embudo': '' })),
      h('section', { class: 'm-card b-5', 'data-tb-aten': '' }),
      h('aside', { class: 'm-card b-3 lectura', 'data-tb-res': '' }),
      h('section', { class: 'm-card b-12' }, cab('La planta en el periodo', 'Lo que produjo y cuánto cumplió del plan · resumen del MES'), h('div', { class: 'card-stats tb-planta', 'data-tb-planta': '' })),
      h('section', { class: 'm-card b-6' }, cab('Clientes con más ventas', 'Facturado en el periodo'), h('div', { 'data-tb-cli': '' })),
      h('section', { class: 'm-card b-6' }, cab('Producto terminado en bodega', 'Existencias frente al mínimo'), h('div', { 'data-tb-pt': '' }))));
  },
  refrescar() {
    const c = cont;
    const { a, b } = rangoDe(periodoT);
    const fact = D.pedidos.filter((p) => p.estado === 'Facturado' && Date.parse(p.actualizado) >= a && Date.parse(p.actualizado) < b);
    const ventas = fact.reduce((x, p) => x + Number(p.valor), 0);
    const abiertos = D.pedidos.filter(ABIERTO);
    const desp = D.pedidos.filter((p) => p.despachado && Date.parse(p.despachado) >= a);
    const aTiempo = desp.filter((p) => diaLocal(p.despachado) <= p.entrega).length;
    const atr = abiertos.filter(atrasado);
    const inv = D.materiales.reduce((x, m) => x + Number(m.stock) * Number(m.costo), 0);
    const e = economia(a, b);
    const bajos = D.materiales.filter((m) => Number(m.stock) < Number(m.minimo));
    // periodo anterior del mismo largo (hoy se compara con ayer a la misma hora); solo si hay datos para todo ese periodo
    const inicioDatos = Math.min(...D.pedidos.map((p) => Date.parse(p.creado)), Date.now());
    const [pa, pb] = periodoT === 1 ? [a - 864e5, b - 864e5] : [a - (b - a), a];
    const hayPrev = pa >= inicioDatos - 36e5;
    const facturadoEn = (x: number, y: number) => D.pedidos.filter((p) => p.estado === 'Facturado' && Date.parse(p.actualizado) >= x && Date.parse(p.actualizado) < y);
    const ventasEn = (x: number, y: number) => facturadoEn(x, y).reduce((s2, p) => s2 + Number(p.valor), 0);
    const tiempoEn = (x: number, y: number) => { const d = D.pedidos.filter((p) => p.despachado && Date.parse(p.despachado) >= x && Date.parse(p.despachado) < y); return d.length ? d.filter((p) => diaLocal(p.despachado) <= p.entrega).length / d.length : null; };
    const ePrev = hayPrev ? economia(pa, pb) : null;
    // tendencia diaria desde que hay datos
    const dIni = Math.max(inicioDia() - 6 * 864e5, inicioDia(new Date(inicioDatos)) + 864e5);
    // solo días completos (el de hoy va por la mitad y haría caer la línea)
    const dias = Array.from({ length: Math.max(0, Math.round((inicioDia() - dIni) / 864e5)) }, (_, i) => dIni + i * 864e5);
    const serie = (f: (x: number, y: number) => number | null) => dias.map((x) => f(x, Math.min(Date.now(), x + 864e5)) ?? NaN);
    const margenDia = serie((x, y) => economia(x, y).margen);
    const nAt = atr.length, desc = periodoT === 1 ? 'hoy' : `en ${periodoT} días`;
    c.querySelector('[data-tb-res]')!.replaceChildren(
      h('div', { class: 'lec-orbe', 'aria-hidden': 'true' }),
      h('div', { class: 'lec-cab' }, h('b', {}, 'Lectura del periodo'), h('span', { class: 'mono' }, 'calculada con los datos del portal')),
      (() => { const ant = hayPrev ? tiempoEn(pa, pb) : null; const hoyT = desp.length ? aTiempo / desp.length : null;
        return h('p', {}, ant == null || hoyT == null ? 'Aún no hay un periodo anterior completo para comparar las entregas.' : ['Las entregas a tiempo ', h('b', { class: hoyT >= ant ? 'pos' : 'neg' }, hoyT >= ant ? 'mejoraron' : 'empeoraron'), ` frente al periodo anterior (de ${pct(ant)} a ${pct(hoyT)}).`]); })(),
      nAt || bajos.length ? h('ul', { class: 'lec-lista' },
        nAt ? h('li', {}, h('span', { class: 'pop-punto malo' }), nAt === 1 ? '1 pedido atrasado' : `${nAt} pedidos atrasados`) : null,
        bajos.length ? h('li', {}, h('span', { class: 'pop-punto' }), bajos.length === 1 ? '1 material bajo el mínimo' : `${bajos.length} materiales bajo el mínimo`) : null) : null,
      h('div', { class: 'lec-btns' }, h('a', { class: 'm-btn mini', href: '#pedidos' }, nAt ? `Revisar ${nAt === 1 ? 'el pedido' : `${nAt} pedidos`}` : 'Ver pedidos'),
        bajos.length ? h('a', { class: 'm-btn mini sec', href: '#inventario' }, 'Inventario') : null));
    c.querySelector('[data-tb-kpi]')!.replaceChildren(h('div', { class: 'kpis franja' },
      kpiN('tb-v', 'Ventas facturadas', ventas, cop, `${miles(fact.length)} facturas`, '',
        { icono: 'dinero', delta: hayPrev ? variacion(ventas, ventasEn(pa, pb)) : null, antes: hayPrev ? cop(ventasEn(pa, pb)) : '' }),
      kpiN('tb-a', 'Pedidos abiertos', abiertos.length, (n) => String(Math.round(n)), cop(abiertos.reduce((x, p) => x + Number(p.valor), 0)) + ' por entregar', '', { icono: 'pedido' }),
      kpiN('tb-r', 'Atrasados', atr.length, (n) => String(Math.round(n)), atr.length ? 'fecha de entrega vencida' : 'todo a tiempo', atr.length ? 'k-falla' : '', { icono: 'alerta' }),
      kpiN('tb-m', 'Margen de contribución', e.margen, cop, `${pct(e.ingresos ? e.margen / e.ingresos : null)} de lo producido`, '',
        { icono: 'margen', delta: ePrev ? variacion(e.margen, ePrev.margen) : null, antes: ePrev ? cop(ePrev.margen) : '' }),
      kpiN('tb-i', 'Inventario valorizado', inv, cop, bajos.length === 1 ? '1 material bajo el mínimo' : `${bajos.length} bajo el mínimo`, '', { icono: 'caja' })));
    void margenDia;
    const litros = fact.reduce((x, p) => x + Number(p.litros), 0);
    const dv = hayPrev ? variacion(ventas, ventasEn(pa, pb)) : null;
    c.querySelector('[data-tb-stats]')!.replaceChildren(
      h('div', {}, h('span', { class: 'mono' }, 'Litros vendidos'), h('b', {}, `${miles(litros)} L`)),
      h('div', {}, h('span', { class: 'mono' }, 'Factura promedio'), h('b', {}, fact.length ? cop(ventas / fact.length) : '—')),
      h('div', {}, h('span', { class: 'mono' }, 'Precio por litro'), h('b', {}, litros ? cop(ventas / litros) : '—')));
    void dv;
    const tarde = desp.length - aTiempo;
    c.querySelector('[data-tb-gauge]')!.replaceChildren(medidor(desp.length ? aTiempo / desp.length : null, `${aTiempo} de ${desp.length} despachos`),
      h('ul', { class: 'med-ley' },
        h('li', {}, h('i', { style: '--c:var(--viz-acento)' }), 'A tiempo', h('b', { class: 'mono' }, miles(aTiempo))),
        h('li', {}, h('i', { style: '--c:var(--viz-q)' }), 'Despachados tarde', h('b', { class: 'mono' }, miles(tarde)))));
    // atención: pestañas
    const hoy = hoyISO();
    const tabs: [string, string, Fila[]][] = [['atr', 'Atrasados', atr], ['hoy', 'Entregan hoy', abiertos.filter((p) => p.entrega === hoy)], ['stock', 'Stock bajo', bajos]];
    const [, , filas] = tabs.find(([k]) => k === tabAten) ?? tabs[0];
    const st = tabAten === 'stock';
    const cuerpo = st
      ? filas.slice(0, 5).map((m) => h('tr', {}, h('td', {}, h('b', {}, String(m.nombre).split(' · ').pop()), h('small', { class: 'mono' }, m.codigo)),
        h('td', { class: 'mono num' }, miles(Number(m.stock))), h('td', { class: 'mono num' }, miles(Number(m.minimo))), h('td', {}, h('span', { class: 'pill aviso' }, 'Bajo el mínimo'))))
      : filas.slice(0, 5).map((p) => h('tr', {}, h('td', {}, h('b', {}, cliente(p.cliente)), h('small', { class: 'mono' }, p.codigo)),
        h('td', {}, presentacion(p.presentacion)), h('td', {}, chipPedido(p.estado)), h('td', { class: 'mono num' }, fechaCorta(p.entrega))));
    const cols = st ? ['Material', 'Existencia', 'Mínimo', 'Estado'] : ['Cliente', 'Presentación', 'Estado', 'Entrega'];
    const numCol = (i: number) => (st ? i === 1 || i === 2 : i === 3);
    c.querySelector('[data-tb-aten]')!.replaceChildren(
      h('div', { class: 'tabs-mini', role: 'tablist', 'aria-label': 'Requiere atención' }, tabs.map(([k, t, xs]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tabAten), onclick: () => { tabAten = k; vTablero.refrescar(); } }, t, h('span', { class: 'mono' }, String(xs.length))))),
      filas.length ? h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla-limpia' },
        h('thead', {}, h('tr', {}, cols.map((t, i) => h('th', { class: numCol(i) ? 'num' : '' }, t)))),
        h('tbody', {}, cuerpo))) : h('p', { class: 'pop-vacio' }, st ? 'Todos los materiales están sobre el mínimo.' : 'Nada pendiente aquí.'),
      h('div', { class: 'aten-pie' }, h('span', { class: 'mono' }, `Mostrando ${Math.min(5, filas.length)} de ${filas.length}`),
        h('a', { href: st ? '#inventario' : '#pedidos' }, st ? 'Abrir inventario →' : 'Abrir pedidos →')));
    const nd = Math.max(periodoT, 7);
    const d0 = inicioDia() - (nd - 1) * 864e5;
    c.querySelector('[data-tb-ventas]')!.replaceChildren(barrasDia(Array.from({ length: nd }, (_, i) => {
      const x0 = d0 + i * 864e5;
      const xs = D.pedidos.filter((p) => p.estado === 'Facturado' && Date.parse(p.actualizado) >= x0 && Date.parse(p.actualizado) < x0 + 864e5);
      return { x0, partes: LINEAS.map((l) => [l, xs.filter((p) => lineaDe(p.producto) === l).reduce((s2, p) => s2 + Number(p.valor), 0)] as [string, number]) };
    }), cop), leyendaLineas());
    c.querySelector('[data-tb-embudo]')!.replaceChildren(columnas(ESTADOS_PEDIDO.slice(0, 4).map((e2) => {
      const xs = abiertos.filter((p) => p.estado === e2);
      return [e2 === 'Listo para despacho' ? 'Listo' : e2 === 'En producción' ? 'Producción' : e2, xs.reduce((x, p) => x + Number(p.litros), 0), xs.length] as [string, number, number];
    })), h('p', { class: 'nota' }, '«Producción» espera una orden que corre en el MES.'));
    // la planta vista desde la gerencia: cuatro cifras del periodo, sin máquinas ni señales
    const tP = tiempos(null, a, b);
    const osP = D.ordenes.filter((o) => o.fin && Date.parse(o.fin) >= a && Date.parse(o.fin) < b);
    const planP = osP.reduce((x, o) => x + Number(o.litros_plan), 0), realP = osP.reduce((x, o) => x + Number(o.litros_real), 0);
    const cumP = planP ? Math.min(1, realP / planP) : null;
    const lsP = D.lotes.filter((l) => Date.parse(l.creado) >= a && Date.parse(l.creado) < b);
    const decP = lsP.filter((l) => ['Liberado', 'Retenido'].includes(l.estado));
    const totP = decP.reduce((x, l) => x + Number(l.litros), 0);
    const calP = totP ? decP.filter((l) => l.estado === 'Liberado').reduce((x, l) => x + Number(l.litros), 0) / totP : null;
    const oeeP = tP.disp != null && cumP != null && calP != null ? tP.disp * cumP * calP : null;
    const retP = lsP.filter((l) => l.estado === 'Retenido').length;
    c.querySelector('[data-tb-planta]')!.replaceChildren(
      h('div', {}, h('span', { class: 'mono' }, 'Producción'), h('b', {}, `${miles(lsP.reduce((x, l) => x + Number(l.litros), 0))} L`), h('small', {}, `${lsP.length} lotes`)),
      h('div', {}, h('span', { class: 'mono' }, 'Cumplimiento del plan'), h('b', {}, pct(cumP)), h('small', {}, `${miles(realP)} de ${miles(planP)} L programados`)),
      h('div', {}, h('span', { class: 'mono' }, 'Aprobado por calidad'), h('b', {}, pct(calP)), h('small', {}, retP ? `${retP} ${retP === 1 ? 'lote retenido' : 'lotes retenidos'}` : 'ningún lote retenido')),
      h('div', {}, h('span', { class: 'mono' }, 'Eficiencia de la planta (OEE)'), h('b', {}, pct(oeeP)), h('small', {}, 'tiempo en marcha × plan cumplido × calidad')));
    const porCli: Record<string, number> = {};
    fact.forEach((p) => (porCli[p.cliente] = (porCli[p.cliente] ?? 0) + Number(p.valor)));
    c.querySelector('[data-tb-cli]')!.replaceChildren(barras(Object.entries(porCli).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => [cliente(k), v] as [string, number]), cop, undefined, false));
    c.querySelector('[data-tb-pt]')!.replaceChildren(stockLista(D.materiales.filter((m) => m.tipo === 'Producto terminado')));
  },
};
// barras de existencias frente al mínimo
function stockLista(ms: Fila[]) {
  if (!ms.length) return vacio('Sin materiales.');
  return h('ul', { class: 'stock-lista' }, ms.map((m, i) => {
    const st = Number(m.stock), mn = Number(m.minimo) || 1, tope = Math.max(st, mn * 3);
    return h('li', { style: `--i:${i}`, class: st < mn ? 'bajo' : '' },
      h('span', { class: 'sl-n' }, String(m.nombre).split(' · ')[1] ?? m.nombre),
      h('span', { class: 'sl-bar' }, h('i', { style: `width:${(st / tope) * 100}%` }), h('b', { style: `left:${(mn / tope) * 100}%`, title: `Mínimo ${miles(mn)} ${m.unidad}` })),
      h('span', { class: 'sl-v mono' }, `${miles(st)} ${m.unidad}`));
  }));
}

// ---------- Ventas y pedidos
const vPedidos: Vista = {
  id: 'pedidos', mod: 'erp', titulo: 'Ventas y pedidos', grupo: 'Comercial y logística', roles: ['Comercial', 'Gerencia', 'Planeación', 'Finanzas'],
  montar(c) {
    if (puede(['Comercial'])) {
      const f = h('form', { class: 'm-form' }) as HTMLFormElement;
      const cli = sel('cliente', D.clientes.map((x) => [x.codigo, `${x.nombre} · ${x.canal}`] as [string, string]));
      const pres = sel('presentacion', D.presentaciones.map((p) => [p.codigo, `${p.producto} · ${p.nombre} (${p.unidades_caja} por caja)`] as [string, string]));
      const cajas = inp('cajas', { type: 'number', min: 1, step: 1, required: true, inputmode: 'numeric', value: 50 });
      const ent = new Date(Date.now() + 2 * 864e5);
      const entrega = inp('entrega', { type: 'date', required: true, value: `${ent.getFullYear()}-${String(ent.getMonth() + 1).padStart(2, '0')}-${String(ent.getDate()).padStart(2, '0')}` });
      const calc = h('p', { class: 'nota mono calc' });
      const cuenta = () => {
        const p = D.presentaciones.find((x) => x.codigo === pres.value);
        if (!p) return null;
        const l = Number(cajas.value) * Number(p.l_por_caja);
        const v = l * P(`precio_${String(p.producto).slice(0, 2)}`);
        const disp = disponiblePT(String(p.producto).slice(0, 2));
        calc.textContent = `${miles(l)} L · ${cop(v)} · en bodega hay ${miles(Math.max(0, disp))} L libres${disp >= l ? ': se puede despachar de una' : ': hará falta producir'}`;
        return { p, l, v };
      };
      [pres, cajas].forEach((x) => x.addEventListener('input', cuenta));
      f.append(campo('Cliente', cli), campo('Producto', pres), campo('Cajas', cajas), campo('Entrega', entrega), h('button', { class: 'm-btn', type: 'submit' }, 'Registrar pedido'), calc);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const x = cuenta();
        if (!x) return;
        const codigo = sugerirCodigo('PV', D.pedidos);
        if (await guardar(sb!.from('pedidos').insert({ codigo, cliente: cli.value, presentacion: pres.value, producto: x.p.producto, cajas: Number(cajas.value), litros: x.l, valor: Math.round(x.v), entrega: entrega.value, estado: 'Recibido' }), `Pedido ${codigo} registrado.`, 'pedidos')) cuenta();
      });
      setTimeout(cuenta, 0);
      c.append(h('details', { class: 'm-card', open: true }, h('summary', { class: 'm-card-t mono' }, 'Nuevo pedido (correo o teléfono del cliente)'), f));
    }
    const buscar = inp('buscar', { type: 'search', placeholder: 'Pedido, cliente o producto' });
    buscar.addEventListener('input', () => vPedidos.refrescar());
    c.append(h('div', { 'data-p-kpi': '' }), h('div', { class: 'barra' }, campo('Buscar', buscar, 'ancho'),
      boton('Exportar CSV', () => csv('erp_pedidos', [['creado', 'Fecha'], ['codigo', 'Pedido'], ['cliente', 'Cliente'], ['presentacion', 'Presentación'], ['cajas', 'Cajas'], ['litros', 'Litros'], ['valor', 'Valor COP'], ['entrega', 'Entrega'], ['estado', 'Estado'], ['orden', 'Orden'], ['factura', 'Factura'], ['origen', 'Origen']], D.pedidos))),
      h('div', { class: 'kanban seis', 'data-p-kan': '' }), tarjeta('Clientes · últimos 30 días', h('div', { 'data-p-cli': '' })));
    (c as any)._buscar = buscar;
  },
  refrescar() {
    const c = cont;
    const q = ((c as any)._buscar as HTMLInputElement).value.trim().toLowerCase();
    const ps = D.pedidos.filter((p) => p.estado !== 'Anulado' && (!q || [p.codigo, cliente(p.cliente), p.producto, presentacion(p.presentacion), p.orden, p.factura].join(' ').toLowerCase().includes(q)));
    const ab = D.pedidos.filter(ABIERTO);
    c.querySelector('[data-p-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('pv-a', 'Pedidos abiertos', ab.length, (n) => String(Math.round(n)), cop(ab.reduce((x, p) => x + Number(p.valor), 0))),
      kpiN('pv-h', 'Recibidos hoy', D.pedidos.filter((p) => Date.parse(p.creado) >= inicioDia()).length, (n) => String(Math.round(n))),
      kpiN('pv-l', 'Listos para despacho', D.pedidos.filter((p) => p.estado === 'Listo para despacho').length, (n) => String(Math.round(n)), 'reservados en bodega', 'k-cambio'),
      kpiN('pv-r', 'Atrasados', ab.filter(atrasado).length, (n) => String(Math.round(n)), 'entrega vencida', ab.some(atrasado) ? 'k-falla' : '')));
    const gestiona = puede(['Comercial', 'Planeación']);
    const mover = (p: Fila, estado: string, extra: Fila = {}) => guardar(sb!.from('pedidos').update({ estado, ...extra }).eq('id', p.id), `${p.codigo}: ${estado.toLowerCase()}.`, 'pedidos');
    const acciones = (p: Fila) => {
      if (!gestiona && !(p.estado === 'Despachado' && puede(['Finanzas']))) return null;
      const pre = String(p.producto).slice(0, 2);
      const libre = disponiblePT(pre) >= Number(p.litros);
      const out: Kid[] = [];
      if (p.estado === 'Recibido') out.push(boton('Confirmar', () => mover(p, 'Confirmado'), 'm-btn mini'));
      if (['Confirmado', 'En producción'].includes(p.estado) && libre) out.push(boton('Reservar de bodega', () => mover(p, 'Listo para despacho'), 'm-btn mini'));
      if (p.estado === 'Confirmado' && !libre) out.push(boton('A producción', () => {
        const o = D.ordenes.find((x) => String(x.producto).startsWith(pre) && ['Planeada', 'Liberada', 'En ejecución'].includes(x.estado));
        mover(p, 'En producción', { orden: o?.codigo ?? '' });
        if (!o) aviso('No hay una orden abierta de ese producto: planeación debe crearla.', true);
      }, 'm-btn mini sec'));
      if (p.estado === 'Listo para despacho') out.push(boton('Despachar', () => mover(p, 'Despachado'), 'm-btn mini'));
      if (p.estado === 'Despachado') out.push(boton('Facturar', () => mover(p, 'Facturado'), 'm-btn mini'));
      if (['Recibido', 'Confirmado'].includes(p.estado)) out.push(boton('Anular', () => confirm(`¿Anular el pedido ${p.codigo}?`) && mover(p, 'Anulado'), 'm-btn mini peligro'));
      return out;
    };
    c.querySelector('[data-p-kan]')!.replaceChildren(...ESTADOS_PEDIDO.map((e) => {
      const lista = ps.filter((p) => p.estado === e).sort((x, y) => (ABIERTO(x) ? String(x.entrega).localeCompare(String(y.entrega)) : Date.parse(y.actualizado) - Date.parse(x.actualizado)));
      const vis = lista.slice(0, e === 'Facturado' || e === 'Despachado' ? 6 : 10);
      return h('section', { class: 'col' },
        h('header', {}, chipPedido(e), h('span', { class: 'mono' }, String(lista.length))),
        vis.length ? vis.map((p) => h('article', { class: `ord${atrasado(p) ? ' p-urgente' : ''}` },
          h('div', { class: 'ord-top' }, h('b', { class: 'mono' }, p.codigo), h('span', {}, tagSim(p), atrasado(p) ? h('span', { class: 'chip p-urgente' }, 'Atrasado') : null)),
          h('span', {}, cliente(p.cliente)),
          h('span', { class: 'sub' }, `${presentacion(p.presentacion)} × ${miles(p.cajas)} cajas`),
          h('span', { class: 'sub mono' }, `${miles(p.litros)} L · ${cop(Number(p.valor))} · entrega ${fechaCorta(p.entrega)}`),
          p.orden ? h('span', { class: 'sub mono' }, 'Orden ', h('a', { href: '#ordenes' }, p.orden), ' (MES)') : null,
          p.factura ? h('span', { class: 'sub mono' }, `Factura electrónica ${p.factura}`) : null,
          h('div', { class: 'btns' }, acciones(p)))) : vacio('—'),
        lista.length > vis.length ? h('p', { class: 'sub mono' }, `y ${lista.length - vis.length} más`) : null);
    }));
    const d30 = Date.now() - 30 * 864e5;
    c.querySelector('[data-p-cli]')!.replaceChildren(tabla([
      ['nombre', 'Cliente'], ['canal', 'Canal'], ['ciudad', 'Ciudad'],
      ['n', 'Pedidos', (x) => miles(x.n)], ['litros', 'Litros', (x) => miles(x.litros)], ['valor', 'Ventas', (x) => cop(x.valor)], ['ab', 'Abiertos', (x) => String(x.ab)],
    ], D.clientes.map((cl) => {
      const xs = D.pedidos.filter((p) => p.cliente === cl.codigo && Date.parse(p.creado) >= d30 && p.estado !== 'Anulado');
      return { ...cl, n: xs.length, litros: xs.reduce((x, p) => x + Number(p.litros), 0), valor: xs.filter((p) => p.estado === 'Facturado').reduce((x, p) => x + Number(p.valor), 0), ab: xs.filter(ABIERTO).length };
    }).sort((x, y) => y.valor - x.valor)));
  },
};

// ---------- Planeación (plan maestro y necesidades)
const vPlaneacion: Vista = {
  id: 'planeacion', mod: 'erp', titulo: 'Planeación de la producción', grupo: 'Comercial y logística', roles: ['Planeación', 'Jefe de planta'],
  montar(c) {
    c.append(nota(sis('erp'), ' El plan sale de los pedidos y de las existencias del ERP. Cada orden creada aquí se envía al MES con un clic; antes se exportaba a Excel y se imprimía una orden por lote.'));
    let f: HTMLFormElement | null = null;
    if (puede(PLANEAN)) {
      f = h('form', { class: 'm-form' }) as HTMLFormElement;
      const prod = sel('producto', PRODUCTOS_TODOS);
      f.append(campo('Producto', prod), campo('Litros', inp('litros_plan', { type: 'number', min: 100, step: 100, required: true, inputmode: 'numeric' })),
        campo('Fecha', inp('fecha', { type: 'date', value: hoyISO(), required: true })), campo('Turno', sel('turno', ['Mañana', 'Tarde', 'Noche'], turnoDe().nombre)),
        campo('Prioridad', sel('prioridad', ['Normal', 'Alta', 'Urgente'])), campo('Nota', inp('nota', { placeholder: 'Opcional' })),
        h('button', { class: 'm-btn', type: 'submit' }, 'Crear orden planeada'));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fila = Object.fromEntries(new FormData(f!)) as Fila;
        fila.litros_plan = Number(fila.litros_plan);
        fila.linea = lineaDe(fila.producto);
        fila.codigo = sugerirCodigo('OP', D.ordenes, 2);
        fila.estado = 'Planeada';
        if (await guardar(sb!.from('ordenes').insert(fila), `Orden ${fila.codigo} planeada. Envíala al MES cuando esté lista.`, 'ordenes')) (f!.querySelector('[name=litros_plan]') as HTMLInputElement).value = '';
      });
      c.append(h('details', { class: 'm-card', 'data-pl-form': '' }, h('summary', { class: 'm-card-t mono' }, 'Nueva orden de producción'), f));
    }
    c.append(tarjeta('Necesidades por producto', h('div', { 'data-pl-nec': '' }), h('p', { class: 'nota mono' }, 'Necesidad neta = pedidos sin cubrir + stock mínimo − producto libre en bodega − lo que falta de las órdenes abiertas.')),
      h('div', { class: 'dos' }, tarjeta('Órdenes en planeación y en el MES', h('div', { 'data-pl-ord': '' })), h('div', { class: 'turno-col' },
        tarjeta('Carga de las líneas hoy', h('div', { 'data-pl-cap': '' })), tarjeta('Leche requerida (MRP)', h('div', { 'data-pl-mrp': '' })))));
    (c as any)._form = f;
  },
  refrescar() {
    const c = cont;
    const filas = PRODUCTOS_TODOS.map((prod) => {
      const pre = prod.slice(0, 2);
      const m = material(`PT-${pre}`);
      const demanda = D.pedidos.filter((p) => p.producto === prod && ['Recibido', 'Confirmado', 'En producción'].includes(p.estado)).reduce((x, p) => x + Number(p.litros), 0);
      const libre = disponiblePT(pre);
      const enOrden = D.ordenes.filter((o) => o.producto === prod && ['Planeada', 'Liberada', 'En ejecución'].includes(o.estado)).reduce((x, o) => x + Math.max(0, Number(o.litros_plan) - Number(o.litros_real)), 0);
      const neto = demanda + Number(m?.minimo ?? 0) - Math.max(0, libre) - enOrden;
      return { prod, pre, demanda, libre, enOrden, neto, sug: neto > 0 ? Math.ceil(neto / 1000) * 1000 : 0 };
    });
    c.querySelector('[data-pl-nec]')!.replaceChildren(tabla([
      ['prod', 'Producto'], ['demanda', 'Pedidos sin cubrir', (x) => `${miles(x.demanda)} L`], ['libre', 'Libre en bodega', (x) => `${miles(Math.max(0, x.libre))} L`],
      ['enOrden', 'Falta en órdenes', (x) => `${miles(x.enOrden)} L`], ['neto', 'Necesidad neta', (x) => h('b', { class: x.neto > 0 ? 'neg' : 'pos' }, x.neto > 0 ? `${miles(x.neto)} L` : 'Cubierta')],
    ], filas, (x) => x.sug && puede(PLANEAN) ? boton(`Planear ${miles(x.sug)} L`, () => {
      const f = (cont as any)._form as HTMLFormElement | null;
      if (!f) return;
      (f.querySelector('[name=producto]') as HTMLSelectElement).value = x.prod;
      (f.querySelector('[name=litros_plan]') as HTMLInputElement).value = String(x.sug);
      (cont.querySelector('[data-pl-form]') as HTMLDetailsElement).open = true;
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 'm-btn mini') : null));
    const os = D.ordenes.filter((o) => ['Planeada', 'Liberada', 'En ejecución'].includes(o.estado));
    c.querySelector('[data-pl-ord]')!.replaceChildren(os.length ? h('ul', { class: 'lista' }, os.map((o) => h('li', {},
      h('div', {}, h('b', { class: 'mono' }, o.codigo), ' ', chipOrden(o.estado), tagSim(o), h('div', { class: 'sub' }, `${o.producto} · ${miles(o.litros_plan)} L · ${o.fecha} · ${o.turno}`),
        o.estado === 'Planeada' ? h('span', { class: 'sub mono' }, 'En el ERP, aún no la ve la planta') : h('span', { class: 'sub mono' }, sis('mes'), ` ${o.estado === 'Liberada' ? 'Recibida por el MES, esperando máquina' : `En ${o.maquina ?? 'planta'}`}`),
        o.estado === 'En ejecución' ? progreso(o) : null),
      o.estado === 'Planeada' && puede(PLANEAN) ? h('div', { class: 'btns' },
        boton('Enviar al MES', () => guardar(sb!.from('ordenes').update({ estado: 'Liberada' }).eq('id', o.id), `${o.codigo} enviada al MES.`, 'ordenes', 'integracion'), 'm-btn mini'),
        boton('Borrar', () => confirm(`¿Borrar la orden ${o.codigo}?`) && guardar(sb!.from('ordenes').delete().eq('id', o.id), 'Orden borrada.', 'ordenes'), 'm-btn mini peligro')) : null))) : vacio('No hay órdenes abiertas.'));
    c.querySelector('[data-pl-cap]')!.replaceChildren(h('ul', { class: 'stock-lista' }, LINEAS.map((l, i) => {
      const plan = D.ordenes.filter((o) => o.linea === l && o.fecha === hoyISO() && o.estado !== 'Cerrada').reduce((x, o) => x + Number(o.litros_plan), 0);
      const cap = CAPACIDAD[l];
      return h('li', { style: `--i:${i}`, class: plan > cap ? 'bajo' : '' }, h('span', { class: 'sl-n' }, l),
        h('span', { class: 'sl-bar' }, h('i', { style: `width:${Math.min(100, (plan / cap) * 100)}%;background:${COLOR_LINEA[l]}` })), h('span', { class: 'sl-v mono' }, `${pct(plan / cap)} de ${miles(cap)} L`));
    })), h('p', { class: 'nota mono' }, 'Capacidad de cada línea en litros de leche al día.'));
    const leche = D.lista_materiales.filter((x) => x.material === 'MP-LC');
    const req = os.reduce((x, o) => x + Math.max(0, Number(o.litros_plan) - Number(o.litros_real)) * Number(leche.find((b) => b.producto === String(o.producto).slice(0, 2))?.por_litro ?? 1), 0);
    const st = Number(material('MP-LC')?.stock ?? 0);
    c.querySelector('[data-pl-mrp]')!.replaceChildren(h('div', { class: 'kpis mini' },
      kpi('Requerida', `${miles(req)} L`, 'para las órdenes abiertas'), kpi('En silos', `${miles(st)} L`, 'leche cruda aceptada'),
      kpi('Balance', `${miles(st - req)} L`, st >= req ? 'alcanza' : 'falta leche: pedir a las fincas', st >= req ? 'k-marcha' : 'k-falla')));
  },
};

// ---------- Compras y pago de leche
function liquidacion(dias = 15) {
  const d0 = Date.now() - dias * 864e5;
  return D.proveedores.filter((p) => p.tipo === 'Leche cruda').map((pv) => {
    const rs = D.recepciones.filter((r) => r.proveedor === pv.nombre && Date.parse(r.creado) >= d0);
    const ok = rs.filter((r) => r.estado === 'Aceptada');
    const litros = ok.reduce((x, r) => x + Number(r.litros), 0);
    let total = 0;
    ok.forEach((r) => {
      const bon = Math.max(0, Math.floor((Number(r.grasa) - 3.4) / 0.1 + 1e-9)) * P('pago_grasa');
      const des = Number(r.acidez) > 0.16 ? P('pago_acidez') : 0;
      total += Number(r.litros) * (P('leche') + bon - des);
    });
    const grasa = litros ? ok.reduce((x, r) => x + Number(r.litros) * Number(r.grasa), 0) / litros : null;
    const acidez = litros ? ok.reduce((x, r) => x + Number(r.litros) * Number(r.acidez), 0) / litros : null;
    return { ...pv, cisternas: rs.length, rechazadas: rs.length - ok.length, litros, grasa, acidez, total, precio: litros ? total / litros : null };
  });
}
const vCompras: Vista = {
  id: 'compras', mod: 'erp', titulo: 'Compras y pago de leche', grupo: 'Abastecimiento', roles: ['Compras', 'Finanzas', 'Gerencia'],
  montar(c) {
    c.append(nota(sis('mes'), ' Cada cisterna que se recibe en planta llega al ERP con su volumen y su calidad. La liquidación a cada finca se arma sola; antes se digitaban los resultados desde el Excel del laboratorio.'),
      h('div', { 'data-co-kpi': '' }), tarjeta('Liquidación de leche · últimos 15 días', h('div', { 'data-co-liq': '' }),
        h('p', { class: 'nota mono' }, 'Precio = precio base + bonificación por grasa − descuento por acidez (supuestos editables en Costos y rentabilidad). Las cisternas con antibióticos se rechazan y no se pagan.')));
    if (puede(['Compras'])) {
      const f = h('form', { class: 'm-form' }) as HTMLFormElement;
      const mat = sel('material', D.materiales.filter((m) => !['Producto terminado'].includes(m.tipo) && m.codigo !== 'MP-LC').map((m) => [m.codigo, `${m.nombre} (${m.unidad})`] as [string, string]));
      const cant = inp('cantidad', { type: 'number', min: 1, step: 'any', required: true, inputmode: 'decimal' });
      const info = h('p', { class: 'nota mono calc' });
      const cuenta = () => { const m = material(mat.value); if (m) info.textContent = `${proveedor(m.proveedor)} · ${cop(Number(cant.value || 0) * Number(m.costo))} · hay ${miles(Number(m.stock))} ${m.unidad} (mínimo ${miles(Number(m.minimo))})`; };
      [mat, cant].forEach((x) => x.addEventListener('input', cuenta));
      f.append(campo('Material', mat), campo('Cantidad', cant), campo('Entrega', inp('entrega', { type: 'date', value: hoyISO(), required: true })), h('button', { class: 'm-btn', type: 'submit' }, 'Crear orden de compra'), info);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const m = material(mat.value)!;
        const codigo = sugerirCodigo('OC', D.compras, 2);
        if (await guardar(sb!.from('compras').insert({ codigo, material: m.codigo, proveedor: m.proveedor, cantidad: Number(cant.value), valor: Math.round(Number(cant.value) * Number(m.costo)), entrega: (f.querySelector('[name=entrega]') as HTMLInputElement).value }), `Orden de compra ${codigo} creada.`, 'compras')) cant.value = '';
      });
      setTimeout(cuenta, 0);
      c.append(h('details', { class: 'm-card' }, h('summary', { class: 'm-card-t mono' }, 'Nueva orden de compra de insumos'), f));
    }
    c.append(h('div', { class: 'kanban', 'data-co-kan': '' }));
  },
  refrescar() {
    const c = cont;
    const liq = liquidacion(15);
    const tot = liq.reduce((x, p) => x + p.total, 0), lit = liq.reduce((x, p) => x + p.litros, 0);
    const abiertas = D.compras.filter((x) => ['Solicitada', 'Aprobada'].includes(x.estado));
    c.querySelector('[data-co-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('co-l', 'Leche aceptada · 15 días', lit, (n) => `${miles(n)} L`, `${liq.reduce((x, p) => x + p.cisternas, 0)} cisternas`),
      kpiN('co-p', 'Por pagar a las fincas', tot, cop, `${cop(lit ? tot / lit : null).replace(' M', ' M')} por litro en promedio`, 'k-oee'),
      kpiN('co-r', 'Cisternas rechazadas', liq.reduce((x, p) => x + p.rechazadas, 0), (n) => String(Math.round(n)), 'antibióticos positivos', liq.some((p) => p.rechazadas) ? 'k-falla' : ''),
      kpiN('co-o', 'Compras abiertas', abiertas.length, (n) => String(Math.round(n)), cop(abiertas.reduce((x, o) => x + Number(o.valor), 0)))));
    c.querySelector('[data-co-liq]')!.replaceChildren(tabla([
      ['nombre', 'Finca'], ['ciudad', 'Municipio'], ['cisternas', 'Cisternas', (p) => `${p.cisternas}${p.rechazadas ? ` (${p.rechazadas} rech.)` : ''}`],
      ['litros', 'Litros pagables', (p) => miles(p.litros)], ['grasa', 'Grasa', (p) => (p.grasa == null ? '—' : `${miles(p.grasa, 2)} %`)], ['acidez', 'Acidez', (p) => (p.acidez == null ? '—' : `${miles(p.acidez, 3)} %`)],
      ['precio', 'COP por litro', (p) => (p.precio == null ? '—' : miles(p.precio))], ['total', 'Total', (p) => h('b', {}, cop(p.total))],
    ], liq.sort((x, y) => y.total - x.total)));
    const sig: Record<string, [string, string, string[]]> = { Solicitada: ['Aprobar', 'Aprobada', ['Finanzas', 'Gerencia', 'Compras']], Aprobada: ['Recibir en bodega', 'Recibida', ['Compras']] };
    c.querySelector('[data-co-kan]')!.replaceChildren(...['Solicitada', 'Aprobada', 'Recibida'].map((e) => {
      const lista = D.compras.filter((x) => x.estado === e).sort((x, y) => Date.parse(y.actualizado) - Date.parse(x.actualizado));
      const vis = lista.slice(0, e === 'Recibida' ? 8 : 20);
      return h('section', { class: 'col' }, h('header', {}, chipPedido(e), h('span', { class: 'col-t' }, e === 'Solicitada' ? 'Por aprobar' : e === 'Aprobada' ? 'En camino' : 'En bodega'), h('span', { class: 'mono' }, String(lista.length))),
        vis.length ? vis.map((o) => {
          const m = material(o.material);
          return h('article', { class: 'ord' }, h('div', { class: 'ord-top' }, h('b', { class: 'mono' }, o.codigo), tagSim(o)),
            h('span', {}, m?.nombre ?? o.material), h('span', { class: 'sub' }, proveedor(o.proveedor)),
            h('span', { class: 'sub mono' }, `${miles(o.cantidad)} ${m?.unidad ?? ''} · ${cop(Number(o.valor))} · entrega ${fechaCorta(o.entrega)}`),
            sig[e] && puede(sig[e][2]) ? h('div', { class: 'btns' }, boton(sig[e][0], () => guardar(sb!.from('compras').update({ estado: sig[e][1] }).eq('id', o.id), `${o.codigo}: ${sig[e][1].toLowerCase()}.`, 'compras', 'materiales', 'movimientos'), 'm-btn mini')) : null);
        }) : vacio('—'), lista.length > vis.length ? h('p', { class: 'sub mono' }, `y ${lista.length - vis.length} más`) : null);
    }));
  },
};

// ---------- Inventarios (kardex)
let tipoInv = '';
// cada rol ve el inventario que le sirve: comercial el producto terminado, compras lo que compra; la plata solo quien la maneja
function tiposInv() {
  if (pleno || rolVista === 'Administrador') return ['', 'Materia prima', 'Insumo', 'Empaque', 'Químico', 'Producto terminado'];
  if (rolVista === 'Comercial') return ['Producto terminado'];
  if (rolVista === 'Compras') return ['', 'Materia prima', 'Insumo', 'Empaque', 'Químico'];
  return ['', 'Materia prima', 'Insumo', 'Empaque', 'Químico', 'Producto terminado'];
}
const verPlata = () => pleno || ['Finanzas', 'Gerencia', 'Compras', 'Administrador'].includes(rolVista);
let matInv = '';
const vInventario: Vista = {
  id: 'inventario', mod: 'erp', titulo: 'Inventarios', grupo: 'Abastecimiento', roles: ['Compras', 'Planeación', 'Comercial', 'Finanzas', 'Gerencia', 'Jefe de planta'],
  montar(c) {
    const tipos = tiposInv();
    if (!tipos.includes(tipoInv)) tipoInv = tipos[0];
    const seg = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Tipo de material' }, tipos.map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tipoInv), onclick: (e: Event) => { tipoInv = t; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); vInventario.refrescar(); } }, t || 'Todo')));
    c.append(nota(sis('mes'), ' Las existencias se mueven solas: cada lote del MES descuenta sus materiales (lista de materiales), cada lote liberado entra a producto terminado y cada despacho sale. Antes se digitaban al cierre del turno.'),
      h('div', { 'data-in-kpi': '' }), h('div', { class: 'barra' }, seg),
      h('div', { class: 'lotes-grid' }, h('div', { 'data-in-tabla': '' }), h('aside', { class: 'm-card traza', 'data-in-kardex': '' })),
      rolVista === 'Comercial' && !pleno ? null : tarjeta('Lista de materiales por litro de producto', h('div', { 'data-in-bom': '' })));
  },
  refrescar() {
    const c = cont;
    const tipos = tiposInv(), plata = verPlata();
    const ms = D.materiales.filter((m) => (tipoInv ? m.tipo === tipoInv : tipos.includes(m.tipo)));
    const salidaDia = (cod: string) => {
      const d3 = Date.now() - 3 * 864e5;
      return -D.movimientos.filter((x) => x.material === cod && x.tipo === 'Salida' && Date.parse(x.creado) >= d3).reduce((s2, x) => s2 + Number(x.cantidad), 0) / 3;
    };
    const filas = ms.map((m) => { const sd = salidaDia(m.codigo); return { ...m, valor: Number(m.stock) * Number(m.costo), cob: sd > 0 ? Number(m.stock) / sd : null }; });
    const bajos = D.materiales.filter((m) => tipos.includes(m.tipo) && Number(m.stock) < Number(m.minimo));
    c.querySelector('[data-in-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      !plata ? null : kpiN('in-v', 'Inventario valorizado', D.materiales.reduce((x, m) => x + Number(m.stock) * Number(m.costo), 0), cop, 'a costo estándar (supuesto)', 'k-oee'),
      kpiN('in-b', 'Bajo el mínimo', bajos.length, (n) => String(Math.round(n)), bajos.slice(0, 3).map((m) => m.nombre).join(', ') || 'todo en orden', bajos.length ? 'k-falla' : 'k-marcha'),
      rolVista === 'Comercial' && !pleno ? kpiN('in-pt', 'Producto terminado', D.materiales.filter((m) => m.tipo === 'Producto terminado').reduce((x, m) => x + Number(m.stock), 0), (n) => `${miles(n)} und`, 'existencias para despachar') : kpiN('in-l', 'Leche en silos', Number(material('MP-LC')?.stock ?? 0), (n) => `${miles(n)} L`, filas.find((x) => x.codigo === 'MP-LC')?.cob ? `${miles(filas.find((x) => x.codigo === 'MP-LC')!.cob!, 1)} días de consumo` : ''),
      kpiN('in-m', 'Movimientos hoy', D.movimientos.filter((x) => Date.parse(x.creado) >= inicioDia()).length, (n) => miles(n), 'entradas y salidas automáticas')));
    c.querySelector('[data-in-tabla]')!.replaceChildren(tabla([
      ['codigo', 'Código', (m) => h('b', { class: 'mono' }, m.codigo)], ['nombre', 'Material'],
      ['stock', 'Existencia', (m) => h('span', { class: 'stock-celda' }, h('span', { class: 'sl-bar' }, h('i', { style: `width:${Math.min(100, (Number(m.stock) / Math.max(1, Number(m.minimo) * 3)) * 100)}%` }), h('b', { style: `left:${100 / 3}%` })), `${miles(Number(m.stock))} ${m.unidad}`)],
      ['cob', 'Cobertura', (m) => (m.cob == null ? '—' : `${miles(m.cob, 1)} d`)], ...(plata ? [['valor', 'Valor', (m: Fila) => cop(m.valor)] as [string, string, (f: Fila) => Kid]] : []),
      ['estado', 'Estado', (m) => (Number(m.stock) < Number(m.minimo) ? chipPedido('Anulado', 'Bajo mínimo') : chipPedido('Recibida', 'Normal'))],
    ], filas, undefined, (m) => { matInv = m.codigo; kardex(); }, 60));
    kardex();
    if (!c.querySelector('[data-in-bom]')) return;
    const pre = (cont as any)._bomPre ?? 'YF';
    const sb2 = sel('bom', PRODUCTOS_TODOS.map((p) => [p.slice(0, 2), p] as [string, string]), pre);
    sb2.addEventListener('change', () => { (cont as any)._bomPre = sb2.value; vInventario.refrescar(); });
    c.querySelector('[data-in-bom]')!.replaceChildren(campo('Producto', sb2), tabla([
      ['material', 'Material', (b) => `${b.material} · ${material(b.material)?.nombre ?? ''}`], ['por_litro', 'Por litro', (b) => `${miles(Number(b.por_litro), Number(b.por_litro) < 0.01 ? 4 : 3)} ${material(b.material)?.unidad ?? ''}`],
      ...(plata ? [['costo', 'Costo por litro', (b: Fila) => cop(Number(b.por_litro) * Number(material(b.material)?.costo ?? 0))] as [string, string, (f: Fila) => Kid]] : []),
    ], D.lista_materiales.filter((b) => b.producto === pre)));
  },
};
function kardex() {
  const el = cont.querySelector('[data-in-kardex]');
  if (!el) return;
  const m = material(matInv || 'MP-LC');
  if (!m) return el.replaceChildren(vacio('Elige un material.'));
  const mov = D.movimientos.filter((x) => x.material === m.codigo).slice(0, 60);
  el.replaceChildren(h('h3', { class: 'm-card-t mono' }, 'Kardex del material'),
    h('div', { class: 'traza-cab' }, h('b', { class: 'mono' }, m.codigo), h('span', { class: 'mono' }, `${miles(Number(m.stock))} ${m.unidad}`)),
    h('p', { class: 'sub' }, `${m.nombre} · ${m.tipo}${m.proveedor ? ` · ${proveedor(m.proveedor)}` : ''}`),
    mov.length ? h('ol', { class: 'kardex' }, mov.map((x) => h('li', { class: Number(x.cantidad) >= 0 ? 'ent' : 'sal' },
      h('span', { class: 'mono' }, fecha(x.creado)), h('b', { class: 'mono' }, `${Number(x.cantidad) >= 0 ? '+' : ''}${miles(Number(x.cantidad), Math.abs(Number(x.cantidad)) < 10 ? 2 : 0)}`),
      h('span', {}, x.documento, h('small', {}, ` · ${x.detalle}`)), h('span', { class: 'mono sub' }, `saldo ${miles(Number(x.saldo ?? 0))}`)))) : vacio('Sin movimientos en los últimos días.'));
}

// ---------- Talento humano (ERP): personal, certificaciones y acceso al sistema
let empSel = 0;
const DIAS = 864e5;
function certEstado(vence: string) {
  const d = Math.round((Date.parse(`${vence}T23:59:59`) - Date.now()) / DIAS);
  return d < 0 ? { c: 'vencida', t: `Vencida hace ${-d} d`, e: 'Anulado' } : d <= 30 ? { c: 'pronto', t: `Vence en ${d} d`, e: 'Incapacidad' } : { c: 'ok', t: `Vigente hasta ${fechaCorta(vence)}`, e: 'Recibida' };
}
function certsDe(id: number) { return D.competencias.filter((x) => x.empleado === id); }
function usuarioSugerido(nombre: string) {
  const p = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(' ').filter(Boolean);
  return `${p[0]?.[0] ?? ''}${p.length >= 3 ? p[p.length - 2] : p[p.length - 1] ?? ''}`;
}
const vPersonal: Vista = {
  id: 'personal', mod: 'erp', titulo: 'Talento humano', grupo: 'Finanzas y personas', roles: ['Talento humano', 'Gerencia'],
  montar(c) {
    const buscar = inp('buscar', { type: 'search', placeholder: 'Nombre, cargo, código o puesto' });
    const area = sel('area', [['', 'Todas las áreas'], ...[...new Set(D.empleados.map((e) => e.area))].sort().map((a) => [a, a] as [string, string])]);
    const turno = sel('turno', [['', 'Todos los turnos'], ...['Mañana', 'Tarde', 'Noche', 'Administrativo'].map((t) => [t, t] as [string, string])]);
    [buscar, area, turno].forEach((x) => x.addEventListener('input', () => vPersonal.refrescar()));
    c.append(nota(sis('mes'), ' Cada cambio de personal (turno, puesto o novedad) llega a la planta al instante: supervisión ve quién está en el turno y si tiene vigentes las certificaciones del puesto.'),
      h('div', { 'data-pe-kpi': '' }), h('div', { class: 'barra' }, campo('Buscar', buscar, 'ancho'), campo('Área', area), campo('Turno', turno)),
      h('div', { class: 'lotes-grid' }, h('div', { 'data-pe-tabla': '' }), h('aside', { class: 'm-card traza', 'data-pe-ficha': '' })),
      h('div', { class: 'dos' }, tarjeta('Personas por área', h('div', { 'data-pe-area': '' })), tarjeta('Certificaciones por renovar', h('div', { 'data-pe-cert': '' }))));
    if (puede(['Talento humano'])) {
      const f = h('form', { class: 'm-form' }) as HTMLFormElement;
      f.append(campo('Nombre completo', inp('nombre', { required: true })), campo('Cargo', inp('cargo', { required: true })),
        campo('Área', sel('area', ['Producción', 'Calidad', 'Mantenimiento', 'Logística', 'Comercial', 'Compras', 'Finanzas', 'Talento humano', 'Gerencia', 'Tecnología'])),
        campo('Turno', sel('turno', ['Mañana', 'Tarde', 'Noche', 'Administrativo'])), campo('Puesto', sel('puesto', [['', '— Sin puesto fijo —'], ...D.maquinas.map((m) => [m.codigo, `${m.codigo} · ${m.nombre}`] as [string, string]), ['Bodega', 'Bodega y montacargas']])),
        campo('Rol en el sistema', sel('rol_sugerido', ROLES.filter((r) => r !== 'Administrador'), 'Operario')), h('button', { class: 'm-btn', type: 'submit' }, 'Registrar empleado'));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fila = Object.fromEntries(new FormData(f)) as Fila;
        const n = Math.max(0, ...D.empleados.map((x) => Number(String(x.codigo).split('-')[1]) || 0)) + 1;
        fila.codigo = `LAT-${String(n).padStart(3, '0')}`;
        fila.linea = D.maquinas.find((m) => m.codigo === fila.puesto)?.linea ?? '';
        if (await guardar(sb!.from('empleados').insert(fila), `${fila.nombre} registrado como ${fila.codigo}.`, 'empleados')) f.reset();
      });
      c.append(h('details', { class: 'm-card' }, h('summary', { class: 'm-card-t mono' }, 'Registrar empleado'), f));
    }
    (c as any)._f = { buscar, area, turno };
  },
  refrescar() {
    const c = cont;
    const { buscar, area, turno } = (c as any)._f;
    const q = buscar.value.trim().toLowerCase();
    const es = D.empleados.filter((e) => e.estado !== 'Retirado' && (!area.value || e.area === area.value) && (!turno.value || e.turno === turno.value)
      && (!q || [e.nombre, e.cargo, e.codigo, e.puesto].join(' ').toLowerCase().includes(q)));
    const vencidas = D.competencias.filter((x) => certEstado(x.vence).c === 'vencida');
    const pronto = D.competencias.filter((x) => certEstado(x.vence).c === 'pronto');
    const nom = nominaPeriodo(30);
    const tn = turnoDe().nombre;
    c.querySelector('[data-pe-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('pe-a', 'Personal activo', D.empleados.filter((e) => e.estado === 'Activo').length, (n) => String(Math.round(n)), `${D.empleados.filter((e) => e.estado !== 'Retirado').length} en nómina`),
      kpiN('pe-t', 'En el turno ahora', D.empleados.filter((e) => e.estado === 'Activo' && (e.turno === tn || e.turno === 'Administrativo' && new Date().getHours() >= 7 && new Date().getHours() < 17)).length, (n) => String(Math.round(n)), `turno ${tn.toLowerCase()} y administrativo`),
      kpiN('pe-n', 'Novedades', D.empleados.filter((e) => ['Vacaciones', 'Incapacidad'].includes(e.estado)).length, (n) => String(Math.round(n)), 'vacaciones o incapacidad', 'k-cambio'),
      kpiN('pe-v', 'Certificaciones vencidas', vencidas.length, (n) => String(Math.round(n)), `${pronto.length} vencen en 30 días`, vencidas.length ? 'k-falla' : ''),
      nom != null ? kpiN('pe-$', 'Nómina mensual', nom, cop, `con factor prestacional ${miles(P('factor_nomina'), 2)}`) : null));
    c.querySelector('[data-pe-tabla]')!.replaceChildren(tabla([
      ['codigo', 'Código', (e) => h('span', { class: 'mono' }, e.codigo)], ['nombre', 'Nombre', (e) => h('b', {}, e.nombre)], ['cargo', 'Cargo'],
      ['turno', 'Turno'], ['puesto', 'Puesto', (e) => h('span', { class: 'mono' }, e.puesto || '—')], ['estado', 'Estado', (e) => chipPedido(e.estado)],
      ['cert', 'Certificaciones', (e) => { const cs = certsDe(e.id).map((x) => certEstado(x.vence).c); return h('span', { class: `cert-mini ${cs.includes('vencida') ? 'vencida' : cs.includes('pronto') ? 'pronto' : 'ok'}` }, `${cs.length}`); }],
      ['u', 'Usuario', (e) => (D.perfiles.some((p) => p.empleado === e.id) ? '✓' : '')],
    ], es, undefined, (e) => { empSel = e.id; ficha(); }, 120));
    if (!empSel && es[0]) empSel = es[0].id;
    ficha();
    const porArea: Record<string, number> = {};
    D.empleados.filter((e) => e.estado !== 'Retirado').forEach((e) => (porArea[e.area] = (porArea[e.area] ?? 0) + 1));
    c.querySelector('[data-pe-area]')!.replaceChildren(barras(Object.entries(porArea).sort((x, y) => y[1] - x[1]), (v) => `${v} personas`, 'var(--erp)'));
    c.querySelector('[data-pe-cert]')!.replaceChildren(tabla([
      ['n', 'Persona', (x) => D.empleados.find((e) => e.id === x.empleado)?.nombre ?? ''], ['competencia', 'Certificación'], ['vence', 'Estado', (x) => chipPedido(certEstado(x.vence).e, certEstado(x.vence).t)],
    ], [...vencidas, ...pronto].sort((x, y) => String(x.vence).localeCompare(String(y.vence))), undefined, (x) => { empSel = x.empleado; ficha(); cont.querySelector('[data-pe-ficha]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30));
  },
};
function ficha() {
  const el = cont.querySelector('[data-pe-ficha]');
  const e = D.empleados.find((x) => x.id === empSel);
  if (!el) return;
  if (!e) return el.replaceChildren(vacio('Elige una persona para ver su ficha.'));
  const th = puede(['Talento humano']);
  const perfil = D.perfiles.find((p) => p.empleado === e.id);
  const salario = D.nomina.find((n) => n.empleado === e.id);
  const anios = (Date.now() - Date.parse(e.ingreso)) / (365.25 * DIAS);
  const estado = sel('estado', ['Activo', 'Vacaciones', 'Incapacidad', 'Retirado'], e.estado);
  estado.disabled = !th;
  estado.addEventListener('change', () => guardar(sb!.from('empleados').update({ estado: estado.value }).eq('id', e.id), `${e.nombre}: ${estado.value.toLowerCase()}.`, 'empleados', 'integracion'));
  const certs = certsDe(e.id).sort((x, y) => String(x.vence).localeCompare(String(y.vence)));
  let acceso: Kid;
  if (perfil) {
    acceso = h('div', { class: 'acceso' }, h('span', {}, 'Usuario del portal · ', h('b', {}, perfil.rol), perfil.activo === false ? chipPedido('Anulado', 'Desactivado') : chipPedido('Recibida', 'Activo')),
      th ? boton(perfil.activo === false ? 'Reactivar acceso' : 'Desactivar acceso', async () => {
        const { error } = await sb!.rpc('cambiar_acceso', { p_perfil: perfil.id, p_activo: perfil.activo === false });
        if (error) aviso(`No se pudo: ${error.message}`, true); else { aviso('Acceso actualizado.'); recargar('perfiles'); }
      }, 'm-btn mini sec') : null);
  } else if (th) {
    const u = inp('usuario', { value: usuarioSugerido(e.nombre), autocomplete: 'off', 'aria-label': 'Usuario' });
    const r = sel('rol', ROLES.filter((x) => x !== 'Administrador' || puede(['Administrador'])), e.rol_sugerido);
    acceso = h('div', { class: 'acceso' }, h('span', { class: 'sub' }, 'Sin usuario en el portal.'), h('div', { class: 'm-form' }, campo('Usuario', u), campo('Rol', r),
      boton('Dar acceso', async () => {
        const { data, error } = await sb!.rpc('alta_usuario', { p_empleado: e.id, p_usuario: u.value, p_rol: r.value });
        if (error) return aviso(`No se creó: ${error.message}`, true);
        recargar('perfiles');
        credenciales(data as Fila);
      }, 'm-btn mini')));
  } else acceso = h('span', { class: 'sub' }, 'Sin usuario en el portal.');
  el.replaceChildren(h('h3', { class: 'm-card-t mono' }, 'Ficha del empleado'),
    h('div', { class: 'traza-cab' }, h('b', {}, e.nombre), h('span', { class: 'mono' }, e.codigo)),
    h('p', { class: 'sub' }, `${e.cargo} · ${e.area}${e.linea ? ` · ${e.linea}` : ''}`),
    h('dl', { class: 'ficha-dl' },
      h('dt', {}, 'Turno'), h('dd', {}, e.turno), h('dt', {}, 'Puesto'), h('dd', {}, e.puesto || '—'),
      h('dt', {}, 'Ingreso'), h('dd', {}, `${fechaCorta(e.ingreso)} ${new Date(e.ingreso).getFullYear()} · ${miles(anios, 1)} años`),
      h('dt', {}, 'Estado'), h('dd', {}, estado),
      salario ? [h('dt', {}, 'Salario'), h('dd', {}, cop(Number(salario.salario)))] : null),
    h('h4', { class: 'mono sub' }, 'Certificaciones'),
    certs.length ? h('ul', { class: 'ficha-cert' }, certs.map((x) => {
      const st = certEstado(x.vence);
      return h('li', {}, h('span', {}, x.competencia), chipPedido(st.e, st.t),
        th && st.c !== 'ok' ? boton('Renovar 1 año', () => { const d = new Date(Date.now() + 365 * DIAS); guardar(sb!.from('competencias').update({ vence: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }).eq('id', x.id), 'Certificación renovada.', 'competencias'); }, 'm-btn mini sec') : null);
    })) : vacio('Sin certificaciones registradas.'),
    th ? (() => {
      const f = h('form', { class: 'm-form' }) as HTMLFormElement;
      f.append(campo('Nueva certificación', inp('competencia', { required: true, placeholder: e.puesto ? `Operación ${e.puesto}` : 'BPM · manipulación de alimentos' })), campo('Vence', inp('vence', { type: 'date', required: true })), h('button', { class: 'm-btn mini', type: 'submit' }, 'Agregar'));
      f.addEventListener('submit', async (ev) => { ev.preventDefault(); const x = Object.fromEntries(new FormData(f)) as Fila; if (await guardar(sb!.from('competencias').insert({ empleado: e.id, ...x }), 'Certificación agregada.', 'competencias')) f.reset(); });
      return f;
    })() : null,
    h('h4', { class: 'mono sub' }, 'Acceso al portal'), acceso);
}
// la clave temporal se muestra una sola vez
function credenciales(d: Fila) {
  dialogo.replaceChildren(h('form', { method: 'dialog', class: 'dlg' },
    h('header', {}, h('div', {}, h('span', { class: 'mono gold' }, 'Acceso creado'), h('h3', {}, d.nombre)), h('button', { type: 'submit', class: 'cerrar', 'aria-label': 'Cerrar' }, '×')),
    h('dl', { class: 'ficha-dl cred' }, h('dt', {}, 'Usuario'), h('dd', {}, d.usuario), h('dt', {}, 'Clave temporal'), h('dd', {}, d.clave), h('dt', {}, 'Rol'), h('dd', {}, d.rol)),
    h('p', { class: 'dlg-nota' }, 'Entrégala en persona. Por seguridad no se vuelve a mostrar: si se pierde, se desactiva el acceso y se crea uno nuevo.'),
    h('footer', {}, h('button', { type: 'submit', class: 'm-btn' }, 'Listo'))));
  dialogo.showModal();
}

// ---------- Accesos al portal (administrador de la empresa y talento humano)
const vAccesos: Vista = {
  id: 'usuarios', mod: 'erp', titulo: 'Usuarios y permisos', grupo: 'Administración', roles: ['Talento humano'],
  montar(c) {
    c.append(nota('Cada persona entra con su usuario y ve solo lo de su rol. Los accesos se dan desde la ficha del empleado en Talento humano; aquí se ajusta el rol o se desactiva a quien se retira (no se borra: su historial queda).'),
      h('div', { 'data-ac-tabla': '' }));
  },
  refrescar() {
    const admin = miRol === 'Administrador' || pleno;
    cont.querySelector('[data-ac-tabla]')!.replaceChildren(tabla([
      ['nombre', 'Nombre', (p) => h('b', {}, p.nombre)], ['cargo', 'Cargo', (p) => D.empleados.find((e) => e.id === p.empleado)?.cargo ?? '—'],
      ['rol', 'Rol', (p) => { const s2 = sel('rol', ROLES, p.rol); s2.disabled = !admin; s2.addEventListener('change', () => guardar(sb!.from('perfiles').update({ rol: s2.value }).eq('id', p.id), `${p.nombre}: ${s2.value}.`, 'perfiles')); return s2; }],
      ['activo', 'Acceso', (p) => (p.activo === false ? chipPedido('Anulado', 'Desactivado') : chipPedido('Recibida', 'Activo'))], ['creado', 'Desde', (p) => fecha(p.creado)],
    ], D.perfiles.filter((p) => p.empresa !== 'Mekvra'), (p) => p.id === yo ? null : boton(p.activo === false ? 'Reactivar' : 'Desactivar', async () => {
      const { error } = await sb!.rpc('cambiar_acceso', { p_perfil: p.id, p_activo: p.activo === false });
      if (error) aviso(`No se pudo: ${error.message}`, true); else { aviso('Acceso actualizado.'); recargar('perfiles'); }
    }, 'm-btn mini sec')));
  },
};

// ================================================================= MES · personal del turno (gestión de mano de obra)
let turnoCuad = '';
const vCuadrilla: Vista = {
  id: 'cuadrilla', mod: 'mes', titulo: 'Personal del turno', grupo: 'Producción', roles: ['Supervisor', 'Jefe de planta'],
  montar(c) {
    if (!turnoCuad) turnoCuad = turnoDe().nombre;
    const seg = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Turno' }, ['Mañana', 'Tarde', 'Noche'].map((t) => h('button', { type: 'button', 'aria-pressed': String(t === turnoCuad), onclick: (e: Event) => { turnoCuad = t; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); vCuadrilla.refrescar(); } }, t)));
    c.append(nota(sis('erp'), ' El personal, los turnos y las certificaciones vienen de Talento humano en el ERP (', h('b', { class: 'mono' }, 'Personnel'),
      '). El MES revisa que quien opera cada máquina esté certificado para ese puesto, como pide ISA-95.'),
      h('div', { class: 'barra' }, seg), h('div', { 'data-cu-kpi': '' }), h('div', { 'data-cu-staff': '' }), h('div', { class: 'puestos-grid', 'data-cu-puestos': '' }));
  },
  refrescar() {
    const c = cont;
    const t = turnoCuad || turnoDe().nombre;
    const gente = D.empleados.filter((e) => e.turno === t && e.estado !== 'Retirado');
    const orden = (c2: string) => { const m = D.maquinas.find((x) => String(x.codigo).startsWith(c2)); return m ? LINEAS_PLANTA.indexOf(m.linea) * 100 + Number(m.posicion) : 999; };
    const puestos = [...new Set(D.empleados.map((e) => e.puesto).filter(Boolean))].sort((a, b) => orden(a) - orden(b) || a.localeCompare(b));
    const habil = (e: Fila, puesto: string) => {
      const cs = certsDe(e.id);
      const need = [puesto === 'Bodega' ? 'Operación de montacargas' : `Operación ${puesto}`, 'BPM · manipulación de alimentos'];
      const faltan = need.filter((n) => !cs.some((x) => x.competencia === n));
      const venc = cs.filter((x) => need.includes(x.competencia) && certEstado(x.vence).c === 'vencida');
      const pronto = cs.filter((x) => need.includes(x.competencia) && certEstado(x.vence).c === 'pronto');
      return faltan.length ? { ok: false, t: `Sin certificación: ${faltan[0]}` } : venc.length ? { ok: false, t: `Vencida: ${venc[0].competencia}` } : pronto.length ? { ok: true, t: `${pronto[0].competencia}: ${certEstado(pronto[0].vence).t.toLowerCase()}`, aviso: true } : { ok: true, t: 'Habilitado' };
    };
    let cubiertos = 0, alertas = 0;
    const operarios = gente.filter((e) => e.rol_sugerido === 'Operario' && e.estado === 'Activo');
    const tarjetas = puestos.map((pu) => {
      const m = D.maquinas.find((x) => x.codigo === pu) ?? D.maquinas.find((x) => String(x.codigo).startsWith(pu));
      const asig = gente.filter((e) => e.puesto === pu);
      const activos = asig.filter((e) => e.estado === 'Activo');
      if (activos.length) cubiertos++;
      const chequeos = activos.map((e) => ({ e, hb: habil(e, pu) }));
      if (chequeos.some((x) => !x.hb.ok)) alertas++;
      const s2 = sel('asignar', [['', 'Asignar a…'], ...operarios.filter((e) => e.puesto !== pu).map((e) => [String(e.id), `${e.nombre} (${e.puesto || 'sin puesto'})`] as [string, string])]);
      s2.disabled = !puede(['Supervisor', 'Jefe de planta']);
      s2.addEventListener('change', async () => {
        if (!s2.value) return;
        const { error } = await sb!.rpc('asignar_puesto', { p_empleado: Number(s2.value), p_puesto: pu });
        if (error) aviso(`No se pudo: ${error.message}`, true); else { aviso(`Asignado a ${pu}.`); recargar('empleados'); recargar('integracion'); }
      });
      return h('article', { class: `puesto ${!activos.length ? 'sin' : chequeos.some((x) => !x.hb.ok) ? 'alerta' : ''}` },
        h('header', {}, h('b', { class: 'mono' }, pu), m ? chip(m.estado) : h('span', { class: 'sub' }, 'Bodega')),
        h('span', { class: 'sub' }, pu === 'U221' ? 'Tinas queseras U221A–C' : m?.nombre ?? 'Montacargas y bodega de producto terminado'),
        asig.length ? h('ul', {}, asig.map((e) => {
          const hb = e.estado === 'Activo' ? habil(e, pu) : null;
          return h('li', {}, h('span', {}, e.nombre), e.estado !== 'Activo' ? chipPedido(e.estado) : h('span', { class: `cert-txt ${hb!.ok ? (hb as any).aviso ? 'pronto' : 'ok' : 'vencida'}` }, hb!.t));
        })) : null,
        !activos.length ? h('p', { class: 'cert-txt vencida' }, 'Puesto sin cubrir') : null,
        s2);
    });
    c.querySelector('[data-cu-kpi]')!.replaceChildren(h('div', { class: 'kpis' },
      kpiN('cu-p', 'Personas en el turno', gente.filter((e) => e.estado === 'Activo').length, (n) => String(Math.round(n)), `${gente.length - gente.filter((e) => e.estado === 'Activo').length} con novedad`),
      kpiN('cu-c', 'Puestos cubiertos', cubiertos, (n) => `${Math.round(n)} / ${puestos.length}`, '', cubiertos < puestos.length ? 'k-cambio' : 'k-marcha'),
      kpiN('cu-a', 'Alertas de certificación', alertas, (n) => String(Math.round(n)), 'operando sin certificación vigente', alertas ? 'k-falla' : '')));
    const staff = gente.filter((e) => !e.puesto);
    c.querySelector('[data-cu-staff]')!.replaceChildren(h('div', { class: 'staff' }, staff.map((e) => h('div', { class: 'staff-p' }, h('span', { class: 'avatar' }, e.nombre[0]), h('span', {}, h('b', {}, e.nombre), h('small', { class: 'mono' }, e.cargo)), e.estado !== 'Activo' ? chipPedido(e.estado) : null))));
    c.querySelector('[data-cu-puestos]')!.replaceChildren(...tarjetas);
  },
};

// ================================================================= Integración ERP ↔ MES (ISA-95 / IEC 62264)
const MENSAJES: Record<string, { s: string; t: string; antes: string }> = {
  ProductionSchedule: { s: 'ERP → MES', t: 'Órdenes de producción liberadas por la planeación.', antes: 'El jefe de producción exportaba pedidos y existencias a Excel, armaba el programa e imprimía una orden por lote.' },
  Personnel: { s: 'ERP → MES', t: 'Personal, turnos, puestos y certificaciones.', antes: 'Asignaciones habladas entre turnos; nadie verificaba la certificación de quien operaba.' },
  ProductionPerformance: { s: 'MES → ERP', t: 'Producción real por lote y por orden, con sus consumos.', antes: 'El operario copiaba el contador al final del turno y la administración digitaba consumos y producto terminado.' },
  MaterialLot: { s: 'MES → ERP', t: 'Leche recibida con su calidad y lotes liberados o retenidos.', antes: 'La leche se tomaba del reporte del SCADA y se digitaba; la liberación del laboratorio llegaba por escrito.' },
};
let filtroInt = '';
const vIntegracion: Vista = {
  id: 'integracion', mod: 'erp', titulo: 'Integración ERP ↔ MES', grupo: 'Integración ISA-95', roles: ['Jefe de planta'],
  montar(c) {
    c.append(h('section', { class: 'm-card int-diagrama' }, h('div', { 'data-int-svg': '' }),
      h('p', { class: 'nota' }, 'Antes de Mekvra la planta tenía islas: un ERP en la oficina, PLC y pantallas sin red en las líneas, y el mismo dato escrito tres veces (registro del lote, Excel de producción y ERP), con uno a tres turnos de retraso. Ahora el ERP y el MES intercambian los mensajes de ISA-95 en el momento en que pasan las cosas.')),
      h('div', { class: 'int-tipos', 'data-int-tipos': '' }),
      h('div', { class: 'barra' }, h('h3', { class: 'm-card-t mono' }, 'Mensajes intercambiados'), (() => {
        const s2 = sel('tipo', [['', 'Todos los mensajes'], ...Object.keys(MENSAJES).map((k) => [k, `${k} · ${MENSAJES[k].s}`] as [string, string])], filtroInt);
        s2.addEventListener('change', () => { filtroInt = s2.value; vIntegracion.refrescar(); });
        return campo('Filtrar', s2);
      })()), h('div', { 'data-int-log': '' }));
  },
  refrescar() {
    const c = cont;
    const d24 = Date.now() - 864e5;
    const n24 = (k: string) => D.integracion.filter((x) => x.mensaje === k && Date.parse(x.creado) >= d24).length;
    const svg = s('svg', { viewBox: '0 0 900 250', class: 'int-svg', role: 'img', 'aria-label': 'Flujo de mensajes entre el ERP y el MES' });
    const caja = (x: number, cls: string, titulo: string, sub: string, items: string[]) => s('g', { class: `int-caja ${cls}`, transform: `translate(${x},20)` },
      s('rect', { width: 250, height: 210, rx: 10 }), s('text', { x: 18, y: 34, class: 'int-t' }, titulo), s('text', { x: 18, y: 54, class: 'int-s' }, sub),
      ...items.map((it, i) => s('text', { x: 18, y: 88 + i * 22, class: 'int-i' }, `· ${it}`)));
    svg.append(
      caja(10, 'erp', 'ERP propio de la empresa', 'Nivel 4 · negocio', ['Pedidos y facturación', 'Planeación', 'Compras y pago de leche', 'Inventarios y costos', 'Nómina y personal']),
      caja(640, 'mes', 'MES · Mekvra', 'Nivel 3 · operaciones', ['Despacho de órdenes', 'Lotes y trazabilidad', 'Calidad y liberación', 'Mantenimiento', 'Personal del turno']));
    const flujos: [string, number, boolean][] = [['ProductionSchedule', 62, true], ['Personnel', 98, true], ['ProductionPerformance', 162, false], ['MaterialLot', 198, false]];
    flujos.forEach(([k, y, ida], i) => {
      const x1 = ida ? 262 : 638, x2 = ida ? 638 : 262;
      svg.append(s('path', { d: `M${x1},${y} L${x2},${y}`, class: `int-linea ${ida ? 'ida' : 'vuelta'}` }),
        s('path', { d: ida ? `M${x2 - 8},${y - 5} L${x2},${y} L${x2 - 8},${y + 5}` : `M${x2 + 8},${y - 5} L${x2},${y} L${x2 + 8},${y + 5}`, class: 'int-punta' }),
        s('text', { x: 450, y: y - 8, 'text-anchor': 'middle', class: 'int-msg' }, `${k} · ${n24(k)} en 24 h`),
        reducido.matches ? null : s('circle', { r: 4, class: `int-dato ${ida ? 'ida' : 'vuelta'}`, style: `--d:${i * 0.6}s` }, s('animateMotion', { dur: '2.6s', repeatCount: 'indefinite', begin: `${i * 0.6}s`, path: `M${x1},${y} L${x2},${y}` })));
    });
    svg.append(s('text', { x: 450, y: 240, 'text-anchor': 'middle', class: 'int-s' }, 'Pasarela de planta (nivel 2): PLC y SCADA → MES, cada 30 s'));
    c.querySelector('[data-int-svg]')!.replaceChildren(svg);
    const hoy = D.integracion.filter((x) => Date.parse(x.creado) >= inicioDia()).length;
    c.querySelector('[data-int-tipos]')!.replaceChildren(h('div', { class: 'kpis' }, kpiN('int-h', 'Mensajes hoy', hoy, (n) => miles(n), 'registros que ya nadie digita', 'k-oee'),
      kpi('Retraso', 'segundos', 'antes: uno a tres turnos'), kpi('Copias del dato', '1', 'antes: tres (lote, Excel y ERP)')),
      ...Object.entries(MENSAJES).map(([k, m]) => {
        const ult = D.integracion.find((x) => x.mensaje === k);
        return h('article', { class: `int-tipo ${m.s.startsWith('ERP') ? 'ida' : 'vuelta'}` }, h('header', {}, h('b', { class: 'mono' }, k), h('span', { class: 'mono sub' }, m.s)),
          h('p', {}, m.t), h('p', { class: 'sub' }, h('span', { class: 'mono' }, 'Antes: '), m.antes),
          h('div', { class: 'int-n' }, h('b', {}, miles(n24(k))), h('span', { class: 'sub' }, ' en 24 h'), ult ? h('span', { class: 'sub mono' }, ` · último hace ${dur(Date.now() - Date.parse(ult.creado))}`) : null));
      }));
    const filas = D.integracion.filter((x) => !filtroInt || x.mensaje === filtroInt);
    c.querySelector('[data-int-log]')!.replaceChildren(tabla([
      ['creado', 'Hora', (x) => fecha(x.creado)], ['sentido', 'Sentido', (x) => h('span', { class: `sentido ${x.sentido.startsWith('ERP') ? 'ida' : 'vuelta'}` }, x.sentido)],
      ['mensaje', 'Mensaje', (x) => h('b', { class: 'mono' }, x.mensaje)], ['objeto', 'Objeto', (x) => [h('span', { class: 'mono' }, x.objeto), tagSim(x)]], ['resumen', 'Contenido'],
    ], filas, undefined, undefined, 120));
  },
};

// ================================================================= Consola de Mekvra (solo el equipo integrador)
const vConsola: Vista = {
  id: 'consola', mod: 'mekvra', titulo: 'Consola del integrador', grupo: 'Integrador', roles: [],
  montar(c) {
    c.append(h('div', { 'data-cs-cliente': '' }), tarjeta('Pasarela de datos de planta', h('div', { 'data-cs-sim': '' })),
      tarjeta('Usuarios de todas las empresas', h('p', { class: 'nota' }, 'El equipo de Mekvra entra con su nombre corto (crear_usuario, esquema-5). El personal del cliente recibe acceso desde Talento humano y entra con su usuario de la empresa. El acceso total deja usar todas las ventanas.'), h('div', { 'data-cs-users': '' })));
  },
  refrescar() {
    const sim = D.simulacion[0];
    const h1 = Date.now() - 36e5;
    const lat = D.perfiles.filter((p) => p.empresa !== 'Mekvra');
    const entrar = sel('rol', ROLES.filter((r) => r !== 'Administrador'), 'Gerencia');
    cont.querySelector('[data-cs-cliente]')!.replaceChildren(h('section', { class: 'm-card cliente-card' },
      h('div', { class: 'cc-marca' }, logoLAT(), h('div', {}, h('span', { class: 'mono gold' }, 'Cliente · desde 2026'), h('h3', {}, 'Lácteos Altos de Teusacá'), h('p', { class: 'sub' }, 'Planta de 160.000 L/día · ERP Siesa Enterprise + MES Mekvra'))),
      h('div', { class: 'kpis' },
        kpi('Pasarela', sim?.activa ? 'En línea' : 'Apagada', sim?.ultimo ? `último ciclo hace ${dur(Date.now() - Date.parse(sim.ultimo))}` : '', sim?.activa ? 'k-marcha' : 'k-falla'),
        kpi('Mensajes ERP ↔ MES', miles(D.integracion.filter((x) => Date.parse(x.creado) >= h1).length), 'en la última hora'),
        kpi('Eventos de máquina', miles(D.eventos_maquina.filter((x) => Date.parse(x.inicio) >= h1).length), 'en la última hora'),
        kpi('Usuarios del cliente', `${lat.filter((p) => p.activo !== false).length}`, `${D.empleados.length} empleados en el ERP`)),
      h('div', { class: 'cc-acciones' }, campo('Entrar al portal como', entrar), boton('Abrir portal del cliente', () => verComo(entrar.value), 'm-btn'))));
    cont.querySelector('[data-cs-sim]')!.replaceChildren(h('div', { class: 'pasarela' },
      h('ol', { class: 'arquitectura mono' }, ['Pasarela (PLC y SCADA simulados)', 'Supabase · PostgreSQL', 'ERP ↔ MES (ISA-95)', 'Portal en cada equipo'].map((t, i) => h('li', { style: `--i:${i}` }, t))),
      h('div', { class: 'pas-estado' },
        h('span', {}, h('span', { class: 'pulse', 'data-live': sim?.activa ? '' : null }), sim?.activa ? ' Encendida' : ' Apagada'),
        h('span', { class: 'mono sub' }, sim?.ultimo ? `Último ciclo hace ${dur(Date.now() - Date.parse(sim.ultimo))} · cada 30 s con pg_cron` : 'Sin ciclos todavía'),
        boton(sim?.activa ? 'Apagar pasarela' : 'Encender pasarela', async () => {
          const { error } = await sb!.rpc('sim_control', { prender: !sim?.activa });
          if (error) aviso(`No se pudo: ${error.message}`, true); else { aviso(sim?.activa ? 'Pasarela apagada.' : 'Pasarela encendida.'); recargar('simulacion'); }
        }, sim?.activa ? 'm-btn sec' : 'm-btn')),
      h('p', { class: 'nota' }, 'Cada 30 s la pasarela mueve las máquinas y publica sus señales, recibe cisternas, ejecuta órdenes, crea lotes y controles; el ERP simulado recibe pedidos, despacha, factura y compra insumos. Todo lo que genera queda marcado SIM.')));
    cont.querySelector('[data-cs-users]')!.replaceChildren(tabla([
      ['nombre', 'Nombre', (p) => inp('nombre', { value: p.nombre, 'aria-label': 'Nombre' })],
      ['empresa', 'Empresa', (p) => h('span', { class: 'mono' }, p.empresa)],
      ['rol', 'Rol', (p) => sel('rol', ROLES, p.rol)],
      ['pleno', 'Acceso total', (p) => h('label', { class: 'check' }, inp('pleno', { type: 'checkbox', checked: Boolean(p.pleno) }), h('span', { class: 'mono' }, 'sí'))],
      ['activo', 'Estado', (p) => (p.activo === false ? chipPedido('Anulado', 'Desactivado') : chipPedido('Recibida', 'Activo'))],
    ], D.perfiles, (p) => boton('Guardar', (e) => {
      const tr = (e.currentTarget as HTMLElement).closest('tr')!;
      const n = (tr.querySelector('input[name=nombre]') as HTMLInputElement).value.trim();
      const r = (tr.querySelector('select[name=rol]') as HTMLSelectElement).value;
      const pl = (tr.querySelector('input[name=pleno]') as HTMLInputElement).checked;
      guardar(sb!.from('perfiles').update({ nombre: n, rol: r, pleno: pl }).eq('id', p.id), `${n}: ${r}${pl ? ' · acceso total' : ''}.`, 'perfiles');
    }, 'm-btn mini')));
  },
};

// logotipos (marca del cliente y del integrador)
function logoLAT() {
  return s('svg', { viewBox: '0 0 40 40', class: 'logo-lat', 'aria-hidden': 'true' },
    s('path', { d: 'M20 3C20 3 7 17.5 7 25.5a13 13 0 0 0 26 0C33 17.5 20 3 20 3z', class: 'll-gota' }),
    s('path', { d: 'M9.5 29l6.5-8l4 4.5l3.5-4l7 7.5', class: 'll-monte' }));
}
function logoMekvra() {
  return s('svg', { viewBox: '0 0 40 40', class: 'logo-mk', 'aria-hidden': 'true' },
    s('path', { d: 'M6 33V7h6l8 13l8-13h6v26h-6V18l-6 9.5h-4L12 18v15z', class: 'mk-m' }));
}

// ---------- Inicio personal: cada persona ve su día (saludo, cuatro cifras, lo que le espera, su foco y lo último)
interface Pend { t: Kid; d: Kid; chip?: Kid; acc: Kid[] }
interface FeedI { t: number; x: Kid; d?: Kid; c: string }
function miniBarras(vs: number[], color = 'var(--viz-acento)') {
  const mx = Math.max(1, ...vs);
  return h('span', { class: 'mini-barras', 'aria-hidden': 'true' }, vs.map((v, i) => h('i', { style: `height:${Math.max(10, (v / mx) * 100)}%;background:${color};opacity:${i === vs.length - 1 ? 1 : 0.55}` })));
}
function miniSeg(frac: number | null, color = 'var(--viz-acento)') {
  const n = 14, on = frac == null ? 0 : Math.round(Math.max(0, Math.min(1, frac)) * n);
  return h('span', { class: 'mini-seg', 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => h('i', { style: i < on ? `background:${color}` : '' })));
}
function porHora(ts: number[], horas = 8) {
  const ahora = Date.now();
  return Array.from({ length: horas }, (_, i) => { const b = ahora - (horas - 1 - i) * 36e5; return ts.filter((t) => t > b - 36e5 && t <= b).length; });
}
function porDia(ts: [number, number][], dias = 7) {
  const d0 = inicioDia() - (dias - 1) * 864e5;
  return Array.from({ length: dias }, (_, i) => ts.filter(([t]) => t >= d0 + i * 864e5 && t < d0 + (i + 1) * 864e5).reduce((x, [, v]) => x + v, 0));
}
function tIni(etq: string, valor: Kid, sub: Kid, ico: string, viz?: Kid, clase = '') {
  return h('div', { class: `in-card ${clase}` },
    h('div', { class: 'in-cab' }, h('span', { class: 'kpi-ico' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: KPI_ICO[ico] ?? ico }))), h('span', {}, etq)),
    h('div', { class: 'in-fila' }, h('b', {}, valor), viz ?? null),
    h('small', {}, sub));
}
const irBtn = (t: string, vista: string, sec = true) => h('a', { class: `m-btn mini${sec ? ' sec' : ''}`, href: `#${vista}` }, t);
function miEmpleado() {
  const p = D.perfiles.find((x) => x.id === yo);
  return D.empleados.find((e) => e.codigo === p?.empleado || e.id === p?.empleado);
}
function maquinaPropia() {
  const emp = miEmpleado();
  const cod = emp?.puesto || miMaquina;
  return D.maquinas.find((m) => m.codigo === cod) ?? D.maquinas.find((m) => String(cod).startsWith(m.codigo)) ?? D.maquinas.find((m) => m.codigo === 'U311');
}
function eventosFeed(filtro: (e: Fila) => boolean, n = 7): FeedI[] {
  return D.eventos_maquina.filter(filtro).slice(-n).reverse().map((e) => ({ t: Date.parse(e.inicio), x: h('span', {}, h('b', { class: 'mono' }, e.maquina), ` → ${e.estado}`), d: e.causa, c: CLASE[e.estado] ?? '' }));
}
function datosInicio(rol: string) {
  const hoy0 = inicioDia(), ahora = Date.now();
  const maqs = D.maquinas, fallas = maqs.filter((m) => m.estado === 'Falla'), mant = maqs.filter((m) => m.estado === 'Mantenimiento');
  const lotesHoy = D.lotes.filter((l) => Date.parse(l.creado) >= hoy0);
  const porLiberar = D.lotes.filter((l) => ['En proceso', 'Terminado'].includes(l.estado));
  const abiertos = D.pedidos.filter(ABIERTO), atr = abiertos.filter(atrasado);
  const bajos = D.materiales.filter((m) => Number(m.stock) < Number(m.minimo));
  const tarjetas: Kid[] = [], pend: Pend[] = [];
  let foco: { t: string; sub: string; nodo: Kid } = { t: '', sub: '', nodo: null };
  let feed: FeedI[] = [];
  let feedT = 'Lo último en tu área';
  const atenderFalla = (m: Fila) => ({ t: h('span', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre}`), d: `${m.linea} · ${m.causa || 'sin causa'} · hace ${dur(ahora - Date.parse(m.desde))}`, chip: chip('Falla'),
    acc: [puedeAtender(rolVista) ? boton('Atender', () => cambiarEstado(m.codigo, 'Mantenimiento', 'Correctivo'), 'm-btn mini') : null, h('button', { type: 'button', class: 'm-btn mini sec', onclick: () => abrirMaquina(m.codigo) }, 'Ver')] });
  const grupoMES = ['Supervisor', 'Jefe de planta', 'Administrador'];
  if (rol === 'Operario') {
    const m = maquinaPropia()!;
    const t = tiempos(m.codigo, hoy0, ahora);
    const o = D.ordenes.find((x) => x.codigo === m.orden);
    const prod = o ? Math.min(1, Number(o.litros_real ?? 0) / Math.max(1, Number(o.litros_plan))) : null;
    const paros = D.eventos_maquina.filter((e) => e.maquina === m.codigo && e.estado !== 'En marcha' && Date.parse(e.inicio) >= hoy0).length;
    tarjetas.push(
      tIni('Mi máquina', m.estado, `${m.codigo} · ${m.nombre}`, 'engranaje', h('span', { class: `in-estado ${CLASE[m.estado]}` }), m.estado === 'Falla' ? 'malo' : ''),
      tIni('En marcha hoy', dur(t.marcha), `${pct(t.disp)} del tiempo programado`, 'reloj', miniSeg(t.disp, 'var(--viz-pos)')),
      tIni('Paros hoy', String(paros), paros ? 'cambios, limpiezas y fallas' : 'sin paros', 'alerta', miniBarras(porHora(D.eventos_maquina.filter((e) => e.maquina === m.codigo && e.estado !== 'En marcha').map((e) => Date.parse(e.inicio))), 'var(--viz-q)')),
      tIni('Orden en curso', o ? o.codigo : '—', o ? `${o.producto} · ${pct(prod)}` : 'sin orden asignada', 'fabrica', o ? miniSeg(prod) : null));
    if (m.estado === 'Falla') pend.push({ t: 'Tu máquina está en falla', d: `${m.causa || 'causa por confirmar'} · mantenimiento ya recibió el aviso`, chip: chip('Falla'), acc: [h('button', { type: 'button', class: 'm-btn mini', onclick: () => abrirMaquina(m.codigo) }, 'Ver máquina')] });
    D.ordenes.filter((x) => x.estado === 'Liberada' && puestoDe(x.producto) === m.codigo).slice(0, 3).forEach((x) => pend.push({ t: h('span', {}, h('b', { class: 'mono' }, x.codigo), ` · ${x.producto}`), d: `${miles(x.litros_plan)} L · liberada por planeación`, chip: chipOrden('Liberada'), acc: [iniciarOrden(x)] }));
    const emp = miEmpleado(), pmM = planPM(m), tn = turnoDe().nombre;
    const supT = D.empleados.find((e) => /Supervisor/i.test(e.cargo) && e.turno === tn && e.estado === 'Activo');
    const companeros = D.empleados.filter((e) => e.puesto === m.codigo && e.id !== emp?.id && e.estado === 'Activo');
    const puesto = h('dl', { class: 'in-puesto' },
      h('dt', {}, 'Área'), h('dd', {}, `${m.linea} · ${m.etapa}`),
      h('dt', {}, 'Puesto'), h('dd', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre}`),
      h('dt', {}, 'Turno'), h('dd', {}, `${emp?.turno ?? tn}${supT ? ` · supervisa ${supT.nombre}` : ''}`),
      h('dt', {}, 'Compañeros del puesto'), h('dd', {}, companeros.map((e) => `${e.nombre.split(' ')[0]} (${e.turno.toLowerCase()})`).join(', ') || '—'),
      h('dt', {}, 'Próximo preventivo'), h('dd', {}, `${diaCorto(pmM.proximo)} · en ${Math.max(0, Math.ceil(pmM.faltan / 864e5))} d`),
      h('dt', {}, 'Mi certificación'), h('dd', {}, emp ? certificado(emp, m.codigo).t : '—'));
    if (pmM.estado === 'proximo') pend.push({ t: 'Preventivo de tu máquina esta semana', d: `${diaCorto(pmM.proximo)} · mantenimiento la detendrá para ${pmM.tareas[0].toLowerCase()}`, chip: chip('Mantenimiento', 'Plan'), acc: [boton('Ver plan', () => verMaquina(m.codigo), 'm-btn mini sec')] });
    foco = { t: 'Mi puesto', sub: 'Dónde trabajas, tu máquina y quién está contigo en el turno', nodo: h('div', { class: 'in-maq' }, tileMaquina(m), puesto,
      h('div', { class: 'btns' }, irBtn('Abrir mi turno', 'turno', false), boton('Hoja de vida de mi máquina', () => verMaquina(m.codigo), 'm-btn mini sec'))) };
    const hechas: FeedI[] = [
      ...D.ordenes.filter((x) => x.maquina === m.codigo && ['Terminada', 'Cerrada'].includes(x.estado) && Date.parse(x.fin ?? '') >= hoy0)
        .map((x) => ({ t: Date.parse(x.fin), x: h('span', {}, 'Terminaste ', h('b', { class: 'mono' }, x.codigo)), d: `${x.producto} · ${miles(x.litros_real)} L`, c: 'e-marcha' })),
      ...D.lotes.filter((l) => Date.parse(l.creado) >= hoy0 && D.ordenes.some((x) => x.codigo === l.orden && x.maquina === m.codigo))
        .map((l) => ({ t: Date.parse(l.creado), x: h('span', {}, 'Lote ', h('b', { class: 'mono' }, l.codigo)), d: `${miles(l.litros)} L · ${l.estado}`, c: 'f-orden' })),
      ...D.eventos_maquina.filter((e) => e.maquina === m.codigo && Date.parse(e.inicio) >= hoy0 && e.estado !== 'En marcha')
        .map((e) => ({ t: Date.parse(e.inicio), x: h('span', {}, e.estado), d: e.causa, c: CLASE[e.estado] ?? '' })),
    ];
    feed = hechas.sort((x, y) => y.t - x.t).slice(0, 10);
    feedT = 'Hecho hoy en tu máquina';
  } else if (rol === 'Mantenimiento') {
    const t = tiempos(null, hoy0, ahora), t5 = tiempos(null, hoy0 - 4 * 864e5, ahora);
    const mttr = t5.fallas.length ? t5.fallas.reduce((x, y) => x + y, 0) / t5.fallas.length : null;
    tarjetas.push(
      tIni('Fallas abiertas', String(fallas.length), fallas.length ? 'esperan a mantenimiento' : 'ninguna máquina en falla', 'alerta', miniBarras(porHora(D.eventos_maquina.filter((e) => e.estado === 'Falla').map((e) => Date.parse(e.inicio))), 'var(--viz-perdida)'), fallas.length ? 'malo' : ''),
      tIni('En mantenimiento', String(mant.length), mant.map((m) => m.codigo).join(', ') || 'ninguna ahora', 'engranaje'),
      tIni('Tiempo de reparación', mttr == null ? '—' : dur(mttr), 'promedio · 5 días', 'reloj'),
      tIni('Disponibilidad hoy', pct(t.disp), 'toda la planta', 'check', miniSeg(t.disp, 'var(--viz-pos)')));
    fallas.forEach((m) => pend.push(atenderFalla(m)));
    mant.forEach((m) => pend.push({ t: h('span', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre}`), d: `${m.causa} · hace ${dur(ahora - Date.parse(m.desde))}`, chip: chip('Mantenimiento'), acc: [boton('Reparada · arrancar', () => cambiarEstado(m.codigo, 'En marcha', 'Producción'), 'm-btn mini')] }));
    const causas = Object.entries(t.causa).filter(([k]) => !/Fin de turno|Sin orden/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 5);
    foco = { t: 'Tiempo perdido hoy', sub: 'Por causa, en toda la planta', nodo: barras(causas.map(([k, v]) => [k, v] as [string, number]), (v) => dur(v), 'var(--viz-perdida)') };
    feed = eventosFeed((e) => ['Falla', 'Mantenimiento'].includes(e.estado));
  } else if (rol === 'Calidad') {
    const cs = D.calidad.filter((x) => Date.parse(x.creado) >= ahora - 30 * 864e5);
    const ap = cs.length ? cs.filter((x) => x.resultado === 'Aprobado').length / cs.length : null;
    const retHoy = lotesHoy.filter((l) => l.estado === 'Retenido').length;
    tarjetas.push(
      tIni('Lotes por liberar', String(porLiberar.length), 'esperan tu disposición', 'check', null, porLiberar.length ? 'aviso' : ''),
      tIni('Controles hoy', String(D.calidad.filter((x) => Date.parse(x.creado) >= hoy0).length), 'últimas 8 horas', 'fabrica', miniBarras(porHora(D.calidad.map((x) => Date.parse(x.creado))))),
      tIni('Aprobación', pct(ap), 'de los controles · 30 días', 'check', miniSeg(ap, 'var(--viz-pos)')),
      tIni('Retenidos hoy', String(retHoy), retHoy ? 'fuera de especificación' : 'ninguno', 'alerta', null, retHoy ? 'malo' : ''));
    porLiberar.slice(0, 6).forEach((l) => pend.push({ t: h('span', {}, h('b', { class: 'mono' }, l.codigo), ` · ${l.producto}`), d: `${miles(l.litros)} L · ${D.calidad.filter((x) => x.lote === l.codigo).length} controles cargados`, chip: chipLote(l.estado),
      acc: [boton('Liberar', () => disponer(l, 'Liberado'), 'm-btn mini'), boton('Retener', () => disponer(l, 'Retenido'), 'm-btn mini sec')] }));
    const rec = D.recepciones.filter((r) => Date.parse(r.creado) >= hoy0);
    foco = { t: 'Leche recibida hoy', sub: `${rec.length} cisternas · acidez y antibióticos`, nodo: rec.length ? h('ul', { class: 'in-lista' }, rec.slice(0, 6).map((r) => h('li', {}, h('span', {}, h('b', { class: 'mono' }, r.codigo), h('small', {}, r.proveedor)), h('span', { class: 'mono' }, `${miles(r.litros)} L`), chipPedido(r.estado === 'Aceptada' ? 'Recibida' : 'Anulado', r.estado)))) : vacio('Aún no llegan cisternas hoy.') };
    feed = D.calidad.slice(0, 7).map((q) => ({ t: Date.parse(q.creado), x: h('span', {}, h('b', { class: 'mono' }, q.lote), ` · ${q.prueba}`), d: `${q.valor ?? ''} · ${q.resultado}`, c: q.resultado === 'Aprobado' ? 'e-marcha' : 'e-falla' }));
  } else if (grupoMES.includes(rol) && (rol !== 'Administrador' || modulo === 'mes')) {
    const enMarcha = maqs.filter((m) => m.estado === 'En marcha').length;
    const litrosHoy = lotesHoy.reduce((x, l) => x + Number(l.litros), 0);
    const meta = P('meta_dia') * ((ahora - hoy0) / 864e5);
    tarjetas.push(
      tIni('Máquinas en marcha', `${enMarcha}/${maqs.length}`, fallas.length ? `${fallas.length} en falla` : 'sin fallas abiertas', 'engranaje', miniSeg(enMarcha / Math.max(1, maqs.length), 'var(--viz-pos)'), fallas.length ? 'malo' : ''),
      tIni('Producción hoy', `${miles(litrosHoy)} L`, meta ? `${pct(litrosHoy / meta)} de la meta a esta hora` : 'en lotes registrados', 'fabrica', miniBarras(porHora(lotesHoy.map((l) => Date.parse(l.creado))))),
      tIni('Lotes por liberar', String(porLiberar.length), 'esperan a calidad', 'check'),
      tIni('Personal del turno', String(D.empleados.filter((e) => e.turno === turnoDe().nombre && e.estado === 'Activo').length), `turno ${turnoDe().nombre.toLowerCase()}`, 'personas'));
    fallas.forEach((m) => pend.push(atenderFalla(m)));
    D.ordenes.filter((o) => o.estado === 'Liberada').slice(0, 4).forEach((o) => pend.push({ t: h('span', {}, h('b', { class: 'mono' }, o.codigo), ` · ${o.producto}`), d: `${o.linea} · ${miles(o.litros_plan)} L · lista para iniciar`, chip: chipOrden('Liberada'), acc: [iniciarOrden(o)] }));
    foco = { t: 'Líneas ahora', sub: 'Producción del día frente a la capacidad', nodo: h('ul', { class: 'in-lineas' }, LINEAS.map((ln) => {
      const lt = lotesHoy.filter((l) => l.linea === ln).reduce((x, l) => x + Number(l.litros), 0);
      const mm = maqs.filter((m) => m.linea === ln);
      return h('li', { style: `--c:${COLOR_LINEA[ln]}` }, h('span', {}, h('b', {}, ln), h('small', {}, `${mm.filter((m) => m.estado === 'En marcha').length}/${mm.length} en marcha`)),
        miniSeg(lt / (CAPACIDAD[ln] ?? 1), COLOR_LINEA[ln]), h('span', { class: 'mono' }, `${miles(lt)} L`));
    })) };
    feed = eventosFeed(() => true);
  } else if (rol === 'Comercial') {
    const recib = abiertos.filter((p) => p.estado === 'Recibido'), listos = abiertos.filter((p) => p.estado === 'Listo para despacho');
    const hoy = hoyISO();
    tarjetas.push(
      tIni('Pedidos abiertos', String(abiertos.length), cop(abiertos.reduce((x, p) => x + Number(p.valor), 0)) + ' por entregar', 'pedido', miniBarras(porDia(D.pedidos.map((p) => [Date.parse(p.creado), 1])))),
      tIni('Por confirmar', String(recib.length), 'recibidos de clientes', 'reloj', null, recib.length ? 'aviso' : ''),
      tIni('Listos para despacho', String(listos.length), 'reservados en bodega', 'caja'),
      tIni('Atrasados', String(atr.length), atr.length ? 'fecha de entrega vencida' : 'todo a tiempo', 'alerta', null, atr.length ? 'malo' : ''));
    [...new Set([...atr, ...recib, ...listos])].slice(0, 7).forEach((p) => pend.push({ t: h('span', {}, h('b', {}, cliente(p.cliente)), h('span', { class: 'mono' }, ` ${p.codigo}`)), d: `${presentacion(p.presentacion)} × ${miles(p.cajas)} · entrega ${fechaCorta(p.entrega)}`, chip: chipPedido(p.estado), acc: [irBtn('Abrir', 'pedidos')] }));
    const ent = abiertos.filter((p) => p.entrega === hoy);
    foco = { t: 'Entregas de hoy', sub: `${ent.length} pedidos con entrega hoy`, nodo: ent.length ? h('ul', { class: 'in-lista' }, ent.slice(0, 6).map((p) => h('li', {}, h('span', {}, h('b', {}, cliente(p.cliente)), h('small', {}, presentacion(p.presentacion))), h('span', { class: 'mono' }, `${miles(p.litros)} L`), chipPedido(p.estado)))) : vacio('No hay entregas pendientes para hoy.') };
    feed = D.pedidos.slice().sort((x, y) => Date.parse(y.actualizado) - Date.parse(x.actualizado)).slice(0, 7).map((p) => ({ t: Date.parse(p.actualizado), x: h('span', {}, h('b', {}, cliente(p.cliente)), ` · ${p.estado}`), d: p.codigo, c: 'f-orden' }));
  } else if (rol === 'Planeación') {
    const lib = D.ordenes.filter((o) => o.estado === 'Liberada'), ej = D.ordenes.filter((o) => o.estado === 'En ejecución');
    const enProd = abiertos.filter((p) => p.estado === 'En producción');
    const litrosHoy = lotesHoy.reduce((x, l) => x + Number(l.litros), 0), cap = Object.values(CAPACIDAD).reduce((x, y) => x + y, 0);
    tarjetas.push(
      tIni('Órdenes liberadas', String(lib.length), 'enviadas al MES, sin iniciar', 'pedido'),
      tIni('En ejecución', String(ej.length), 'corriendo en planta', 'fabrica', miniSeg(ej.length / Math.max(1, ej.length + lib.length))),
      tIni('Pedidos en producción', String(enProd.length), 'esperan su orden de producción', 'reloj'),
      tIni('Capacidad usada hoy', pct(litrosHoy / cap), `${miles(litrosHoy)} de ${miles(cap)} L`, 'check', miniSeg(litrosHoy / cap, 'var(--viz-pos)')));
    enProd.slice(0, 6).forEach((p) => pend.push({ t: h('span', {}, h('b', {}, cliente(p.cliente)), h('span', { class: 'mono' }, ` ${p.codigo}`)), d: `${presentacion(p.presentacion)} · ${miles(p.litros)} L · entrega ${fechaCorta(p.entrega)}`, chip: chipPedido(p.estado), acc: [irBtn('Planear', 'planeacion', false)] }));
    foco = { t: 'Capacidad por línea', sub: 'Litros de hoy frente a la capacidad diaria', nodo: h('ul', { class: 'in-lineas' }, LINEAS.map((ln) => {
      const lt = lotesHoy.filter((l) => l.linea === ln).reduce((x, l) => x + Number(l.litros), 0);
      return h('li', { style: `--c:${COLOR_LINEA[ln]}` }, h('span', {}, h('b', {}, ln), h('small', {}, `capacidad ${miles(CAPACIDAD[ln])} L/día`)), miniSeg(lt / CAPACIDAD[ln], COLOR_LINEA[ln]), h('span', { class: 'mono' }, pct(lt / CAPACIDAD[ln])));
    })) };
    feed = D.integracion.filter((x) => /Schedule|Performance/.test(x.mensaje)).slice(0, 7).map((x) => ({ t: Date.parse(x.creado), x: h('span', {}, x.sentido === 'ERP → MES' ? 'Orden enviada a la planta' : 'Producción reportada por la planta'), d: x.resumen, c: x.sentido === 'ERP → MES' ? 'e-limpieza' : 'e-marcha' }));
  } else if (rol === 'Compras') {
    const oc = D.compras.filter((x) => ['Solicitada', 'Aprobada'].includes(x.estado));
    const rec = D.recepciones.filter((r) => Date.parse(r.creado) >= hoy0);
    const rech = D.recepciones.filter((r) => r.estado === 'Rechazada' && Date.parse(r.creado) >= ahora - 15 * 864e5).length;
    tarjetas.push(
      tIni('Bajo el mínimo', String(bajos.length), bajos.length ? 'materiales por reponer' : 'todo sobre el mínimo', 'caja', null, bajos.length ? 'aviso' : ''),
      tIni('Órdenes de compra', String(oc.length), 'solicitadas o aprobadas', 'pedido'),
      tIni('Leche recibida hoy', `${miles(rec.filter((r) => r.estado === 'Aceptada').reduce((x, r) => x + Number(r.litros), 0))} L`, `${rec.length} cisternas`, 'gota', miniBarras(porDia(D.recepciones.map((r) => [Date.parse(r.creado), Number(r.litros)])))),
      tIni('Cisternas rechazadas', String(rech), 'últimos 15 días', 'alerta', null, rech ? 'malo' : ''));
    bajos.filter((m) => m.codigo !== 'MP-LC').slice(0, 4).forEach((m) => pend.push({ t: String(m.nombre).split(' · ').pop(), d: `${miles(Number(m.stock))} de un mínimo de ${miles(Number(m.minimo))} · ${m.codigo}`, chip: h('span', { class: 'pill aviso' }, 'Bajo el mínimo'), acc: [irBtn('Comprar', 'compras', false)] }));
    oc.filter((x) => x.estado === 'Solicitada').slice(0, 3).forEach((x) => pend.push({ t: h('span', { class: 'mono' }, x.codigo), d: `${proveedor(x.proveedor)} · ${cop(x.valor)}`, chip: chipPedido(x.estado), acc: [irBtn('Revisar', 'compras')] }));
    foco = { t: 'Materias primas', sub: 'Existencias frente al mínimo', nodo: stockLista(D.materiales.filter((m) => m.tipo === 'Materia prima').slice(0, 6)) };
    feed = D.recepciones.slice(0, 7).map((r) => ({ t: Date.parse(r.creado), x: h('span', {}, h('b', { class: 'mono' }, r.codigo), ` · ${r.proveedor}`), d: `${miles(r.litros)} L · ${r.estado}`, c: r.estado === 'Aceptada' ? 'e-marcha' : 'e-falla' }));
  } else if (rol === 'Talento humano') {
    const act = D.empleados.filter((e) => e.estado === 'Activo');
    const nov = D.empleados.filter((e) => ['Vacaciones', 'Incapacidad'].includes(e.estado));
    const vencidas = D.competencias.filter((x) => certEstado(x.vence).c !== 'ok').sort((x, y) => String(x.vence).localeCompare(String(y.vence)));
    tarjetas.push(
      tIni('Personal activo', String(act.length), `${D.empleados.length} en nómina`, 'personas', miniSeg(act.length / Math.max(1, D.empleados.length), 'var(--viz-pos)')),
      tIni('En el turno ahora', String(act.filter((e) => e.turno === turnoDe().nombre).length), `turno ${turnoDe().nombre.toLowerCase()}`, 'reloj'),
      tIni('Novedades', String(nov.length), 'vacaciones o incapacidad', 'personas'),
      tIni('Certificaciones', String(vencidas.length), 'vencidas o por vencer en 30 días', 'alerta', null, vencidas.length ? 'aviso' : ''));
    vencidas.slice(0, 6).forEach((x) => { const e = D.empleados.find((y) => y.id === x.empleado); const st = certEstado(x.vence); pend.push({ t: e?.nombre ?? '—', d: `${x.competencia} · ${e?.cargo ?? ''}`, chip: chipPedido(st.e, st.t), acc: [irBtn('Ver ficha', 'personal')] }); });
    const areas: Record<string, number> = {};
    act.forEach((e) => (areas[e.area] = (areas[e.area] ?? 0) + 1));
    foco = { t: 'Personas por área', sub: 'Personal activo', nodo: barras(Object.entries(areas).sort((x, y) => y[1] - x[1]).slice(0, 7), (v) => String(v), undefined, false) };
    feed = D.integracion.filter((x) => x.mensaje === 'Personnel').slice(0, 7).map((x) => ({ t: Date.parse(x.creado), x: h('span', {}, 'Cambio de personal enviado a la planta'), d: x.resumen, c: 'e-limpieza' }));
    if (!feed.length) feed = nov.slice(0, 6).map((e) => ({ t: ahora, x: e.nombre, d: e.estado, c: 'e-cambio' }));
  } else if (rol === 'Gerencia' || rol === 'Finanzas') {
    // Nivel 4: el día del negocio por excepción (lo que se sale de lo normal y lo que espera su aprobación), sin señales de planta
    const fact = D.pedidos.filter((p) => p.estado === 'Facturado');
    const ventasHoy = fact.filter((p) => Date.parse(p.actualizado) >= hoy0).reduce((x, p) => x + Number(p.valor), 0);
    const e5 = economia(hoy0 - 4 * 864e5, ahora);
    const desp = D.pedidos.filter((p) => p.despachado && Date.parse(p.despachado) >= hoy0 - 6 * 864e5);
    const aTiempo = desp.length ? desp.filter((p) => diaLocal(p.despachado) <= p.entrega).length / desp.length : null;
    const porAprobar = D.compras.filter((x) => x.estado === 'Solicitada');
    tarjetas.push(
      tIni('Ventas de hoy', cop(ventasHoy), 'facturado hasta ahora', 'dinero', miniBarras(porDia(fact.map((p) => [Date.parse(p.actualizado), Number(p.valor)])))),
      tIni('Margen · 5 días', cop(e5.margen), `${pct(e5.ingresos ? e5.margen / e5.ingresos : null)} de las ventas`, 'margen', miniSeg(e5.ingresos ? e5.margen / e5.ingresos : null, 'var(--viz-pos)')),
      tIni('Entregas a tiempo', pct(aTiempo), `${desp.length} despachos · 7 días`, 'check', miniSeg(aTiempo, 'var(--viz-pos)'), aTiempo != null && aTiempo < 0.9 ? 'aviso' : ''),
      tIni('Pedidos atrasados', String(atr.length), atr.length ? 'fecha de entrega vencida' : 'todo a tiempo', 'alerta', null, atr.length ? 'malo' : ''));
    porAprobar.slice(0, 4).forEach((x) => { const m = D.materiales.find((y) => y.codigo === x.material); pend.push({ t: h('span', {}, 'Compra por aprobar · ', h('b', {}, String(m?.nombre ?? x.material).split(' · ').pop())), d: `${proveedor(x.proveedor)} · ${cop(Number(x.valor))}`, chip: chipPedido(x.estado), acc: [boton('Aprobar', () => guardar(sb!.from('compras').update({ estado: 'Aprobada' }).eq('id', x.id), `${x.codigo}: aprobada.`, 'compras', 'materiales', 'movimientos'), 'm-btn mini'), irBtn('Ver', 'compras')] }); });
    atr.slice(0, 4).forEach((p) => pend.push({ t: h('span', {}, 'Pedido atrasado · ', h('b', {}, cliente(p.cliente))), d: `entrega pactada ${fechaCorta(p.entrega)} · ${cop(p.valor)} · ${p.estado.toLowerCase()}`, chip: chipPedido(p.estado), acc: [irBtn('Ver', 'pedidos')] }));
    const d0 = inicioDia() - 6 * 864e5;
    foco = { t: 'Ventas de la semana', sub: 'Facturado por día y línea', nodo: h('div', {}, barrasDia(Array.from({ length: 7 }, (_, i) => {
      const x0 = d0 + i * 864e5;
      const xs = fact.filter((p) => Date.parse(p.actualizado) >= x0 && Date.parse(p.actualizado) < x0 + 864e5);
      return { x0, partes: LINEAS.map((l) => [l, xs.filter((p) => lineaDe(p.producto) === l).reduce((s2, p) => s2 + Number(p.valor), 0)] as [string, number]) };
    }), cop), leyendaLineas()) };
    const VERBO: Record<string, string> = { Recibido: 'Pedido recibido', Confirmado: 'Pedido confirmado', 'En producción': 'Pedido en producción', 'Listo para despacho': 'Pedido listo', Despachado: 'Pedido despachado', Facturado: 'Factura emitida', Anulado: 'Pedido anulado' };
    feed = [
      ...D.pedidos.map((p) => ({ t: Date.parse(p.actualizado), x: h('span', {}, `${VERBO[p.estado] ?? p.estado} · `, h('b', {}, cliente(p.cliente))), d: `${presentacion(p.presentacion)} · ${cop(p.valor)}`, c: p.estado === 'Facturado' ? 'e-marcha' : p.estado === 'Anulado' ? 'e-falla' : 'f-orden' })),
      ...D.compras.filter((x) => x.estado !== 'Solicitada').map((x) => ({ t: Date.parse(x.actualizado), x: h('span', {}, x.estado === 'Recibida' ? 'Compra recibida en bodega · ' : 'Compra aprobada · ', h('b', {}, proveedor(x.proveedor))), d: cop(Number(x.valor)), c: 'e-limpieza' })),
    ].filter((f) => Number.isFinite(f.t)).sort((x, y) => y.t - x.t).slice(0, 8);
    feedT = 'Movimientos del negocio';
  } else {
    // Administrador en el ERP
    const fact = D.pedidos.filter((p) => p.estado === 'Facturado');
    const ventasHoy = fact.filter((p) => Date.parse(p.actualizado) >= hoy0).reduce((x, p) => x + Number(p.valor), 0);
    const e5 = economia(hoy0 - 4 * 864e5, ahora);
    const inv = D.materiales.reduce((x, m) => x + Number(m.stock) * Number(m.costo), 0);
    tarjetas.push(
      tIni('Ventas de hoy', cop(ventasHoy), 'facturado hasta ahora', 'dinero', miniBarras(porDia(fact.map((p) => [Date.parse(p.actualizado), Number(p.valor)])))),
      tIni('Margen · 5 días', cop(e5.margen), `${pct(e5.ingresos ? e5.margen / e5.ingresos : null)} de las ventas`, 'margen', miniSeg(e5.ingresos ? e5.margen / e5.ingresos : null, 'var(--viz-pos)')),
      tIni('Pedidos atrasados', String(atr.length), atr.length ? 'fecha de entrega vencida' : 'todo a tiempo', 'alerta', null, atr.length ? 'malo' : ''),
      tIni('Inventario', cop(inv), bajos.length ? `${bajos.length} bajo el mínimo` : 'todo sobre el mínimo', 'caja'));
    atr.slice(0, 3).forEach((p) => pend.push({ t: h('span', {}, h('b', {}, cliente(p.cliente)), h('span', { class: 'mono' }, ` ${p.codigo}`)), d: `entrega ${fechaCorta(p.entrega)} · ${cop(p.valor)}`, chip: chipPedido(p.estado), acc: [irBtn('Ver', 'pedidos')] }));
    bajos.slice(0, 3).forEach((m) => pend.push({ t: String(m.nombre).split(' · ').pop(), d: `${miles(Number(m.stock))} de un mínimo de ${miles(Number(m.minimo))}`, chip: h('span', { class: 'pill aviso' }, 'Bajo el mínimo'), acc: [irBtn('Inventario', 'inventario')] }));
    fallas.slice(0, 2).forEach((m) => pend.push({ t: h('span', {}, h('b', { class: 'mono' }, m.codigo), ` ${m.nombre} en falla`), d: `${m.linea} · mantenimiento ya fue avisado`, chip: chip('Falla'), acc: [] }));
    const d0 = inicioDia() - 6 * 864e5;
    foco = { t: 'Ventas de la semana', sub: 'Facturado por día y línea', nodo: h('div', {}, barrasDia(Array.from({ length: 7 }, (_, i) => {
      const x0 = d0 + i * 864e5;
      const xs = fact.filter((p) => Date.parse(p.actualizado) >= x0 && Date.parse(p.actualizado) < x0 + 864e5);
      return { x0, partes: LINEAS.map((l) => [l, xs.filter((p) => lineaDe(p.producto) === l).reduce((s2, p) => s2 + Number(p.valor), 0)] as [string, number]) };
    }), cop), leyendaLineas()) };
    feed = D.integracion.slice(0, 7).map((x) => ({ t: Date.parse(x.creado), x: h('span', { class: 'mono' }, x.mensaje), d: x.resumen, c: x.sentido === 'ERP → MES' ? 'e-limpieza' : 'e-marcha' }));
  }
  return { tarjetas, pend, foco, feed, feedT };
}
let pendInicio = 0;
const vInicio: Vista = {
  id: 'inicio', mod: 'mes', titulo: 'Inicio', grupo: 'Mi día', roles: [...ROLES],
  montar(c) {
    // el gemelo es de planta: lo ven el administrador, el jefe de planta y supervisión, nunca los cargos del negocio (también al «ver como»)
    const verEquipo = ['Administrador', 'Jefe de planta', 'Supervisor'].includes(rolVista);
    if (verEquipo) conectarGemelo();
    c.append(h('div', { class: 'inicio' },
      verEquipo ? h('section', { class: 'm-card in-equipo' }, h('div', { class: 'in-equipo-cab' }, h('h3', { class: 'card-t' }, 'Gemelo digital · conexión del equipo')), panelEquipo(true)) : null,
      h('div', { class: 'in-cards', 'data-in-cards': '' }),
      h('div', { class: 'in-medio' },
        h('section', { class: 'm-card in-foco', 'data-in-foco': '' }),
        h('section', { class: 'm-card in-pend', 'data-in-pend': '' })),
      h('section', { class: 'm-card in-feed', 'data-in-feed': '' })));
  },
  refrescar() {
    const c = cont;
    const { tarjetas, pend, foco, feed, feedT } = datosInicio(rolVista);
    pendInicio = pend.length;
    pintarAlertas();
    c.querySelector('[data-in-cards]')!.replaceChildren(...tarjetas);
    c.querySelector('[data-in-foco]')!.replaceChildren(h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, foco.t), h('p', { class: 'card-s' }, foco.sub))), foco.nodo ?? vacio('Sin datos.'));
    c.querySelector('[data-in-pend]')!.replaceChildren(
      h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, 'Te espera'), h('p', { class: 'card-s' }, pend.length ? `${pend.length} ${pend.length === 1 ? 'cosa' : 'cosas'} por resolver` : 'Nada pendiente por ahora')), h('span', { class: 'in-n mono' }, String(pend.length))),
      pend.length ? h('ul', { class: 'in-pend-l' }, pend.slice(0, 7).map((x) => h('li', {}, h('div', { class: 'ip-txt' }, h('div', { class: 'ip-t' }, x.t, x.chip ?? null), h('small', {}, x.d)), x.acc.length ? h('div', { class: 'ip-acc' }, ...x.acc) : null)))
        : h('div', { class: 'in-vacio' }, h('span', { class: 'in-check' }, '✓'), h('b', {}, 'Todo al día'), h('small', {}, 'Cuando algo necesite de ti aparecerá aquí.')));
    c.querySelector('[data-in-feed]')!.replaceChildren(
      h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, feedT), h('p', { class: 'card-s' }, 'Se actualiza en tiempo real'))),
      feed.length ? h('ol', { class: 'in-feed-l' }, feed.map((f) => h('li', { class: f.c }, h('span', { class: 'mono' }, Number.isFinite(f.t) ? hora(f.t) : ''), h('i', {}), h('span', {}, f.x, f.d ? h('small', {}, f.d) : null)))) : vacio('Sin movimientos todavía.'));
  },
};

// ---------- Gemelo digital en vivo: señales del PLC de la línea de yogurts por MQTT (solo lectura)
// Fuente: «Comunicación MQTT por Node-RED: gemelo digital MEVKRA» (01/12). El portátil 1 (NX + Logix Emulate + Node-RED)
// publica 123 tags retenidos en MEVKRA/NX/<tag>; el robot en MEVKRA/ABB/# y APM_ROBOT/#. El portal solo se suscribe: nunca publica.
const BROKER_GEMELO = 'wss://broker.hivemq.com:8884/mqtt'; // mismo broker que ws://mqtt-dashboard.com:8000/mqtt, con TLS para la página https
const GM_BANDAS = ['Llenadora', 'B311', 'Indice', 'BC311', 'BC312', 'BC313', 'Producto_U312', 'Producto_U313'];
const GM_SENSORES = ['Sensor_Entrada_B311', 'Sensor_Acumulacion_U311', 'Sensor_Cola_2_U311', 'Sensor_Cola_1_U311', 'Sensor_Grupo_Completo_U311', 'Sensor_Grupo_Medio_U311', 'Sensor_Grupo_En_Tope_U311', 'Grupo_Listo_U311',
  'Sensor_Caja_Formada_B_U311', 'Sensor_Caja_Formada_A_U311', 'Sensor_Zona_Llenado_U311', 'Sensor_Paso_Cerradora_U311', 'Sensor_Caja_En_Cerradora_U311', 'Sensor_Caja_En_Cerradora_2_U311', 'Retiro_Activo_U311', 'Retiro_2_Activo_U311',
  'Sensor_Caja_En_Etiquetadora_U311', 'Sensor_Caja_En_Etiquetadora_U312', 'Sensor_Caja_En_Etiquetadora_U313', 'Sensor_Salida_U312', 'Sensor_Llegada_U312', 'Sensor_Salida_U313', 'Sensor_Llegada_U313', 'Cerradora_Ocupada_U311',
  'Sensor_Robot_U311', 'Sensor_Robot_U312', 'Sensor_Robot_U313'];
const GM_ACTUADORES = ['Llenadora_Formar_Vasos', 'Llenadora_Entregar_Plantillas', 'Ventosas_Vacio', 'Formadora_Formar_Caja', 'Cerradora_Retirar_Caja_Abierta', 'Cerradora_Entregar_Caja_Cerrada', 'Cerradora_2_Retirar_Caja_Abierta',
  'Cerradora_2_Entregar_Caja_Cerrada', 'Etiquetadora_311_Aplicar', 'Etiquetadora_312_Aplicar', 'Etiquetadora_313_Aplicar', 'Soltar_Botella_U312', 'Entregar_Caja_U312', 'Soltar_Pote_U313', 'Entregar_Caja_U313'];
const GM_PASOS = ['Paso_Llenadora', 'Paso_Ventosas', 'Paso_Cajas', 'Paso_Cerradora', 'Paso_Cerradora_2', 'Paso_U312', 'Paso_U313'];
const GM_SEGURIDAD: [string, boolean][] = [['Puerta_Llenadora_Cerrada', true], ['Puerta_Encajonadora_Cerrada', true], ['Puerta_Cerradoras_Cerrada', true], ['Paro_Emergencia', false], ['Guardas_OK', true], ['Disparo_Seguridad', false], ['Seguridad_OK', true]];
const GM_EJES = ['Disco_Grados', 'Cabezal_Llenado_Posicion', 'Cabezal_Tapas_Posicion', 'Cabezal_Sellado_Posicion', 'Elevador_Posicion', 'Empujador_Posicion', 'Cabezal_Z_Posicion', 'Carro_X_Posicion', 'Cabezal_B_Posicion', 'Expulsor_Posicion', 'Cabezal_U313_Posicion'];
const GM_ROBOT: [string, number, number][] = [['Robot_J1_NX', -180, 180], ['Robot_J2_NX', -42, 85], ['Robot_J3_NX', -20, 120], ['Robot_J6_NX', -300, 300]];
const GM_PROC = new Map<string, { d: Record<string, any>; t: number; r: boolean; hist: Record<string, number[]> }>();
const GM = { cli: null as any, estado: 'desconectado', err: '', v: new Map<string, { v: string; t: number; r: boolean }>(), log: [] as { t: number; k: string; v: string; r: boolean }[], n: 0, t0: 0, filtro: '', pintarT: 0 };

// Órdenes que manda el SCADA de Daniel (sección «MANDO» del Node-RED de Pablo): tópico, nombre, tipo y el tag del PLC que confirma.
const SCADA_MANDOS: [string, string, 'pulso' | 'num' | 'puerta' | 'paro' | 'linea', string][] = [
  ['Boton_Arranque', 'Arranque', 'pulso', 'Produciendo'], ['Boton_Paro', 'Paro', 'pulso', 'Produciendo'], ['Boton_Reposo', 'Reposo', 'pulso', ''],
  ['Receta_Cajas_Hora', 'Receta (cajas/h)', 'num', 'Receta_Activa'],
  ['Banda_Llenadora_Velocidad_Consigna', 'Velocidad banda llenadora', 'num', 'Banda_Llenadora_Velocidad'],
  ['Banda_Indice_Velocidad_Consigna', 'Velocidad banda índice', 'num', 'Banda_Indice_Velocidad'],
  ['Banda_BC311_Velocidad_Consigna', 'Velocidad BC311', 'num', 'Banda_BC311_Velocidad'],
  ['Banda_BC312_Velocidad_Consigna', 'Velocidad BC312', 'num', 'Banda_BC312_Velocidad'],
  ['Banda_BC313_Velocidad_Consigna', 'Velocidad BC313', 'num', 'Banda_BC313_Velocidad'],
  ['Banda_Producto_U312_Velocidad_Consigna', 'Velocidad banda botellas', 'num', 'Banda_Producto_U312_Velocidad'],
  ['Banda_Producto_U313_Velocidad_Consigna', 'Velocidad banda potes', 'num', 'Banda_Producto_U313_Velocidad'],
  ['Puerta_Llenadora_Cerrada_Consigna', 'Guarda llenadora', 'puerta', 'Puerta_Llenadora_Cerrada'],
  ['Puerta_Encajonadora_Cerrada_Consigna', 'Guarda encajonadora', 'puerta', 'Puerta_Encajonadora_Cerrada'],
  ['Puerta_Cerradoras_Cerrada_Consigna', 'Guarda cerradoras', 'puerta', 'Puerta_Cerradoras_Cerrada'],
  ['Paro_Emergencia_Consigna', 'Paro de emergencia', 'paro', 'Paro_Emergencia'],
  ['Linea_U311_Elegida', 'Línea U311 (vasos)', 'linea', ''], ['Linea_U312_Elegida', 'Línea U312 (botellas)', 'linea', ''], ['Linea_U313_Elegida', 'Línea U313 (potes)', 'linea', ''],
];
const ORDEN_DE = new Map(SCADA_MANDOS.map((x) => [`MEVKRA/NX/${x[0]}`, x]));
const GM_ORDENES: { t: number; k: string; v: string }[] = [];
const esOrdenScada = (k: string) => ORDEN_DE.has(k) || k === 'MEVKRA/ABB/Comando' || (k.startsWith('MEVKRA/SCADA/') && !/\/(Latido|Estado|Turno|OEE)$/.test(k));
function ordenTexto(k: string, v: string) {
  const x = ORDEN_DE.get(k);
  const si = v === '1' || v === 'true';
  if (!x) return v;
  return x[2] === 'pulso' ? (si ? 'oprimido' : 'soltado') : x[2] === 'puerta' ? (si ? 'cerrar' : 'abrir') : x[2] === 'paro' ? (si ? 'activar' : 'liberar') : x[2] === 'linea' ? (si ? 'elegida' : 'no elegida') : `${miles(Number(v))}${/Velocidad/.test(x[0]) ? ' mm/s' : ''}`;
}
function ordenConfirma(k: string, v: string): boolean | null {
  const x = ORDEN_DE.get(k);
  if (!x || !x[3]) return null;
  const real = gmV(x[3])?.v;
  if (real == null) return null;
  if (x[2] === 'num') return Number(real) === Number(v);
  if (x[0] === 'Boton_Arranque') return gmB('Produciendo');
  if (x[0] === 'Boton_Paro') return !gmB('Produciendo');
  return (real === '1' || real === 'true') === (v === '1' || v === 'true');
}
const GM_OEE: { t: number; oee: number }[] = []; // historial del OEE del SCADA en esta sesión (uno cada 10 s)
const GM_CAMBIO = new Map<string, number>(); // cuándo cambió por última vez cada tópico (en vivo)
const gmNombre = (t: string) => t.replace(/^Sensor_|^Banda_/, '').replace(/_/g, ' ');
const gmV = (tag: string) => GM.v.get(`MEVKRA/NX/${tag}`);
const gmB = (tag: string) => { const x = gmV(tag)?.v; return x === '1' || x === 'true'; };
const gmN = (tag: string) => { const x = Number(gmV(tag)?.v); return Number.isFinite(x) ? x : null; };
// Un mensaje del gemelo, venga del broker en vivo o de la reproducción de una corrida grabada.
function gmEntrada(k: string, v: string, r: boolean) {
  const t = Date.now();
  if (!r && GM.v.get(k)?.v !== v) GM_CAMBIO.set(k, t);
  if (!r && esOrdenScada(k)) { GM_ORDENES.unshift({ t, k, v }); if (GM_ORDENES.length > 40) GM_ORDENES.length = 40; }
  if (GR_ACTUAL && !GM_REP.on && grRegistrar(GR_ACTUAL, k, v, t, r)) grSucio = true;   // la reproducción no entra al registro
  GM.v.set(k, { v, t, r });
  if (k === 'MEVKRA/SCADA/OEE') { const o = leerOee(v)?.oee; if (o != null) { GM_OEE.push({ t, oee: o }); if (GM_OEE.length > 90) GM_OEE.shift(); } }
  if (/^MEVKRA\/(TRONCO|YOGUR)\//.test(k)) {
    try {
      const d = JSON.parse(v);
      if (d && typeof d === 'object') {
        const clave = k.startsWith('MEVKRA/YOGUR/') ? `${k}#${d.producto ?? '—'}` : k;   // un fermentador por producto (YN, YF, YG)
        const x = GM_PROC.get(clave) ?? { d: {}, t: 0, r, hist: {} };
        x.d = d; x.t = t; x.r = r;
        Object.entries(d).forEach(([c, val]) => { const n = Number(val); if (typeof val !== 'boolean' && Number.isFinite(n)) { (x.hist[c] ??= []).push(n); if (x.hist[c].length > 120) x.hist[c].shift(); } });
        GM_PROC.set(clave, x);
      }
    } catch { /* no es JSON */ }
  }
  GM.log.unshift({ t, k, v, r });
  if (GM.log.length > 80) GM.log.length = 80;
  GM.n++;
  pedirGemelo();
}
// Reproducción de la corrida del 7 de diciembre de 2026: los mensajes reales que el equipo publicó en el broker
// (Pablo, David, Daniel y Luis) durante 12 minutos, grabados tal como llegaron y vueltos a pasar a la misma velocidad.
// No publica nada en el broker; mientras dura, el portal se desconecta del vivo y lo anuncia en pantalla.
const GM_REP = { on: false, cargando: false, t0: 0, i: 0, dur: 0, timer: 0, datos: null as null | { topicos: string[]; m: [number, number, string, number][]; duracion: number; inicio: number } };
// Reloj del gemelo: en la reproducción es la hora en que se grabó cada mensaje, para que las marcas de tiempo del PLC sigan frescas.
// El PLC cuenta como vivo si sus tags siguen cambiando, aunque el nodo EtherNet/IP reporte reconexiones intermitentes.
const nxCambiando = () => { const ya = Date.now(); for (const [k, t] of GM_CAMBIO) if (k.startsWith('MEVKRA/NX/') && k !== 'MEVKRA/NX/Estado_PLC' && ya - t < 10000) return true; return false; };
const gmAhora = () => (GM_REP.on && GM_REP.datos ? GM_REP.datos.inicio + Date.now() - GM_REP.t0 : Date.now());
async function reproducirCorrida() {
  if (GM_REP.on || GM_REP.cargando) return;
  GM_REP.cargando = true; pedirGemelo();
  try {
    GM_REP.datos ??= await (await fetch(`${BASE_WEB}gemelo/corrida-2026-12-07.json`)).json();
  } catch { GM_REP.cargando = false; aviso('No se pudo cargar la corrida grabada.', true); return; }
  GM_REP.cargando = false;
  cerrarGemelo();
  GM.v.clear(); GM.log.length = 0; GM_PROC.clear(); GM_CAMBIO.clear(); GM_ORDENES.length = 0; GM_OEE.length = 0;
  GM_REP.on = true; GM_REP.i = 0; GM_REP.dur = GM_REP.datos!.duracion; GM_REP.t0 = Date.now(); GM.estado = 'reproducción';
  const paso = () => {
    if (!GM_REP.on) return;
    const d = GM_REP.datos!, ya = Date.now() - GM_REP.t0;
    while (GM_REP.i < d.m.length && d.m[GM_REP.i][0] <= ya) { const [, k, v, r] = d.m[GM_REP.i++]; gmEntrada(d.topicos[k], v, r === 1); }
    if (GM_REP.i >= d.m.length) { detenerCorrida(); return; }
    GM_REP.timer = window.setTimeout(paso, 100);
  };
  paso(); pedirGemelo();
}
function detenerCorrida() {
  if (!GM_REP.on) return;
  GM_REP.on = false; clearTimeout(GM_REP.timer); GM.estado = 'desconectado';
  GM.v.clear(); GM_PROC.clear(); GM_CAMBIO.clear();
  if (vista && ['gemelo', 'inicio'].includes(vista.id)) conectarGemelo();
  pedirGemelo();
}
const gmMmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
async function conectarGemelo() {
  if (GM.cli || GM_REP.on) return;
  GM.estado = 'conectando'; GM.err = ''; GM.t0 = Date.now();
  try {
    const mod: any = await import('mqtt');
    const mqtt = mod.default ?? mod;
    const cli = mqtt.connect(BROKER_GEMELO, { clean: true, connectTimeout: 8000, reconnectPeriod: 5000, keepalive: 60, clientId: `mekvra-portal-${Math.random().toString(16).slice(2, 10)}` });
    GM.cli = cli;
    cli.on('connect', () => { GM.estado = 'conectado'; GM.err = ''; cli.subscribe(['MEVKRA/NX/#', 'MEVKRA/ABB/#', 'APM_ROBOT/#', 'MEVKRA/TRONCO/#', 'MEVKRA/YOGUR/#', 'MEVKRA/SCADA/#'], { qos: 0 }); pedirGemelo(); });
    cli.on('reconnect', () => { GM.estado = 'reconectando'; pedirGemelo(); });
    cli.on('offline', () => { GM.estado = 'sin conexión'; pedirGemelo(); });
    cli.on('error', (e: Error) => { GM.err = e.message; pedirGemelo(); });
    cli.on('message', (k: string, buf: Uint8Array, pk: any) => { if (!GM_REP.on) gmEntrada(k, new TextDecoder().decode(buf), Boolean(pk?.retain)); });
  } catch (e) { GM.estado = 'error'; GM.err = String(e); pedirGemelo(); }
}
function cerrarGemelo() {
  if (!GM.cli) return;
  try { GM.cli.end(true); } catch { /* ya cerrado */ }
  GM.cli = null; GM.estado = 'desconectado';
}
function pedirGemelo() {
  if (GM.pintarT || vista?.id !== 'gemelo') return;
  GM.pintarT = window.setTimeout(() => { GM.pintarT = 0; if (vista?.id === 'gemelo') vGemelo.refrescar(); }, 350);
}
// Variables de proceso que publican los modelos de Simulink (Luis): tronco común U122 cada 1 s y fermentación de yogurt cada 10 s.
// Los nombres siguen ISA-5.1: TT temperatura, TCV válvula de control de temperatura, FDV válvula de desvío de flujo, FT caudal.
const GM_TRONCO: [string, string, string, number?][] = [
  ['TT_1211', 'TT-1211 · temperatura', '°C'], ['TT_1212', 'TT-1212 · temperatura', '°C', 72], ['TCV_1211', 'TCV-1211 · válvula de temperatura', '%'], ['FDV_1212', 'FDV-1212 · válvula de desvío', ''],
  ['FT_1214', 'FT-1214 · caudal', 'L/h'], ['Q_silo_Lh', 'Caudal al silo', 'L/h'], ['nivel_tanque_pct', 'Nivel del tanque', '%'], ['nivel_silo_pct', 'Nivel del silo', '%'],
];
// Lazo TIC-1212: si el modelo no publica el punto de consigna se usa el de la receta (75 °C). TIC_1212_out es la salida del PID
// sin la apertura base de 66,67 %; la TCV-1211 es esa salida más la base. TI_1201 es una constante del modelo (55 °C).
const trNum = (d: Record<string, any>, ks: string[]) => { for (const k of ks) { const n = Number(d[k]); if (d[k] != null && d[k] !== '' && Number.isFinite(n)) return n; } return null; };
const trSp = (d: Record<string, any>) => { const v = trNum(d, ['TIC_1212_sp', 'TIC_1212_SP', 'SP_1212', 'sp_1212']); return v == null ? { v: 75, receta: true } : { v, receta: false }; };
const trT = (v: any) => { const n = Number(v); return !Number.isFinite(n) ? '—' : n < 3600 ? `${miles(n, 1)} s` : gmHoras(n); };
const trOut = (d: Record<string, any>) => trNum(d, ['TIC_1212_out', 'TIC_1212_OUT', 'OUT_1212', 'out_1212']);
const GM_YOGUR: [string, string, string][] = [['T_fermentador', 'Temperatura', '°C'], ['pH', 'pH', ''], ['Qcamisa_kW', 'Calor en la camisa', 'kW']];
// fases que publica Simulink (Luis, 2-dic): 1 llenado, 2 incubación, 3 corte y enfriamiento, 4 listo para pulmón
const GM_FASES = ['Llenado', 'Incubación', 'Corte y enfriamiento', 'Listo para pulmón'];
const GM_PRODUCTOS: [string, string, number][] = [['YN', 'Yogurt natural', 4.5], ['YF', 'Yogurt con fresa', 4.5], ['YG', 'Yogurt griego', 4.55]];   // pH de corte: recetas maestras
const gmHoras = (seg: any) => { const n = Number(seg); return Number.isFinite(n) ? dur(n * 1000) : '—'; };
function gmSpark(vs: number[] | undefined, color = 'var(--viz-acento)') {
  if (!vs || vs.length < 2) return null;
  const W = 120, H = 30, mn = Math.min(...vs), mx = Math.max(...vs), r = mx - mn || 1;
  const d = vs.map((v, i) => `${i ? 'L' : 'M'}${((i / (vs.length - 1)) * W).toFixed(1)},${(H - 3 - ((v - mn) / r) * (H - 6)).toFixed(1)}`).join('');
  return s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gm-spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('path', { d, style: `stroke:${color}` }));
}
const gmFmt = (v: any, u: string) => { const n = Number(v); return v == null || v === '' ? '—' : Number.isFinite(n) && typeof v !== 'boolean' ? `${miles(n, Math.abs(n) < 100 ? (u === '' ? 2 : 1) : 0)}${u ? ` ${u}` : ''}` : String(v); };
const gmSi = (v: any) => v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true';
function gmProceso(topico: string, cada: number, vacioTxt: string, cuerpo: (d: Record<string, any>, hist: Record<string, number[]>) => Kid) {
  const x = GM_PROC.get(topico);
  const ahora = Date.now();
  const vivo = x && !x.r && ahora - x.t < cada * 3000 + 2000;
  const est = !x ? h('span', { class: 'gm-chip' }, 'Esperando datos') : vivo ? h('span', { class: 'gm-chip ok' }, h('i', {}), `en vivo · cada ${cada} s`) : h('span', { class: 'gm-chip' }, x.r ? 'valor retenido' : `sin datos hace ${dur(ahora - x.t)}`);
  return [est, x ? cuerpo(x.d, x.hist) : vacio(vacioTxt)] as Kid[];
}

// ---------- Animación del gemelo: línea de yogurts (NX/PLC de Pablo, SCADA de Daniel), robot ABB (Pinzón) y proceso (Simulink de Luis).
// Se dibuja una vez y en cada mensaje solo se cambian atributos, para que las animaciones CSS no se reinicien.
const GA: Record<string, SVGElement> = {};
const gaReg = (k: string, el: SVGElement) => (GA[k] = el, el);
const GA_BANDAS: [string, string, string, number][] = [   // tag de banda, trazo, rótulo, x del rótulo (distribución de la escena de NX y del SCADA de Daniel)
  ['Llenadora', 'M162,170 H330', 'Banda llenadora', 246], ['B311', 'M330,170 H500', 'B311', 415], ['Indice', 'M620,170 H735', 'Índice', 677],
  ['BC311', 'M935,170 H1196 V292', 'BC311', 1050], ['Producto_U312', 'M162,335 H860', 'Producto U312', 500], ['BC312', 'M935,335 H1208', 'BC312', 1050],
  ['Producto_U313', 'M162,485 H860', 'Producto U313', 500], ['BC313', 'M935,485 H1196 V378', 'BC313', 1050],
];
const GA_FILAS: [string, string, number, number][] = [['U311', 'U311 · Vasos · R-LINE', 96, 150], ['U312', 'U312 · Botellas', 268, 130], ['U313', 'U313 · Potes', 418, 130]];
const GA_SENS: [string, number, number][] = [
  ['Sensor_Entrada_B311', 345, 170], ['Sensor_Acumulacion_U311', 488, 170], ['Sensor_Zona_Llenado_U311', 606, 144], ['Sensor_Caja_En_Cerradora_U311', 832, 150],
  ['Sensor_Caja_En_Cerradora_2_U311', 832, 198], ['Sensor_Caja_En_Etiquetadora_U311', 925, 145], ['Sensor_Robot_U311', 1196, 280],
  ['Sensor_Salida_U312', 330, 335], ['Sensor_Llegada_U312', 700, 335], ['Sensor_Caja_En_Etiquetadora_U312', 925, 310], ['Sensor_Robot_U312', 1196, 335],
  ['Sensor_Salida_U313', 330, 485], ['Sensor_Llegada_U313', 700, 485], ['Sensor_Caja_En_Etiquetadora_U313', 925, 460], ['Sensor_Robot_U313', 1196, 390],
];
function gaMaquina(k: string, x: number, y: number, w: number, hh: number, titulo: string, sub = '') {
  return gaReg(k, s('g', { class: 'ga-maq' }, s('rect', { x, y, width: w, height: hh, rx: 10 }),
    s('rect', { x: x + 10, y: y + 7, width: 18, height: 4, rx: 2, class: 'ga-led' }),
    s('text', { x: x + w / 2, y: y + hh / 2 + (sub ? 1 : 5), class: 'ga-t', 'text-anchor': 'middle' }, titulo),
    sub ? s('text', { x: x + w / 2, y: y + hh / 2 + 16, class: 'ga-s', 'text-anchor': 'middle' }, sub) : null));
}
// Vista en alambre de la línea: el plano (x, y) de la escena de NX se proyecta en perspectiva dimétrica y cada equipo se
// levanta como un volumen de aristas finas; lo activo se enciende en verde lima. Lo que se mueve en el plano (rodillos, cajas,
// disco de la R-LINE, brazo del robot) vive dentro de un grupo con la misma matriz, así sus animaciones siguen siendo planas.
const GP = { a: 0.86, b: -0.1, c: 0.42, d: 0.46, e: 40, f: 180 };
const gp = (x: number, y: number, z = 0): [number, number] => [GP.a * x + GP.c * y + GP.e, GP.b * x + GP.d * y + GP.f - z];
const gpiso = (z = 0, attrs: Record<string, any> = {}, ...kids: SVGElement[]) =>
  s('g', { ...attrs, transform: `translate(0,${-z}) matrix(${GP.a},${GP.b},${GP.c},${GP.d},${GP.e},${GP.f})` }, ...kids);
const NSS = { 'vector-effect': 'non-scaling-stroke' };
function gaVol(x: number, y: number, w: number, d: number, alto: number, cls = 'ga-vol') {
  const g = s('g', { class: cls });
  const cara = (a: [number, number], b: [number, number], c: string) => {
    const pts = [gp(a[0], a[1], 0), gp(b[0], b[1], 0), gp(b[0], b[1], alto), gp(a[0], a[1], alto)];
    return s('polygon', { points: pts.map((q) => q.join(',')).join(' '), class: c });
  };
  if (!cls.includes('slot3')) {
    const sb = [gp(x + 4, y + 4), gp(x + w + 10, y + 4), gp(x + w + 10, y + d + 12), gp(x + 4, y + d + 12)];
    g.append(s('polygon', { points: sb.map((q) => q.join(',')).join(' '), class: 'ga-sombra-vol' }));
  }
  g.append(gpiso(0, {}, s('rect', { x, y, width: w, height: d, class: 'ga-base', ...NSS })),
    cara([x, y], [x, y + d], 'ga-cara iz'), cara([x, y + d], [x + w, y + d], 'ga-cara fr'));
  for (const [px, py] of [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]) {
    const [x1, y1] = gp(px, py, 0), [, y2] = gp(px, py, alto);
    g.append(s('line', { x1, y1, x2: x1, y2, class: 'ga-arista' }));
  }
  g.append(gpiso(alto, {}, s('rect', { x, y, width: w, height: d, class: 'ga-tapa', ...NSS })));
  return g;
}
function gaEtiqueta(x: number, y: number, z: number, txt: string, k?: string) {
  const [px, py] = gp(x, y, z), w = Math.max(txt.length, k ? 12 : 0) * 6.3 + 16;
  const t = s('text', { x: px, y: py - 26, class: k ? 'ga-tag-t vivo' : 'ga-tag-t', 'text-anchor': 'middle' }, txt);
  if (k) gaReg(k, t);
  return s('g', { class: 'ga-tag' }, s('line', { x1: px, y1: py, x2: px, y2: py - 18 }),
    s('rect', { x: px - w / 2, y: py - 40, width: w, height: 20, rx: 4 }), t);
}
function gaMaq3(k: string, x: number, y: number, w: number, d: number, alto: number, titulo: string, tx = x + w / 2) {
  const g = gaVol(x, y, w, d, alto, 'ga-vol ga-maq3');
  gaReg(k, g);
  return s('g', {}, g, titulo ? gaEtiqueta(tx, y + d / 2, alto, titulo) : null);
}
// Cada equipo es un grupo que se puede señalar: lleva su línea (data-l), su ficha (data-eq) y una zona de toque invisible
// del tamaño de su volumen proyectado, para que el cursor no tenga que acertarle a una arista.
const gaL = (l: string, ...kids: (SVGElement | null)[]) => s('g', { 'data-l': l }, ...kids);
function gaEq(id: string, l: string, caja: [number, number, number, number, number], ...kids: (SVGElement | null)[]) {
  const [x, y, w, d, alto] = caja;
  const pts = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].flatMap(([px, py]) => [gp(px, py, 0), gp(px, py, alto)]);
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs) - 8, y0 = Math.min(...ys) - 8;
  return s('g', { class: 'ga-eq', 'data-eq': id, 'data-l': l, tabindex: 0, role: 'button', 'aria-label': GA_EQ[id]?.t ?? id },
    s('rect', { x: x0, y: y0, width: Math.max(...xs) + 8 - x0, height: Math.max(...ys) + 8 - y0, rx: 8, class: 'ga-hit' }), ...kids);
}
// Banda en volumen: patas cada tramo, faldón del frente (o del costado en los tramos que bajan) y el cuerpo encima.
function gaBandaSolida(d: string) {
  const pts: [number, number][] = [];
  for (const m of d.matchAll(/([MHV])(\d+)(?:,(\d+))?/g)) {
    const [, c, a, b] = m, ult = pts[pts.length - 1];
    pts.push(c === 'M' ? [Number(a), Number(b)] : c === 'H' ? [Number(a), ult[1]] : [ult[0], Number(a)]);
  }
  const out: SVGElement[] = [], A = 9, ZT = 16, ZF = 7;
  const pol = (q: [number, number, number][], c: string) => s('polygon', { points: q.map(([x, y, z]) => gp(x, y, z).join(',')).join(' '), class: c });
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    if (y1 === y2) {
      const a = Math.min(x1, x2) - (i > 1 ? A : 0), b = Math.max(x1, x2) + (i < pts.length - 1 ? A : 0);
      for (let x = a + 14; x < b - 6; x += 64) out.push(s('line', { x1: gp(x, y1 + A, 0)[0], y1: gp(x, y1 + A, 0)[1], x2: gp(x, y1 + A, ZF)[0], y2: gp(x, y1 + A, ZF)[1], class: 'ga-pata3' }),
        s('line', { x1: gp(x, y1 - A, 0)[0], y1: gp(x, y1 - A, 0)[1], x2: gp(x, y1 - A, ZF)[0], y2: gp(x, y1 - A, ZF)[1], class: 'ga-pata3 atras' }));
      out.push(pol([[a, y1 + A, ZF], [b, y1 + A, ZF], [b, y1 + A, ZT], [a, y1 + A, ZT]], 'ga-faldon'));
    } else {
      const a = Math.min(y1, y2), b = Math.max(y1, y2) + A;
      for (let y = a + 20; y < b - 6; y += 64) out.push(s('line', { x1: gp(x1 - A, y, 0)[0], y1: gp(x1 - A, y, 0)[1], x2: gp(x1 - A, y, ZF)[0], y2: gp(x1 - A, y, ZF)[1], class: 'ga-pata3' }));
      out.push(pol([[x1 - A, a, ZF], [x1 - A, b, ZF], [x1 - A, b, ZT], [x1 - A, a, ZT]], 'ga-faldon lado'));
    }
  }
  return out;
}
// Robot en volumen: cada eslabón es un prisma entre dos puntos 3D; se dibujan solo las caras que miran al observador,
// sombreadas por una luz fija, y los eslabones de atrás hacia adelante.
const GA_RC: [number, number] = [1262, 335];
const GA_VER: [number, number, number] = [-0.42, 0.86, 0.4376];
const GA_LUZ: [number, number, number] = [-0.35, 0.55, 0.76];
type V3 = [number, number, number];
const v3 = { s: (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], m: (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k],
  a: (...p: V3[]): V3 => p.reduce((x, y) => [x[0] + y[0], x[1] + y[1], x[2] + y[2]], [0, 0, 0] as V3),
  x: (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  p: (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], n: (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
function gaPrisma(P: V3, Q: V3, w: number, h: number, rumbo: V3, cls: string) {
  const u = v3.n(v3.s(Q, P));
  let n = v3.x(u, [0, 0, 1]);
  if (Math.hypot(...n) < 1e-6) n = v3.x(rumbo, [0, 0, 1]);
  n = v3.n(n);
  const m = v3.n(v3.x(n, u));
  const c = (o: V3, i: number, j: number) => v3.a(o, v3.m(n, i * w), v3.m(m, j * h));
  const q = [c(P, -1, -1), c(P, 1, -1), c(P, 1, 1), c(P, -1, 1), c(Q, -1, -1), c(Q, 1, -1), c(Q, 1, 1), c(Q, -1, 1)];
  const caras: [number[], V3][] = [[[0, 1, 2, 3], v3.m(u, -1)], [[4, 5, 6, 7], u], [[0, 1, 5, 4], v3.m(m, -1)], [[3, 2, 6, 7], m], [[0, 3, 7, 4], v3.m(n, -1)], [[1, 2, 6, 5], n]];
  const g = s('g', { class: cls });
  for (const [ix, nor] of caras) {
    if (v3.p(nor, GA_VER) <= 0.02) continue;
    const luz = Math.max(0, v3.p(nor, v3.n(GA_LUZ)));
    g.append(s('polygon', { points: ix.map((i) => gp(q[i][0], q[i][1], q[i][2]).join(',')).join(' '), class: 'ga-rc', style: `--l:${luz.toFixed(2)}` }));
  }
  const cen = v3.m(v3.a(P, Q), 0.5);
  return { g, d: v3.p(cen, GA_VER) };
}
function gaRobot3(g: SVGElement, j1: number) {
  const r = (-j1 * Math.PI) / 180, hd: V3 = [Math.cos(r), Math.sin(r), 0];
  const [cx, cy] = GA_RC, C = (k: number, z: number): V3 => [cx + hd[0] * k, cy + hd[1] * k, z];
  const R = C(92, 78), piezas = [
    gaPrisma(C(0, 12), C(0, 32), 19, 19, hd, 'ga-rp'),
    gaPrisma(C(-12, 30), C(-22, 38), 12, 12, hd, 'ga-rp'),
    gaPrisma(C(4, 30), C(-2, 88), 6, 7, hd, 'ga-rp'),
    gaPrisma(C(-18, 36), C(-12, 92), 2.5, 2.5, hd, 'ga-rp fina'),
    gaPrisma(C(-16, 90), R, 5, 6, hd, 'ga-rp'),
    gaPrisma(R, C(92, 66), 3.5, 3.5, hd, 'ga-rp'),
    gaPrisma(C(92, 66), C(92, 58), 14, 12, hd, 'ga-rp pz'),
    gaPrisma(C(92, 58), C(92, 44), 12, 10, hd, 'ga-rp caja'),
  ];
  piezas.sort((a, b) => a.d - b.d);
  g.replaceChildren(...piezas.map((p) => p.g));
}
function gaLinea() {
  const svg = s('svg', { viewBox: '0 0 1530 455', class: 'ga ga-linea', role: 'img', 'aria-label': 'Línea de yogurts en vivo' });
  svg.append(s('defs', {},
    s('radialGradient', { id: 'ga-luz', cx: '55%', cy: '55%', r: '65%' }, s('stop', { offset: '0', 'stop-color': '#1b2a12', 'stop-opacity': '0.9' }), s('stop', { offset: '1', 'stop-color': '#07090a', 'stop-opacity': '0' })),
    ...([['ga-g-fr', 0.2, 0.03], ['ga-g-iz', 0.11, 0.015], ['ga-g-fr-on', 0.55, 0.12], ['ga-g-iz-on', 0.32, 0.06], ['ga-g-fald', 0.3, 0.05], ['ga-g-losa', 0.09, 0]] as [string, number, number][])
      .map(([id, a, b]) => s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: '0', 'stop-color': '#c6f432', 'stop-opacity': String(a) }), s('stop', { offset: '1', 'stop-color': '#c6f432', 'stop-opacity': String(b) }))),
    s('pattern', { id: 'ga-rejilla', width: 40, height: 40, patternUnits: 'userSpaceOnUse' }, s('path', { d: 'M40,0 H0 V40', class: 'ga-rej', ...NSS }))));
  svg.append(s('rect', { x: 0, y: 0, width: 1530, height: 455, class: 'ga-fondo' }), s('rect', { x: 0, y: 0, width: 1530, height: 455, fill: 'url(#ga-luz)' }),
    gpiso(0, {}, s('rect', { x: -40, y: 60, width: 1520, height: 520, fill: 'url(#ga-rejilla)' })));
  // zonas de cada línea y de la celda del robot, en el piso
  for (const [k, t, y, hh] of GA_FILAS) {
    const [px, py] = gp(0, y + hh / 2);
    const losa = (q: [number, number, number][], c: string) => s('polygon', { points: q.map(([a, b, z]) => gp(a, b, z).join(',')).join(' '), class: c });
    svg.append(gaL(k, losa([[12, y + hh, 0], [1152, y + hh, 0], [1152, y + hh, -6], [12, y + hh, -6]], 'ga-losa fr'),
      losa([[12, y, 0], [12, y + hh, 0], [12, y + hh, -6], [12, y, -6]], 'ga-losa iz'),
      gpiso(0, {}, s('rect', { x: 12, y, width: 1140, height: hh, rx: 10, class: 'ga-zona3', ...NSS })),
      s('text', { x: px - 10, y: py + 4, class: 'ga-z3', 'text-anchor': 'end' }, `${k} · ${t.split(' · ')[1].toUpperCase()}`)));
  }
  { const [px, py] = gp(1180, 96); svg.append(gaL('U341', s('polygon', { points: [[1168, 548, 0], [1430, 548, 0], [1430, 548, -6], [1168, 548, -6]].map(([a, b, z]) => gp(a, b, z).join(',')).join(' '), class: 'ga-losa fr robot' }), gpiso(0, {}, s('rect', { x: 1168, y: 96, width: 262, height: 452, rx: 10, class: 'ga-zona3 robot', ...NSS })),
    s('text', { x: px, y: py - 10, class: 'ga-z3' }, 'U341 · CELDA IRB 660'))); }
  // leyenda y estado
  const ley: [string, string][] = [['ga-l3-maq', 'máquina activa'], ['ga-l3-banda', 'banda en marcha'], ['ga-l3-sen', 'sensor activo'], ['ga-l3-caja', 'caja']];
  ley.forEach(([c, t], i) => svg.append(s('rect', { x: 26 + i * 150, y: 26, width: 10, height: 10, rx: c === 'ga-l3-sen' ? 5 : 2, class: c }), s('text', { x: 44 + i * 150, y: 35, class: 'ga-s3' }, t)));
  svg.append(s('circle', { cx: 1222, cy: 31, r: 4, class: 'ga-vivo' }), gaReg('estado', s('text', { x: 1234, y: 35, class: 'ga-estado' }, '')));
  // bandas: cuerpo con borde, rodillos y cajas con volumen
  for (const [b, d, t, xl] of GA_BANDAS) {
    const y = Number(d.match(/M\d+,(\d+)/)![1]);
    const g = gaL(b.endsWith('312') ? 'U312' : b.endsWith('313') ? 'U313' : 'U311');
    g.append(gpiso(0, {}, s('path', { d, class: 'ga-sombra3' })), ...gaBandaSolida(d), gpiso(16, {}, s('path', { d, class: 'ga-banda3 borde' }), s('path', { d, class: 'ga-banda3' })),
      gpiso(16, {}, gaReg(`rod:${b}`, s('path', { d, class: 'ga-rod3' }))));
    const caj = s('g', { class: 'ga-cajas3' });
    for (const z of [18, 21, 24, 27, 30]) caj.append(gpiso(z, {}, s('path', { d, class: z === 30 ? 'tapa' : '' })));
    g.append(gaReg(`caj:${b}`, caj));
    const [px, py] = gp(xl, y + 26);
    g.append(gaReg(`vel:${b}`, s('text', { x: px, y: py + 10, class: 'ga-v3', 'text-anchor': 'middle' }, `${t} · — mm/s`)));
    svg.append(g);
  }
  // R-LINE: cilindro con el disco de 8 vasos que gira arriba
  const rl = gaEq('rline', 'U311', [60, 126, 88, 88, 34]);
  rl.append(gpiso(0, {}, s('circle', { cx: 104, cy: 170, r: 44, class: 'ga-base', ...NSS })));
  for (const dx of [-44, 44]) { const [x1, y1] = gp(104 + dx, 170), [, y2] = gp(104 + dx, 170, 34); rl.append(s('line', { x1, y1, x2: x1, y2, class: 'ga-arista' })); }
  rl.append(gpiso(34, {}, gaReg('disco', s('g', { class: 'ga-disco ga-disco3' }, s('circle', { cx: 104, cy: 170, r: 44, class: 'ga-tapa', ...NSS }),
    ...Array.from({ length: 8 }, (_, i) => s('circle', { cx: 104 + 28 * Math.cos((i * Math.PI) / 4), cy: 170 + 28 * Math.sin((i * Math.PI) / 4), r: 7, class: 'ga-vaso3', ...NSS })),
    s('circle', { cx: 104, cy: 170, r: 6, class: 'ga-eje3' })))));
  rl.append(gaEtiqueta(104, 170, 34, 'R-LINE'));
  svg.append(rl);
  // máquinas
  { const [px, py] = gp(560, 170, 64);
    svg.append(gaEq('enc', 'U311', [500, 132, 120, 76, 56], gaMaq3('maq:enc', 500, 132, 120, 76, 56, 'ENCAJONADORA'),
      gaReg('ventosa', s('rect', { x: px - 18, y: py - 4, width: 36, height: 7, rx: 2, class: 'ga-ventosa3' })))); }
  svg.append(gaEq('cerr', 'U311', [755, 128, 70, 88, 38], gaMaq3('maq:c1', 755, 128, 70, 40, 38, 'CERRADORAS'), gaMaq3('maq:c2', 755, 176, 70, 40, 38, '')),
    gaEq('e311', 'U311', [860, 150, 75, 40, 30], gaMaq3('maq:e311', 860, 150, 75, 40, 30, 'ETQ-311')),
    gaEq('u312', 'U312', [36, 306, 126, 58, 46], gaMaq3('maq:u312', 36, 306, 126, 58, 46, 'U312', 50)),
    gaEq('e312', 'U312', [860, 315, 75, 40, 30], gaMaq3('maq:e312', 860, 315, 75, 40, 30, 'ETQ-312')),
    gaEq('u313', 'U313', [36, 456, 126, 58, 46], gaMaq3('maq:u313', 36, 456, 126, 58, 46, 'U313', 50)),
    gaEq('e313', 'U313', [860, 465, 75, 40, 30], gaMaq3('maq:e313', 860, 465, 75, 40, 30, 'ETQ-313')));
  for (const [t, x, y] of GA_SENS) { const [px, py] = gp(x, y, 22), [, py0] = gp(x, y, 0); svg.append(gaL('U31' + t.slice(-1), s('line', { x1: px, y1: py0, x2: px, y2: py, class: 'ga-poste3' }))); svg.append(gaL('U31' + t.slice(-1), gaReg(`sen:${t}`, s('circle', { cx: px, cy: py, r: 4.5, class: 'ga-sen3' }, s('title', {}, t.replace(/_/g, ' ')))))); }
  // contadores de cajas por línea
  [['Cajas_U311', 170, 1040], ['Cajas_U312', 335, 1110], ['Cajas_U313', 485, 1110]].forEach(([t, y, x]) => svg.append(gaL('U31' + String(t).slice(-1), gaEtiqueta(Number(x), Number(y), 34, '— cajas', `cnt:${t}`))));
  // tres estibas de 2 × 3 cajas por capa
  [[1372, 205, 'U311'], [1372, 335, 'U312'], [1372, 465, 'U313']].forEach(([x, y, l]) => {
    const X0 = Number(x) - 40, Y0 = Number(y) - 48;
    const g = gaEq(`est:${l}`, 'U341', [X0, Y0, 80, 96, 24], gaVol(X0, Y0, 80, 96, 8, 'ga-vol ga-estiba3'));
    for (let i = 0; i < 6; i++) g.append(gaReg(`slot:${l}:${i}`, gaVol(X0 + 5 + (i % 2) * 36, Y0 + 5 + Math.floor(i / 2) * 29, 34, 26, 16, 'ga-vol ga-slot3')));
    const [px, py] = gp(Number(x), Number(y) + 48);
    g.append(gaReg(`capa:${l}`, s('text', { x: px, y: py + 16, class: 'ga-v3', 'text-anchor': 'middle' }, `${l} · capa —`)));
    svg.append(g);
  });
  // robot: pedestal fijo y el IRB 660 en volumen (columna, brazo, antebrazo, muñeca y pinza), que se redibuja con J1
  const rc = GA_RC;
  const rb = gaEq('robot', 'U341', [rc[0] - 34, rc[1] - 40, 68, 80, 100]);
  rb.append(gaVol(rc[0] - 28, rc[1] - 28, 56, 56, 12, 'ga-vol ga-rbase3'));
  const dyn = s('g', { class: 'ga-rob3' });
  gaReg('brazo', dyn); gaReg('pinza', dyn);
  gaRobot3(dyn, 0);
  rb.append(dyn);
  rb.append(gaEtiqueta(rc[0] - 30, rc[1] - 30, 96, 'IRB 660'));
  svg.append(rb);
  { const [px, py] = gp(1180, 548); svg.append(gaL('U341', gaReg('rob:txt', s('text', { x: px, y: py + 18, class: 'ga-v3', 'text-anchor': 'middle' }, 'J1 — · pinza —')))); }
  return svg;
}
// ---------- Ficha de cada equipo de la línea: al pasar el cursor (o el foco del teclado) se ve; con un clic queda fija.
// Las señales salen de los mismos tags MQTT que mueven la animación, así ficha y dibujo nunca se contradicen.
type GaSenal = { t: string; v: string; on?: boolean | null };
const gsB = (tag: string, t: string): GaSenal => { const x = gmV(tag); return { t, v: x ? (gmB(tag) ? 'sí' : 'no') : '—', on: x ? gmB(tag) : null }; };
const gsN = (tag: string, t: string, u = ''): GaSenal => { const n = gmN(tag); return { t, v: n == null ? '—' : `${miles(n)}${u ? ` ${u}` : ''}` }; };
const gsBanda = (b: string, t = `Banda ${b.replace('_', ' ')}`): GaSenal => {
  const v = gmN(`Banda_${b}_Velocidad`), x = gmV(`Banda_${b}_Marcha`);
  return { t, v: v == null ? '—' : `${miles(v)} mm/s`, on: x ? gmB(`Banda_${b}_Marcha`) : null };
};
const gaEsta = (k: string) => !!GA[k]?.classList.contains('on');
const GA_EQ: Record<string, { k: string; t: string; d: string; on: () => boolean; sig: () => GaSenal[] }> = {
  rline: { k: 'U311 · Vasos', t: 'Llenadora rotativa R-LINE', d: 'Forma, llena y sella vasos de 150 y 200 g: hasta 21.600 vasos por hora, con OEE de 80 %.', on: () => gaEsta('disco'),
    sig: () => [gsB('Llenadora_Formar_Vasos', 'Formando vasos'), gsB('Sensor_Zona_Llenado_U311', 'Sensor de zona de llenado'), gsBanda('Llenadora', 'Banda de la llenadora'), gsBanda('B311')] },
  enc: { k: 'U311 · Vasos', t: 'Encajonadora', d: 'Arma la caja y la llena con los vasos, que toma con ventosas de vacío.', on: () => gaEsta('maq:enc'),
    sig: () => [gsB('Formadora_Formar_Caja', 'Formando caja'), gsB('Ventosas_Vacio', 'Ventosas con vacío'), gsB('Sensor_Entrada_B311', 'Sensor de entrada B311'), gsB('Sensor_Acumulacion_U311', 'Sensor de acumulación'), gsBanda('Indice', 'Banda índice')] },
  cerr: { k: 'U311 · Vasos', t: 'Cerradoras de caja', d: 'Dos cerradoras en paralelo cierran las cajas llenas antes de etiquetarlas.', on: () => gaEsta('maq:c1') || gaEsta('maq:c2'),
    sig: () => [gsB('Cerradora_Ocupada_U311', 'Cerradora 1 ocupada'), gsB('Cerradora_Entregar_Caja_Cerrada', 'Cerradora 1 entrega'), gsB('Cerradora_2_Entregar_Caja_Cerrada', 'Cerradora 2 entrega'),
      gsB('Sensor_Caja_En_Cerradora_U311', 'Caja en cerradora 1'), gsB('Sensor_Caja_En_Cerradora_2_U311', 'Caja en cerradora 2')] },
  u312: { k: 'U312 · Botellas', t: 'Llenadora de botellas', d: 'Llena botellas de 1.000 g: hasta 4.000 por hora.', on: () => gaEsta('maq:u312'),
    sig: () => [gsB('Soltar_Botella_U312', 'Soltando botella'), gsB('Sensor_Salida_U312', 'Sensor de salida'), gsB('Sensor_Llegada_U312', 'Sensor de llegada'), gsBanda('Producto_U312', 'Banda de producto')] },
  u313: { k: 'U313 · Potes', t: 'Llenadora de potes', d: 'Llena potes de 500 g: hasta 2.400 por hora.', on: () => gaEsta('maq:u313'),
    sig: () => [gsB('Soltar_Pote_U313', 'Soltando pote'), gsB('Sensor_Salida_U313', 'Sensor de salida'), gsB('Sensor_Llegada_U313', 'Sensor de llegada'), gsBanda('Producto_U313', 'Banda de producto')] },
  robot: { k: 'U341 · Celda robotizada', t: 'Robot paletizador IRB 660', d: 'Toma las cajas de las tres líneas y arma estibas de 7 capas: 649 cajas por hora en promedio, 942 de diseño.', on: () => gaEsta('pinza'),
    sig: () => {
      const rs = GM.v.get('APM_ROBOT/J1'), vivo = !!rs && !rs.r && Date.now() - rs.t < 5000, pz = GM.v.get('APM_ROBOT/Gripper');
      const j1 = vivo ? Number(rs!.v) + 180 : gmN('Robot_J1_NX');
      return [{ t: 'Eje J1', v: j1 == null || !Number.isFinite(j1) ? '—' : `${miles(j1, 1)}°` }, { t: 'Pinza de vacío', v: pz ? (gmSi(pz.v) ? 'cerrada' : 'abierta') : '—', on: pz ? gmSi(pz.v) : null },
        { t: 'Fuente del movimiento', v: vivo ? 'RobotStudio' : 'NX' }, gsB('Sensor_Robot_U311', 'Caja en toma U311'), gsB('Sensor_Robot_U312', 'Caja en toma U312'), gsB('Sensor_Robot_U313', 'Caja en toma U313')];
    } },
};
for (const l of ['U311', 'U312', 'U313']) {
  const n = l.slice(-1);
  GA_EQ[`e${l.slice(1)}`] = { k: `${l} · ${l === 'U311' ? 'Vasos' : l === 'U312' ? 'Botellas' : 'Potes'}`, t: `Etiquetadora ETQ-${l.slice(1)}`, d: 'Pega la etiqueta con el lote que asigna el MES: cada caja queda trazada hasta su estiba.',
    on: () => gaEsta(`maq:e${l.slice(1)}`), sig: () => [gsB(`Etiquetadora_31${n}_Aplicar`, 'Aplicando etiqueta'), gsB(`Sensor_Caja_En_Etiquetadora_${l}`, 'Caja en etiquetadora'), gsBanda(`BC31${n}`), gsN(`Cajas_${l}`, 'Cajas de la línea')] };
  GA_EQ[`est:${l}`] = { k: 'U341 · Celda robotizada', t: `Estiba de ${l}`, d: 'Estiba de 1.000 × 1.200 mm: 7 capas de 6 cajas, 42 cajas en total.', on: () => gaEsta(`slot:${l}:0`),
    sig: () => {
      const c = gmN(`Cajas_${l}`); if (c == null) return [{ t: 'Cajas de la línea', v: '—' }];
      const e = c % 42;
      return [{ t: 'Cajas de la línea', v: miles(c) }, { t: 'Estibas completas', v: miles(Math.floor(c / 42)) }, { t: 'Capa en curso', v: `${Math.floor(e / 6) + 1} de 7` }, { t: 'Cajas en la capa', v: `${e % 6} de 6` }];
    } };
}
const GA_FOCOS: [string, string][] = [['todo', 'Toda la línea'], ['U311', 'U311 · Vasos'], ['U312', 'U312 · Botellas'], ['U313', 'U313 · Potes'], ['U341', 'Celda U341']];
const GA_SEL = { hover: '' as string, fijo: '' as string, foco: 'todo' };
function gaResumen(): { k: string; t: string; d: string; sig: GaSenal[] } {
  const foco = GA_SEL.foco, lineas = foco === 'todo' || foco === 'U341' ? ['U311', 'U312', 'U313'] : [foco];
  const bandas = GA_BANDAS.filter(([b]) => foco === 'todo' || foco === 'U341' || (b.endsWith('312') ? 'U312' : b.endsWith('313') ? 'U313' : 'U311') === foco);
  const sens = GA_SENS.filter(([t]) => foco === 'todo' || foco === 'U341' || `U31${t.slice(-1)}` === foco);
  const sig: GaSenal[] = lineas.map((l) => gsN(`Cajas_${l}`, `Cajas ${l}`));
  sig.push({ t: 'Bandas en marcha', v: `${bandas.filter(([b]) => gaEsta(`rod:${b}`)).length} de ${bandas.length}` }, { t: 'Sensores activos', v: `${sens.filter(([t]) => gaEsta(`sen:${t}`)).length} de ${sens.length}` });
  const f = GA_FOCOS.find(([k]) => k === foco)![1];
  return { k: foco === 'todo' ? 'Línea de yogurts' : f, t: foco === 'todo' ? 'Resumen en vivo' : `Resumen de ${f.split(' · ')[0]}`, d: 'Pase el cursor o toque un equipo para ver sus señales; con un clic la ficha queda fija.', sig };
}
function gaPanel() {
  const p = document.querySelector<HTMLElement>('[data-ga-panel]'); if (!p) return;
  const id = GA_SEL.fijo || GA_SEL.hover, eq = id ? GA_EQ[id] : null, r = eq ? { ...eq, sig: eq.sig() } : gaResumen();
  const on = eq ? eq.on() : null;
  p.replaceChildren(
    h('div', { class: 'ga-p-izq' },
      h('div', { class: 'ga-p-cab' }, h('span', { class: 'ga-p-k' }, r.k),
        on == null ? null : h('span', { class: `ga-p-est${on ? ' on' : ''}` }, h('i', {}), on ? 'En operación' : 'En espera')),
      h('h4', { class: 'ga-p-t' }, r.t),
      h('p', { class: 'ga-p-d' }, r.d),
      h('p', { class: 'ga-p-f' }, GA_SEL.fijo ? 'Ficha fija · Esc o × para soltarla' : 'Tags MQTT del PLC de NX y de RobotStudio')),
    h('ul', { class: 'ga-p-sig' }, r.sig.map((x) => h('li', { class: x.on == null ? '' : x.on ? 'on' : 'off' }, h('span', {}, x.t), h('b', {}, x.v)))),
    GA_SEL.fijo ? h('button', { class: 'ga-p-x', type: 'button', 'aria-label': 'Soltar la ficha', onclick: () => gaElegir('', true) }, '×') : null);
}
function gaElegir(id: string, fijar: boolean) {
  if (fijar) GA_SEL.fijo = GA_SEL.fijo === id ? '' : id; else GA_SEL.hover = id;
  const sel = GA_SEL.fijo || GA_SEL.hover, svg = document.querySelector('.ga-linea');
  svg?.classList.toggle('con-sel', !!sel);
  svg?.querySelectorAll<SVGElement>('[data-eq]').forEach((g) => { g.classList.toggle('sel', g.dataset.eq === sel); g.classList.toggle('fijo', g.dataset.eq === GA_SEL.fijo); });
  gaPanel();
}
function gaEnfocar(foco: string) {
  GA_SEL.foco = foco;
  const svg = document.querySelector('.ga-linea');
  svg?.querySelectorAll<SVGElement>('[data-l]').forEach((g) => { const l = g.dataset.l!; g.classList.toggle('tenue', foco !== 'todo' && l !== foco && !(l === 'U341' && foco !== 'U341')); });
  document.querySelectorAll<HTMLElement>('[data-ga-foco]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.gaFoco === foco)));
  if (GA_SEL.fijo && !document.querySelector(`.ga-linea [data-eq="${GA_SEL.fijo}"]:not(.tenue)`)) GA_SEL.fijo = '';
  gaElegir(GA_SEL.hover, false);
}
function gaEscena() {
  const svg = gaLinea();
  const eqDe = (e: Event) => (e.target as Element).closest<SVGElement>('[data-eq]')?.dataset.eq ?? '';
  svg.addEventListener('pointerover', (e) => { const id = eqDe(e); if (id !== GA_SEL.hover) gaElegir(id, false); });
  svg.addEventListener('pointerleave', () => gaElegir('', false));
  svg.addEventListener('click', (e) => { const id = eqDe(e); gaElegir(id || GA_SEL.fijo, !!id || !!GA_SEL.fijo); });
  svg.addEventListener('focusin', (e) => gaElegir(eqDe(e), false));
  svg.addEventListener('focusout', () => gaElegir('', false));
  svg.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k === 'Enter' || k === ' ') { const id = eqDe(e); if (id) { e.preventDefault(); gaElegir(id, true); } }
    if (k === 'Escape' && GA_SEL.fijo) gaElegir('', true);
  });
  const barra = h('div', { class: 'ga-focos', role: 'group', 'aria-label': 'Ver una parte de la línea' },
    GA_FOCOS.map(([k, t]) => h('button', { type: 'button', class: 'ga-foco', 'data-ga-foco': k, 'aria-pressed': String(k === GA_SEL.foco), onclick: () => gaEnfocar(k) }, t)));
  const panel = h('aside', { class: 'ga-panel', 'data-ga-panel': '', 'aria-live': 'polite' });
  queueMicrotask(() => { gaEnfocar(GA_SEL.foco); });
  return h('div', { class: 'ga-escena' }, barra, h('div', { class: 'ga-cuerpo' }, h('div', { class: 'ga-lienzo' }, svg), panel));
}
// Tronco común U122: esquema del P&ID simplificado (como el modelo de Simulink de Luis). Tuberías con su fluido, instrumentos ISA-5.1
// en burbujas y el lazo TIC-1212 → TCV-1211; la FDV-1212 manda la leche al silo o la devuelve al tanque de balance.
const GA_TR_TUBOS: [string, string, string][] = [   // clave, trazo, fluido
  ['f:ali', 'M130,318 V440 H290 V300 H330', 'leche'],
  ['f:pre', 'M410,300 H440 M490,300 H520', 'leche'],
  ['f:cal', 'M600,300 H790 Q806,300 806,315 Q806,330 790,330 H700 Q684,330 684,345 Q684,360 700,360 H846', 'leche'],
  ['f:ret', 'M874,360 H930 V420 H440 V378 H410 M396,392 V478', 'leche'],
  ['f:silo', 'M405,505 H960', 'leche'],
  ['f:desvio', 'M860,346 V68 H150 V96', 'desvio'],
  ['f:agc', 'M560,96 V230', 'caliente'],
  ['f:agh', 'M375,602 V532', 'helada'],
  ['f:ent', 'M24,236 H70', 'leche'],
];
function gaBurbuja(k: string, x: number, y: number, letras: string, num: string, conecta: [number, number] | null, ctrl = false) {
  const g = s('g', { class: ctrl ? 'tr-inst ctrl' : 'tr-inst' });
  if (conecta) g.append(s('line', { x1: x, y1: y, x2: conecta[0], y2: conecta[1], class: 'tr-senal' }));
  g.append(s('circle', { cx: x, cy: y, r: 19 }), s('line', { x1: x - 19, y1: y, x2: x + 19, y2: y, class: 'tr-div' }),
    s('text', { x, y: y - 5, class: 'tr-l', 'text-anchor': 'middle' }, letras), s('text', { x, y: y + 13, class: 'tr-n', 'text-anchor': 'middle' }, num));
  return gaReg(k, g);
}
const gaTxt = (k: string | null, x: number, y: number, txt: string, cls: string, anc = 'start') => { const t = s('text', { x, y, class: cls, 'text-anchor': anc }, txt); if (k) gaReg(k, t); return t; };
function gaIntercambiador(x: number, y: number, w: number, hh: number) {
  return s('g', { class: 'tr-hx' }, s('rect', { x, y, width: w, height: hh, rx: 3 }),
    s('line', { x1: x, y1: y, x2: x + w, y2: y + hh }), s('line', { x1: x + w, y1: y, x2: x, y2: y + hh }),
    ...[0.25, 0.5, 0.75].map((f) => s('line', { x1: x + w * f, y1: y + 4, x2: x + w * f, y2: y + hh - 4, class: 'tr-placa' })));
}
const gaValvula = (x: number, y: number, vertical = true) => s('g', { class: 'tr-valv' }, s('path', {
  d: vertical ? `M${x - 8},${y - 10} L${x + 8},${y - 10} L${x - 8},${y + 10} L${x + 8},${y + 10} Z` : `M${x - 10},${y - 8} L${x - 10},${y + 8} L${x + 10},${y - 8} L${x + 10},${y + 8} Z`,
}));
function gaProceso() {
  const svg = s('svg', { viewBox: '0 0 1100 620', class: 'ga ga-tronco', role: 'img', 'aria-label': 'Pasteurizador U122: esquema simplificado del P&ID con las variables del modelo de Simulink' });
  svg.append(s('rect', { x: 8, y: 8, width: 1084, height: 604, rx: 10, class: 'tr-marco' }),
    gaTxt(null, 26, 34, 'U122 · Pasteurizador HTST de placas', 'tr-tit'), gaTxt(null, 26, 52, 'esquema simplificado del P&ID', 'tr-sub'),
    gaTxt('fdv:t', 1074, 34, 'Esperando datos del modelo', 'tr-estado', 'end'), gaTxt(null, 1074, 52, 'Desvío si TT-1212 < 72 °C: la leche vuelve al tanque de balance (PCC-2)', 'tr-sub', 'end'));
  // tuberías: fondo y fluido animado
  for (const [k, d, fl] of GA_TR_TUBOS) svg.append(s('path', { d, class: 'tr-tubo' }), gaReg(k, s('path', { d, class: `tr-flujo ${fl}` })));
  // tanque de balance con nivel
  const tq = 'M70,108 Q130,86 190,108 V250 L140,318 H120 L70,250 Z';
  svg.append(s('defs', {}, s('clipPath', { id: 'tr-clip-tq' }, s('path', { d: tq }))),
    gaReg('niv:tanque', s('rect', { x: 60, y: 318, width: 140, height: 0, 'clip-path': 'url(#tr-clip-tq)', class: 'tr-leche' })),
    s('path', { d: tq, class: 'tr-tanque' }), s('path', { d: 'M70,108 Q130,130 190,108', class: 'tr-tanque' }),
    gaTxt(null, 200, 104, 'Tanque de balance', 'tr-eq'), gaTxt(null, 20, 254, 'P-1132', 'tr-sub'), gaTxt(null, 20, 268, '4 ± 2 °C', 'tr-sub'));
  svg.append(gaBurbuja('i:lt', 250, 190, 'LT', '1217', [190, 190]), gaTxt('niv:tanque:t', 276, 186, '—', 'tr-val'), gaTxt(null, 276, 202, 'balance de caudales', 'tr-cap'));
  // bomba y caudal
  svg.append(s('g', { class: 'tr-bomba' }, gaReg('bomba', s('circle', { cx: 215, cy: 440, r: 15 })), s('path', { d: 'M209,431 L224,440 L209,449 Z' })),
    gaTxt(null, 215, 474, 'P-1214', 'tr-eq', 'middle'), gaTxt(null, 215, 489, 'bomba de tiempo, con variador', 'tr-cap', 'middle'),
    gaBurbuja('i:ft', 262, 535, 'FT', '1214', [262, 440]), gaTxt('ft', 236, 531, '—', 'tr-val', 'end'), gaTxt(null, 236, 547, 'caudal de alimentación', 'tr-cap', 'end'));
  // regeneración, U121 y calentamiento
  svg.append(gaIntercambiador(330, 230, 80, 162), gaTxt(null, 350, 410, 'Regeneración', 'tr-eq', 'middle'),
    gaBurbuja('i:pdt', 370, 150, 'PDT', '1213', [370, 230]), gaTxt(null, 396, 146, '0,3 bar', 'tr-val'), gaTxt(null, 396, 162, 'valor de diseño', 'tr-cap'),
    s('rect', { x: 440, y: 280, width: 50, height: 40, rx: 4, class: 'tr-caja' }), gaTxt(null, 465, 305, 'U121', 'tr-eq', 'middle'), gaTxt(null, 465, 338, 'separadora', 'tr-cap', 'middle'),
    gaBurbuja('i:ti', 465, 212, 'TI', '1201', [465, 280]), gaTxt('ti', 441, 208, '—', 'tr-val', 'end'), gaTxt(null, 441, 224, 'precalentada · constante', 'tr-cap', 'end'),
    gaIntercambiador(520, 230, 80, 140), gaReg('maq:u122', gaTxt(null, 560, 390, 'Calentamiento', 'tr-eq', 'middle')),
    gaTxt(null, 560, 80, 'Agua caliente', 'tr-eq', 'middle'), gaValvula(560, 170), s('rect', { x: 549, y: 140, width: 22, height: 12, rx: 2, class: 'tr-act' }),
    gaTxt(null, 540, 160, 'TCV-1211', 'tr-eq', 'end'), gaTxt('tcv', 540, 176, '—', 'tr-val', 'end'), gaTxt(null, 540, 191, 'apertura', 'tr-cap', 'end'),
    gaBurbuja('i:tic', 640, 146, 'TIC', '1212', null, true), s('line', { x1: 621, y1: 146, x2: 571, y2: 146, class: 'tr-senal' }),
    gaTxt('tic:sp', 666, 140, '—', 'tr-val'), gaTxt('tic:out', 666, 156, '—', 'tr-cap'), gaTxt(null, 666, 172, 'controlador PID', 'tr-cap'));
  // TT-1211, tubo de retención, TT-1212, FDV-1212 y TRC-1212
  svg.append(gaBurbuja('i:tt1211', 640, 240, 'TT', '1211', [640, 300]), gaTxt('tt1211', 666, 236, '—', 'tr-val'), gaTxt(null, 666, 252, 'medida del lazo', 'tr-cap'),
    s('line', { x1: 640, y1: 221, x2: 640, y2: 165, class: 'tr-senal' }),
    gaTxt(null, 712, 290, 'Tubo de retención · 15 s', 'tr-eq', 'middle'), gaTxt(null, 745, 386, 'V ≈ 83 L', 'tr-cap', 'middle'),
    gaBurbuja('i:tt1212', 820, 280, 'TT', '1212', [820, 360]), gaTxt('tt1212', 820, 252, '—', 'tr-val', 'middle'),
    gaReg('fdv', s('g', { class: 'tr-fdv' }, s('circle', { cx: 860, cy: 360, r: 14 }), s('path', { d: 'M851,360 H869 M860,351 V360' }))),
    gaTxt(null, 900, 344, 'FDV-1212', 'tr-eq'), gaTxt('fdv:v', 900, 330, '', 'tr-cap'),
    gaBurbuja('i:trc', 990, 392, 'TRC', '1212', [872, 366]), gaTxt('trc', 1016, 388, '—', 'tr-val'), gaTxt(null, 1016, 404, 'registro PCC-2', 'tr-cap'));
  // enfriamiento y silos
  svg.append(gaIntercambiador(345, 478, 60, 54), gaTxt(null, 414, 552, 'Enfriamiento', 'tr-eq'), gaTxt(null, 414, 568, 'agua helada · TCV-1215', 'tr-cap'),
    gaValvula(375, 572), gaBurbuja('i:tt1215', 600, 560, 'TT', '1215', [600, 505]), gaTxt(null, 626, 556, 'no modelado', 'tr-cap'), gaTxt(null, 626, 572, 'P&ID: 4 ± 2 °C', 'tr-cap'),
    s('rect', { x: 960, y: 452, width: 120, height: 108, rx: 8, class: 'tr-caja' }), gaReg('niv:silo', s('rect', { x: 964, y: 556, width: 8, height: 0, rx: 3, class: 'tr-leche' })),
    gaTxt(null, 1022, 474, 'Silos', 'tr-eq', 'middle'), gaTxt(null, 1022, 490, 'U123 · U124 · U125', 'tr-cap', 'middle'),
    gaTxt('silo:q', 1022, 516, '—', 'tr-val', 'middle'), gaTxt('niv:silo:t', 1022, 534, '', 'tr-cap', 'middle'), gaTxt(null, 1022, 550, 'leche a 4 ± 2 °C', 'tr-cap', 'middle'));
  return svg;
}
const GA_TR_LEY: [string, string][] = [['leche', 'Leche (producto)'], ['desvio', 'Leche desviada (< 72 °C)'], ['caliente', 'Agua caliente (servicio)'], ['helada', 'Agua helada (servicio)'], ['sin', 'Sin flujo']];
const gaTrLeyenda = () => h('ul', { class: 'tr-ley' }, GA_TR_LEY.map(([c, t]) => h('li', {}, h('i', { class: c }), t)));
function gaFerm() {
  const svg = s('svg', { viewBox: '0 0 600 250', class: 'ga ga-ferm', role: 'img', 'aria-label': 'Fermentadores en vivo' });
  GM_PRODUCTOS.forEach(([p, nombre], i) => {
    const x = 40 + i * 190;
    const clip = `gaclip${p}`;
    svg.append(s('defs', {}, s('clipPath', { id: clip }, s('path', { d: `M${x},30 H${x + 130} V170 L${x + 65},205 L${x},170 Z` }))),
      gaReg(`liq:${p}`, s('rect', { x, y: 205, width: 130, height: 0, 'clip-path': `url(#${clip})`, class: `ga-yog ${p}` })),
      s('path', { d: `M${x},30 H${x + 130} V170 L${x + 65},205 L${x},170 Z`, class: 'ga-ferm-t' }),
      gaReg(`agit:${p}`, s('g', { class: 'ga-agit', style: `transform-origin:${x + 28}px 120px` }, s('line', { x1: x + 28, y1: 20, x2: x + 28, y2: 150, class: 'ga-eje-l' }), s('line', { x1: x + 14, y1: 150, x2: x + 42, y2: 150, class: 'ga-eje-l' }))),
      gaReg(`txt:${p}`, s('text', { x: x + 84, y: 100, class: 'ga-v ga-big', 'text-anchor': 'middle' }, '—')),
      gaReg(`ph:${p}`, s('text', { x: x + 84, y: 122, class: 'ga-s', 'text-anchor': 'middle' }, '')),
      s('text', { x: x + 65, y: 225, class: 'ga-t', 'text-anchor': 'middle' }, nombre),
      gaReg(`fase:${p}`, s('text', { x: x + 65, y: 243, class: 'ga-s', 'text-anchor': 'middle' }, 'sin datos')));
  });
  return svg;
}
const gaOn = (k: string, on: boolean) => GA[k]?.classList.toggle('on', on);
function gaActualizar() {
  if (!GA.estado || !GA.estado.isConnected) return;
  const vivoPLC = (() => { try { const e = JSON.parse(gmV('Estado_PLC')?.v ?? '{}'); return (e.estado === 'online' && gmAhora() - Number(e.t) < 60000) || nxCambiando(); } catch { return false; } })();
  // bandas
  for (const [b, , t] of GA_BANDAS) {
    const v = gmN(`Banda_${b}_Velocidad`) ?? 0, marcha = gmB(`Banda_${b}_Marcha`) && vivoPLC;
    const dur = v > 0 ? Math.max(0.25, 40 / (v / 10)) : 0;
    for (const k of [`rod:${b}`, `caj:${b}`]) { GA[k].style.setProperty('--dur', `${dur || 1}s`); gaOn(k, marcha && v > 0); }
    GA[`vel:${b}`].textContent = `${t} · ${gmN(`Banda_${b}_Velocidad`) == null ? '—' : miles(v)} mm/s`;
  }
  gaOn('disco', vivoPLC && (gmB('Llenadora_Formar_Vasos') || gmB('Banda_Llenadora_Marcha')));
  gaOn('ventosa', gmB('Ventosas_Vacio')); gaOn('maq:enc', gmB('Formadora_Formar_Caja') || gmB('Ventosas_Vacio'));
  gaOn('maq:c1', gmB('Cerradora_Retirar_Caja_Abierta') || gmB('Cerradora_Entregar_Caja_Cerrada') || gmB('Cerradora_Ocupada_U311'));
  gaOn('maq:c2', gmB('Cerradora_2_Retirar_Caja_Abierta') || gmB('Cerradora_2_Entregar_Caja_Cerrada'));
  gaOn('maq:e311', gmB('Etiquetadora_311_Aplicar')); gaOn('maq:e312', gmB('Etiquetadora_312_Aplicar')); gaOn('maq:e313', gmB('Etiquetadora_313_Aplicar'));
  gaOn('maq:u312', gmB('Soltar_Botella_U312') || gmB('Banda_Producto_U312_Marcha')); gaOn('maq:u313', gmB('Soltar_Pote_U313') || gmB('Banda_Producto_U313_Marcha'));
  for (const [t] of GA_SENS) gaOn(`sen:${t}`, gmB(t));
  for (const l of ['U311', 'U312', 'U313']) {
    const n = gmN(`Cajas_${l}`);
    GA[`cnt:Cajas_${l}`].textContent = n == null ? '— cajas' : `${miles(n)} cajas`;
    const enEstiba = n == null ? 0 : n % 42, capa = Math.floor(enEstiba / 6) + 1, enCapa = enEstiba % 6;
    for (let i = 0; i < 6; i++) gaOn(`slot:${l}:${i}`, i < enCapa);
    GA[`capa:${l}`].textContent = n == null ? `${l} · capa —` : `${l} · capa ${capa} de 7`;
  }
  // robot: el brazo gira con J1 y la pinza se enciende al tomar la caja. Manda lo que llega directo de RobotStudio (David);
  // si no está en vivo, el ángulo que el PLC de Pablo le aplicó al robot de NX (Robot_J1_NX, desfasado 180°).
  const rsJ1 = GM.v.get('APM_ROBOT/J1');
  const rsVivo = !!rsJ1 && !rsJ1.r && Date.now() - rsJ1.t < 5000;
  const j1 = rsVivo ? Number(rsJ1!.v) + 180 : gmN('Robot_J1_NX') ?? (rsJ1 ? Number(rsJ1.v) + 180 : null);
  const pinza = GM.v.get('APM_ROBOT/Gripper');
  if (j1 != null && Number.isFinite(j1) && GA.brazo && (GA.brazo as any).__j1 !== j1) { (GA.brazo as any).__j1 = j1; gaRobot3(GA.brazo as SVGElement, j1); }
  gaOn('pinza', pinza ? gmSi(pinza.v) : false);
  GA['rob:txt'].textContent = `${rsVivo ? 'RobotStudio' : 'NX'} · J1 ${j1 == null ? '—' : `${miles(j1, 1)}°`} · pinza ${pinza ? (gmSi(pinza.v) ? 'cerrada' : 'abierta') : '—'}`;
  GA.estado.textContent = gmB('Paro_Emergencia') ? 'Paro de emergencia activo' : vivoPLC ? `En línea · receta ${gmN('Receta_Activa') ?? '—'} cajas/h` : 'PLC sin señal: últimos valores recibidos';
  GA.estado.classList.toggle('mal', gmB('Paro_Emergencia'));
  gaPanel();
  // tronco común (Simulink)
  const tr = GM_PROC.get('MEVKRA/TRONCO/variables');
  if (tr && GA['niv:tanque']) {
    const d = tr.d, vivo = Date.now() - tr.t < 5000;
    const nT = Number(d.nivel_tanque_pct), nS = Number(d.nivel_silo_pct);
    if (Number.isFinite(nT)) { const hh = (Math.max(0, Math.min(100, nT)) / 100) * 210; GA['niv:tanque'].setAttribute('y', String(318 - hh)); GA['niv:tanque'].setAttribute('height', String(hh)); GA['niv:tanque:t'].textContent = `${miles(nT, 1)} %`; }
    if (Number.isFinite(nS)) { const hh = (Math.max(0, Math.min(100, nS)) / 100) * 100; GA['niv:silo'].setAttribute('y', String(556 - hh)); GA['niv:silo'].setAttribute('height', String(hh)); GA['niv:silo:t'].textContent = `nivel ${miles(nS, 1)} %`; }
    const desvia = gmSi(d.FDV_1212), fluye = vivo && Number(d.FT_1214) > 0, tcv = Number(d.TCV_1211);
    for (const k of ['f:ent', 'f:ali', 'f:pre', 'f:cal']) gaOn(k, fluye);
    gaOn('f:ret', fluye && !desvia); gaOn('f:silo', fluye && !desvia); gaOn('f:agh', fluye && !desvia); gaOn('f:desvio', fluye && desvia);
    gaOn('f:agc', vivo && tcv > 0); gaOn('bomba', fluye); gaOn('fdv', desvia);
    const tt2 = Number(d.TT_1212), sp = trSp(d), out = trOut(d), ti = trNum(d, ['TI_1201']);
    GA.ft.textContent = `${miles(Number(d.FT_1214))} L/h`;
    GA.tt1211.textContent = `${miles(Number(d.TT_1211), 1)} °C`;
    GA.tt1212.textContent = `${miles(tt2, 1)} °C`; GA.tt1212.classList.toggle('mal', tt2 < 72);
    GA.trc.textContent = `${miles(tt2, 1)} °C`; GA.trc.classList.toggle('mal', tt2 < 72);
    GA.tcv.textContent = `${miles(tcv, 1)} %`;
    GA.ti.textContent = ti == null ? 'sin dato' : `${miles(ti, 1)} °C`;
    GA['tic:sp'].textContent = `SP ${miles(sp.v, 1)} °C${sp.receta ? ' (receta)' : ''}`;
    GA['tic:out'].textContent = out == null ? 'PID —' : `PID ${out > 0 ? '+' : ''}${miles(out, 1)} %`;
    GA['silo:q'].textContent = `${miles(Number(d.Q_silo_Lh))} L/h`;
    GA['fdv:v'].textContent = `FDV_1212 = ${desvia ? 1 : 0}`;
    GA['fdv:t'].textContent = !vivo ? 'Sin datos en vivo · últimos valores recibidos' : desvia ? 'Desvío abierto · la leche vuelve al tanque de balance' : 'Desvío cerrado · leche pasteurizada al silo';
    GA['fdv:t'].classList.toggle('mal', desvia);
  }
  // fermentadores (Simulink)
  for (const [p, , phCorte] of GM_PRODUCTOS) {
    const x = GM_PROC.get(`MEVKRA/YOGUR/variables#${p}`);
    if (!x || !GA[`liq:${p}`]) continue;
    const d = x.d, fase = Number(d.fase), ph = Number(d.pH);
    const lleno = fase === 1 ? 0.55 : fase >= 2 ? 0.92 : 0;
    const hh = 175 * lleno;
    GA[`liq:${p}`].setAttribute('y', String(205 - hh)); GA[`liq:${p}`].setAttribute('height', String(hh));
    const avance = Number.isFinite(ph) ? Math.max(0, Math.min(1, (6.6 - ph) / (6.6 - phCorte))) : 0;   // 0 leche fresca → 1 en el pH de corte
    (GA[`liq:${p}`] as SVGElement).style.setProperty('--av', String(avance));
    gaOn(`agit:${p}`, fase === 1 || fase === 3);
    GA[`txt:${p}`].textContent = `${miles(Number(d.T_fermentador), 1)} °C`;
    GA[`ph:${p}`].textContent = Number.isFinite(ph) ? `pH ${miles(ph, 2)}` : '';
    GA[`fase:${p}`].textContent = GM_FASES[fase - 1] ?? 'en espera';
  }
}
const gmCab = (t: string, sub: string, ...extra: Kid[]) => h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, t), h('p', { class: 'card-s' }, sub)), ...extra);
// ---------- Banda de salida U311 → celda IRB 660: cajas que salen de la línea de vasos (en vivo con el gemelo)
// En vivo: cada vez que sube Cajas_U311 entra una caja; avanza a la velocidad de BC311; Sensor_Robot_U311 enciende la toma.
// Sin señal del PLC la banda queda quieta y vacía: nunca se mueve sola.
const BC_W = 92, BC_GAP = 14;
const BC = { raf: 0, ultimo: null as number | null, paletizadas: [] as { n: number; t: number; lote: string; demo: boolean }[] };
function presentacionDe(producto: string, maquina = 'U311') {
  const ps = D.presentaciones.filter((p) => p.producto === producto);
  const quiere = maquina === 'U312' ? /Botella/ : maquina === 'U313' ? /Pote|Vaso/ : /Vaso|Bloque|Caja/;
  return ps.find((p) => quiere.test(p.nombre)) ?? ps[0] ?? { codigo: producto.slice(0, 2), nombre: 'Unidad', unidades_caja: 12, l_por_caja: 12 };
}
function bcContexto() {
  const m = D.maquinas.find((x) => x.codigo === 'U311');
  const o = D.ordenes.find((x) => x.codigo === m?.orden) ?? D.ordenes.filter((x) => x.maquina === 'U311').at(-1);
  const producto = o?.producto ?? 'YF · Yogurt con fresa';
  const l = o ? D.lotes.filter((x) => x.orden === o.codigo).at(-1) : null;
  return { producto, p: presentacionDe(producto, 'U311'), lote: l?.codigo ?? '', orden: o?.codigo ?? '' };
}
function bcVivo() {
  try { const e = JSON.parse(gmV('Estado_PLC')?.v ?? '{}'); return (e.estado === 'online' && gmAhora() - Number(e.t) < 60000) || nxCambiando(); } catch { return false; }
}
function bcCaja(n: number, ctx: ReturnType<typeof bcContexto>, demo: boolean) {
  const cod = String(ctx.producto).slice(0, 2);
  return h('div', { class: `bc-caja p-${cod}${demo ? ' demo' : ''}`, 'data-n': n },
    h('span', { class: 'bc-cinta' }),
    h('span', { class: 'bc-etq' },
      h('b', { class: 'mono' }, `CJ-${String(n).padStart(5, '0')}`),
      h('small', {}, `${ctx.p.codigo} · ${ctx.p.unidades_caja} u`),
      h('i', { class: 'bc-barras' }),
      h('small', { class: 'mono' }, ctx.lote || 'lote —')));
}
// La banda es un espejo del NX de Pablo: nada se mueve si el PLC no lo manda.
//  · las cajas se cuentan en la etiquetadora (documento de tags, tabla 14): mientras Sensor_Caja_En_Etiquetadora_U311 = 1
//    la caja se ve en la estación de etiquetado y destella con Etiquetadora_311_Aplicar; al subir Cajas_U311 sale por BC311;
//  · avanza solo con Banda_BC311_Marcha y a Banda_BC311_Velocidad (BC311 se dibuja como 3 m de banda hasta la toma);
//  · Sensor_Robot_U311 = 1 pone una caja en la toma (si el NX la tiene ahí, aquí también) y al volver a 0 el robot la tomó.
const BC_LARGO_MM = 3000;
function bandaCajas() {
  const pista = h('div', { class: 'bc-pista' },
    h('div', { class: 'bc-rodillos' }),
    h('div', { class: 'bc-est', 'data-bc-est': '' }, h('span', { class: 'bc-est-marco' }), h('div', { class: 'bc-est-caja', 'data-bc-est-caja': '' })),
    h('div', { class: 'bc-cajas', 'data-bc-cajas': '' }),
    h('div', { class: 'bc-lector', 'data-bc-lector': '' }, h('i', { class: 'c1' }), h('i', { class: 'c2' }), h('i', { class: 'c3' }), h('i', { class: 'c4' })),
    h('div', { class: 'bc-fin mono' }, 'Celda IRB 660', h('span', {}, '→')),
    h('div', { class: 'bc-espera', 'data-bc-espera': '' }, h('b', {}, 'Esperando la señal del NX'), h('span', {}, 'La banda se moverá igual que en la escena de NX en cuanto el PLC empiece a publicar.')));
  const el = h('div', { class: 'bc', 'data-bc': '' },
    h('div', { class: 'bc-cab' },
      h('div', { class: 'bc-modo', 'data-bc-modo': '' }),
      h('dl', { class: 'bc-datos' },
        h('div', {}, h('dt', {}, 'Cajas U311'), h('dd', { 'data-bc-cont': '' }, '—')),
        h('div', {}, h('dt', {}, 'Banda BC311'), h('dd', { 'data-bc-vel': '' }, '—')),
        h('div', {}, h('dt', {}, 'Etiquetadora'), h('dd', { 'data-bc-etq': '' }, '—')),
        h('div', {}, h('dt', {}, 'Toma del robot'), h('dd', { 'data-bc-toma': '' }, '—')),
        h('div', {}, h('dt', {}, 'Producto'), h('dd', { 'data-bc-prod': '' }, '—')),
        h('div', {}, h('dt', {}, 'Lote del MES'), h('dd', { class: 'mono', 'data-bc-lote': '' }, '—')))),
    pista,
    h('div', { class: 'bc-pie' }, h('span', { class: 'mono bc-pie-t' }, 'Últimas cajas tomadas por el robot'), h('ol', { class: 'bc-hechas', 'data-bc-hechas': '' })));
  cancelAnimationFrame(BC.raf);
  let t0 = performance.now(), sensorAntes = false, vivoAntes = false;
  BC.ultimo = null;
  const cajas: { n: number; x: number; el: HTMLElement; lote: string }[] = [];
  const capa = () => el.querySelector('[data-bc-cajas]')!;
  const nueva = (n: number, x: number) => {
    const ctx = bcContexto();
    const c = { n, x, el: bcCaja(n, ctx, false), lote: ctx.lote };
    c.el.style.transform = `translateX(${x.toFixed(1)}px)`;
    capa().append(c.el);
    return c;
  };
  const tic = (now: number) => {
    if (!el.isConnected) { cancelAnimationFrame(BC.raf); return; }
    const dt = Math.min(0.25, (now - t0) / 1000); t0 = now;
    const vivo = bcVivo();
    const ancho = pista.clientWidth || 900, xToma = ancho * 0.78 - BC_W / 2, xEtq = 28;
    if (!vivo) {
      if (vivoAntes) { cajas.splice(0).forEach((c) => c.el.remove()); BC.ultimo = null; }
      vivoAntes = false;
      BC.raf = requestAnimationFrame(tic);
      return;
    }
    vivoAntes = true;
    const marcha = gmB('Banda_BC311_Marcha') && !gmB('Paro_Emergencia');
    const vel = gmN('Banda_BC311_Velocidad') ?? 0;
    const pxs = marcha ? (vel / BC_LARGO_MM) * xToma : 0;
    // cajas nuevas: las que cuenta el PLC
    const cont = gmN('Cajas_U311');
    if (cont != null) {
      if (BC.ultimo != null && cont > BC.ultimo) for (let k = Math.max(BC.ultimo + 1, cont - 3); k <= cont; k++) cajas.push(nueva(k, xEtq - (cont - k) * (BC_W + BC_GAP)));
      if (BC.ultimo == null || cont < BC.ultimo) BC.ultimo = cont; else BC.ultimo = Math.max(BC.ultimo, cont);
    }
    // la toma manda: si el NX tiene una caja en el sensor, aquí también
    const sensor = gmB('Sensor_Robot_U311');
    if (sensor && !(cajas[0] && cajas[0].x >= xToma - 1)) {
      if (cajas[0] && cajas[0].x > xToma - (BC_W + BC_GAP) * 2) cajas[0].x = xToma; // estaba llegando: se ajusta a la toma
      else cajas.unshift(nueva(cont ?? 0, xToma));
    }
    if (!sensor && sensorAntes && cajas[0] && cajas[0].x >= xToma - 1) {
      const c = cajas.shift()!;
      c.el.classList.add('sale');
      BC.paletizadas.unshift({ n: c.n, t: Date.now(), lote: c.lote, demo: false });
      BC.paletizadas.length = Math.min(BC.paletizadas.length, 5);
      setTimeout(() => c.el.remove(), 700);
    }
    sensorAntes = sensor;
    // avance con cola: ninguna caja pasa a la de adelante ni la toma
    for (let i = 0; i < cajas.length; i++) {
      const c = cajas[i], adelante = cajas[i - 1];
      const tope = adelante ? adelante.x - BC_W - BC_GAP : xToma;
      c.x = Math.min(c.x + pxs * dt, tope);
      c.el.style.transform = `translateX(${c.x.toFixed(1)}px)`;
      c.el.classList.toggle('toma', !adelante && c.x >= xToma - 1 && sensor);
    }
    el.querySelector('[data-bc-lector]')!.classList.toggle('on', sensor);
    // estación de etiquetado: la caja que el PLC todavía no cuenta
    const est = el.querySelector<HTMLElement>('[data-bc-est]')!;
    const enEtq = gmB('Sensor_Caja_En_Etiquetadora_U311');
    est.classList.toggle('ocupada', enEtq);
    est.classList.toggle('aplica', gmB('Etiquetadora_311_Aplicar'));
    const fantasma = el.querySelector<HTMLElement>('[data-bc-est-caja]')!;
    if (enEtq && !fantasma.firstChild) fantasma.append(bcCaja((cont ?? 0) + 1, bcContexto(), false));
    if (!enEtq && fantasma.firstChild) fantasma.replaceChildren();
    BC.raf = requestAnimationFrame(tic);
  };
  const datos = () => {
    if (!el.isConnected) return;
    const vivo = bcVivo(), ctx = bcContexto();
    el.classList.toggle('espera', !vivo);
    const enMarcha = vivo && gmB('Banda_BC311_Marcha') && !gmB('Paro_Emergencia');
    el.classList.toggle('marcha', enMarcha);
    const pxsR = ((gmN('Banda_BC311_Velocidad') ?? 0) / BC_LARGO_MM) * ((pista.clientWidth || 900) * 0.78 - BC_W / 2);
    el.style.setProperty('--rod-dur', `${pxsR > 1 ? (34 / pxsR).toFixed(2) : 1.1}s`);
    el.querySelector('[data-bc-modo]')!.replaceChildren(vivo
      ? h('span', { class: 'gm-chip ok' }, h('i', {}), gmB('Banda_BC311_Marcha') ? 'En vivo · banda en marcha' : 'En vivo · banda detenida')
      : h('span', { class: 'gm-chip' }, 'Sin señal del PLC'));
    el.querySelector('[data-bc-cont]')!.textContent = gmN('Cajas_U311') == null ? '—' : miles(gmN('Cajas_U311')!);
    el.querySelector('[data-bc-vel]')!.textContent = vivo && gmN('Banda_BC311_Velocidad') != null ? `${miles(gmN('Banda_BC311_Velocidad')!)} mm/s` : '—';
    el.querySelector('[data-bc-etq]')!.textContent = vivo ? (gmB('Etiquetadora_311_Aplicar') ? 'etiquetando' : gmB('Sensor_Caja_En_Etiquetadora_U311') ? 'caja en espera' : 'libre') : '—';
    el.querySelector('[data-bc-toma]')!.textContent = vivo ? (gmB('Sensor_Robot_U311') ? 'caja esperando' : 'libre') : '—';
    el.querySelector('[data-bc-prod]')!.textContent = `${String(ctx.producto).split(' · ')[1] ?? ctx.producto} · ${ctx.p.nombre}`;
    el.querySelector('[data-bc-lote]')!.textContent = ctx.lote || '—';
    el.querySelector('[data-bc-hechas]')!.replaceChildren(...(BC.paletizadas.length ? BC.paletizadas.map((p) => h('li', {},
      h('b', { class: 'mono' }, `CJ-${String(p.n).padStart(5, '0')}`), h('span', {}, p.lote || '—'), h('small', { class: 'mono' }, hora(p.t)))) : [h('li', { class: 'vacia' }, 'Ninguna en esta sesión.')]));
    setTimeout(datos, 1000);
  };
  BC.raf = requestAnimationFrame(tic);
  setTimeout(datos, 0);
  return el;
}

// ---------- Trazabilidad: la caja del lote abierta, con sus unidades
function cajaDelLote(l: Fila, o: Fila | undefined, r: Fila | undefined) {
  const p = presentacionDe(l.producto, o?.maquina ?? (l.producto.startsWith('YG') ? 'U313' : 'U311'));
  const n = Number(p.unidades_caja) || 12;
  const cols = n >= 24 ? 6 : n >= 12 ? 4 : 3;
  const cajas = Math.floor(Number(l.litros) / Number(p.l_por_caja || 1));
  const tipo = /Botella/.test(p.nombre) ? 'botella' : /Pote/.test(p.nombre) ? 'pote' : /Bloque/.test(p.nombre) ? 'bloque' : /Caja/.test(p.nombre) ? 'tetra' : 'vaso';
  const ficha = h('p', { class: 'cj-ficha' }, 'Toca una unidad para ver su ficha.');
  const grid = h('div', { class: `cj-grid ${tipo}`, style: `--cols:${cols}` }, Array.from({ length: n }, (_, i) => h('button', {
    type: 'button', class: `cj-u p-${String(l.producto).slice(0, 2)}`, style: `--k:${i}`, 'aria-label': `Unidad ${i + 1} de ${n}`,
    onclick: (e: Event) => {
      grid.querySelectorAll('.cj-u').forEach((b) => b.classList.toggle('sel', b === e.currentTarget));
      ficha.replaceChildren(h('b', {}, `Unidad ${i + 1} de ${n} · ${p.nombre}`), h('span', {}, ` · lote ${l.codigo}${r ? ` · leche de ${r.proveedor} (${r.codigo})` : ''}${o ? ` · orden ${o.codigo}` : ''}`));
    },
  })));
  return h('div', { class: 'cj' },
    h('div', { class: 'cj-caja' },
      h('i', { class: 'cj-solapa n' }), h('i', { class: 'cj-solapa s' }), h('i', { class: 'cj-solapa e' }), h('i', { class: 'cj-solapa o' }),
      grid),
    h('div', { class: 'cj-info' },
      h('span', { class: 'mono gold' }, 'Caja del lote'),
      h('b', {}, `${String(l.producto).split(' · ')[1] ?? l.producto} · ${p.nombre}`),
      h('dl', {},
        h('dt', {}, 'Por caja'), h('dd', {}, `${n} unidades · ${miles(Number(p.l_por_caja), 1)} L`),
        h('dt', {}, 'Cajas del lote'), h('dd', {}, `${miles(cajas)} (${miles(cajas * n)} unidades)`),
        h('dt', {}, 'Presentación'), h('dd', {}, p.codigo)),
      ficha));
}


// ---------- Conexión del equipo: verde si llegan datos en vivo del computador de cada compañero (regla en equipo-conexion.ts)
const BASE_WEB = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
const FOTO_EQUIPO: Record<string, string> = { pablo: 'pablo.webp', david: 'david.webp', daniel: 'daniel.webp', luis: 'luis.webp' };
const LUZ_TXT: Record<string, string> = { ok: 'En línea', espera: 'Sin latido', off: 'Desconectado' };
function panelEquipo(compacto = false) {
  const el = h('div', { class: `eq-con${compacto ? ' compacto' : ''}`, 'aria-live': 'polite' });
  let primera = true;
  const ficha = (x: Sistema) => h(compacto ? 'a' : 'div', { class: `eq-p ${x.luz}`, ...(compacto ? { href: '#gemelo' } : {}), title: `${x.persona} · ${x.sistema}: ${x.detalle}` },
    h('span', { class: 'eq-foto' }, FOTO_EQUIPO[x.id] ? h('img', { src: `${BASE_WEB}equipo/${FOTO_EQUIPO[x.id]}`, alt: '', width: 44, height: 44 }) : h('b', {}, x.persona[0]), h('i', { class: 'eq-luz' })),
    h('span', { class: 'eq-t' }, h('b', {}, x.persona), h('small', {}, x.sistema)),
    h('span', { class: `eq-proc ${x.proceso.p}` }, h('i', {}), x.luz === 'off' ? 'Fuera de línea' : x.proceso.texto),
    compacto ? null : h('span', { class: 'eq-e' }, h('b', {}, x.estado || LUZ_TXT[x.luz]), h('small', {}, x.detalle)));
  const pintar = () => {
    if (!primera && !el.isConnected) return;
    primera = false;
    const brokerOk = GM.estado === 'conectado' || GM_REP.on;
    const ss = estadoEquipo(GM.v, Date.now(), brokerOk, GM_CAMBIO);
    const n = ss.filter((x) => x.luz === 'ok').length;
    el.replaceChildren(
      h('div', { class: 'eq-cab' },
        GM_REP.on
          ? h('span', { class: 'eq-broker rep' }, h('i', {}), `Reproducción de la corrida del 7 de diciembre · ${gmMmss(Date.now() - GM_REP.t0)} de ${gmMmss(GM_REP.dur)}`)
          : h('span', { class: `eq-broker ${brokerOk ? 'ok' : 'off'}` }, h('i', {}), brokerOk ? 'Broker MQTT conectado' : `Broker MQTT: ${GM.estado}`),
        h('span', { class: 'eq-resumen' }, `${n} de ${ss.length} conectados`),
        compacto ? h('a', { class: 'eq-ir', href: '#gemelo' }, 'Ver el gemelo →')
          : h('button', { type: 'button', class: `eq-rep${GM_REP.on ? ' on' : ''}`, onclick: () => (GM_REP.on ? detenerCorrida() : reproducirCorrida()) }, GM_REP.on ? '■ Volver al vivo' : GM_REP.cargando ? 'Cargando…' : '▶ Reproducir la corrida del 7 de diciembre')),
      h('div', { class: 'eq-lista' }, ss.map(ficha)));
    setTimeout(pintar, 1000);
  };
  setTimeout(pintar, 0);
  return el;
}

// ---------- Registro de la sesión: graba lo que pasa en la línea mientras el equipo opera (lógica en grabacion.ts)
// Se guarda en este navegador (últimas 8 sesiones); los paros cerrados pasan al MES (tabla paros, origen «Gemelo digital»).
const GR_CLAVE = 'mekvra-gemelo-sesiones';
const GR_MAX = 8;
let GR_LISTA: Sesion[] = (() => { try { const x = JSON.parse(localStorage.getItem(GR_CLAVE) ?? '[]'); return Array.isArray(x) ? x : []; } catch { return []; } })();
let GR_ACTUAL: Sesion | null = GR_LISTA.find((x) => x.fin == null) ?? null;
if (GR_ACTUAL) GR_ACTUAL.eventos.push({ t: Date.now(), tipo: 'orden', texto: 'Se volvió a abrir el portal: la grabación sigue (lo que pasó con el portal cerrado no quedó)' });
let grSucio = false, grGuardadoT = 0, grVerId = GR_ACTUAL?.id ?? GR_LISTA[0]?.id ?? '', grSel: { k: 't' | 'e'; i: number } | null = null, grFijo = false;
function grGuardar() {
  GR_LISTA = GR_LISTA.slice(0, GR_MAX);
  try { localStorage.setItem(GR_CLAVE, JSON.stringify(GR_LISTA)); } catch { /* almacenamiento lleno: se conserva en memoria */ }
  grSucio = false; grGuardadoT = Date.now();
}
const grHms = (ms: number) => { const x = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(x / 3600)).padStart(2, '0')}:${String(Math.floor((x % 3600) / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const grSeg = (t: number) => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const grFalla = (causa: string) => /emergencia|guarda|PLC/i.test(causa);
const GR_ICONO: Record<TipoEvento, string> = { inicio: 'rec', fin: 'rec', arranque: 'on', paro: 'off', receta: 'dato', emergencia: 'mal', 'emergencia-fin': 'ok', guarda: 'mal', 'guarda-fin': 'ok', 'plc-caido': 'mal', 'plc-vuelve': 'ok', robot: 'ok', 'robot-fin': 'off', orden: 'orden' };
function grIniciar() {
  if (GR_ACTUAL) return;
  if (GM.estado !== 'conectado') { aviso('Todavía no hay conexión con el broker MQTT. Espere a que diga «Conectado» y vuelva a intentar.', true); return; }
  GR_ACTUAL = nuevaSesion(Date.now(), GM.v);
  GR_LISTA.unshift(GR_ACTUAL); grVerId = GR_ACTUAL.id; grSel = null; grFijo = false;
  grGuardar(); aviso('Grabando la sesión. Todo lo que pase en la línea queda registrado.');
}
function grDetener() {
  if (!GR_ACTUAL) return;
  grTerminar(GR_ACTUAL, Date.now());
  const r = grResumen(GR_ACTUAL, Date.now());
  GR_ACTUAL = null; grGuardar();
  aviso(`Sesión guardada: ${dur(r.dura)}, ${r.paros.length} ${r.paros.length === 1 ? 'paro' : 'paros'} y ${miles(r.totalCajas)} cajas.`);
}
async function grPasarAlMes(x: Sesion) {
  if (!sb) { aviso('El MES no está conectado a la base de datos.', true); return; }
  const ps = parosParaMes(x);
  if (!ps.length) { aviso('No hay paros nuevos para pasar al MES: se pasan los paros ya cerrados de 5 s o más.'); return; }
  if (await guardar(sb.from('paros').insert(ps.map((p) => p.fila)), `${ps.length} ${ps.length === 1 ? 'paro pasó' : 'paros pasaron'} al MES de U311, marcados como «Gemelo digital».`, 'paros')) {
    ps.forEach((p) => (p.tramo.enviado = true));
    x.eventos.push({ t: Date.now(), tipo: 'orden', texto: `${ps.length} ${ps.length === 1 ? 'paro registrado' : 'paros registrados'} en el MES` });
    grGuardar();
  }
}
function grDescargar(x: Sesion) {
  const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + csvSesion(x)], { type: 'text/csv;charset=utf-8' })), download: `gemelo_sesion_${x.id}.csv` }) as HTMLAnchorElement;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function grBorrar(x: Sesion) {
  if (x.fin == null) return;
  if (!confirm('¿Borrar esta sesión de este navegador? Los paros que ya pasaron al MES se quedan allá.')) return;
  GR_LISTA = GR_LISTA.filter((y) => y.id !== x.id); grVerId = GR_ACTUAL?.id ?? GR_LISTA[0]?.id ?? ''; grSel = null; grGuardar();
}

// cinta de tiempo: tramos de marcha y paro con los eventos encima
function grCinta(x: Sesion, ahora: number, alPintar: () => void) {
  const W = 1000, X0 = 8, X1 = W - 8, YE = 22, Y0 = 40, Y1 = 70, H = 96;
  const fin = x.fin ?? ahora, t0 = x.inicio, span = Math.max(30000, fin - t0);
  const px = (t: number) => X0 + ((t - t0) / span) * (X1 - X0);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gr-cinta', role: 'img', 'aria-label': `Línea de tiempo de la sesión: ${x.tramos.length} tramos y ${x.eventos.length} eventos` });
  svg.append(s('rect', { x: X0, y: Y0, width: X1 - X0, height: Y1 - Y0, rx: 4, class: 'gr-sd' }));
  const elegir = (k: 't' | 'e', i: number) => () => { if (!grFijo) { grSel = { k, i }; alPintar(); } };
  const fijar = (k: 't' | 'e', i: number) => () => { grFijo = !(grFijo && grSel?.k === k && grSel.i === i); grSel = { k, i }; alPintar(); };
  x.tramos.forEach((tr, i) => {
    const a = px(tr.a), b = px(tr.b ?? fin), sel = grSel?.k === 't' && grSel.i === i;
    const g = s('g', { class: `gr-tr ${tr.marcha ? 'marcha' : grFalla(tr.causa) ? 'falla' : 'parada'}${sel ? ' sel' : ''}`, tabindex: 0, role: 'button',
      'aria-label': `${tr.marcha ? 'En marcha' : tr.causa}: ${grSeg(tr.a)} a ${tr.b ? grSeg(tr.b) : 'ahora'}`,
      onmouseenter: elegir('t', i), onfocus: elegir('t', i), onclick: fijar('t', i) });
    g.append(s('rect', { x: a, y: Y0 - 4, width: Math.max(2, b - a), height: Y1 - Y0 + 8, class: 'gr-hit' }),
      s('rect', { x: a + 0.5, y: Y0, width: Math.max(1.5, b - a - 1), height: Y1 - Y0, rx: 3, class: 'gr-barra' }));
    svg.append(g);
  });
  // eventos que importan encima de la cinta (las órdenes y los datos van solo en la bitácora)
  x.eventos.forEach((e, i) => {
    if (!['arranque', 'paro', 'receta', 'emergencia', 'guarda', 'plc-caido', 'plc-vuelve'].includes(e.tipo)) return;
    const cx = px(e.t), sel = grSel?.k === 'e' && grSel.i === i;
    const g = s('g', { class: `gr-ev ${GR_ICONO[e.tipo]}${sel ? ' sel' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${grSeg(e.t)}: ${e.texto}`, onmouseenter: elegir('e', i), onfocus: elegir('e', i), onclick: fijar('e', i) });
    g.append(s('rect', { x: cx - 7, y: YE - 12, width: 14, height: 28, class: 'gr-hit' }), s('line', { x1: cx, x2: cx, y1: YE + 4, y2: Y0 - 1, class: 'gr-tallo' }),
      e.tipo === 'receta' ? s('rect', { x: cx - 4, y: YE - 4, width: 8, height: 8, transform: `rotate(45 ${cx} ${YE})`, class: 'gr-marca' }) : s('circle', { cx, cy: YE, r: 4.5, class: 'gr-marca' }));
    svg.append(g);
  });
  if (x.fin == null) svg.append(s('line', { x1: px(fin), x2: px(fin), y1: Y0 - 8, y2: Y1 + 8, class: 'gr-ahora' }));
  // eje: inicio, mitad y fin
  [[t0, 'start'], [t0 + span / 2, 'middle'], [fin, 'end']].forEach(([t, an]) => svg.append(s('text', { x: px(Number(t)), y: H - 6, 'text-anchor': an, class: 'gr-eje' }, an === 'end' && x.fin == null ? 'ahora' : grSeg(Number(t)))));
  return svg;
}

function panelGrabacion() {
  const el = h('div', { class: 'gr' });
  let primera = true, ultimoPintado = 0;
  const pintar = () => {
    const ahora = Date.now();
    ultimoPintado = ahora;
    if (GR_ACTUAL) { if (grRevisar(GR_ACTUAL, ahora)) grSucio = true; if (grSucio && ahora - grGuardadoT > 3000) grGuardar(); }
    const x = GR_LISTA.find((y) => y.id === grVerId) ?? GR_ACTUAL ?? null;
    const grabando = !!GR_ACTUAL && x === GR_ACTUAL;
    const r = x ? grResumen(x, ahora) : null;
    const pendientes = x ? parosParaMes(x).length : 0;
    const brokerOk = GM.estado === 'conectado';
    const kpi = (t: string, v: string, sub: string, cls = '') => h('div', { class: `gr-k ${cls}` }, h('span', { class: 'mono' }, t), h('b', {}, v), h('small', {}, sub));
    // ficha del tramo o evento señalado
    let ficha: Kid = h('span', { class: 'gr-ayuda' }, x ? 'Señale un tramo o un evento de la cinta para ver el detalle; con un clic queda fijo.' : '');
    if (x && grSel?.k === 't' && x.tramos[grSel.i]) {
      const tr = x.tramos[grSel.i];
      ficha = [h('i', { class: `gr-pt ${tr.marcha ? 'marcha' : grFalla(tr.causa) ? 'falla' : 'parada'}` }), h('b', {}, tr.marcha ? 'En marcha' : tr.causa),
        h('span', { class: 'mono' }, `${grSeg(tr.a)} → ${tr.b ? grSeg(tr.b) : 'ahora'} · ${dur((tr.b ?? x.fin ?? ahora) - tr.a)}`),
        !tr.marcha && tr.causa !== 'Detenida al iniciar' ? h('span', { class: `gr-mes ${tr.enviado ? 'ok' : ''}` }, tr.enviado ? 'ya está en el MES' : tr.b == null ? 'sigue detenida' : (tr.b - tr.a) < 5000 ? 'menos de 5 s: no pasa al MES' : 'listo para el MES') : null,
        grFijo ? h('small', { class: 'mono' }, 'fijo') : null];
    } else if (x && grSel?.k === 'e' && x.eventos[grSel.i]) {
      const e = x.eventos[grSel.i];
      ficha = [h('i', { class: `gr-pe ${GR_ICONO[e.tipo]}` }), h('b', {}, e.texto), h('span', { class: 'mono' }, grSeg(e.t)), e.topico ? h('code', {}, e.topico) : null, grFijo ? h('small', { class: 'mono' }, 'fijo') : null];
    }
    const scroll = el.querySelector('.gr-bit ol')?.scrollTop ?? 0;
    el.replaceChildren(
      h('div', { class: 'gr-cab' },
        h('div', { class: `gr-estado${grabando ? ' rec' : ''}` },
          h('i', { class: 'gr-luz' }),
          h('div', {},
            h('b', {}, grabando ? 'Grabando' : x ? (x.fin == null ? 'Sesión en curso' : `Sesión del ${new Date(x.inicio).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' })}`) : 'Lista para grabar'),
            h('span', { class: 'mono' }, grabando || (x && x.fin == null) ? `${grHms(ahora - x!.inicio)} · ${miles(x!.mensajes)} mensajes en vivo` : x ? `${grSeg(x.inicio)} → ${grSeg(x.fin!)} · ${dur(x.fin! - x.inicio)}` : brokerOk ? 'Broker conectado · esperando que el equipo opere' : `Broker MQTT: ${GM.estado}`))),
        h('div', { class: 'gr-acc' },
          GR_ACTUAL ? h('button', { type: 'button', class: 'm-btn gr-rec on', onclick: () => { grDetener(); pintar(); } }, h('i', {}), 'Detener')
            : h('button', { type: 'button', class: 'm-btn gr-rec', disabled: !brokerOk, title: brokerOk ? 'Empieza a grabar lo que llegue del gemelo' : 'Espere la conexión con el broker', onclick: () => { grIniciar(); pintar(); } }, h('i', {}), 'Grabar sesión'),
          x ? h('button', { type: 'button', class: 'm-btn sec', disabled: !pendientes, title: pendientes ? 'Registra en el MES los paros cerrados de 5 s o más' : 'No hay paros nuevos para pasar', onclick: async () => { await grPasarAlMes(x); pintar(); } }, pendientes ? `Pasar ${pendientes} ${pendientes === 1 ? 'paro' : 'paros'} al MES` : 'Paros al día en el MES') : null,
          x ? h('button', { type: 'button', class: 'm-btn sec', onclick: () => grDescargar(x) }, 'Descargar CSV') : null)),
      h('div', { class: 'gr-kpis' },
        kpi('Tiempo en marcha', r?.disponibilidad == null ? '—' : `${miles(r.disponibilidad, 1)} %`, r ? `${dur(r.marcha)} de ${dur(r.marcha + r.parada)} con dato` : 'disponibilidad observada', 'grande'),
        kpi('Paros', r ? miles(r.paros.length) : '—', r ? (r.paros.length ? `${dur(r.parada)} detenida` : 'ninguno') : 'con su causa'),
        kpi('Cajas producidas', r ? miles(r.totalCajas) : '—', r ? GR_LINEAS.map((l) => `${GR_NOMBRE[l]} ${miles(r.cajas[l])}`).join(' · ') : 'U311 · U312 · U313'),
        kpi('Tomadas por el robot', r ? miles(r.robot) : '—', r ? (r.totalCajas ? `${miles(Math.min(100, (r.robot / r.totalCajas) * 100))} % de lo producido` : 'cajas que salen de la toma') : 'IRB 660'),
        kpi('OEE del SCADA', r?.oee == null ? '—' : `${miles(r.oee, 1)} %`, r?.oee == null ? 'promedio de la sesión' : `promedio · último ${miles(r.oeeUlt!, 1)} %`),
        kpi('Receta', x?.recetas.length ? miles(x.recetas.at(-1)!) : '—', x?.recetas.length ? (r!.recetas.length > 1 ? `cajas/h · ${r!.recetas.length} usadas` : 'cajas/h') : 'cajas/h que aplica el PLC')),
      x ? h('div', { class: 'gr-linea' },
        grCinta(x, ahora, pintar),
        h('div', { class: 'gr-ley' }, h('span', {}, h('i', { class: 'gr-pt marcha' }), 'En marcha'), h('span', {}, h('i', { class: 'gr-pt parada' }), 'Detenida'), h('span', {}, h('i', { class: 'gr-pt falla' }), 'Emergencia, guarda o sin PLC'), h('span', {}, h('i', { class: 'gr-pt sd' }), 'Sin dato de la línea')),
        h('p', { class: 'gr-ficha', 'aria-live': 'polite' }, ficha))
        : h('ol', { class: 'gr-pasos' },
          h('li', {}, h('b', {}, '1'), h('span', {}, h('strong', {}, 'El equipo se conecta. '), 'Pablo con NX y el PLC, Daniel con el SCADA y Pinzón con RobotStudio, al mismo broker.')),
          h('li', {}, h('b', {}, '2'), h('span', {}, h('strong', {}, 'Grabar sesión. '), 'Desde ese momento queda cada arranque, paro y su causa, receta, caja producida, caja que toma el robot y el OEE del SCADA.')),
          h('li', {}, h('b', {}, '3'), h('span', {}, h('strong', {}, 'Pasar al MES. '), 'Al detener, los paros quedan en el registro de la llenadora U311 y todo se descarga en CSV.'))),
      x ? h('div', { class: 'gr-pie' },
        h('div', { class: 'gr-bit' }, h('span', { class: 'mono gr-t' }, `Bitácora · ${miles(x.eventos.length)} eventos`),
          h('ol', {}, [...x.eventos].map((e, i) => ({ e, i })).reverse().slice(0, 60).map(({ e, i }) => h('li', {
            class: `${grSel?.k === 'e' && grSel.i === i ? 'sel' : ''}`, onmouseenter: () => { if (!grFijo) { grSel = { k: 'e', i }; pintar(); } },
          }, h('span', { class: 'mono' }, grSeg(e.t)), h('i', { class: `gr-pe ${GR_ICONO[e.tipo]}` }), h('span', {}, e.texto))))),
        h('div', { class: 'gr-ses' }, h('span', { class: 'mono gr-t' }, 'Sesiones en este navegador'),
          GR_LISTA.length ? h('ul', {}, GR_LISTA.map((y) => {
            const ry = grResumen(y, ahora);
            return h('li', { class: y.id === x.id ? 'act' : '' },
              h('button', { type: 'button', onclick: () => { grVerId = y.id; grSel = null; grFijo = false; pintar(); } },
                h('b', {}, `${new Date(y.inicio).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })} · ${grSeg(y.inicio).slice(0, 5)}`),
                h('small', {}, y.fin == null ? 'grabando' : `${dur(ry.dura)} · ${ry.paros.length} ${ry.paros.length === 1 ? 'paro' : 'paros'} · ${miles(ry.totalCajas)} cajas`)),
              y.fin != null ? h('button', { type: 'button', class: 'gr-x', 'aria-label': 'Borrar esta sesión', title: 'Borrar de este navegador', onclick: () => { grBorrar(y); pintar(); } }, '×') : null);
          })) : vacio('Aún no hay sesiones.'),
          grabando ? null : GR_ACTUAL ? h('button', { type: 'button', class: 'm-btn mini', onclick: () => { grVerId = GR_ACTUAL!.id; pintar(); } }, 'Volver a la sesión en curso') : null))
        : null);
    const ol = el.querySelector('.gr-bit ol'); if (ol) ol.scrollTop = scroll;
  };
  // se repinta cada segundo mientras la ventana esté abierta (el reloj y la cinta avanzan solos)
  const latido = () => {
    if (!primera && !el.isConnected) return;
    primera = false;
    if (GR_ACTUAL || Date.now() - ultimoPintado > 4000) pintar();
    setTimeout(latido, 1000);
  };
  el.addEventListener('mouseleave', () => { if (!grFijo) { grSel = null; pintar(); } });
  setTimeout(latido, 0);
  return el;
}

// Niveles ISA-95 vistos desde el gemelo: la planta habla por MQTT (nivel 2) y el MES con el ERP por los cuatro mensajes.
function gmNiveles() {
  const d24 = Date.now() - 864e5, hay = D.integracion.length > 0;
  const n24 = (k: string) => D.integracion.filter((x) => x.mensaje === k && Date.parse(x.creado) >= d24).length;
  const msg = (k: string) => {
    const m = MENSAJES[k], ida = m.s.startsWith('ERP');
    return h('li', { class: `gn-msg ${ida ? 'ida' : 'vuelta'}` }, h('span', { class: 'gn-flecha mono', 'aria-hidden': 'true' }, ida ? '↓' : '↑'),
      h('div', {}, h('b', { class: 'mono' }, k), h('small', { class: 'mono' }, m.s), h('p', {}, m.t)),
      hay ? h('span', { class: 'gn-n mono' }, miles(n24(k)), h('small', {}, ' en 24 h')) : null);
  };
  const nivel = (n: string, t: string, d: string, cls = '') => h('div', { class: `gn-nivel ${cls}` }, h('span', { class: 'mono gn-k' }, n), h('div', {}, h('b', {}, t), h('p', {}, d)));
  return h('div', { class: 'gn' },
    nivel('Nivel 4', 'ERP del cliente', 'Pedidos, planeación, compras, inventarios y nómina.', 'erp'),
    h('ul', { class: 'gn-msgs', 'aria-label': 'Mensajes ISA-95 entre el ERP y el MES' }, ...Object.keys(MENSAJES).map(msg)),
    nivel('Nivel 3', 'MES · Mekvra', 'Órdenes, lotes, calidad, mantenimiento y personal del turno.', 'mes'),
    h('div', { class: 'gn-paso mono' }, h('span', { 'aria-hidden': 'true' }, '↑'), ' Pasarela de planta: PLC y SCADA → MES cada 30 s'),
    nivel('Nivel 2', 'Control · esta ventana', 'PLC y NX, robot ABB, SCADA y Simulink por MQTT, en vivo.', 'planta'),
    puede(vIntegracion.roles) ? h('a', { class: 'gn-ir mono', href: '#integracion' }, 'Ver la integración →') : null);
}

const vGemelo: Vista = {
  id: 'gemelo', mod: 'mes', titulo: 'Gemelo digital en vivo', grupo: 'Piso de planta', roles: ['Operario', 'Supervisor', 'Jefe de planta', 'Mantenimiento', 'Calidad'],
  montar(c) {
    c.append(h('div', { class: 'bento gemelo' },
      h('section', { class: 'm-card b-12 eq-card' }, gmCab('Conexión del equipo', 'Verde: llegan datos en vivo del computador de cada uno en los últimos 20 s · rojo: no llega nada · solo cuentan mensajes en vivo, no los guardados'), panelEquipo()),
      h('section', { class: 'm-card b-12 gn-card' }, gmCab('De la planta al ERP · ISA-95', 'Lo que se ve aquí es el nivel 2. El MES lo recibe y se comunica con el ERP del cliente con los cuatro mensajes de ISA-95: dos bajan con lo que hay que producir y dos suben con lo que se produjo.'), gmNiveles()),
      h('section', { class: 'm-card b-12 gr-card' }, gmCab('Registro de la sesión', 'Graba lo que pasa en la línea mientras el equipo opera: arranques, paros y su causa, recetas, cajas y OEE. Al terminar, los paros pasan al MES y todo se descarga en CSV.'), panelGrabacion()),
      h('section', { class: 'm-card b-12' }, gmCab('Turno y OEE del SCADA', 'Lo que calcula el SCADA de Daniel · MEVKRA/SCADA/OEE cada 10 s y MEVKRA/SCADA/Turno'), h('div', { 'data-gm-oee': '' })),
      h('section', { class: 'm-card b-12' }, gmCab('Órdenes del SCADA', 'Cada orden que manda Daniel, con su tópico MQTT y si el PLC de Pablo ya la aplicó'), h('div', { 'data-gm-ordenes': '' })),
      h('div', { class: 'b-12', 'data-gm-estado': '' }),
      h('section', { class: 'm-card b-12 bc-card' }, gmCab('Salida de la línea de vasos', 'Espejo de la escena de NX: cajas de U311 por la banda BC311 hasta la toma del robot IRB 660 · cada caja lleva el lote que registra el MES'), bandaCajas()),
      h('section', { class: 'm-card b-12 ga-card' }, gmCab('Línea de yogurts en vivo', 'NX + PLC (Pablo) · SCADA (Daniel) · robot ABB (Pinzón): las bandas se mueven a su velocidad real y cada máquina se enciende cuando el PLC la activa. Elija una línea o señale un equipo para ver sus señales.'), gaEscena()),
      h('section', { class: 'm-card b-12' }, gmCab('Tronco común · pasteurización U122', 'Simulink · MEVKRA/TRONCO/variables · un mensaje por segundo', h('span', { 'data-gm-tr-est': '' })), h('div', { class: 'tr-grid' }, h('div', { class: 'ga-wrap' }, gaProceso(), gaTrLeyenda()), h('div', { class: 'tr-lado', 'data-gm-tronco': '' }))),
      h('section', { class: 'm-card b-12' }, gmCab('Fermentación de yogurt', 'Simulink · MEVKRA/YOGUR/variables · un mensaje cada 10 s por producto', h('span', { 'data-gm-yo-est': '' })), h('div', { class: 'ga-wrap' }, gaFerm()), h('div', { 'data-gm-yogur': '' })),
      h('section', { class: 'm-card b-6' }, gmCab('Bandas', 'Velocidad en mm/s y si está en marcha'), h('div', { 'data-gm-bandas': '' })),
      h('section', { class: 'm-card b-3' }, gmCab('Contadores', 'Cajas que salen de cada línea'), h('div', { 'data-gm-cont': '' })),
      h('section', { class: 'm-card b-3' }, gmCab('Seguridad', 'Puertas, paro y guardas'), h('div', { 'data-gm-seg': '' })),
      h('section', { class: 'm-card b-6' }, gmCab('Sensores', '27 señales del PLC · encendido = 1'), h('div', { 'data-gm-sen': '' })),
      h('section', { class: 'm-card b-6' }, gmCab('Actuadores y pasos', 'Lo que el PLC manda a mover'), h('div', { 'data-gm-act': '' })),
      h('section', { class: 'm-card b-6' }, gmCab('Robot ABB', 'Ejes en NX, tomas de caja y lo que manda RobotStudio'), h('div', { 'data-gm-rob': '' })),
      h('section', { class: 'm-card b-6' }, gmCab('Ejes', 'Posición medida (máximo una vez cada 500 ms)'), h('div', { 'data-gm-ejes': '' })),
      h('section', { class: 'm-card b-7' }, gmCab('Todos los tags', 'MEVKRA/NX/<tag> · retenidos', h('div', { class: 'gm-buscar' }, (() => {
        const i = inp('gm-buscar', { type: 'search', placeholder: 'Filtrar tag' }) as HTMLInputElement;
        i.value = GM.filtro;
        i.addEventListener('input', () => { GM.filtro = i.value; vGemelo.refrescar(); });
        return i;
      })())), h('div', { 'data-gm-tags': '' })),
      h('section', { class: 'm-card b-5' }, gmCab('Mensajes en vivo', 'Lo último que llega al broker'), h('div', { 'data-gm-log': '' })),
      h('p', { class: 'b-12 nota' }, 'Solo lectura: el portal se suscribe al broker público (MEVKRA/NX/#, MEVKRA/ABB/#, APM_ROBOT/#, MEVKRA/TRONCO/#, MEVKRA/YOGUR/#, MEVKRA/SCADA/#) y nunca publica. Las órdenes a la línea se dan desde el SCADA del portátil 3. Contrato de tópicos: «Comunicación MQTT por Node-RED» del 1 de diciembre.')));
    conectarGemelo();
  },
  refrescar() {
    const c = cont, ahora = Date.now();
    const q = (sel: string) => c.querySelector(sel);
    if (!q('[data-gm-estado]')) return;
    // estado
    let plc: { estado?: string; t?: number } = {};
    try { plc = JSON.parse(gmV('Estado_PLC')?.v ?? '{}'); } catch { plc = { estado: gmV('Estado_PLC')?.v }; }
    const plcOn = plc.estado === 'online';
    const ultimo = Math.max(0, ...[...GM.v.values()].filter((x) => !x.r).map((x) => x.t));
    const abb = GM.v.get('MEVKRA/ABB/Estado')?.v ?? (gmB('Robot_Enlace_ABB') ? 'Enlazado' : gmV('Robot_Enlace_ABB') ? 'Sin enlace' : '—');
    const brokerOk = GM.estado === 'conectado' || GM_REP.on;
    const est = (etq: string, val: string, sub: string, ok: boolean | null) => h('div', { class: `gm-est ${ok === true ? 'ok' : ok === false ? 'mal' : ''}` }, h('span', {}, h('i', {}), etq), h('b', {}, val), h('small', {}, sub));
    q('[data-gm-estado]')!.replaceChildren(h('div', { class: 'gm-franja' },
      est('Broker MQTT', GM_REP.on ? 'Reproducción' : brokerOk ? 'Conectado' : GM.estado.charAt(0).toUpperCase() + GM.estado.slice(1), GM_REP.on ? 'Corrida grabada el 7 de diciembre de 2026' : GM.err || 'broker.hivemq.com · WebSocket seguro', brokerOk),
      // el gateway publica Estado_PLC cada 5 s: si el último tiene más de un minuto, el portátil 1 está apagado y lo que se ve es el valor retenido
      (() => { const viejo = !plc.t || ahora - Number(plc.t) > 60000; return est('PLC de la línea', !plc.estado ? 'Sin dato' : viejo ? 'Sin señal' : plcOn ? 'En línea' : plc.estado, plc.t ? (viejo ? `último aviso hace ${dur(ahora - Number(plc.t))} (${plcOn ? 'en línea' : plc.estado})` : 'aviso cada 5 s') : 'Estado_PLC', !plc.estado ? null : viejo ? false : plcOn); })(),
      est('Línea de yogurts', gmV('Produciendo') ? (gmB('Produciendo') ? 'Produciendo' : 'Detenida') : 'Sin dato', `receta ${gmN('Receta_Activa') ?? '—'} cajas/h`, gmV('Produciendo') ? gmB('Produciendo') : null),
      (() => { const dv = estadoEquipo(GM.v, ahora, brokerOk, GM_CAMBIO)[1]; return dv.luz === 'ok' ? est('Robot ABB', 'RobotStudio en vivo', dv.detalle, true) : est('Robot ABB', abb, gmV('Robot_Enlace_ABB') ? (gmB('Robot_Enlace_ABB') ? 'RobotStudio enviando ángulos' : 'sin ángulos hace más de 3 s') : 'MEVKRA/ABB/Estado', gmV('Robot_Enlace_ABB') ? gmB('Robot_Enlace_ABB') : null); })(),
      est('Datos recibidos', miles(GM.v.size), ultimo ? `último cambio hace ${dur(ahora - ultimo)}` : GM.v.size ? 'solo valores retenidos' : 'esperando datos', GM.v.size ? true : null)));
    const [trEst, trCuerpo] = gmProceso('MEVKRA/TRONCO/variables', 1, 'Todavía no llega nada. El modelo Tronco_comun_U122.slx debe publicar un JSON cada 1 s en MEVKRA/TRONCO/variables.', (d, hi) => {
      const desvia = gmSi(d.FDV_1212), sp = trSp(d), out = trOut(d), tt2 = Number(d.TT_1212);
      const filas: [string, string, string, number[] | undefined, boolean?][] = [
        ['t_s', 'tiempo de simulación', trT(d.t_s), undefined],
        ['TT_1211', 'temperatura medida del lazo', gmFmt(d.TT_1211, '°C'), hi.TT_1211],
        ['TIC_1212 · sp', `punto de consigna${sp.receta ? ' (receta)' : ''}`, `${miles(sp.v, 1)} °C`, undefined],
        ['TIC_1212 · pv', 'medida que usa el PID', gmFmt(d.TT_1211, '°C'), undefined],
        ['TIC_1212 · out', 'salida del PID, sin la base de 66,67 %', out == null ? '—' : `${out > 0 ? '+' : ''}${miles(out, 1)} %`, undefined],
        ['TCV_1211', 'apertura de agua caliente: salida del PID + 66,67 %', gmFmt(d.TCV_1211, '%'), hi.TCV_1211],
        ['TI_1201', 'leche precalentada (constante del modelo)', gmFmt(d.TI_1201, '°C'), undefined],
        ['TT_1212', 'temperatura al final del tubo de retención', gmFmt(d.TT_1212, '°C'), hi.TT_1212, tt2 < 72],
        ['FDV_1212', 'desvío (1 = activo)', d.FDV_1212 == null ? '—' : desvia ? '1' : '0', undefined, desvia],
        ['FT_1214', 'caudal de alimentación', gmFmt(d.FT_1214, 'L/h'), hi.FT_1214],
        ['Q_silo_Lh', 'caudal que pasa al silo', gmFmt(d.Q_silo_Lh, 'L/h'), hi.Q_silo_Lh],
        ['nivel_tanque_pct', 'nivel del tanque de balance', gmFmt(d.nivel_tanque_pct, '%'), hi.nivel_tanque_pct],
        ['nivel_silo_pct', 'nivel del silo', gmFmt(d.nivel_silo_pct, '%'), hi.nivel_silo_pct],
      ];
      const estado = Number(d.FT_1214) > 0 ? (desvia ? 'en desvío' : 'en proceso') : 'detenido';
      return h('div', { class: 'tr-paneles' },
        h('section', { class: 'tr-panel' }, h('h4', {}, 'Variables'), h('p', { class: 'tr-nota' }, 'Un mensaje por segundo de simulación'),
          h('table', { class: 'tr-tabla' }, h('thead', {}, h('tr', {}, h('th', {}, 'Variable'), h('th', {}, 'Qué es'), h('th', {}, ''), h('th', {}, 'Valor'))),
            h('tbody', {}, filas.map(([k, t, v, serie, mal]) => h('tr', { class: mal ? 'mal' : '' }, h('td', { class: 'tr-k' }, k), h('td', {}, t), h('td', { class: 'tr-sp' }, gmSpark(serie, mal ? 'var(--viz-perdida)' : 'var(--viz-acento)')), h('td', { class: 'tr-m' }, v)))))),
        h('section', { class: 'tr-panel' }, h('h4', {}, 'Receta y lote'),
          h('dl', { class: 'tr-receta' },
            h('div', {}, h('dt', {}, 'Receta'), h('dd', {}, 'HTST U122 · 75 °C / 15 s')),
            h('div', {}, h('dt', {}, 'Rango de proceso'), h('dd', {}, '72 a 76 °C')),
            h('div', { class: desvia ? 'mal' : '' }, h('dt', {}, 'Estado del lote'), h('dd', {}, estado)),
            h('div', {}, h('dt', {}, 'Tiempo de simulación'), h('dd', {}, trT(d.t_s))),
            h('div', {}, h('dt', {}, 'Fuente de datos'), h('dd', {}, 'Simulink · Node-RED · MQTT')))));
    });
    q('[data-gm-tr-est]')!.replaceChildren(trEst);
    q('[data-gm-tronco]')!.replaceChildren(trCuerpo);
    const llegados = GM_PRODUCTOS.filter(([p]) => GM_PROC.has(`MEVKRA/YOGUR/variables#${p}`));
    const ultYo = Math.max(0, ...GM_PRODUCTOS.map(([p]) => GM_PROC.get(`MEVKRA/YOGUR/variables#${p}`)?.t ?? 0));
    q('[data-gm-yo-est]')!.replaceChildren(!llegados.length ? h('span', { class: 'gm-chip' }, 'Esperando datos')
      : ahora - ultYo < 32000 ? h('span', { class: 'gm-chip ok' }, h('i', {}), `en vivo · ${llegados.length} de 3 productos`) : h('span', { class: 'gm-chip' }, `sin datos hace ${dur(ahora - ultYo)}`));
    q('[data-gm-yogur]')!.replaceChildren(!llegados.length ? vacio('Todavía no llega nada. Los modelos Yogur_YN/YF/YG.slx publican un JSON cada 10 s por producto en MEVKRA/YOGUR/variables.')
      : h('div', { class: 'gm-ferm' }, GM_PRODUCTOS.map(([p, nombre, phCorte]) => {
        const [est, cuerpo] = gmProceso(`MEVKRA/YOGUR/variables#${p}`, 10, 'Sin datos de este producto todavía.', (d, hi) => {
          const fase = Number(d.fase);
          return h('div', { class: 'gm-ferm-c' },
            h('ol', { class: 'gm-pasos-f' }, GM_FASES.map((f, i) => h('li', { class: fase === i + 1 ? 'act' : fase > i + 1 ? 'hecho' : '' }, h('i', {}), h('span', {}, f)))),
            h('ul', { class: 'gm-proc tres' }, GM_YOGUR.map(([k, t, u]) => h('li', {}, h('span', {}, t), h('b', {}, gmFmt(d[k], u)), gmSpark(hi[k]),
              k === 'pH' ? h('small', { class: 'gm-nota' }, `corte a pH ${miles(phCorte, 2)}`) : null))),
            h('ul', { class: 'gm-seg gm-flags' }, ([['PCC4_ok', 'PCC-4 tratamiento térmico', true], ['corte', 'Corte de fermentación', null], ['listo_llenado', 'Listo para llenado', null]] as [string, string, boolean | null][]).map(([k, t, bueno]) => {
              const v = gmSi(d[k]); const ok = d[k] == null ? null : bueno == null ? (v ? true : null) : v === bueno;
              return h('li', { class: ok === true ? 'ok' : ok === false ? 'mal' : '' }, h('i', {}), h('span', {}, t), h('b', { class: 'mono' }, d[k] == null ? '—' : v ? 'sí' : 'no'));
            })),
            h('p', { class: 'gm-t' }, `Tiempo de simulación: ${gmHoras(d.t_s)}`));
        });
        return h('section', { class: 'gm-ferm-p' }, h('div', { class: 'gm-ferm-cab' }, h('div', {}, h('b', {}, nombre), h('span', { class: 'mono' }, p)), est), cuerpo);
      })));
    gaActualizar();
    if (!GM.v.size) {
      const msg = brokerOk ? 'Conectado al broker, pero todavía no llega nada de MEVKRA/. Cuando el portátil 1 (Node-RED + PLC) esté publicando, aquí aparecen los 123 tags; los retenidos llegan apenas se conecta.' : 'Conectando con el broker…';
      ['[data-gm-bandas]', '[data-gm-cont]', '[data-gm-seg]', '[data-gm-sen]', '[data-gm-act]', '[data-gm-rob]', '[data-gm-ejes]', '[data-gm-tags]', '[data-gm-log]'].forEach((k, i) => q(k)!.replaceChildren(i === 0 ? vacio(msg) : vacio('Sin datos todavía.')));
      return;
    }
    // bandas
    q('[data-gm-bandas]')!.replaceChildren(h('ul', { class: 'gm-bandas' }, GM_BANDAS.map((b) => {
      const vel = gmN(`Banda_${b}_Velocidad`), on = gmB(`Banda_${b}_Marcha`);
      return h('li', { class: on ? 'on' : '' }, h('i', {}), h('span', {}, b.replace(/_/g, ' ')), h('span', { class: 'gm-barra' }, h('i', { style: `width:${Math.min(100, ((vel ?? 0) / 1000) * 100)}%` })), h('b', { class: 'mono' }, vel == null ? '—' : `${miles(vel)} mm/s`));
    })));
    // contadores
    q('[data-gm-cont]')!.replaceChildren(h('ul', { class: 'gm-cont' },
      ['Cajas_U311', 'Cajas_U312', 'Cajas_U313'].map((t) => h('li', {}, h('span', {}, t.replace('Cajas_', 'Cajas ')), h('b', {}, gmN(t) == null ? '—' : miles(gmN(t)!)))),
      h('li', { class: 'sub' }, h('span', {}, 'Botellas en toma U312'), h('b', {}, String(gmN('Botellas_En_Toma_U312') ?? '—'))),
      h('li', { class: 'sub' }, h('span', {}, 'Potes en toma U313'), h('b', {}, String(gmN('Potes_En_Toma_U313') ?? '—')))));
    // seguridad
    q('[data-gm-seg]')!.replaceChildren(h('ul', { class: 'gm-seg' }, GM_SEGURIDAD.map(([t, bueno]) => {
      const x = gmV(t); const v = gmB(t); const ok = x ? v === bueno : null;
      return h('li', { class: ok === true ? 'ok' : ok === false ? 'mal' : '' }, h('i', {}), h('span', {}, gmNombre(t)), h('b', { class: 'mono' }, x ? (v ? '1' : '0') : '—'));
    })));
    // sensores y actuadores
    const luces = (tags: string[]) => h('ul', { class: 'gm-luces' }, tags.map((t) => h('li', { class: gmB(t) ? 'on' : gmV(t) ? '' : 'nd', title: `MEVKRA/NX/${t} = ${gmV(t)?.v ?? 'sin dato'}` }, h('i', {}), gmNombre(t))));
    q('[data-gm-sen]')!.replaceChildren(luces(GM_SENSORES));
    q('[data-gm-act]')!.replaceChildren(luces(GM_ACTUADORES), h('ul', { class: 'gm-pasos' }, GM_PASOS.map((t) => h('li', {}, h('span', {}, t.replace('Paso_', '').replace(/_/g, ' ')), h('b', { class: 'mono' }, String(gmN(t) ?? '—'))))));
    // turno y OEE del SCADA
    {
      const msOee = GM.v.get('MEVKRA/SCADA/OEE'), oe = leerOee(msOee?.v), tu = leerTurno(GM.v.get('MEVKRA/SCADA/Turno')?.v);
      const vivo = !!msOee && !msOee.r && ahora - msOee.t < 30000;
      const p1 = (x: number | null) => (x == null ? '—' : `${x.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`);
      const nivel = (x: number | null) => (x == null ? '' : x >= 85 ? 'alto' : x >= 60 ? 'medio' : 'bajo');
      const factor = (n: string, x: number | null, ayuda: string) => h('li', { class: nivel(x) }, h('span', {}, n, h('small', {}, ayuda)), h('b', { class: 'mono' }, p1(x)),
        h('i', { class: 'oe-barra' }, h('i', { style: `width:${Math.max(0, Math.min(100, x ?? 0))}%` })));
      const serie = GM_OEE.slice(-60);
      const traza = serie.length > 1 ? (() => {
        const W = 240, H = 44, xs = serie.map((_, i) => (i / (serie.length - 1)) * W), ys = serie.map((x) => H - (Math.max(0, Math.min(100, x.oee)) / 100) * H);
        const d = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'oe-traza'); svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', `OEE en esta sesión: de ${p1(serie[0].oee)} a ${p1(serie[serie.length - 1].oee)}`);
        svg.innerHTML = `<line x1="0" x2="${W}" y1="${H - 0.85 * H}" y2="${H - 0.85 * H}" class="ref"/><path d="${d} L${W} ${H} L0 ${H} Z" class="area"/><path d="${d}" class="linea"/><circle cx="${xs[xs.length - 1]}" cy="${ys[ys.length - 1]}" r="3"/>`;
        return svg;
      })() : null;
      q('[data-gm-oee]')!.replaceChildren(h('div', { class: 'oe' },
        h('div', { class: `oe-cifra ${nivel(oe?.oee ?? null)}` },
          h('span', { class: 'mono oe-t' }, vivo ? 'OEE en vivo' : oe ? `OEE · último dato hace ${dur(ahora - msOee!.t)}` : 'OEE'),
          h('b', {}, oe?.oee == null ? '—' : oe.oee.toLocaleString('es-CO', { maximumFractionDigits: 1 }), oe?.oee == null ? null : h('small', {}, '%')),
          h('small', { class: 'oe-ref' }, oe?.oee == null ? 'Aparece cuando el SCADA publique su primer cálculo.' : 'Referencia de clase mundial: 85 %'),
          traza),
        h('ul', { class: 'oe-factores' },
          factor('Disponibilidad', oe?.disponibilidad ?? null, 'tiempo produciendo / tiempo planeado'),
          factor('Rendimiento', oe?.rendimiento ?? null, 'velocidad real / velocidad de la receta'),
          factor('Calidad', oe?.calidad ?? null, 'cajas buenas / cajas producidas')),
        h('div', { class: 'oe-turno' },
          h('span', { class: 'mono oe-t' }, 'Turno en el SCADA'),
          tu ? h('dl', {},
            h('div', {}, h('dt', {}, 'Operador'), h('dd', {}, tu.operador || '—')),
            h('div', {}, h('dt', {}, 'Inició'), h('dd', {}, tu.desde ? `${hora(tu.desde)} · hace ${dur(gmAhora() - tu.desde)}` : '—')),
            h('div', {}, h('dt', {}, 'Modo'), h('dd', {}, tu.modo ? tu.modo.charAt(0).toUpperCase() + tu.modo.slice(1) : '—')),
            tu.supervisando == null ? null : h('div', {}, h('dt', {}, 'Supervisión'), h('dd', {}, tu.supervisando ? 'Supervisando' : 'Sin supervisor')))
            : vacio('Sin datos del turno.'),
          oe?.extra.length ? h('dl', { class: 'oe-extra' }, oe.extra.slice(0, 6).map(([k, v]) => h('div', {}, h('dt', {}, k.replace(/_/g, ' ')), h('dd', {}, v)))) : null)));
    }
    // órdenes del SCADA
    const conf = (k: string, v: string) => { const c2 = ordenConfirma(k, v); return c2 == null ? h('span', { class: 'od-conf nd' }, 'sin confirmación') : c2 ? h('span', { class: 'od-conf ok' }, 'aplicada en el PLC') : h('span', { class: 'od-conf es' }, 'esperando al PLC'); };
    q('[data-gm-ordenes]')!.replaceChildren(h('div', { class: 'od' },
      h('div', { class: 'od-feed' }, h('span', { class: 'mono od-t' }, 'Últimas órdenes'),
        GM_ORDENES.length ? h('ol', {}, GM_ORDENES.slice(0, 12).map((o, i) => h('li', { class: i === 0 && ahora - o.t < 4000 ? 'nueva' : '' },
          h('span', { class: 'mono od-h' }, hora(o.t)),
          h('span', { class: 'od-n' }, h('b', {}, ORDEN_DE.get(o.k)?.[1] ?? o.k.split('/').pop()), h('code', {}, o.k)),
          h('span', { class: 'od-v' }, ordenTexto(o.k, o.v)), conf(o.k, o.v)))) : vacio('Aún no llega ninguna orden en esta sesión. Cualquier botón, receta, velocidad, guarda o línea que Daniel cambie en el SCADA aparece aquí al instante.')),
      h('div', { class: 'od-mandos' }, h('span', { class: 'mono od-t' }, 'Mandos del SCADA · último valor'),
        h('ul', {}, SCADA_MANDOS.map(([tag, nombre]) => {
          const k = `MEVKRA/NX/${tag}`, ult = GM_ORDENES.find((o) => o.k === k);
          return h('li', { class: ult ? 'usado' : '', title: k }, h('span', {}, nombre), h('b', { class: 'mono' }, ult ? ordenTexto(k, ult.v) : '—'));
        })))));
    // robot
    q('[data-gm-rob]')!.replaceChildren(h('ul', { class: 'gm-ejes' }, GM_ROBOT.map(([t, mn, mx]) => {
      const v = gmN(t);
      return h('li', {}, h('span', {}, t.replace('Robot_', '').replace('_NX', '')), h('span', { class: 'gm-pista' }, v == null ? null : h('i', { style: `left:${((v - mn) / (mx - mn)) * 100}%` })), h('b', { class: 'mono' }, v == null ? '—' : `${miles(v, 1)}°`));
    })), h('ul', { class: 'gm-luces tres' }, ['Sensor_Robot_U311', 'Sensor_Robot_U312', 'Sensor_Robot_U313'].map((t, i) => h('li', { class: gmB(t) ? 'on' : gmV(t) ? '' : 'nd' }, h('i', {}), ['Caja en toma U311 (vasos)', 'Caja en toma U312 (botellas)', 'Caja en toma U313 (potes)'][i]))),
      // lo que publica RobotStudio (portátil 2) en APM_ROBOT/#
      (() => {
        const ap = (k: string) => GM.v.get(`APM_ROBOT/${k}`);
        const ult = Math.max(0, ...[...GM.v.entries()].filter(([k, x]) => k.startsWith('APM_ROBOT/') && !x.r).map(([, x]) => x.t));
        const pinza = ap('Gripper');
        return h('div', { class: 'gm-rs' },
          h('div', { class: 'gm-rs-cab' }, h('b', {}, 'Desde RobotStudio'), h('span', { class: `gm-chip${ult && Date.now() - ult < 5000 ? ' ok' : ''}` }, ult && Date.now() - ult < 5000 ? [h('i', {}), 'en vivo'] : ult ? `hace ${dur(Date.now() - ult)}` : 'APM_ROBOT/#')),
          h('ul', { class: 'gm-pasos' },
            ['J1', 'J2', 'J3', 'J4'].map((j) => h('li', {}, h('span', {}, j === 'J4' ? 'J4 · muñeca' : j), h('b', { class: 'mono' }, ap(j) ? `${miles(Number(ap(j)!.v), 1)}°` : '—'))),
            h('li', { class: pinza && gmSi(pinza.v) ? 'gm-on' : '' }, h('span', {}, 'Pinza'), h('b', {}, pinza ? (gmSi(pinza.v) ? 'Cerrada' : 'Abierta') : '—')),
            ([['ESTIBA_VAS', 'Estiba vasos'], ['ESTIBA_BOT', 'Estiba botellas'], ['POT', 'Potes']] as [string, string][]).map(([k, t]) => h('li', {}, h('span', {}, t), h('b', { class: 'mono' }, ap(k)?.v ?? '—')))));
      })());
    // ejes
    q('[data-gm-ejes]')!.replaceChildren(h('ul', { class: 'gm-pasos dos' }, GM_EJES.map((t) => h('li', {}, h('span', {}, gmNombre(t).replace(' Posicion', '')), h('b', { class: 'mono' }, gmN(t) == null ? '—' : miles(gmN(t)!, 1))))));
    // todos los tags
    const f = GM.filtro.trim().toLowerCase();
    const filas = [...GM.v.entries()].filter(([k]) => !f || k.toLowerCase().includes(f)).sort((x, y) => x[0].localeCompare(y[0]));
    q('[data-gm-tags]')!.replaceChildren(filas.length ? h('div', { class: 'gm-tabla' }, h('table', { class: 'tabla-limpia' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Tópico'), h('th', { class: 'num' }, 'Valor'), h('th', { class: 'num' }, 'Llegó'))),
      h('tbody', {}, filas.slice(0, 200).map(([k, x]) => h('tr', {}, h('td', { class: 'mono' }, k.replace(/^MEVKRA\/NX\//, '')), h('td', { class: 'mono num' }, x.v.length > 40 ? `${x.v.slice(0, 40)}…` : x.v), h('td', { class: 'mono num' }, x.r ? 'retenido' : `hace ${dur(ahora - x.t)}`))))))
      : vacio('Ningún tag coincide.'));
    // mensajes
    q('[data-gm-log]')!.replaceChildren(h('ol', { class: 'gm-log' }, GM.log.slice(0, 30).map((m) => h('li', { class: m.r ? 'ret' : '' }, h('span', { class: 'mono' }, new Date(m.t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })), h('span', { class: 'mono' }, m.k), h('b', { class: 'mono' }, m.v.length > 24 ? `${m.v.slice(0, 24)}…` : m.v)))));
  },
};

// ---------- Máquinas: hoja de vida de cada equipo (dónde está, estado, plan preventivo, historial de daños y personal)
// Plan de mantenimiento preventivo que propone Mekvra: frecuencia (días) y tareas por tipo de equipo.
const PLAN_PM: [RegExp, number, string[]][] = [
  [/Llenadora|Envasadora/i, 14, ['Cambio de empaques y sellos de las boquillas', 'Calibración de dosificadores y control de peso', 'Revisión de mordazas y temperatura de sellado', 'Lubricación de cadenas, levas y guías']],
  [/Pasteurizador|UHT|Tratamiento/i, 30, ['Inspección de placas y empaques del intercambiador', 'Calibración de sondas de temperatura (PCC)', 'Prueba de la válvula de desvío', 'Revisión de bombas y sellos mecánicos']],
  [/Fermentador|Tina|Ruptura|Separador|Formulación/i, 30, ['Revisión de agitadores y reductores', 'Calibración de sondas de pH, temperatura y nivel', 'Inspección de camisas, válvulas y bolas de CIP', 'Revisión de bombas de transferencia']],
  [/Paletizado|Envolvedora|Encajonadora|Empacadora|Hiladora/i, 21, ['Revisión de ventosas, pinzas y sistema de vacío', 'Ajuste de sensores fotoeléctricos y finales de carrera', 'Lubricación de guías, husillos y rodamientos', 'Prueba de paros de emergencia y resguardos']],
  [/./, 30, ['Inspección general y limpieza técnica', 'Revisión de motores y transmisiones', 'Calibración de instrumentos', 'Prueba de seguridades']],
];
const ANCLA_PM = Date.parse('2026-11-02T06:00:00-05:00');
function planPM(m: Fila) {
  const [, frec, tareas] = PLAN_PM.find(([r]) => r.test(m.nombre))!;
  const idx = Math.max(0, D.maquinas.findIndex((x) => x.codigo === m.codigo));
  const ciclo = frec * 864e5, ini = ANCLA_PM + ((idx * 3) % frec) * 864e5;
  const ahora = Date.now();
  const previo = ini + Math.floor((ahora - ini) / ciclo) * ciclo;
  const proximo = previo + ciclo;
  const reg = D.eventos_maquina.filter((e) => e.maquina === m.codigo && e.estado === 'Mantenimiento' && ['Preventivo', 'Calibración'].includes(e.causa)).at(-1);
  const hecho = reg && Date.parse(reg.inicio) >= previo - 2 * 864e5 ? Date.parse(reg.inicio) : null;
  const faltan = proximo - ahora;
  return { frec, tareas, previo, proximo, hecho, faltan, avance: Math.min(1, (ahora - previo) / ciclo), estado: faltan < 2 * 864e5 ? 'proximo' : 'aldia' };
}
const diaCorto = (t: number) => new Date(t).toLocaleDateString('es-CO', { weekday: 'short', day: '2-digit', month: 'short' });
let maqSel = '';
function verMaquina(codigo: string) { maqSel = codigo; if (vista?.id === 'maquinas') vMaquinas.refrescar(); else location.hash = '#maquinas'; }
function danosDe(codigo: string) {
  const ev = D.eventos_maquina.filter((e) => e.maquina === codigo && e.estado === 'Falla')
    .map((e) => ({ t: Date.parse(e.inicio), causa: e.causa || 'Falla', dura: (e.fin ? Date.parse(e.fin) : Date.now()) - Date.parse(e.inicio), abierta: !e.fin, quien: nombre(e.autor), origen: 'Estado de máquina' }));
  const pa = D.paros.filter((p) => p.causa === 'Falla' && String(p.equipo).startsWith(codigo))
    .map((p) => ({ t: Date.parse(p.creado), causa: p.origen === 'Gemelo digital' ? String(p.nota).split(' · ')[1] ?? 'Paro en el gemelo' : p.nota ? `Paro corto · ${p.nota}` : 'Paro corto por falla', dura: Number(p.minutos) * 60000, abierta: false, quien: nombre(p.autor), origen: p.origen === 'Gemelo digital' ? 'Grabado del gemelo digital' : 'Registro manual' }));
  return [...ev, ...pa].sort((a, b) => b.t - a.t);
}
function certificado(e: Fila, codigo: string) {
  const c = D.competencias.find((x) => x.empleado === e.id && x.competencia === `Operación ${codigo}`);
  if (!c) return { t: 'Sin certificación', c: 'malo' };
  const d = Date.parse(`${c.vence}T23:59:59`) - Date.now();
  return d < 0 ? { t: 'Vencida', c: 'malo' } : d < 30 * 864e5 ? { t: `Vence ${fechaCorta(c.vence)}`, c: 'medio' } : { t: 'Vigente', c: 'bien' };
}
function fichaMaquina(m: Fila) {
  const ahora = Date.now(), a7 = ahora - 7 * 864e5, a30 = ahora - 30 * 864e5;
  const t7 = tiempos(m.codigo, a7, ahora), t30 = tiempos(m.codigo, a30, ahora);
  const pm = planPM(m);
  const marchaPM = tiempos(m.codigo, pm.hecho ?? pm.previo, ahora).marcha;
  const danos = danosDe(m.codigo), d30 = danos.filter((x) => x.t >= a30);
  const mttr = t30.fallas.length ? t30.fallas.reduce((x, y) => x + y, 0) / t30.fallas.length : null;
  const mtbf = t30.fallas.length ? t30.marcha / t30.fallas.length : null;
  const propia = rolVista === 'Operario';
  const tecnico = puedeAtender(rolVista);
  const o = D.ordenes.find((x) => x.codigo === m.orden);
  // acciones según quién mira
  const causaF = sel('causa', CAUSAS_ESTADO.Falla);
  const acc: Kid[] = [];
  if (!tecnico && ['Falla', 'Mantenimiento'].includes(m.estado)) acc.push(h('span', { class: 'mq-espera' }, h('i', {}), m.estado === 'Falla' ? `${m.actualizado_por ? `Reportada por ${nombre(m.actualizado_por)}` : 'Detectada por la pasarela'} · esperando a mantenimiento` : `En reparación · ${nombre(m.actualizado_por)}`));
  else if (propia) acc.push(h('div', { class: 'mq-reporta' }, causaF, boton('Reportar falla', () => cambiarEstado(m.codigo, 'Falla', causaF.value), 'm-btn mini peligro')));
  if (tecnico) {
    if (m.estado === 'Falla') acc.push(boton('Atender falla', () => cambiarEstado(m.codigo, 'Mantenimiento', 'Correctivo'), 'm-btn mini'));
    else if (m.estado === 'Mantenimiento') acc.push(boton('Terminar y arrancar', () => cambiarEstado(m.codigo, 'En marcha', 'Producción'), 'm-btn mini'));
    else acc.push(boton('Iniciar preventivo', () => cambiarEstado(m.codigo, 'Mantenimiento', 'Preventivo'), 'm-btn mini sec'));
  }
  acc.push(boton(tecnico ? 'Señales y estado' : 'Ver señales', () => abrirMaquina(m.codigo), 'm-btn mini sec'));
  // dónde está: su línea, en orden de proceso
  const hermanas = D.maquinas.filter((x) => x.linea === m.linea).sort((x, y) => Number(x.posicion) - Number(y.posicion));
  const donde = h('div', { class: 'mq-donde' },
    h('div', { class: 'mq-ruta mono' }, 'Planta', h('i', {}, '›'), `Área ${m.linea}`, h('i', {}, '›'), m.etapa || '—', h('i', {}, '›'), h('b', {}, m.codigo)),
    h('ol', { class: 'mq-linea' }, hermanas.map((x) => h('li', { class: `${CLASE[x.estado]}${x.codigo === m.codigo ? ' yo' : ''}`, title: `${x.codigo} · ${x.nombre} · ${x.estado}` },
      h('span', { class: 'mq-pt' }), h('span', { class: 'mono' }, x.codigo), h('small', {}, x.etapa)))));
  // plan preventivo
  const R = 34, C = 2 * Math.PI * R;
  const anillo = s('svg', { viewBox: '0 0 84 84', class: `mq-anillo ${pm.estado}`, 'aria-hidden': 'true' },
    s('circle', { cx: 42, cy: 42, r: R, class: 'pista' }),
    s('circle', { cx: 42, cy: 42, r: R, class: 'arco', 'stroke-dasharray': `${(pm.avance * C).toFixed(1)} ${C.toFixed(1)}`, transform: 'rotate(-90 42 42)' }));
  const diasF = Math.max(0, Math.ceil(pm.faltan / 864e5));
  const plan = h('section', { class: 'm-card mq-pm' },
    h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, 'Mantenimiento preventivo'), h('p', { class: 'card-s' }, `Cada ${pm.frec} días · plan propuesto por Mekvra`))),
    h('div', { class: 'mq-pm-top' },
      h('div', { class: 'mq-anillo-c' }, anillo, h('div', { class: 'mq-anillo-t' }, h('b', {}, String(diasF)), h('small', {}, diasF === 1 ? 'día' : 'días'))),
      h('dl', { class: 'mq-pm-dl' },
        h('dt', {}, 'Último'), h('dd', {}, diaCorto(pm.hecho ?? pm.previo), h('span', { class: `mq-tag ${pm.hecho ? 'bien' : ''}` }, pm.hecho ? 'registrado en el MES' : 'según plan')),
        h('dt', {}, 'Próximo'), h('dd', {}, diaCorto(pm.proximo), h('span', { class: `mq-tag ${pm.estado === 'proximo' ? 'medio' : ''}` }, pm.estado === 'proximo' ? 'esta semana' : 'programado')),
        h('dt', {}, 'Desde el último'), h('dd', {}, `${dur(marchaPM)} en marcha`))),
    h('ul', { class: 'mq-tareas' }, pm.tareas.map((t) => h('li', {}, t))));
  // historial de daños
  const causas: Record<string, number> = {};
  d30.forEach((x) => (causas[x.causa.startsWith('Paro corto') ? 'Paro corto' : x.causa] = (causas[x.causa.startsWith('Paro corto') ? 'Paro corto' : x.causa] ?? 0) + 1));
  const hist = h('section', { class: 'm-card mq-hist' },
    h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, 'Historial de daños'), h('p', { class: 'card-s' }, `${d30.length} ${d30.length === 1 ? 'falla' : 'fallas'} en 30 días · tiempo en falla ${dur(t30.est.Falla ?? 0)}`))),
    Object.keys(causas).length ? barras(Object.entries(causas).sort((x, y) => y[1] - x[1]), (v) => `${v}`, 'var(--viz-perdida)') : null,
    danos.length ? h('ol', { class: 'mq-danos' }, danos.slice(0, 12).map((x) => h('li', { class: x.abierta ? 'abierta' : '' },
      h('span', { class: 'mq-d-f mono' }, fecha(new Date(x.t).toISOString())),
      h('span', { class: 'mq-d-c' }, h('b', {}, x.causa), h('small', {}, `${x.origen} · ${x.quien}`)),
      h('span', { class: 'mq-d-t mono' }, x.abierta ? 'abierta' : dur(x.dura))))) : vacio('Sin fallas registradas en los últimos 30 días.'));
  // personal del puesto
  const turnoAhora = turnoDe().nombre;
  const ops = D.empleados.filter((e) => e.puesto === m.codigo && e.estado !== 'Retirado');
  const sup = D.empleados.find((e) => /Supervisor/i.test(e.cargo) && e.turno === turnoAhora && e.estado === 'Activo');
  const tec = D.empleados.filter((e) => /mantenimiento/i.test(e.cargo) && !/Jefe/i.test(e.cargo) && e.turno === turnoAhora && e.estado === 'Activo');
  const persona = (e: Fila, rolT: string, cert = true) => {
    const ct = cert ? certificado(e, m.codigo) : null;
    return h('li', { class: e.turno === turnoAhora ? 'ahora' : '' },
      h('span', { class: 'mq-av' }, e.nombre.split(' ').map((p: string) => p[0]).slice(0, 2).join('')),
      h('span', { class: 'mq-p' }, h('b', {}, e.nombre), h('small', {}, `${rolT} · turno ${e.turno.toLowerCase()}${e.estado !== 'Activo' ? ` · ${e.estado.toLowerCase()}` : ''}`)),
      ct ? h('span', { class: `mq-tag ${ct.c}` }, ct.t) : null);
  };
  const pers = h('section', { class: 'm-card mq-pers' },
    h('div', { class: 'card-cab' }, h('div', {}, h('h3', { class: 'card-t' }, 'Personal del puesto'), h('p', { class: 'card-s' }, `Operarios por turno y apoyo del turno de ${turnoAhora.toLowerCase()}`))),
    h('ul', { class: 'mq-gente' },
      ops.sort((x, y) => ['Mañana', 'Tarde', 'Noche'].indexOf(x.turno) - ['Mañana', 'Tarde', 'Noche'].indexOf(y.turno)).map((e) => persona(e, 'Operario')),
      sup ? persona(sup, 'Supervisor', false) : null,
      ...tec.slice(0, 2).map((e) => persona(e, 'Técnico de mantenimiento', false))),
    !ops.length ? vacio('Este puesto no tiene operarios fijos asignados.') : null);
  return h('div', { class: 'mq-ficha' },
    h('header', { class: 'm-card mq-cab' },
      h('div', { class: 'mq-cab-t' },
        h('span', { class: 'mono gold' }, `${m.codigo} · Área ${m.linea} · ${m.etapa}`),
        h('h2', {}, m.nombre),
        h('div', { class: 'mq-ahora' }, chip(m.estado), h('span', {}, m.causa || '—'), h('span', { class: 'mono' }, 'hace ', vivo(m.desde)),
          o ? h('span', { class: 'mono' }, `· ${o.codigo} · ${o.producto}`) : null)),
      h('div', { class: 'btns mq-acc' }, acc)),
    donde,
    h('div', { class: 'kpis franja' },
      kpi('Disponibilidad', pct(t7.disp), 'últimos 7 días'),
      kpi('Fallas', String(d30.length), 'últimos 30 días', d30.length ? '' : 'k-marcha'),
      kpi('MTTR', mttr == null ? '—' : dur(mttr), 'tiempo medio para reparar'),
      kpi('MTBF', mtbf == null ? '—' : dur(mtbf), 'en marcha entre fallas'),
      kpi('Próximo preventivo', diasF === 0 ? 'hoy' : `${diasF} d`, diaCorto(pm.proximo), pm.estado === 'proximo' ? 'k-cambio' : '')),
    h('div', { class: 'dos' }, plan, hist),
    tarjeta('Estados de la máquina · 7 días', tira(m.codigo, a7, ahora, 'tira grande'),
      h('div', { class: 'mq-ejes mono' }, Array.from({ length: 8 }, (_, i) => h('span', {}, new Date(a7 + i * 864e5).toLocaleDateString('es-CO', { weekday: 'short' })))),
      h('p', { class: 'nota mono' }, `En marcha ${dur(t7.marcha)} · ${t7.fallas.length} fallas · ${t7.cips} limpiezas CIP en 7 días`)),
    pers);
}
const vMaquinas: Vista = {
  id: 'maquinas', mod: 'mes', titulo: 'Máquinas', grupo: 'Piso de planta', roles: ['Operario', 'Supervisor', 'Mantenimiento', 'Jefe de planta'],
  montar(c) {
    c.append(h('div', { class: 'mq' }, h('nav', { class: 'mq-lista', 'aria-label': 'Máquinas', 'data-mq-lista': '' }), h('div', { 'data-mq-ficha': '' })));
  },
  refrescar() {
    const c = cont;
    const operario = rolVista === 'Operario' && !pleno;
    const mia = operario ? maquinaPropia() : null;
    const lista = operario && mia ? [mia] : D.maquinas;
    if (!lista.some((m) => m.codigo === maqSel)) maqSel = (mia ?? lista.find((m) => m.estado === 'Falla') ?? lista[0])?.codigo ?? '';
    const m = D.maquinas.find((x) => x.codigo === maqSel);
    c.querySelector('[data-mq-lista]')!.replaceChildren(...LINEAS_PLANTA.filter((l) => lista.some((x) => x.linea === l)).map((l) =>
      h('div', { class: 'mq-grupo' }, h('span', { class: 'mq-grupo-t mono' }, `Área ${l}`),
        lista.filter((x) => x.linea === l).sort((x, y) => Number(x.posicion) - Number(y.posicion)).map((x) => {
          const pm = planPM(x);
          return h('button', { type: 'button', class: `mq-item ${CLASE[x.estado]}`, 'aria-pressed': String(x.codigo === maqSel), onclick: () => { maqSel = x.codigo; vMaquinas.refrescar(); } },
            h('span', { class: 'mq-pt' }), h('span', { class: 'mq-it' }, h('b', { class: 'mono' }, x.codigo), h('span', {}, x.nombre)),
            h('small', { class: `mq-it-pm ${pm.estado}` }, x.estado === 'Falla' ? 'en falla' : `PM ${Math.max(0, Math.ceil(pm.faltan / 864e5))} d`));
        }))),
      operario ? h('p', { class: 'nota mono' }, 'Ves la hoja de vida de tu puesto. Supervisión y mantenimiento ven todas las máquinas.') : null);
    c.querySelector('[data-mq-ficha]')!.replaceChildren(m ? fichaMaquina(m) : vacio('No hay máquinas registradas.'));
  },
};

const VISTAS: Vista[] = [vInicio, vGemelo, vTablero, vPedidos, vPlaneacion, vCompras, vInventario, vNegocio, vPersonal, vAccesos,
  vPlanta, vTurno, vMaquinas, vOrdenes, vCuadrilla, vLotes, vCalidad, vMant, vInd, vArchivos, vIntegracion, vConsola];
const INICIO: Record<string, string> = {
  Operario: 'inicio', Supervisor: 'inicio', Calidad: 'inicio', Mantenimiento: 'inicio', 'Jefe de planta': 'inicio',
  Planeación: 'inicio', Gerencia: 'inicio', Comercial: 'inicio', Compras: 'inicio', Finanzas: 'inicio', 'Talento humano': 'inicio', Administrador: 'inicio',
};
// nombre corto para el riel lateral (el título completo queda en el encabezado y en el tooltip)
const CORTO: Record<string, string> = {
  inicio: 'Inicio', gemelo: 'Gemelo', tablero: 'Tablero', pedidos: 'Pedidos', planeacion: 'Planeación', compras: 'Compras', inventario: 'Inventario', finanzas: 'Costos',
  personal: 'Personal', usuarios: 'Accesos', integracion: 'Integración', planta: 'Planta', turno: 'Mi turno', maquinas: 'Máquinas', ordenes: 'Órdenes',
  cuadrilla: 'Cuadrilla', lotes: 'Lotes', calidad: 'Calidad', mantenimiento: 'Manteni­miento', indicadores: 'OEE', archivos: 'Archivos', consola: 'Consola',
};
const ORDEN_GRUPOS: Record<Modulo, string[]> = {
  erp: ['Mi día', 'Gerencia', 'Comercial y logística', 'Abastecimiento', 'Finanzas y personas', 'Administración', 'Integración ISA-95'],
  mes: ['Mi día', 'Piso de planta', 'Producción', 'Calidad y mantenimiento', 'Gestión de planta', 'Integración ISA-95'],
  mekvra: ['Integrador'],
};

// ---------------------------------------------------------------- navegación
// La integración se ve desde los dos sistemas: aparece en el menú del ERP y del MES.
const enModulo = (v: Vista, m: Modulo) => v.mod === m || (['integracion', 'inicio'].includes(v.id) && m !== 'mekvra');
function visibles() {
  const libre = rolVista === 'Administrador' || (pleno && rolVista === miRol);
  return VISTAS.filter((v) => (v.mod === 'mekvra' ? esMekvra() : libre || v.roles.includes(rolVista)));
}
function modulosVisibles() {
  return (['erp', 'mes', 'mekvra'] as Modulo[]).filter((m) => visibles().some((v) => enModulo(v, m)));
}
function pintarMenu() {
  const mods = modulosVisibles();
  if (!mods.includes(modulo)) modulo = mods[0] ?? 'mes';
  const propios = mods.filter((m) => visibles().some((v) => enModulo(v, m) && !['inicio', 'integracion', 'archivos'].includes(v.id)));
  raiz.querySelector('[data-modulos]')!.replaceChildren(...(mods.length > 1 && (pleno || esMekvra() || propios.length > 1) ? mods.map((m) => h('button', {
    type: 'button', class: `mod-btn ${m}`, 'aria-pressed': String(m === modulo), onclick: () => cambiarModulo(m),
  }, h('b', {}, MODULOS[m].t), h('small', { class: 'mono' }, MODULOS[m].sub))) : []));
  const vs = visibles().filter((v) => enModulo(v, modulo));
  const grupos = ORDEN_GRUPOS[modulo].filter((g) => vs.some((v) => v.grupo === g));
  menu.replaceChildren(...grupos.map((g) => h('div', { class: 'grupo' }, h('span', { class: 'mono' }, g),
    vs.filter((v) => v.grupo === g).map((v) => h('a', { href: `#${v.id}`, 'aria-current': vista?.id === v.id ? 'page' : null },
      h('span', { class: 'm-ico' }, s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: ICONOS[v.id] ?? ICONOS.negocio })),
        h('span', { class: 'm-n mono', 'data-cuenta': v.id })),
      h('span', { class: 'm-t' }, CORTO[v.id] ?? v.titulo))))));
  menu.querySelectorAll('a').forEach((a) => a.setAttribute('title', VISTAS.find((v) => `#${v.id}` === a.getAttribute('href'))?.titulo ?? ''));
  pintarAlertas();
  pintarMarca();
  pintarPiramide();
}
function cambiarModulo(m: Modulo) {
  if (m === 'mekvra' && rolVista !== miRol) { verComo(miRol); return; }
  modulo = m;
  const vs = visibles().filter((v) => enModulo(v, m));
  const ini = vs.find((v) => v.id === INICIO[rolVista]) ?? vs[0];
  if (ini) irA(ini.id); else pintarMenu();
}
function pintarMarca() {
  const marca = raiz.querySelector('[data-marca]')!;
  const mk = modulo === 'mekvra';
  marca.replaceChildren(mk ? logoMekvra() : logoLAT(), h('div', {},
    h('span', { class: 'mono gold' }, mk ? 'Mekvra S.A.S' : 'Portal de planta'),
    h('b', {}, mk ? 'Consola del integrador' : 'Lácteos Altos de Teusacá'),
    h('span', { class: 'mono' }, mk ? 'Clientes, pasarela y usuarios' : modulo === 'erp' ? 'ERP propio de la empresa' : 'MES · Planta 160.000 L/día')));
  raiz.querySelector('.mes-app')?.setAttribute('data-modulo', modulo);
  const sop = raiz.querySelector<HTMLElement>('[data-soporte]')!;
  sop.hidden = !(esMekvra() && !mk);
}
function pintarPiramide() {
  piramideEl.hidden = modulo === 'mekvra';
  piramideEl.replaceChildren(h('span', { class: 'mono' }, 'Pirámide ISA-95'),
    h('ol', {}, NIVELES.map((n, i) => {
      const activo = rolVista === 'Administrador' || n.roles.includes(rolVista);
      return h('li', { class: activo ? 'activo' : '', style: `--i:${i}`, title: n.quien },
        h('button', { type: 'button', disabled: !pleno, onclick: () => verComo(n.roles[0]) }, h('b', { class: 'mono' }, `N${n.n}`), h('span', {}, n.t), h('span', { class: 'pc' }, n.c)));
    })));
}
function verComo(rol: string) {
  rolVista = rol;
  moduloAvisos = '';
  const s2 = raiz.querySelector<HTMLSelectElement>('[data-como] select');
  if (s2) s2.value = rol;
  const ini = esMekvra() && rol === miRol ? 'consola' : INICIO[rolVista] ?? 'planta';
  modulo = ini === 'inicio' ? (ROLES_ERP.includes(rol) ? 'erp' : 'mes') : VISTAS.find((v) => v.id === ini)?.mod ?? 'mes';
  pintarMenu();
  irA(ini);
  aviso(rolVista === miRol ? 'Vista normal.' : `Viendo el portal como ${rolVista}. Los permisos reales siguen siendo los tuyos.`);
}
function irA(id: string) {
  const vs = visibles();
  const v = vs.find((x) => x.id === id) ?? vs.find((x) => x.id === (esMekvra() && rolVista === miRol ? 'consola' : INICIO[rolVista] ?? 'planta')) ?? vs[0];
  if (!v) return;
  if (!enModulo(v, modulo)) modulo = v.mod;
  if (!['gemelo', 'inicio'].includes(v.id)) { detenerCorrida(); cerrarGemelo(); }
  vista = v;
  pintarMenu();
  sincronizarAvisos();
  const hr = new Date().getHours();
  const yoN = String(D.perfiles.find((x) => x.id === yo)?.nombre ?? '').split(' ')[0];
  tituloEl.textContent = v.id === 'inicio' ? `${hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches'}${yoN ? `, ${yoN}` : ''}` : v.titulo;
  raiz.querySelector('.mes-app')?.toggleAttribute('data-inicio', v.id === 'inicio');
  const consulta = modulo === 'mes' && ROLES_ERP.includes(rolVista) && v.id !== 'inicio';
  grupoEl.replaceChildren(...(pleno || esMekvra() || raiz.querySelector('[data-modulos]')!.children.length ? [h('span', { class: `sis-chip ${modulo}` }, MODULOS[modulo].t), ` ${v.grupo}`] : [v.grupo]),
    ...(consulta ? [h('span', { class: 'solo-consulta' }, 'Solo consulta')] : []));
  cont.replaceChildren();
  acciones.replaceChildren();
  cont.classList.remove('entra');
  void cont.offsetWidth;
  cont.classList.add('entra');
  montada = '';
  v.montar(cont);
  montada = v.id;
  v.refrescar();
  if (location.hash !== `#${v.id}`) history.replaceState(null, '', `#${v.id}`);
}
window.addEventListener('hashchange', () => { if (!pantallaApp.hidden) irA(location.hash.slice(1)); });

function pintarUsuario() {
  const p = D.perfiles.find((x) => x.id === yo);
  raiz.querySelector('[data-u-nombre]')!.textContent = p?.nombre ?? '';
  raiz.querySelector('[data-u-rol]')!.textContent = esMekvra() ? `Mekvra · ${pleno ? 'acceso total' : miRol}` : pleno && miRol !== 'Administrador' ? `${miRol} · acceso total` : miRol;
  raiz.querySelector('[data-u-ini]')!.textContent = (p?.nombre ?? '?').slice(0, 1).toUpperCase();
  raiz.querySelector('[data-u-ini2]')!.textContent = (p?.nombre ?? '?').slice(0, 1).toUpperCase();
  const como = raiz.querySelector<HTMLElement>('[data-como]')!;
  como.hidden = !pleno;
  if (!como.hidden) {
    const s2 = como.querySelector('select')!;
    opcionesActualizar(s2, ROLES);
    s2.value = rolVista;
  }
}
raiz.querySelector('[data-tema-riel]')!.addEventListener('click', () => document.querySelector<HTMLElement>('header [data-tema]')?.click());
const yoBtn = raiz.querySelector<HTMLElement>('[data-yo]')!;
const yoPop = raiz.querySelector<HTMLElement>('[data-yo-pop]')!;
yoBtn.addEventListener('click', (e) => { e.stopPropagation(); yoPop.hidden = !yoPop.hidden; yoBtn.setAttribute('aria-expanded', String(!yoPop.hidden)); });
document.addEventListener('click', (e) => { if (!(e.target as Element).closest('.side-pie')) { yoPop.hidden = true; yoBtn.setAttribute('aria-expanded', 'false'); } });
raiz.querySelector<HTMLSelectElement>('[data-como] select')!.addEventListener('change', (e) => verComo((e.target as HTMLSelectElement).value));
function pintarSim() {
  const sim = D.simulacion[0];
  simEl.hidden = !sim?.activa;
  if (sim?.activa) simEl.querySelector('[data-sim-t]')!.textContent = sim.ultimo ? `último ciclo hace ${dur(Date.now() - Date.parse(sim.ultimo))}` : '';
}

// ---------------------------------------------------------------- alertas, saludo y buscador
interface Alerta { t: string; d: string; vista: string; malo: boolean }
function alertas(): Alerta[] {
  const ids = new Set(visibles().map((v) => v.id));
  const ir = (...xs: string[]) => xs.find((x) => ids.has(x)) ?? '';
  const out: Alerta[] = [];
  const atr = D.pedidos.filter(atrasado);
  if (atr.length && ir('pedidos', 'tablero')) out.push({ t: atr.length === 1 ? '1 pedido atrasado' : `${atr.length} pedidos atrasados`, d: atr.slice(0, 3).map((p) => cliente(p.cliente)).join(' · '), vista: ir('pedidos', 'tablero'), malo: true });
  const fallas = D.maquinas.filter((m) => m.estado === 'Falla');
  if (ir('mantenimiento', 'planta')) fallas.forEach((m) => out.push({ t: `Falla · ${m.codigo} ${m.nombre}`, d: `${m.linea} · ${m.causa || 'sin causa'} · hace ${dur(Date.now() - Date.parse(m.desde))}`, vista: ir('mantenimiento', 'planta'), malo: true }));
  const ret = D.lotes.filter((l) => l.estado === 'Retenido' && Date.parse(l.creado ?? l.inicio ?? '') >= inicioDia());
  if (ret.length && ir('lotes', 'calidad')) out.push({ t: ret.length === 1 ? '1 lote retenido hoy' : `${ret.length} lotes retenidos hoy`, d: ret.slice(0, 3).map((l) => l.codigo).join(' · '), vista: ir('lotes', 'calidad'), malo: false });
  const bajos = D.materiales.filter((m) => Number(m.stock) < Number(m.minimo));
  if (bajos.length && ir('inventario', 'compras', 'tablero')) out.push({ t: bajos.length === 1 ? '1 material bajo el mínimo' : `${bajos.length} materiales bajo el mínimo`, d: bajos.slice(0, 3).map((m) => String(m.nombre).split(' · ').pop()).join(' · '), vista: ir('inventario', 'compras', 'tablero'), malo: false });
  return out;
}
const CUENTAS: Record<string, () => number> = {
  pedidos: () => D.pedidos.filter(atrasado).length,
  inventario: () => D.materiales.filter((m) => Number(m.stock) < Number(m.minimo)).length,
  mantenimiento: () => D.maquinas.filter((m) => m.estado === 'Falla').length,
  lotes: () => D.lotes.filter((l) => l.estado === 'Retenido' && Date.parse(l.creado ?? l.inicio ?? '') >= inicioDia()).length,
};
function pintarAlertas() {
  if (pantallaApp.hidden) return;
  const al = alertas();
  const n = raiz.querySelector<HTMLElement>('[data-campana-n]')!;
  n.hidden = !al.length;
  n.textContent = String(al.length);
  raiz.querySelector('[data-alertas-pop]')!.replaceChildren(h('div', { class: 'pop-cab' }, h('b', {}, 'Alertas'), h('span', { class: 'mono' }, al.length ? `${al.length} activas` : 'sin novedades')),
    al.length ? h('ul', {}, al.map((a) => h('li', {}, h('a', { href: `#${a.vista}` }, h('span', { class: `pop-punto${a.malo ? ' malo' : ''}` }), h('span', {}, h('b', {}, a.t), h('small', {}, a.d)))))) : h('p', { class: 'pop-vacio' }, 'Todo en orden por ahora.'),
    'Notification' in window && Notification.permission === 'default' && recibeFallas() ? h('button', { type: 'button', class: 'pop-escritorio', onclick: () => Notification.requestPermission().then(() => pintarAlertas()) }, 'Avisarme también en el escritorio cuando falle una máquina') : null);
  raiz.querySelectorAll<HTMLElement>('[data-cuenta]').forEach((e) => {
    const k = CUENTAS[e.dataset.cuenta!]?.() ?? 0;
    e.textContent = k ? String(k) : '';
  });
  const p = D.perfiles.find((x) => x.id === yo);
  const hr = new Date().getHours();
  const nombreCorto = String(p?.nombre ?? '').split(' ')[0];
  raiz.querySelector('[data-saludo]')!.replaceChildren(vista?.id === 'inicio' ? `${rolVista} · turno ${turnoDe().nombre.toLowerCase()} · ${new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}. ` : `${hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches'}${nombreCorto ? `, ${nombreCorto}` : ''}. `,
    vista?.id === 'inicio' ? (pendInicio ? h('span', {}, h('b', {}, pendInicio === 1 ? '1 cosa te espera' : `${pendInicio} cosas te esperan`), ' hoy.') : 'Nada pendiente por ahora.')
      : al.length ? h('span', {}, h('b', {}, al.length === 1 ? '1 cosa necesita' : `${al.length} cosas necesitan`), ' atención.') : 'Todo en orden por ahora.');
}
function popAbrir(pop: HTMLElement, abrir: boolean, btn?: HTMLElement) {
  pop.hidden = !abrir;
  btn?.setAttribute('aria-expanded', String(abrir));
}
const campana = raiz.querySelector<HTMLElement>('[data-campana]')!;
const alertasPop = raiz.querySelector<HTMLElement>('[data-alertas-pop]')!;
campana.addEventListener('click', (e) => { e.stopPropagation(); popAbrir(alertasPop, alertasPop.hidden, campana); });
alertasPop.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) popAbrir(alertasPop, false, campana); });
const buscarIn = raiz.querySelector<HTMLInputElement>('[data-buscar]')!;
const buscarPop = raiz.querySelector<HTMLElement>('[data-buscar-pop]')!;
function buscarPedido(codigo: string) {
  irA('pedidos');
  const b = (cont as any)._buscar as HTMLInputElement | undefined;
  if (b && vista?.id === 'pedidos') { b.value = codigo; vPedidos.refrescar(); }
}
function resultados(q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return [] as [string, string, () => void][];
  const vs = visibles().filter((v) => `${v.titulo} ${v.grupo}`.toLowerCase().includes(t)).slice(0, 5)
    .map((v) => ['Ventana', `${v.titulo} · ${v.grupo}`, () => irA(v.id)] as [string, string, () => void]);
  const ids = new Set(visibles().map((v) => v.id));
  const ls = ids.has('lotes') ? D.lotes.filter((l) => String(l.codigo).toLowerCase().includes(t)).slice(0, 4)
    .map((l) => ['Lote', `${l.codigo} · ${l.producto} · ${l.estado}`, () => { trazaPendiente = l.codigo; location.hash = '#lotes'; if (vista?.id === 'lotes') irA('lotes'); }] as [string, string, () => void]) : [];
  const ps = ids.has('pedidos') ? D.pedidos.filter((p) => `${p.codigo} ${cliente(p.cliente)}`.toLowerCase().includes(t)).slice(0, 4)
    .map((p) => ['Pedido', `${p.codigo} · ${cliente(p.cliente)} · ${p.estado}`, () => buscarPedido(p.codigo)] as [string, string, () => void]) : [];
  return [...vs, ...ps, ...ls];
}
let resAct = 0;
function pintarBusqueda() {
  const rs = resultados(buscarIn.value);
  resAct = Math.min(resAct, Math.max(0, rs.length - 1));
  buscarPop.replaceChildren(...(rs.length ? rs.map(([tipo, txt, fn], i) => h('button', { type: 'button', role: 'option', 'aria-selected': String(i === resAct), onmousedown: (e: Event) => { e.preventDefault(); fn(); cerrarBusqueda(); } },
    h('span', { class: 'mono' }, tipo), h('span', {}, txt))) : [h('p', { class: 'pop-vacio' }, buscarIn.value.trim() ? 'Sin resultados.' : 'Escribe el nombre de una ventana, un pedido o un lote.')]));
  popAbrir(buscarPop, true);
  (buscarPop as any)._rs = rs;
}
function cerrarBusqueda() { buscarIn.value = ''; resAct = 0; popAbrir(buscarPop, false); buscarIn.blur(); }
buscarIn.addEventListener('input', () => { resAct = 0; pintarBusqueda(); });
buscarIn.addEventListener('focus', pintarBusqueda);
buscarIn.addEventListener('blur', () => setTimeout(() => popAbrir(buscarPop, false), 120));
buscarIn.addEventListener('keydown', (e) => {
  const rs = ((buscarPop as any)._rs ?? []) as [string, string, () => void][];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); resAct = (resAct + (e.key === 'ArrowDown' ? 1 : -1) + rs.length) % Math.max(1, rs.length); pintarBusqueda(); }
  else if (e.key === 'Enter' && rs[resAct]) { e.preventDefault(); rs[resAct][2](); cerrarBusqueda(); }
  else if (e.key === 'Escape') cerrarBusqueda();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !pantallaApp.hidden) { e.preventDefault(); buscarIn.focus(); }
  if (e.key === 'Escape') popAbrir(alertasPop, false, campana);
});
document.addEventListener('click', (e) => { if (!(e.target as Element).closest('.campana-caja')) popAbrir(alertasPop, false, campana); });

// ---------------------------------------------------------------- avisos emergentes de falla
// Le llegan a quien responde por la máquina: operarios de esa línea, mantenimiento, supervisión y jefatura de planta.
function lineaPropia() {
  const p = D.perfiles.find((x) => x.id === yo);
  const emp = D.empleados.find((e) => e.codigo === p?.empleado || e.id === p?.empleado);
  const cod = emp?.puesto || miMaquina;
  const m = D.maquinas.find((x) => String(cod).startsWith(x.codigo) || x.codigo === cod);
  return (emp?.linea && emp.linea !== 'Planta' ? emp.linea : '') || m?.linea || '';
}
// Solo en el MES y solo para quien responde por la máquina: mantenimiento y jefatura de planta (todas),
// supervisor y operarios de esa línea, y el administrador del sistema. En el ERP no salen.
function persona() {
  const emp = miEmpleado();
  return { id: yo, rol: rolVista, puesto: rolVista === 'Operario' ? (emp?.puesto || maquinaPropia()?.codigo || '') : emp?.puesto, linea: lineaPropia() };
}
function avisoPara(m: Fila): TipoAviso {
  return tipoAviso(persona(), { codigo: m.codigo, linea: m.linea, estado: m.estado, actualizado_por: m.actualizado_por }, modulo);
}
function recibeFallas(m?: Fila) {
  if (!m) return modulo === 'mes' && ['Mantenimiento', 'Jefe de planta', 'Administrador', 'Supervisor', 'Operario'].includes(rolVista);
  return avisoPara(m) !== 'ninguno';
}
// al cambiar de sistema: fuera del MES se quitan los avisos; al volver se muestran las fallas abiertas
let moduloAvisos = '';
function sincronizarAvisos() {
  if (modulo === moduloAvisos) return;
  moduloAvisos = modulo;
  avisos.replaceChildren();
  if (modulo !== 'mes') return;
  D.maquinas.filter((m) => m.estado === 'Falla').forEach((m) => avisoFalla(m, false));
}
const avisos = h('div', { class: 'avisos-falla', 'aria-live': 'assertive' });
raiz.append(avisos);
function sonar() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    [0, 0.18].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = i ? 660 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.18);
    });
  } catch { /* sin audio */ }
}
function cerrarAviso(el: HTMLElement) {
  el.classList.add('sale');
  setTimeout(() => el.remove(), 260);
}
const TEXTO_AVISO: Record<string, { et: string; pie: string }> = {
  reporto: { et: 'Falla reportada', pie: 'Mantenimiento ya fue notificado. Recibirás un aviso cuando la atiendan.' },
  atender: { et: 'Falla de máquina', pie: '' },
  informar: { et: 'Falla de máquina', pie: 'Mantenimiento fue notificado.' },
  puesto: { et: 'Falla en tu puesto', pie: 'Mantenimiento fue notificado y va en camino.' },
};
function avisoFalla(m: Fila, conSonido = true) {
  if (pantallaApp.hidden) return;
  const tipo = avisoPara(m);
  if (tipo === 'ninguno') return;
  avisos.querySelector(`[data-aviso-m="${m.codigo}"]`)?.remove();
  const ops = D.empleados.filter((e) => e.puesto && (e.puesto === m.codigo || String(m.codigo).startsWith(e.puesto)) && e.turno === turnoDe().nombre).map((e) => e.nombre);
  const txt = TEXTO_AVISO[tipo];
  const origen = m.actualizado_por ? `Reportada por ${nombre(m.actualizado_por)}` : 'Detectada por la pasarela de planta';
  const el: HTMLElement = h('article', { class: `aviso-falla t-${tipo}`, 'data-aviso-m': m.codigo, 'data-tipo': tipo, role: 'alert' },
    h('div', { class: 'af-ico', 'aria-hidden': 'true' }, s('svg', { viewBox: '0 0 24 24' }, s('path', { d: 'M12 4l9 16H3zM12 10v4M12 17v.5' }))),
    h('div', { class: 'af-cuerpo' },
      h('div', { class: 'af-cab' }, h('span', { class: 'af-et' }, txt.et), h('span', { class: 'af-t mono', 'data-desde': m.desde }, 'ahora')),
      h('b', {}, `${m.codigo} · ${m.nombre}`),
      h('p', {}, `${m.linea}${m.etapa ? ` · ${m.etapa}` : ''} · ${m.causa || 'causa por confirmar'}`),
      h('p', { class: 'af-ops' }, tipo === 'reporto' ? txt.pie : [origen, ops.length && tipo !== 'puesto' ? ` · a cargo: ${ops.join(', ')}` : '', txt.pie ? ` · ${txt.pie}` : '']),
      h('div', { class: 'af-btns' },
        tipo === 'atender' ? h('button', { type: 'button', class: 'm-btn mini', onclick: () => { cambiarEstado(m.codigo, 'Mantenimiento', 'Correctivo'); } }, 'Atender') : null,
        h('button', { type: 'button', class: `m-btn mini${tipo === 'atender' ? ' sec' : ''}`, onclick: () => { abrirMaquina(m.codigo); if (tipo !== 'reporto') cerrarAviso(el); } }, 'Ver máquina'))),
    h('button', { type: 'button', class: 'af-x', 'aria-label': 'Cerrar aviso', onclick: () => cerrarAviso(el) }, '×'));
  avisos.prepend(el);
  [...avisos.children].slice(3).forEach((x) => cerrarAviso(x as HTMLElement));
  if (conSonido && tipo !== 'reporto') sonar();
  pintarAlertas();
  if (tipo !== 'reporto' && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { new Notification(`${txt.et} · ${m.codigo} ${m.nombre}`, { body: `${m.linea} · ${m.causa || 'causa por confirmar'}`, tag: `falla-${m.codigo}` }); } catch { /* sin notificación */ }
  }
}
// la falla cambia de estado: mantenimiento la tomó (en reparación) o la máquina volvió a producción
function fallaResuelta(m: Fila) {
  const el = avisos.querySelector<HTMLElement>(`[data-aviso-m="${m.codigo}"]`);
  if (!el) return;
  const tipo = el.dataset.tipo ?? '';
  const quien = nombre(m.actualizado_por);
  el.classList.add('resuelta');
  el.querySelector('.af-btns')?.querySelectorAll('button').forEach((b) => { if (b.textContent === 'Atender') b.remove(); });
  if (m.estado === 'Mantenimiento') {
    el.querySelector('.af-et')!.textContent = m.actualizado_por === yo ? 'La estás atendiendo' : 'En reparación';
    el.querySelector('.af-ops')!.textContent = m.actualizado_por === yo ? 'Cuando termines, usa «Terminar y arrancar» en la hoja de vida de la máquina.' : `Atiende ${quien} · mantenimiento`;
    // quien no espera la reparación (otros técnicos) deja de verla
    if (tipo === 'atender' && m.actualizado_por !== yo) setTimeout(() => cerrarAviso(el), 6000);
  } else {
    el.querySelector('.af-et')!.textContent = m.estado === 'En marcha' ? 'Máquina reparada' : `Falla cerrada · ${m.estado}`;
    el.querySelector('.af-ops')!.textContent = m.estado === 'En marcha' ? `De vuelta en producción${m.actualizado_por ? ` · cerró ${quien}` : ''}` : (m.causa || '');
    setTimeout(() => cerrarAviso(el), 8000);
  }
}

// ---------------------------------------------------------------- reloj y tiempo real
function pulsoVivo() {
  const p = raiz.querySelector('.top-estado [data-live]');
  p?.classList.remove('latido');
  void (p as HTMLElement | null)?.offsetWidth;
  p?.classList.add('latido');
}
let seg = 0;
setInterval(() => {
  if (pantallaApp.hidden) return;
  const n = Date.now();
  raiz.querySelectorAll<HTMLElement>('[data-desde]').forEach((e) => (e.textContent = dur(n - Date.parse(e.dataset.desde!))));
  raiz.querySelectorAll<HTMLElement>('[data-hasta]').forEach((e) => (e.textContent = dur(Number(e.dataset.hasta) - n)));
  // contadores y órdenes avanzan entre lecturas (máximo 90 s de extrapolación)
  raiz.querySelectorAll<HTMLElement>('[data-contador]').forEach((e) => {
    const t0 = Date.parse(e.dataset.t0 || '');
    const dt = Number.isFinite(t0) ? Math.min(1.5, Math.max(0, (n - t0) / 60000)) : 0;
    e.textContent = miles(Math.floor(Number(e.dataset.base) + Number(e.dataset.vel) * dt));
  });
  raiz.querySelectorAll<HTMLElement>('[data-prog]').forEach((e) => {
    const t0 = Date.parse(e.dataset.t0 || '');
    const dt = Number.isFinite(t0) ? Math.min(1.5, Math.max(0, (n - t0) / 60000)) : 0;
    const v = Math.min(Number(e.dataset.plan), Number(e.dataset.base) + Number(e.dataset.tasa) * dt);
    e.style.width = `${(v / Number(e.dataset.plan)) * 100}%`;
    const t = e.parentElement?.querySelector('[data-prog-t]');
    if (t) t.textContent = `${miles(v)} / ${miles(Number(e.dataset.plan))} L`;
  });
  const reloj = raiz.querySelector('[data-reloj]');
  if (reloj) reloj.textContent = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const tn = raiz.querySelector('[data-turno]');
  if (tn) tn.textContent = `Turno ${turnoDe().nombre}`;
  if (++seg % 10 === 0) { pintarSim(); pintarAlertas(); }
  if (seg % 60 === 0 && vista && montada === vista.id && ['inicio', 'planta', 'indicadores', 'mantenimiento', 'finanzas', 'tablero', 'cuadrilla', 'integracion', 'consola'].includes(vista.id) && !dialogo.open) vista.refrescar();
}, 1000);

async function entrar(uid: string) {
  yo = uid;
  pantallaLogin.hidden = true;
  pantallaApp.hidden = false;
  document.documentElement.setAttribute('data-app', '');
  cont.replaceChildren(h('div', { class: 'cargando' }, h('span', { class: 'pulse', 'data-live': '' }), h('span', { class: 'mono' }, 'Conectando con la planta…')));
  await Promise.all([...TABLAS, 'archivos'].map(cargar));
  const yoP = D.perfiles.find((p) => p.id === yo);
  if (yoP && yoP.activo === false) { await sb!.auth.signOut(); location.reload(); return; }
  miRol = yoP?.rol ?? 'Operario';
  miEmpresa = yoP?.empresa ?? 'Lácteos Altos de Teusacá';
  pleno = Boolean(yoP?.pleno) || miRol === 'Administrador';
  rolVista = miRol;
  modulo = esMekvra() ? 'mekvra' : ROLES_ERP.includes(miRol) ? 'erp' : 'mes';
  pintarUsuario();
  pintarMenu();
  pintarSim();
  irA(location.hash.slice(1) || (esMekvra() ? 'consola' : INICIO[miRol] ?? 'planta'));
  const canal = sb!.channel('mes-planta');
  TABLAS.filter((t) => !SIN_VIVO.has(t)).forEach((t) => canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, (pl) => aplicar(t, pl)));
  canal.subscribe((estado) => {
    const p = raiz.querySelector<HTMLElement>('.top-estado [data-live]');
    p?.toggleAttribute('data-off', estado !== 'SUBSCRIBED');
    raiz.querySelector('[data-live-t]')!.textContent = estado === 'SUBSCRIBED' ? 'En vivo' : 'Reconectando…';
  });
}

if (sb) {
  sb.auth.getSession().then(({ data }) => { if (data.session) entrar(data.session.user.id); });
  raiz.querySelector<HTMLFormElement>('[data-login]')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget as HTMLFormElement);
    loginMsg.textContent = 'Entrando…';
    // Entrada con usuario corto: el personal de la empresa usa usuario@lat.test y el equipo de Mekvra usuario@mekvra.test.
    const u = String(f.get('correo')).trim().toLowerCase();
    const clave = String(f.get('clave'));
    const correos = u.includes('@') ? [u] : [`${u}@lat.test`, `${u}@mekvra.test`];
    let data: any = null, error: any = null;
    for (const email of correos) {
      ({ data, error } = await sb.auth.signInWithPassword({ email, password: clave }));
      if (!error) break;
    }
    if (error) { loginMsg.textContent = /banned/i.test(error.message) ? 'Este usuario está desactivado. Habla con talento humano.' : 'Usuario o contraseña incorrectos.'; return; }
    loginMsg.textContent = '';
    entrar(data.user.id);
  });
  raiz.querySelector('[data-salir]')!.addEventListener('click', async () => {
    await sb.auth.signOut();
    history.replaceState(null, '', location.pathname);
    location.reload();
  });
}
