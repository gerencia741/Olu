import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoPorPagos, LINEA, montosPayphone, numeroVisible, revisarLineas, saldo, sePuedePagar, sePuedeResponder, totales, claveStripeValida } from '../src/cobros/reglas.ts';

const l = (x: object) => LINEA.parse(x);

test('Cobros: totales en centavos con descuento e IVA por línea', () => {
  const t = totales([
    l({ descripcion: 'Servicio', cantidad: 3, precio: 33.33, impuesto: 15 }),
    l({ descripcion: 'Exento', cantidad: 1, precio: 10, impuesto: 0 }),
    l({ descripcion: 'Con descuento', cantidad: 2, precio: 50, descuento: 10, impuesto: 15 }),
  ]);
  assert.equal(t.subtotal, 9999 + 1000 + 9000);
  assert.equal(t.impuestos, 1500 + 0 + 1350);
  assert.equal(t.total, 19999 + 2850);
  assert.equal(t.baseConImpuesto, 18999);
  assert.equal(t.baseSinImpuesto, 1000);
  assert.deepEqual(t.porTasa, [{ tasa: 15, base: 18999, impuesto: 2850 }, { tasa: 0, base: 1000, impuesto: 0 }]);
});

test('Cobros: revisión de líneas en palabras', () => {
  assert.deepEqual(revisarLineas([]), ['Agrega al menos una línea.']);
  assert.deepEqual(revisarLineas([{ descripcion: '', cantidad: 1, precio: 1 }]), ['Línea 1: falta la descripción.']);
  assert.deepEqual(revisarLineas([{ descripcion: 'x', cantidad: 0, precio: 1 }]), ['Línea 1: la cantidad debe ser mayor que cero.']);
  assert.deepEqual(revisarLineas([{ descripcion: 'x', cantidad: 1, precio: -1 }]), ['Línea 1: el precio no puede ser negativo.']);
  assert.deepEqual(revisarLineas([{ descripcion: 'x', cantidad: 1, precio: 0 }]), ['El total tiene que ser mayor que cero.']);
  assert.deepEqual(revisarLineas([{ descripcion: 'x', cantidad: '2', precio: '9.99' }]), []);
});

test('Cobros: estados, saldo y qué puede hacer el cliente', () => {
  assert.equal(numeroVisible('COTIZACION', 7), 'COT-0007');
  assert.equal(estadoPorPagos(1000, 0, 'PENDIENTE'), 'PENDIENTE');
  assert.equal(estadoPorPagos(1000, 400, 'PENDIENTE'), 'PARCIAL');
  assert.equal(estadoPorPagos(1000, 1000, 'PARCIAL'), 'PAGADO');
  assert.equal(estadoPorPagos(1000, 1000, 'ANULADO'), 'ANULADO');
  assert.equal(saldo(1000, 1200), 0);
  assert.ok(sePuedePagar('COBRO', 'PARCIAL'));
  assert.ok(!sePuedePagar('COBRO', 'BORRADOR'));
  const ahora = new Date('2026-12-10T12:00:00Z');
  assert.ok(sePuedeResponder('COTIZACION', 'ENVIADA', null, ahora));
  assert.ok(!sePuedeResponder('COTIZACION', 'ENVIADA', new Date('2026-12-01'), ahora), 'vencida');
});

test('Cobros: montos para PayPhone suman exacto, también con saldo parcial', () => {
  const t = totales([l({ descripcion: 'a', cantidad: 1, precio: 100, impuesto: 15 }), l({ descripcion: 'b', cantidad: 1, precio: 3.33 })]);
  assert.deepEqual(montosPayphone(t, t.total), { amount: 11833, amountWithTax: 10000, amountWithoutTax: 333, tax: 1500 });
  for (const cobrar of [1, 333, 5000, 11832]) {
    const m = montosPayphone(t, cobrar);
    assert.equal(m.amountWithTax + m.amountWithoutTax + m.tax, cobrar);
    assert.ok(m.amountWithTax >= 0 && m.amountWithoutTax >= 0 && m.tax >= 0, String(cobrar));
  }
  assert.throws(() => montosPayphone(t, 0));
});

test('Cobros: claves de Stripe', () => {
  assert.ok(claveStripeValida('sk_test_' + 'a'.repeat(24)));
  assert.ok(claveStripeValida('rk_live_' + 'B1'.repeat(12)));
  assert.ok(!claveStripeValida('pk_test_' + 'a'.repeat(24)), 'la publicable no sirve');
});
