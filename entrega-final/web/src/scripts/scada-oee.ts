// Lectura del OEE y del turno que publica el SCADA de Daniel (MEVKRA/SCADA/OEE cada 10 s y MEVKRA/SCADA/Turno retenido).
// Acepta fracciones (0.85) o porcentajes (85) y nombres en español o inglés. Pruebas: scripts/scada-oee.prueba.ts
export interface Oee { oee: number | null; disponibilidad: number | null; rendimiento: number | null; calidad: number | null; extra: [string, string][] }
export interface Turno { operador: string; desde: number | null; modo: string; supervisando: boolean | null }

const CLAVES: [keyof Omit<Oee, 'extra'>, RegExp][] = [
  ['oee', /^oee(_?(total|pct|%))?$/i],
  ['disponibilidad', /^(disp|disponibilidad|availability|a)(_?(pct|%))?$/i],
  ['rendimiento', /^(rend|rendimiento|desempe[nñ]o|performance|p)(_?(pct|%))?$/i],
  ['calidad', /^(cal|calidad|quality|q)(_?(pct|%))?$/i],
];
const pct = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace('%', '').replace(',', '.')) : typeof v === 'number' ? v : NaN;
  if (!Number.isFinite(n)) return null;
  return n <= 1.5 ? n * 100 : n; // 0.85 → 85 %
};

export function leerOee(txt: string | undefined): Oee | null {
  if (txt == null || txt === '') return null;
  let d: unknown;
  try { d = JSON.parse(txt); } catch { const n = pct(txt); return n == null ? null : { oee: n, disponibilidad: null, rendimiento: null, calidad: null, extra: [] }; }
  if (typeof d === 'number') return { oee: pct(d), disponibilidad: null, rendimiento: null, calidad: null, extra: [] };
  if (!d || typeof d !== 'object') return null;
  const o: Oee = { oee: null, disponibilidad: null, rendimiento: null, calidad: null, extra: [] };
  for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
    const c = CLAVES.find(([, re]) => re.test(k));
    if (c && o[c[0]] == null && pct(v) != null) o[c[0]] = pct(v);
    else if (v != null && typeof v !== 'object') o.extra.push([k, String(v)]);
  }
  // si no trae el OEE pero sí sus tres factores, se calcula
  if (o.oee == null && o.disponibilidad != null && o.rendimiento != null && o.calidad != null) o.oee = (o.disponibilidad * o.rendimiento * o.calidad) / 10000;
  return o.oee == null && o.disponibilidad == null && o.rendimiento == null && o.calidad == null && !o.extra.length ? null : o;
}

export function leerTurno(txt: string | undefined): Turno | null {
  if (!txt) return null;
  try {
    const d = JSON.parse(txt) as Record<string, unknown>;
    const desde = d.desde ? Date.parse(String(d.desde)) : NaN;
    return { operador: String(d.operador ?? '').trim(), desde: Number.isFinite(desde) ? desde : null, modo: String(d.modo ?? ''), supervisando: typeof d.supervisando === 'boolean' ? d.supervisando : null };
  } catch { return null; }
}
