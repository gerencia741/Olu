import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elegirPersona, espaciosDelDia, HORARIO, slugDesde, type ReglasReserva } from '../src/nucleo/agenda.ts';

const zona = 'America/Guayaquil'; // UTC-5, sin cambio de horario
const reglas: ReglasReserva = {
  horario: { '4': [['09:00', '11:00']] }, // jueves
  zona,
  duracionMin: 30,
  margenMin: 0,
  avisoHoras: 2,
  diasAdelante: 30,
  personas: ['ana', 'bruno'],
};
// Martes 8 dic 2026, 10:00 en Guayaquil.
const ahora = new Date('2026-12-08T15:00:00Z');

test('arma los espacios del día en hora local', () => {
  const e = espaciosDelDia('2026-12-10', reglas, [], ahora);
  assert.equal(e.length, 4);
  assert.equal(e[0].inicio.toISOString(), '2026-12-10T14:00:00.000Z'); // 09:00 local
  assert.equal(e[3].fin.toISOString(), '2026-12-10T16:00:00.000Z'); // 11:00 local
  assert.deepEqual(e[0].libres, ['ana', 'bruno']);
});

test('sin horario ese día, o fuera de rango, no hay espacios', () => {
  assert.equal(espaciosDelDia('2026-12-09', reglas, [], ahora).length, 0); // miércoles
  assert.equal(espaciosDelDia('2026-12-03', reglas, [], ahora).length, 0); // pasado
  assert.equal(espaciosDelDia('2027-01-14', reglas, [], ahora).length, 0); // más de 30 días
});

test('respeta la anticipación mínima', () => {
  // Jueves 10, 09:45 local: con 2 h de aviso, lo primero libre es 11:45 → nada en un horario hasta las 11.
  const casi = new Date('2026-12-10T14:45:00Z');
  assert.equal(espaciosDelDia('2026-12-10', reglas, [], casi).length, 0);
  const temprano = new Date('2026-12-10T12:00:00Z'); // 07:00 → desde 09:00
  assert.equal(espaciosDelDia('2026-12-10', reglas, [], temprano).length, 4);
});

test('una cita ocupa a su persona, con margen', () => {
  const ocupado = [{ personaId: 'ana', inicio: new Date('2026-12-10T14:30:00Z'), fin: new Date('2026-12-10T15:00:00Z') }];
  const e = espaciosDelDia('2026-12-10', reglas, ocupado, ahora);
  assert.equal(e.length, 4);
  assert.deepEqual(e[1].libres, ['bruno']); // 09:30 Ana ocupada
  const conMargen = espaciosDelDia('2026-12-10', { ...reglas, margenMin: 15, personas: ['ana'] }, ocupado, ahora);
  // Paso de 45 min: 09:00 y 09:45 chocan con 09:30-10:00 contando 15 min de margen; 10:30 queda libre.
  assert.deepEqual(conMargen.map((x) => x.inicio.toISOString()), ['2026-12-10T15:30:00.000Z']);
});

test('si todos están ocupados el espacio desaparece', () => {
  const ocupado = ['ana', 'bruno'].map((p) => ({
    personaId: p,
    inicio: new Date('2026-12-10T14:00:00Z'),
    fin: new Date('2026-12-10T15:00:00Z'),
  }));
  const e = espaciosDelDia('2026-12-10', reglas, ocupado, ahora);
  assert.deepEqual(
    e.map((x) => x.inicio.toISOString()),
    ['2026-12-10T15:00:00.000Z', '2026-12-10T15:30:00.000Z'],
  );
});

test('reparte a quien tiene menos citas ese día', () => {
  assert.equal(elegirPersona(['ana', 'bruno'], ['ana', 'bruno'], { ana: 2, bruno: 1 }), 'bruno');
  assert.equal(elegirPersona(['ana', 'bruno'], ['ana', 'bruno'], {}), 'ana');
  assert.equal(elegirPersona([], ['ana'], {}), null);
});

test('valida el horario', () => {
  assert.ok(HORARIO.safeParse({ '1': [['09:00', '13:00'], ['14:00', '18:00']] }).success);
  assert.ok(!HORARIO.safeParse({ '1': [['13:00', '09:00']] }).success);
  assert.ok(!HORARIO.safeParse({ '1': [['09:00', '13:00'], ['12:00', '18:00']] }).success);
  assert.ok(!HORARIO.safeParse({ '7': [['09:00', '13:00']] }).success);
  assert.ok(!HORARIO.safeParse({ '1': [['9:00', '13:00']] }).success);
});

test('arma slugs legibles', () => {
  assert.equal(slugDesde('Asesoría inicial (30 min)'), 'asesoria-inicial-30-min');
});
