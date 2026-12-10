import test from 'node:test';
import assert from 'node:assert/strict';
import { cubetasDe, leerPeriodo, periodoAnterior, porcentaje, variacion } from '../src/reportes/periodo.ts';

const Z = 'America/Guayaquil'; // UTC−5, sin horario de verano

test('Reportes: periodos en la zona de la empresa', () => {
  const p = leerPeriodo({ p: '7D' }, '2026-12-10', Z);
  assert.equal(p.desdeDia, '2026-12-04');
  assert.equal(p.desde.toISOString(), '2026-12-04T05:00:00.000Z');
  assert.equal(p.hasta.toISOString(), '2026-12-11T05:00:00.000Z');
  assert.equal(p.dias, 7);
  assert.equal(p.cubeta, 'day');

  const mp = leerPeriodo({ p: 'MES_PASADO' }, '2026-03-15', Z);
  assert.deepEqual([mp.desdeDia, mp.hastaDia], ['2026-02-01', '2026-02-28']);
  assert.equal(leerPeriodo({ p: 'ANIO' }, '2026-12-10', Z).cubeta, 'month');
  assert.equal(leerPeriodo({ p: 'basura' }, '2026-12-10', Z).clave, '30D');

  const r = leerPeriodo({ p: 'RANGO', desde: '2026-12-09', hasta: '2026-12-01' }, '2026-12-10', Z);
  assert.deepEqual([r.desdeDia, r.hastaDia], ['2026-12-01', '2026-12-09'], 'se ordenan');
  assert.equal(leerPeriodo({ p: 'RANGO', desde: '2000-01-01', hasta: '2026-12-10' }, '2026-12-10', Z).dias, 731, 'tope de dos años');
});

test('Reportes: periodo anterior para comparar', () => {
  const p = leerPeriodo({ p: '30D' }, '2026-12-10', Z);
  const a = periodoAnterior(p, Z);
  assert.deepEqual([a.desdeDia, a.hastaDia], ['2026-10-12', '2026-11-10']);
  const m = periodoAnterior(leerPeriodo({ p: 'MES' }, '2026-03-31', Z), Z);
  assert.deepEqual([m.desdeDia, m.hastaDia], ['2026-02-01', '2026-02-28'], 'no se pasa del fin del mes anterior');
  const y = periodoAnterior(leerPeriodo({ p: 'ANIO' }, '2028-02-29', Z), Z);
  assert.deepEqual([y.desdeDia, y.hastaDia], ['2027-01-01', '2027-02-28'], 'el año pasado hasta el mismo día');
  const m2 = periodoAnterior(leerPeriodo({ p: 'MES' }, '2026-12-10', Z), Z);
  assert.deepEqual([m2.desdeDia, m2.hastaDia], ['2026-11-01', '2026-11-10']);
});

test('Reportes: cubetas por día, semana (desde el lunes) y mes', () => {
  assert.equal(cubetasDe(leerPeriodo({ p: '7D' }, '2026-12-10', Z)).length, 7);
  const s = cubetasDe(leerPeriodo({ p: '90D' }, '2026-12-10', Z));
  assert.equal(s[0].clave, '2026-09-07', 'el lunes de la semana del primer día');
  assert.ok(s.every((c) => new Date(`${c.clave}T12:00:00Z`).getUTCDay() === 1));
  const m = cubetasDe(leerPeriodo({ p: 'ANIO' }, '2026-12-10', Z));
  assert.equal(m.length, 12);
  assert.equal(m[11].clave, '2026-12-01');
});

test('Reportes: porcentajes y variación', () => {
  assert.equal(porcentaje(1, 3), 33);
  assert.equal(porcentaje(1, 0), null);
  assert.deepEqual(variacion(15, 10), { texto: '+50 %', sube: true });
  assert.deepEqual(variacion(5, 10), { texto: '−50 %', sube: false });
  assert.deepEqual(variacion(3, 0), { texto: 'nuevo', sube: true });
  assert.equal(variacion(0, 0), null);
});
