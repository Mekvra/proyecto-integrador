// Las cinco estaciones del gemelo, cada una en 3D. Cada pieza lleva data-p con el índice de su fila de
// señales (data/gemelo.ts), para que al elegir una señal se encienda la pieza que la produce o la recibe.
import { iso, type Iso } from './iso';

export interface Escena3D { vb: string; svg: string; anclas: number[][] }

const pz = (i: number, s: string, extra = '') => `<g class="pz${extra ? ' ' + extra : ''}" data-p="${i}">${s}</g>`;
const torre = (k: Iso, x: number, y: number, z: number) => `<g class="torre">${k.caja(x, y, z, 4, 4, 5, 'lz-v')}${k.caja(x, y, z + 5, 4, 4, 5, 'lz-a')}${k.caja(x, y, z + 10, 4, 4, 5, 'lz-r')}</g>`;
const sensor = (k: Iso, x: number, y: number, z: number) => `${k.caja(x - 2, y - 2, 0, 4, 4, z, 'pata')}${k.caja(x - 5, y - 4, z, 10, 8, 7, 'sensor')}`;
function banda(k: Iso, x: number, y: number, w: number, d: number, z: number, cls = 'cinta') {
  let s = '';
  for (let a = x + 8; a < x + w - 6; a += 60) s += k.caja(a, y + d - 3, 0, 3, 3, z, 'pata');
  return s + k.caja(x, y, z, w, d, 5, cls) + k.linea([x, y, z + 7], [x + w, y, z + 7], 'riel') + k.linea([x, y + d, z + 7], [x + w, y + d, z + 7], 'riel');
}
// Productos que avanzan por una banda: se desplazan un paso y vuelven, sin que se note el salto.
function fila(k: Iso, x0: number, x1: number, paso: number, dib: (x: number) => string, dur: number) {
  let s = '';
  for (let x = x0; x <= x1; x += paso) s += dib(x);
  const [dx, dy] = [k.vx[0] * paso, k.vx[1] * paso];
  return `<g class="flujo" style="--fx:${dx.toFixed(1)}px;--fy:${dy.toFixed(1)}px;--fd:${dur}s">${s}</g>`;
}
const mueve = (k: Iso, eje: 'x' | 'z', amp: number, dur: number, clase: string, s: string) => {
  const v = eje === 'x' ? k.vx : k.vz;
  return `<g class="${clase}" style="--mx:${(v[0] * amp).toFixed(1)}px;--my:${(v[1] * amp).toFixed(1)}px;--md:${dur}s">${s}</g>`;
};
const ancla = (k: Iso, x: number, y: number, z: number) => k.P(x, y, z).map((v) => +v.toFixed(1));

