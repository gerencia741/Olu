import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diaLocal, localAUtc, plazo, utcALocal } from '../src/nucleo/fechas.ts';

test('la hora escrita es hora de la empresa, no del servidor', () => {
  // Ecuador es UTC-5 todo el año.
  assert.equal(localAUtc('2026-12-10T09:30', 'America/Guayaquil')?.toISOString(), '2026-12-10T14:30:00.000Z');
  // Madrid en invierno es UTC+1.
  assert.equal(localAUtc('2026-12-10T09:30', 'Europe/Madrid')?.toISOString(), '2026-12-10T08:30:00.000Z');
});

test('respeta el horario de verano', () => {
  // Madrid en julio es UTC+2.
  assert.equal(localAUtc('2026-07-10T09:30', 'Europe/Madrid')?.toISOString(), '2026-07-10T07:30:00.000Z');
  // Ciudad de México ya no tiene horario de verano: UTC-6 en julio.
  assert.equal(localAUtc('2026-07-10T09:30', 'America/Mexico_City')?.toISOString(), '2026-07-10T15:30:00.000Z');
});

test('una fecha sin hora vence al final de ese día', () => {
  assert.equal(localAUtc('2026-12-10', 'America/Guayaquil')?.toISOString(), '2026-12-11T04:59:00.000Z');
});

test('ida y vuelta para el valor del input', () => {
  const utc = localAUtc('2026-12-10T21:15', 'America/Guayaquil')!;
  assert.equal(utcALocal(utc, 'America/Guayaquil'), '2026-12-10T21:15');
  // Las 21:15 en Ecuador ya son el día 11 en UTC, pero el día local sigue siendo 10.
  assert.equal(diaLocal(utc, 'America/Guayaquil'), '2026-12-10');
});

test('rechaza textos que no son fecha', () => {
  assert.equal(localAUtc('mañana', 'America/Guayaquil'), null);
  assert.equal(localAUtc('', 'America/Guayaquil'), null);
});

test('clasifica tareas por plazo en la zona de la empresa', () => {
  const zona = 'America/Guayaquil';
  const ahora = localAUtc('2026-12-10T20:00', zona)!;
  assert.equal(plazo(null, ahora, zona), 'SIN_FECHA');
  assert.equal(plazo(localAUtc('2026-12-10T10:00', zona), ahora, zona), 'VENCIDA');
  assert.equal(plazo(localAUtc('2026-12-10', zona), ahora, zona), 'HOY');
  // 23:00 en Ecuador es otro día en UTC; igual cuenta como hoy.
  assert.equal(plazo(localAUtc('2026-12-10T23:00', zona), ahora, zona), 'HOY');
  assert.equal(plazo(localAUtc('2026-12-11T08:00', zona), ahora, zona), 'PROXIMA');
});
