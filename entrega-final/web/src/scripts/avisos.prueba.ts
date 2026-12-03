// Escenarios de avisos de falla. Ejecutar: node src/scripts/avisos.prueba.ts
import { tipoAviso, estadosPermitidos, type Persona, type Maquina } from './avisos.ts';

const ESTADOS = ['En marcha', 'Parada', 'Cambio', 'Limpieza', 'Falla', 'Mantenimiento'] as const;
const gente: Record<string, Persona> = {
  carolina: { id: 'u-carolina', rol: 'Operario', puesto: 'U311', linea: 'Yogurts' },
  mauricio: { id: 'u-mauricio', rol: 'Operario', puesto: 'U311', linea: 'Yogurts' },
  opBotellas: { id: 'u-botellas', rol: 'Operario', puesto: 'U312', linea: 'Yogurts' },
  opQuesos: { id: 'u-quesos', rol: 'Operario', puesto: 'U223', linea: 'Quesos' },
  tecnico: { id: 'u-tecnico', rol: 'Mantenimiento', linea: 'Mantenimiento' },
  supYog: { id: 'u-sup-y', rol: 'Supervisor', linea: 'Yogurts' },
  supQue: { id: 'u-sup-q', rol: 'Supervisor', linea: 'Quesos' },
  jefe: { id: 'u-jefe', rol: 'Jefe de planta' },
  calidad: { id: 'u-cal', rol: 'Calidad' },
  gerente: { id: 'u-ger', rol: 'Gerencia' },
  admin: { id: 'u-admin', rol: 'Administrador' },
};
let ok = 0, mal = 0;
const espera = (nombre: string, real: unknown, esperado: unknown) => {
  const bien = JSON.stringify(real) === JSON.stringify(esperado);
  bien ? ok++ : mal++;
  console.log(`${bien ? '✓' : '✗'} ${nombre}${bien ? '' : `  → obtuvo ${JSON.stringify(real)}, esperaba ${JSON.stringify(esperado)}`}`);
};
const quienes = (m: Maquina, modulo = 'mes') => Object.fromEntries(Object.entries(gente).map(([k, p]) => [k, tipoAviso(p, m, modulo)]).filter(([, t]) => t !== 'ninguno'));

console.log('\nEscenario 1 · Carolina (operaria de U311) reporta una falla en su llenadora');
const f1: Maquina = { codigo: 'U311', linea: 'Yogurts', estado: 'Falla', actualizado_por: 'u-carolina' };
espera('a Carolina le llega la confirmación, no «Atender»', tipoAviso(gente.carolina, f1, 'mes'), 'reporto');
espera('al técnico de mantenimiento le llega para atender', tipoAviso(gente.tecnico, f1, 'mes'), 'atender');
espera('al otro operario del puesto (Mauricio) le llega informativo', tipoAviso(gente.mauricio, f1, 'mes'), 'puesto');
espera('al supervisor de Yogurts le llega informativo', tipoAviso(gente.supYog, f1, 'mes'), 'informar');
espera('al jefe de planta le llega informativo', tipoAviso(gente.jefe, f1, 'mes'), 'informar');
espera('al supervisor de Quesos no le llega', tipoAviso(gente.supQue, f1, 'mes'), 'ninguno');
espera('al operario de U312 (otra máquina) no le llega', tipoAviso(gente.opBotellas, f1, 'mes'), 'ninguno');
espera('a Calidad y Gerencia no les llega', [tipoAviso(gente.calidad, f1, 'mes'), tipoAviso(gente.gerente, f1, 'mes')], ['ninguno', 'ninguno']);
espera('en el ERP no sale a nadie', Object.keys(quienes(f1, 'erp')).length, 0);
console.log('  destinatarios:', quienes(f1));

console.log('\nEscenario 2 · La pasarela detecta una falla en la hiladora U223 (sin autor)');
const f2: Maquina = { codigo: 'U223', linea: 'Quesos', estado: 'Falla', actualizado_por: null };
espera('mantenimiento la atiende', tipoAviso(gente.tecnico, f2, 'mes'), 'atender');
espera('el operario de U223 se entera', tipoAviso(gente.opQuesos, f2, 'mes'), 'puesto');
espera('el supervisor de Quesos se entera', tipoAviso(gente.supQue, f2, 'mes'), 'informar');
espera('el supervisor de Yogurts no', tipoAviso(gente.supYog, f2, 'mes'), 'ninguno');
espera('los operarios de Yogurts no', [tipoAviso(gente.carolina, f2, 'mes'), tipoAviso(gente.opBotellas, f2, 'mes')], ['ninguno', 'ninguno']);
console.log('  destinatarios:', quienes(f2));

console.log('\nEscenario 3 · El técnico de mantenimiento reporta la falla él mismo');
const f3: Maquina = { codigo: 'U312', linea: 'Yogurts', estado: 'Falla', actualizado_por: 'u-tecnico' };
espera('el técnico conserva el botón de atender', tipoAviso(gente.tecnico, f3, 'mes'), 'atender');
espera('el operario de U312 se entera', tipoAviso(gente.opBotellas, f3, 'mes'), 'puesto');

console.log('\nEscenario 4 · Qué estados puede registrar cada quien');
espera('el operario no puede cerrar una falla', estadosPermitidos('Operario', 'Falla', ESTADOS), []);
espera('el operario no puede salir de mantenimiento', estadosPermitidos('Operario', 'Mantenimiento', ESTADOS), []);
espera('el operario reporta falla pero no pone «Mantenimiento»', estadosPermitidos('Operario', 'En marcha', ESTADOS).includes('Mantenimiento'), false);
espera('el operario sí puede reportar falla', estadosPermitidos('Operario', 'En marcha', ESTADOS).includes('Falla'), true);
espera('mantenimiento puede cerrar la falla', estadosPermitidos('Mantenimiento', 'Falla', ESTADOS).includes('En marcha'), true);
espera('el supervisor no cierra una falla', estadosPermitidos('Supervisor', 'Falla', ESTADOS), []);

console.log(`\n${ok} correctos · ${mal} con error`);
if (mal) process.exit(1);