// 1 · Llenadora rotativa de vasos
function llenadora(): Escena3D {
  const k = iso(330, 250, 1.75);
  const R = 62, ZD = 42;
  const pos = (ang: number, r = R - 14) => [r * Math.cos((ang * Math.PI) / 180), r * Math.sin((ang * Math.PI) / 180)];
  const cabezal = (i: number, ang: number, cls: string) => {
    const [x, y] = pos(ang), [px, py] = pos(ang, R + 22);
    const poste = k.caja(px - 3, py - 3, 0, 6, 6, 104, 'marco');
    const brazo = k.caja(Math.min(px, x) - 3, Math.min(py, y) - 3, 98, Math.abs(px - x) + 6, Math.abs(py - y) + 6, 5, 'marco');
    const cab = mueve(k, 'z', -14, 2.4, `vaiven ${cls}`, k.caja(x - 3, y - 3, 70, 6, 6, 28, 'pata') + k.caja(x - 9, y - 9, 62, 18, 18, 10, 'acero'));
    return { poste, resto: pz(i, brazo + cab) , poste_pz: pz(i, poste) };
  };
  const c1 = cabezal(3, 220, 'd0'), c2 = cabezal(4, 262, 'd1'), c3 = cabezal(5, 304, 'd2');
  const disco = pz(1, k.cil(0, 0, 0, 22, ZD, 'acero') + k.cil(0, 0, ZD, R, 7, 'disco') + k.cil(0, 0, ZD + 7, 10, 6, 'oscuro'));
  const formacion = pz(2, k.caja(-R - 12, -12, 0, 30, 24, 30, 'acero') + k.caja(-R - 4, -6, 30, 14, 12, 8, 'oscuro'));
  const elevador = pz(6, k.caja(R - 2, 18, 0, 6, 6, 70, 'marco') + mueve(k, 'z', 14, 2.4, 'vaiven d1', k.caja(R - 12, -9, ZD + 2, 22, 18, 4, 'acero')));
  const empujador = pz(7, k.caja(R + 2, -34, ZD + 8, 6, 22, 14, 'marco') + mueve(k, 'x', 18, 2.4, 'vaiven d2', k.caja(R - 18, -6, ZD + 12, 18, 12, 10, 'oscuro')));
  const cinta = pz(0, banda(k, R + 16, -11, 170, 22, ZD + 4) + fila(k, R + 24, R + 170, 22, (x) => k.cil(x, 0, ZD + 9, 6, 11, 'vaso'), 1.4));
  let pl = '';
  for (let i = 0; i < 7; i++) pl += k.caja(-150, 46, 4 + i * 4, 44, 34, 2.4, i === 6 ? 'carton' : 'plantilla');
  const plantillas = pz(8, k.caja(-150, 46, 0, 44, 34, 4, 'marco') + pl);
  const o = k.P(0, 0, ZD + 7);
  const plano = `matrix(${k.vx[0].toFixed(3)} ${k.vx[1].toFixed(3)} ${k.vy[0].toFixed(3)} ${k.vy[1].toFixed(3)} ${o[0].toFixed(1)} ${o[1].toFixed(1)})`;
  const vasos = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return `<circle cx="${(48 * Math.cos(a)).toFixed(1)}" cy="${(48 * Math.sin(a)).toFixed(1)}" r="6.5"/><circle class="boca" cx="${(48 * Math.cos(a)).toFixed(1)}" cy="${(48 * Math.sin(a)).toFixed(1)}" r="4"/>`; }).join('');
  const giro = pz(1, `<g class="disco-vasos" transform="${plano}"><g>${vasos}<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="14s" repeatCount="indefinite"/></g></g>`);
  const svg = [c1.poste_pz, c2.poste_pz, c3.poste_pz, formacion, disco, giro, c1.resto, c2.resto, c3.resto, elevador, empujador, cinta, plantillas].join('');
  const anclas = [ancla(k, 170, 0, ZD + 10), ancla(k, 0, R, ZD + 8), ancla(k, -R, 0, 38), ancla(k, ...pos(220), 76), ancla(k, ...pos(262), 76), ancla(k, ...pos(304), 76), ancla(k, R, 0, ZD + 10), ancla(k, R + 6, -24, ZD + 22), ancla(k, -128, 63, 32)];
  return { vb: k.marco(), svg, anclas };
}

// 2 · Banda de acumulación y encajonadora
function encajonadora(): Escena3D {
  const k = iso(70, 270, 1.45);
  const Z = 40;
  const sensores = [20, 120, 165, 210].map((x) => sensor(k, x, -10, Z + 22)).join('');
  const grupo = [236, 256, 276].map((x) => sensor(k, x, 34, Z + 22)).join('') + k.caja(300, -2, Z + 4, 4, 28, 16, 'oscuro');
  const b311 = pz(0, banda(k, 0, 0, 306, 24, Z, 'cinta azul') + fila(k, 8, 224, 13, (x) => k.cil(x, 12, Z + 5, 5, 10, 'vaso'), 1.2) + sensores);
  const grp = pz(1, grupo + [232, 246, 260, 274, 288].map((x) => k.cil(x, 12, Z + 5, 5, 10, 'vaso')).join(''));
  const postes = [[226, -40], [430, -40]].map(([x, y]) => k.caja(x, y, 0, 6, 6, 160, 'marco')).join('');
  const postesF = [[226, 80], [430, 80]].map(([x, y]) => k.caja(x, y, 0, 6, 6, 160, 'marco')).join('');
  const vigas = k.caja(226, -40, 154, 210, 6, 6, 'marco') + k.caja(226, 80, 154, 210, 6, 6, 'marco') + k.caja(226, -40, 154, 6, 126, 6, 'marco') + k.caja(430, -40, 154, 6, 126, 6, 'marco');
  const rieles = k.caja(232, 6, 148, 196, 4, 4, 'oscuro') + k.caja(232, 30, 148, 196, 4, 4, 'oscuro');
  // carro X (se desplaza) que lleva el cabezal Z (baja y sube) y el cabezal B con las ventosas
  const ventosas = [0, 1, 2, 3, 4].map((i) => k.cil(260 + i * 14, 12, 82, 3.5, 6, 'ventosa')).join('');
  const cabB = pz(4, k.caja(250, -2, 88, 70, 28, 6, 'acero')) + pz(5, `<g class="vacio">${ventosas}</g>`);
  const cabZ = pz(2, k.caja(280, 8, 94, 10, 10, 52, 'pata'));
  const carro = pz(3, k.caja(268, -4, 146, 34, 44, 14, 'acero'));
  const movil = `<g class="carro-x" style="--mx:${(k.vx[0] * 110).toFixed(1)}px;--my:${(k.vx[1] * 110).toFixed(1)}px">${carro}<g class="cab-z" style="--my:${(-k.vz[1] * 36).toFixed(1)}px">${cabZ}${cabB}</g></g>`;
  const caja = k.caja(366, -6, 0, 72, 40, 34, 'carton');
  const svg = `<g class="estructura">${postes}${vigas}${rieles}</g>${b311}${grp}${caja}${movil}<g class="estructura">${postesF}</g>`;
  const anclas = [ancla(k, 60, 12, Z + 10), ancla(k, 260, 34, Z + 26), ancla(k, 285, 13, 130), ancla(k, 285, 18, 160), ancla(k, 285, 12, 94), ancla(k, 288, 12, 82)];
  return { vb: k.marco(), svg, anclas };
}

