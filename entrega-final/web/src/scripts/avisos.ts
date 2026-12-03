// Quién recibe el aviso de una falla de máquina y qué puede hacer con él.
// Lógica pura (sin DOM ni base de datos) para poder probarla con escenarios: scripts/avisos.prueba.ts
export interface Persona { id: string; rol: string; puesto?: string; linea?: string }
export interface Maquina { codigo: string; linea: string; estado: string; actualizado_por?: string | null }
export type TipoAviso =
  | 'ninguno'
  | 'reporto' // quien la reportó: confirmación, sin botón de atender
  | 'atender' // mantenimiento: puede tomarla
  | 'informar' // supervisor de la línea y jefe de planta: informativo
  | 'puesto'; // operarios de esa máquina: saben que mantenimiento ya está avisado

export const ATIENDEN = ['Mantenimiento', 'Administrador'];

export function esDelPuesto(puesto: string | undefined, codigo: string) {
  return !!puesto && (puesto === codigo || codigo.startsWith(puesto) || puesto.startsWith(codigo));
}

export function tipoAviso(p: Persona, m: Maquina, modulo: string): TipoAviso {
  if (modulo !== 'mes') return 'ninguno';
  if (m.actualizado_por && m.actualizado_por === p.id && !ATIENDEN.includes(p.rol)) return 'reporto';
  if (ATIENDEN.includes(p.rol)) return 'atender';
  if (p.rol === 'Jefe de planta') return 'informar';
  if (p.rol === 'Supervisor') return !p.linea || p.linea === m.linea ? 'informar' : 'ninguno';
  if (p.rol === 'Operario') return esDelPuesto(p.puesto, m.codigo) ? 'puesto' : 'ninguno';
  return 'ninguno';
}

// Solo mantenimiento toma y cierra una falla; el operario puede reportarla pero no cerrarla.
export const puedeAtender = (rol: string) => ATIENDEN.includes(rol);
export function estadosPermitidos(rol: string, estadoActual: string, todos: readonly string[]) {
  if (ATIENDEN.includes(rol)) return [...todos];
  if (['Falla', 'Mantenimiento'].includes(estadoActual)) return [];
  return todos.filter((e) => e !== 'Mantenimiento');
}
