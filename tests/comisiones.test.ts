import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO, buscarProducto } from '../src/modulos/seguros/catalogo-productos.ts';
import {
  aporteAnualizado,
  calcularPoliza,
  comisionDevengada,
  inversionPeriodoComisionable,
  mesesEntre,
} from '../src/modulos/seguros/comisiones.ts';
import { calcularCartera } from '../src/modulos/seguros/cartera.ts';
import type { Poliza, Producto } from '../src/modulos/seguros/tipos.ts';

const PRODUCTOS = new Map<string, Producto>(CATALOGO.map((p) => [p.codigo, p]));

/** En produccion cada poliza resuelve su producto con los factores que guardo al emitirse. */
const porCodigo = (p: Poliza) => PRODUCTOS.get(p.productoCodigo);

function poliza(over: Partial<Poliza> = {}): Poliza {
  return {
    id: 'p1',
    numeroPoliza: 'FF-0001',
    clienteId: 'c1',
    asesorId: 'a1',
    productoCodigo: 'EVO_20',
    prima: 500,
    frecuencia: 'MENSUAL',
    fechaEmision: '2026-01-15',
    estado: 'VIGENTE',
    ...over,
  };
}

test('mesesEntre cuenta solo meses cumplidos', () => {
  assert.equal(mesesEntre('2026-01-15', '2026-01-15'), 0);
  assert.equal(mesesEntre('2026-01-15', '2026-02-14'), 0);
  assert.equal(mesesEntre('2026-01-15', '2026-02-15'), 1);
  assert.equal(mesesEntre('2026-01-15', '2027-01-15'), 12);
  assert.equal(mesesEntre('2026-01-15', '2025-12-15'), -1);
});

test('EVO 20 mensual: inversion de los 5 anios y comision total', () => {
  const p = poliza();
  const prod = buscarProducto('EVO_20')!;

  assert.equal(aporteAnualizado(p, prod), 6000);
  assert.equal(inversionPeriodoComisionable(p, prod), 30000);

  const r = calcularPoliza(p, prod, '2026-01-15');
  // 65% + 6.75% + 6.25% + 2.8% + 1.8% = 82.6% de una prima anualizada
  assert.equal(r.comisionProyectada, 4956);
  assert.deepEqual(
    r.desglose.map((f) => f.comision),
    [3900, 405, 375, 168, 108],
  );
});

test('PLATS es aporte unico: 6% una sola vez', () => {
  const p = poliza({ productoCodigo: 'PLATS', prima: 100_000, frecuencia: 'ANUAL' });
  const prod = buscarProducto('PLATS')!;

  assert.equal(inversionPeriodoComisionable(p, prod), 100_000);
  const r = calcularPoliza(p, prod, '2026-01-15');
  assert.equal(r.comisionProyectada, 6000);
  assert.equal(r.desglose.length, 1);
  // Ya devengada desde la emision, porque el cliente puso todo de una.
  assert.equal(r.comisionDevengada, 6000);
});

test('EVO 5 comisiona los 5 anios completos del plazo', () => {
  const p = poliza({ productoCodigo: 'EVO_5', prima: 1000, frecuencia: 'ANUAL' });
  const prod = buscarProducto('EVO_5')!;
  const r = calcularPoliza(p, prod, '2026-01-15');
  assert.equal(r.inversionPeriodoComisionable, 5000);
  // 15% + 4.5% + 1.8% + 1.8% + 1.8% = 24.9%
  assert.equal(r.comisionProyectada, 249);
});

test('la comision se devenga conforme el cliente aporta', () => {
  const p = poliza();
  const prod = buscarProducto('EVO_20')!;

  // Al emitir ya se pago la primera cuota.
  assert.equal(comisionDevengada(p, prod, '2026-01-15'), 325);
  // A los 6 meses van 7 cuotas del anio 1.
  assert.equal(comisionDevengada(p, prod, '2026-07-15'), 2275);
  // Pasado el periodo comisionable no crece mas.
  assert.equal(comisionDevengada(p, prod, '2040-01-15'), 4956);
});

test('poliza caida: FF solo gana lo que el cliente alcanzo a aportar', () => {
  const p = poliza({ estado: 'CAIDA', fechaBaja: '2027-01-15' });
  const prod = buscarProducto('EVO_20')!;
  const r = calcularPoliza(p, prod, '2028-06-30');

  // 12 cuotas del anio 1 + 1 cuota del anio 2
  assert.equal(r.comisionDevengada, 3933.75);
  assert.equal(r.comisionEsperada, 3933.75);
  // La proyeccion original se conserva para poder medir lo que se perdio.
  assert.equal(r.comisionProyectada, 4956);
});

test('poliza anulada no deja comision', () => {
  const p = poliza({ estado: 'ANULADA', fechaBaja: '2026-02-15' });
  const r = calcularPoliza(p, buscarProducto('EVO_20')!, '2026-12-31');
  assert.equal(r.comisionDevengada, 0);
  assert.equal(r.comisionEsperada, 0);
});

test('cartera: totales, caidas fuera del futuro y conciliacion de cobros', () => {
  const polizas: Poliza[] = [
    poliza({ id: 'p1', asesorId: 'a1' }),
    poliza({ id: 'p2', asesorId: 'a2', productoCodigo: 'SP_15', prima: 300, numeroPoliza: 'FF-0002' }),
    poliza({ id: 'p3', asesorId: 'a1', estado: 'CAIDA', fechaBaja: '2027-01-15', numeroPoliza: 'FF-0003' }),
  ];
  const cobros = [{ id: 'x1', polizaId: 'p1', fecha: '2026-03-01', monto: 1000 }];

  const res = calcularCartera(polizas, porCodigo, cobros, '2028-06-30');

  assert.equal(res.polizasVigentes, 2);
  assert.equal(res.polizasCaidas, 1);
  // Solo las vigentes suman inversion futura: 30 000 (EVO 20) + 18 000 (SP 15)
  assert.equal(res.inversionPeriodoComisionable, 48_000);

  // SP 15: 3600 anualizado x (65% + 5% + 5% + 2.6% + 1.8%) = 2858.4
  const esperada = 4956 + 2858.4 + 3933.75;
  assert.equal(res.comisionEsperada, esperada);
  assert.equal(res.comisionCobrada, 1000);
  assert.equal(res.carteraPorCobrar, esperada - 1000);

  const a1 = res.porAsesor.find((a) => a.clave === 'a1')!;
  assert.equal(a1.polizas, 2);
  assert.equal(a1.porCobrar, 4956 - 1000 + 3933.75);
});

test('dar de baja recalcula el total de la cartera', () => {
  const vigentes: Poliza[] = [poliza({ id: 'p1' }), poliza({ id: 'p2', numeroPoliza: 'FF-0002' })];
  const antes = calcularCartera(vigentes, porCodigo, [], '2026-06-30');

  const conBaja = vigentes.map((p) =>
    p.id === 'p2' ? { ...p, estado: 'CAIDA' as const, fechaBaja: '2026-06-15' } : p,
  );
  const despues = calcularCartera(conBaja, porCodigo, [], '2026-06-30');

  assert.equal(antes.carteraPorCobrar, 9912);
  assert.ok(despues.carteraPorCobrar < antes.carteraPorCobrar);
  assert.equal(despues.polizasCaidas, 1);
  assert.equal(despues.inversionPeriodoComisionable, 30_000);
});

test('un producto inexistente falla de forma explicita', () => {
  const p = poliza({ productoCodigo: 'EVO_30' });
  assert.throws(() => calcularCartera([p], porCodigo, [], '2026-06-30'), /producto desconocido/);
});