// 3 · Formadora de cajas y cerradoras
function formadora(): Escena3D {
  const k = iso(90, 250, 1.3);
  const Z = 30;
  const vid = (x: number, y: number, w: number, d: number, h: number) =>
    k.poly([[x, y, 0], [x + w, y, 0], [x + w, y, h], [x, y, h]], 'vidrio') + k.poly([[x, y, 0], [x, y + d, 0], [x, y + d, h], [x, y, h]], 'vidrio') +
    [[x, y], [x + w - 5, y], [x, y + d - 5], [x + w - 5, y + d - 5]].map(([a, b]) => k.caja(a, b, 0, 5, 5, h, 'marco')).join('') +
    k.caja(x, y, h - 5, w, 5, 5, 'marco') + k.caja(x, y + d - 5, h - 5, w, 5, 5, 'marco') + k.caja(x, y, h - 5, 5, d, 5, 'marco') + k.caja(x + w - 5, y, h - 5, 5, d, 5, 'marco');
  let mag = '';
  for (let i = 0; i < 8; i++) mag += k.caja(14, -118 + i * 3, 20, 60, 2.5, 44, 'carton');
  const form = pz(0, vid(0, -130, 92, 84, 96) + mag + k.caja(20, -80, 0, 50, 30, 20, 'acero') + torre(k, 86, -52, 96) + sensor(k, 100, -60, 40));
  const exp = pz(1, `<g class="empuje" style="--mx:${(k.vy[0] * 34).toFixed(1)}px;--my:${(k.vy[1] * 34).toFixed(1)}px">${k.caja(26, -70, Z + 6, 40, 10, 22, 'oscuro')}</g>`);
  const indice = pz(2, banda(k, 0, -12, 420, 44, Z, 'cinta verde') + fila(k, 24, 340, 64, (x) => k.caja(x, -6, Z + 5, 40, 32, 24, 'carton'), 2.6) + sensor(k, 140, 44, Z + 30));
  const paso = pz(3, sensor(k, 250, 44, Z + 30));
  const c1 = pz(4, vid(290, -140, 90, 90, 82) + k.caja(306, -120, 0, 56, 50, 30, 'acero') + torre(k, 376, -56, 82));
  const c2 = pz(5, vid(400, -140, 90, 90, 82) + k.caja(416, -120, 0, 56, 50, 30, 'acero') + torre(k, 486, -56, 82));
  const svg = form + exp + c1 + c2 + indice + paso;
  const anclas = [ancla(k, 46, -88, 96), ancla(k, 46, -60, Z + 28), ancla(k, 200, 10, Z + 8), ancla(k, 250, 44, Z + 36), ancla(k, 335, -95, 82), ancla(k, 445, -95, 82)];
  return { vb: k.marco(), svg, anclas };
}

// 4 · Llenadoras de botellas y de potes, con su encajonado manual
function botellas(): Escena3D {
  const k = iso(70, 220, 1.3);
  const Z = 34;
  const mesa = (x: number, y: number) => [[x, y], [x + 76, y], [x, y + 46], [x + 76, y + 46]].map(([a, b]) => k.caja(a, b, 0, 4, 4, 30, 'marco')).join('') + k.caja(x, y, 30, 80, 50, 4, 'acero') + k.caja(x + 20, y + 8, 34, 40, 30, 22, 'carton');
  const bot = pz(0, banda(k, 0, -90, 330, 20, Z) + fila(k, 10, 300, 24, (x) => k.cil(x, -80, Z + 5, 5, 24, 'botella') + k.cil(x, -80, Z + 29, 2.5, 4, 'tapa'), 1.6) + sensor(k, 250, -102, Z + 34));
  const encB = pz(1, mesa(350, -110) + sensor(k, 440, -110, Z + 20));
  const pot = pz(2, banda(k, 0, 40, 330, 24, Z) + fila(k, 10, 300, 26, (x) => k.cil(x, 52, Z + 5, 8, 12, 'pote'), 1.8) + sensor(k, 250, 28, Z + 34));
  const prensa = pz(3, k.caja(100, 26, 0, 6, 6, 110, 'marco') + k.caja(100, 70, 0, 6, 6, 110, 'marco') + k.caja(100, 26, 104, 6, 50, 6, 'marco') + mueve(k, 'z', -18, 1.8, 'vaiven d0', k.caja(98, 40, 66, 20, 24, 12, 'acero')));
  const encP = pz(4, mesa(350, 20) + sensor(k, 440, 20, Z + 20));
  const svg = bot + encB + pot + prensa + encP;
  const anclas = [ancla(k, 160, -80, Z + 12), ancla(k, 390, -85, 60), ancla(k, 160, 52, Z + 12), ancla(k, 108, 52, 90), ancla(k, 390, 45, 60)];
  return { vb: k.marco(), svg, anclas };
}

