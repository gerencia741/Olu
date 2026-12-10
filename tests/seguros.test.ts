import test from 'node:test';
import assert from 'node:assert/strict';
import { TABLA, aMotor, leerFactores, textoFactores, textoFrecuencia, validarBaja } from '../src/modulos/seguros/reglas.ts';
import { calcularPoliza } from '../src/modulos/seguros/comisiones.ts';
import { permisosDisponibles } from '../src/nucleo/permisos.ts';
import { modulosValidos } from '../src/modulos/registro.ts';

test('la tabla de comisión se escribe en porcentajes y se guarda en fracción', () => {
  assert.deepEqual(leerFactores('65; 6,75; 6.25 2.8\n1.8%'), { factores: [0.65, 0.0675, 0.0625, 0.028, 0.018] });
  assert.equal(textoFactores([0.65, 0.0675, 0.0625, 0.028, 0.018]), '65; 6.75; 6.25; 2.8; 1.8');
  assert.ok('error' in leerFactores(''));
  assert.match((leerFactores('65; abc') as { error: string }).error, /Año 2/);
  assert.ok('error' in leerFactores('1 2 3 4 5 6 7 8 9 10 11'));
});

test('una tabla de prima periódica necesita plazo; la de aporte único no', () => {
  assert.equal(TABLA.safeParse({ modalidad: 'PRIMA_PERIODICA', plazoAnios: null, factores: [0.5] }).success, false);
  assert.equal(TABLA.safeParse({ modalidad: 'PRIMA_PERIODICA', plazoAnios: 20, factores: [0.5] }).success, true);
  assert.equal(TABLA.safeParse({ modalidad: 'APORTE_UNICO', plazoAnios: null, factores: [0.06] }).success, true);
});

test('la baja no puede ser antes de la emisión ni en el futuro', () => {
  assert.equal(validarBaja('2026-05-01', '2026-01-15', '2026-12-10'), null);
  assert.match(validarBaja('2025-12-31', '2026-01-15', '2026-12-10') ?? '', /anterior/);
  assert.match(validarBaja('2027-01-01', '2026-01-15', '2026-12-10') ?? '', /futuro/);
});

test('el motor usa la tabla congelada en la póliza, no la del producto de hoy', () => {
  const { poliza, producto } = aMotor({
    id: 'p1', numero: 'EV-1', contactoId: 'c1', asesorId: 'a1', productoId: 'prod',
    prima: 500, frecuencia: 'MENSUAL', fechaEmision: '2026-01-15', estado: 'VIGENTE', fechaBaja: null,
    modalidad: 'PRIMA_PERIODICA', plazoAnios: 20, factores: [0.65, 0.0675, 0.0625, 0.028, 0.018],
  });
  const r = calcularPoliza(poliza, producto, '2026-12-10');
  // 6000 al año: 3900 + 405 + 375 + 168 + 108
  assert.equal(r.comisionProyectada, 4956);
  // Once aportes de enero a noviembre, más el de diciembre aún no: 11 × 500 × 0.65
  assert.equal(r.comisionDevengada, 3575);
});

test('datos raros en la base no rompen el cálculo', () => {
  const { poliza, producto } = aMotor({
    id: 'p2', numero: 'X', contactoId: 'c', asesorId: null, productoId: 'prod',
    prima: 1000, frecuencia: '???', fechaEmision: '2026-01-01', estado: 'RARO', fechaBaja: null,
    modalidad: 'APORTE_UNICO', plazoAnios: 7, factores: 'no es una lista',
  });
  assert.equal(poliza.estado, 'VIGENTE');
  assert.equal(producto.plazoAnios, null);
  assert.equal(calcularPoliza(poliza, producto, '2026-12-10').comisionProyectada, 0);
  assert.equal(textoFrecuencia('APORTE_UNICO', 'ANUAL'), 'Única');
});

test('el permiso de comisiones solo existe con el módulo de seguros encendido', () => {
  assert.ok(permisosDisponibles(['SEGUROS']).includes('COMISIONES'));
  assert.ok(!permisosDisponibles([]).includes('COMISIONES'));
  assert.ok(permisosDisponibles([]).includes('CONFIGURAR'));
  assert.deepEqual(modulosValidos(['SEGUROS', 'NO_EXISTE', 'SEGUROS']), ['SEGUROS']);
});
