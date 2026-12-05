// Ejecutar: node src/scripts/scada-oee.prueba.ts
import { leerOee, leerTurno } from './scada-oee.ts';

let ok = 0, mal = 0;
const espera = (n: string, r: unknown, e: unknown) => {
  const b = JSON.stringify(r) === JSON.stringify(e); b ? ok++ : mal++;
  console.log(`${b ? '✓' : '✗'} ${n}${b ? '' : `  → obtuvo ${JSON.stringify(r)}, esperaba ${JSON.stringify(e)}`}`);
};
const r = (x: number | null | undefined) => (x == null ? null : Math.round(x * 10) / 10);
const f = (t: string) => { const o = leerOee(t); return o && [r(o.oee), r(o.disponibilidad), r(o.rendimiento), r(o.calidad)]; };

espera('fracciones en español', f('{"oee":0.72,"disponibilidad":0.9,"rendimiento":0.85,"calidad":0.94}'), [72, 90, 85, 94]);
espera('porcentajes en inglés', f('{"OEE":72.5,"availability":90,"performance":85,"quality":94.8}'), [72.5, 90, 85, 94.8]);
espera('abreviado A/P/Q', f('{"A":0.9,"P":0.8,"Q":1}'), [72, 90, 80, 100]);
espera('texto con %', f('{"oee":"68,4%"}'), [68.4, null, null, null]);
espera('solo un número', f('0.81'), [81, null, null, null]);
espera('campos extra se conservan', leerOee('{"oee":0.7,"turno":"A","buenas":120}')?.extra, [['turno', 'A'], ['buenas', '120']]);
espera('vacío o basura', [leerOee(''), leerOee('{}'), leerOee('hola')], [null, null, null]);

const t = leerTurno('{"operador":"Jorge Jaramillo","desde":"2026-12-05T18:07:47.393Z","modo":"mando","supervisando":false}');
espera('turno de Daniel', t, { operador: 'Jorge Jaramillo', desde: Date.parse('2026-12-05T18:07:47.393Z'), modo: 'mando', supervisando: false });
espera('turno inválido', leerTurno('x'), null);

console.log(`\n${ok} correctos · ${mal} con error`);
if (mal) process.exit(1);
