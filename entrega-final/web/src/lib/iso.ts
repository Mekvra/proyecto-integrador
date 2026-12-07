// Dibujo en 3D con proyección ortográfica para los SVG del gemelo (se genera al compilar).
// x a lo largo de la máquina, y hacia el frente, z hacia arriba. La cámara gira `giro` y mira desde `alto`.
export interface Iso {
  P: (x: number, y: number, z?: number) => number[];
  poly: (a: number[][], c: string) => string;
  caja: (x: number, y: number, z: number, w: number, d: number, h: number, c?: string) => string;
  prisma: (cx: number, cy: number, z: number, r: number, h: number, n: number, c?: string, giro?: number) => string;
  cil: (cx: number, cy: number, z: number, r: number, h: number, c?: string) => string;
  linea: (a: number[], b: number[], c: string) => string;
  prof: (x: number, y: number, z?: number) => number;
  vx: number[]; vy: number[]; vz: number[];
  marco: (ancho?: number, alto?: number, pad?: number, arriba?: number) => string;
}

export function iso(ox: number, oy: number, s = 1, giro = 25, alto = 35): Iso {
  const t = (giro * Math.PI) / 180, f = (alto * Math.PI) / 180;
  const vx = [Math.cos(t) * s, -Math.sin(t) * Math.sin(f) * s];
  const vy = [Math.sin(t) * s, Math.cos(t) * Math.sin(f) * s];
  const vz = [0, -Math.cos(f) * s];
  const d = [-Math.sin(t) * Math.cos(f), Math.cos(t) * Math.cos(f), Math.sin(f)];
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const P = (x: number, y: number, z = 0) => {
    const p = [ox + vx[0] * x + vy[0] * y, oy + vx[1] * x + vy[1] * y + vz[1] * z];
    b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]);
    return p;
  };
  // viewBox que encierra todo lo dibujado, con margen y espacio arriba para la etiqueta del PLC, en la proporción pedida.
  const marco = (ancho = 660, alto = 430, pad = 18, arriba = 56) => {
    let x = b[0] - pad, y = b[1] - arriba, w = b[2] - b[0] + 2 * pad, h = b[3] - b[1] + pad + arriba;
    const r = ancho / alto;
    if (w / h > r) { const nh = w / r; y -= (nh - h) / 2; h = nh; } else { const nw = h * r; x -= (nw - w) / 2; w = nw; }
    return [x, y, w, h].map((v) => v.toFixed(1)).join(' ');
  };
  const n = (v: number) => v.toFixed(1);
  const poly = (a: number[][], c: string) => `<polygon class="${c}" points="${a.map(([x, y, z]) => P(x, y, z).map(n).join(',')).join(' ')}"/>`;
  const caja = (x: number, y: number, z: number, w: number, dd: number, h: number, c = '') =>
    `<g class="${c}">${poly([[x, y, z], [x, y + dd, z], [x, y + dd, z + h], [x, y, z + h]], 'f-sd')}${poly([[x, y + dd, z], [x + w, y + dd, z], [x + w, y + dd, z + h], [x, y + dd, z + h]], 'f-fr')}${poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + dd, z + h], [x, y + dd, z + h]], 'f-tp')}</g>`;
  const prisma = (cx: number, cy: number, z: number, r: number, h: number, k: number, c = '', g0 = 0) => {
    const v = Array.from({ length: k }, (_, i) => { const a = g0 + (i / k) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
    let caras = '';
    v.forEach((a, i) => {
      const b = v[(i + 1) % k];
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (d[0] * mx + d[1] * my <= 0) return;
      caras += poly([[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], z + h], [a[0], a[1], z + h]], Math.abs(my) > Math.abs(mx) ? 'f-fr' : 'f-sd');
    });
    return `<g class="${c}">${caras}${poly(v.map(([x, y]) => [x, y, z + h]), 'f-tp')}</g>`;
  };
  const cil = (cx: number, cy: number, z: number, r: number, h: number, c = '') => prisma(cx, cy, z, r, h, 24, c);
  const linea = (a: number[], b: number[], c: string) => { const p = P(a[0], a[1], a[2] ?? 0), q = P(b[0], b[1], b[2] ?? 0); return `<line class="${c}" x1="${n(p[0])}" y1="${n(p[1])}" x2="${n(q[0])}" y2="${n(q[1])}"/>`; };
  const prof = (x: number, y: number, z = 0) => d[0] * x + d[1] * y + d[2] * z;
  return { P, poly, caja, prisma, cil, linea, prof, vx, vy, vz, marco };
}