// 5 · Salida de cajas y robot paletizador
function robot(): Escena3D {
  const k = iso(40, 250, 1.05);
  const Z = 26;
  const lineas = [-100, 0, 100];
  const salida = lineas.map((y, i) => pz(i, k.caja(20, y - 24, 0, 18, 48, 44, 'acero') + torre(k, 32, y + 18, 44) + sensor(k, 50, y - 22, Z + 24)));
  const largas = pz(3, lineas.map((y) => banda(k, 0, y - 10, 300, 20, Z, 'cinta oro') + fila(k, 70, 250, 46, (x) => k.caja(x, y - 9, Z + 5, 26, 18, 16, 'carton'), 2.2)).join(''));
  const toma = pz(4, lineas.map((y) => sensor(k, 340, y - 22, Z + 24)).join(''));
  const alm = pz(5, lineas.map((y) => banda(k, 300, y - 10, 60, 20, Z, 'cinta oro') + k.caja(300, y - 9, Z + 5, 26, 18, 16, 'carton') + k.caja(362, y - 12, 0, 6, 24, Z + 24, 'oscuro')).join(''));
  const sin = pz(8, lineas.map((y) => k.poly([[372, y - 12, 1], [392, y - 12, 1], [392, y + 12, 1], [372, y + 12, 1]], 'borrado')).join(''));
  // robot IRB 660 en una pose de toma sobre la estiba del este
  const RX = 460, RY = 0;
  const base = k.cil(RX, RY, 0, 26, 14, 'acero') + k.caja(RX - 18, RY - 16, 14, 36, 32, 46, 'robot');
  const hom = k.P(RX + 6, RY, 56), codo = k.P(RX - 20, RY, 150), mun = k.P(RX + 96, RY, 140), herr = k.P(RX + 96, RY, 112);
  const seg = (a: number[], b: number[], c: string) => `<line class="${c}" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"/>`;
  const brazo = seg(hom, codo, 'rob-b') + seg(hom, codo, 'rob-bi') + seg(codo, mun, 'rob-b') + seg(codo, mun, 'rob-bi') + `<circle class="rob-j" cx="${hom[0].toFixed(1)}" cy="${hom[1].toFixed(1)}" r="6"/><circle class="rob-j" cx="${codo[0].toFixed(1)}" cy="${codo[1].toFixed(1)}" r="5"/>`;
  const rob = pz(6, `<g class="balanceo">${base}${brazo}</g>`);
  const pinza = pz(7, `<g class="balanceo">${seg(mun, herr, 'rob-m')}${k.caja(RX + 84, RY - 10, 100, 26, 20, 6, 'oscuro')}${k.caja(RX + 85, RY - 9, 84, 26, 18, 16, 'carton')}</g>`);
  const pale = (x: number, y: number, n: number) => {
    let s = k.caja(x - 30, y - 34, 0, 60, 68, 8, 'pale');
    for (let i = 0; i < n; i++) { const c = i % 6, cap = Math.floor(i / 6); s += k.caja(x - 28 + (c % 2) * 28, y - 32 + Math.floor(c / 2) * 22, 8 + cap * 16, 26, 20, 16, 'carton'); }
    return s;
  };
  const svg = largas + salida.join('') + alm + sin + toma + pale(RX, -110, 9) + rob + pinza + pale(RX + 120, 0, 5) + pale(RX, 112, 7);
  const anclas = [ancla(k, 29, -100, 44), ancla(k, 29, 0, 44), ancla(k, 29, 100, 44), ancla(k, 160, 0, Z + 8), ancla(k, 340, 0, Z + 30), ancla(k, 330, 100, Z + 20), ancla(k, RX, RY, 60), ancla(k, RX + 96, RY, 110), ancla(k, 382, 100, 1)];
  return { vb: k.marco(), svg, anclas };
}

export const ESCENAS: Record<string, () => Escena3D> = { llenadora, encajonadora, formadora, botellas, robot };
