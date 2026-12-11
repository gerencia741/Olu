import test from 'node:test';
import assert from 'node:assert/strict';
import { alMes, describir, diaDelPeriodo, esDia, llenarMensaje, MENSAJE_PREDETERMINADO, quedan, revisarMensaje, sumarDias } from '../src/cobros/recurrentes.ts';

test('Recurrentes: los meses respetan el día del primer cobro', () => {
  const serie = [0, 1, 2, 3].map((n) => diaDelPeriodo('2026-01-31', 'MENSUAL', n));
  assert.deepEqual(serie, ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(diaDelPeriodo('2027-12-15', 'MENSUAL', 1), '2028-01-15');
  assert.equal(diaDelPeriodo('2028-01-29', 'MENSUAL', 1), '2028-02-29');
  assert.equal(diaDelPeriodo('2026-11-30', 'TRIMESTRAL', 1), '2027-02-28');
  assert.equal(diaDelPeriodo('2026-08-31', 'SEMESTRAL', 1), '2027-02-28');
  assert.equal(diaDelPeriodo('2028-02-29', 'ANUAL', 1), '2029-02-28');
  assert.equal(diaDelPeriodo('2028-02-29', 'ANUAL', 4), '2032-02-29');
});

test('Recurrentes: semanas y días', () => {
  assert.equal(diaDelPeriodo('2026-12-28', 'SEMANAL', 1), '2027-01-04');
  assert.equal(diaDelPeriodo('2026-12-28', 'SEMANAL', 0), '2026-12-28');
  assert.equal(sumarDias('2026-12-30', 5), '2027-01-04');
  assert.ok(esDia('2028-02-29'));
  assert.ok(!esDia('2027-02-29'));
  assert.ok(!esDia('2026-13-01'));
});

test('Recurrentes: cuotas, descripción y monto al mes', () => {
  assert.equal(quedan(null, 999), true);
  assert.equal(quedan(12, 11), true);
  assert.equal(quedan(12, 12), false);
  assert.equal(describir('MENSUAL', '2026-12-15'), 'El día 15 de cada mes');
  assert.match(describir('MENSUAL', '2026-12-31'), /último del mes/);
  assert.equal(describir('SEMANAL', '2026-12-15'), 'Cada martes');
  assert.equal(describir('ANUAL', '2026-03-03'), 'Cada año, el 3 de marzo');
  assert.equal(alMes(12000, 'ANUAL'), 1000);
  assert.equal(alMes(3000, 'TRIMESTRAL'), 1000);
  assert.equal(alMes(1200, 'SEMANAL'), 5200);
});

test('Recurrentes: mensaje con variables', () => {
  const t = llenarMensaje(MENSAJE_PREDETERMINADO, { nombre: 'Ana', empresa: 'Gym', monto: '$30,00', concepto: 'Mensualidad', vence: '20 dic 2026', enlace: 'https://x/d/abc' });
  assert.match(t, /^Hola Ana/);
  assert.match(t, /https:\/\/x\/d\/abc$/);
  assert.equal(revisarMensaje(MENSAJE_PREDETERMINADO), null);
  assert.match(revisarMensaje('Hola {nombre}')!, /\{enlace\}/);
  assert.match(revisarMensaje('Hola {cliente} {enlace}')!, /No existe \{cliente\}/);
});
