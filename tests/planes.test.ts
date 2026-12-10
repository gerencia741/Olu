import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoDesdeStripe,
  estadoEfectivo,
  estadoTrasStripe,
  esAdminPlataforma,
  limiteUsuarios,
  precioMensual,
  slugDesdeNombre,
  type DatosSuscripcion,
} from '../src/plataforma/planes.ts';

const hoy = new Date('2026-12-10T15:00:00Z');
const dias = (n: number) => new Date(hoy.getTime() + n * 86_400_000);
const base: DatosSuscripcion = { estado: 'PRUEBA', pruebaHasta: null, periodoHasta: null, cancelaAlFinal: false, conStripe: false };

test('una prueba en curso deja trabajar y cuenta los días que quedan', () => {
  const e = estadoEfectivo({ ...base, pruebaHasta: dias(13.8) }, hoy);
  assert.equal(e.bloqueada, false);
  assert.equal(e.diasPrueba, 14);
  assert.match(e.aviso!, /quedan 14 días/);
  assert.equal(estadoEfectivo({ ...base, pruebaHasta: dias(0.2) }, hoy).diasPrueba, 1);
});

test('una prueba vencida sin pago bloquea; con Stripe hay unos días de margen', () => {
  assert.equal(estadoEfectivo({ ...base, pruebaHasta: dias(-1) }, hoy).bloqueada, true);
  assert.equal(estadoEfectivo({ ...base, pruebaHasta: dias(-1), conStripe: true }, hoy).bloqueada, false);
  assert.equal(estadoEfectivo({ ...base, pruebaHasta: dias(-4), conStripe: true }, hoy).bloqueada, true);
});

test('una cuenta activa vence sola si se pasó el período pagado más la gracia', () => {
  const activa = { ...base, estado: 'ACTIVA' };
  assert.equal(estadoEfectivo(activa, hoy).bloqueada, false); // cobro manual sin vencimiento
  assert.equal(estadoEfectivo({ ...activa, periodoHasta: dias(-2) }, hoy).bloqueada, false);
  assert.equal(estadoEfectivo({ ...activa, periodoHasta: dias(-4) }, hoy).bloqueada, true);
  assert.match(estadoEfectivo({ ...activa, periodoHasta: dias(10), cancelaAlFinal: true }, hoy).aviso!, /se cancela/);
});

test('pago pendiente avisa sin bloquear; impaga, cancelada y suspendida bloquean', () => {
  assert.equal(estadoEfectivo({ ...base, estado: 'PAGO_PENDIENTE' }, hoy).bloqueada, false);
  for (const estado of ['IMPAGA', 'CANCELADA', 'SUSPENDIDA']) {
    assert.equal(estadoEfectivo({ ...base, estado }, hoy).bloqueada, true, estado);
  }
  assert.equal(estadoEfectivo({ ...base, estado: 'CORTESIA' }, hoy).bloqueada, false);
  assert.equal(estadoEfectivo(null, hoy).bloqueada, true);
  assert.equal(estadoEfectivo({ ...base, estado: 'INVENTADO' }, hoy).bloqueada, true);
});

test('los estados de Stripe se traducen, y una suspensión manual no la levanta Stripe', () => {
  assert.equal(estadoDesdeStripe('trialing'), 'PRUEBA');
  assert.equal(estadoDesdeStripe('active'), 'ACTIVA');
  assert.equal(estadoDesdeStripe('past_due'), 'PAGO_PENDIENTE');
  assert.equal(estadoDesdeStripe('unpaid'), 'IMPAGA');
  assert.equal(estadoDesdeStripe('canceled'), 'CANCELADA');
  assert.equal(estadoDesdeStripe('incomplete'), null);
  assert.equal(estadoTrasStripe('PRUEBA', null), 'PRUEBA');
  assert.equal(estadoTrasStripe('PRUEBA', 'ACTIVA'), 'ACTIVA');
  assert.equal(estadoTrasStripe('SUSPENDIDA', 'ACTIVA'), 'SUSPENDIDA');
});

test('precio por usuario y tope de usuarios', () => {
  assert.equal(precioMensual({ precioUsuario: 2900 }, 4), 11600);
  assert.equal(precioMensual({ precioUsuario: 2900 }, 0), 2900);
  assert.equal(limiteUsuarios({ nombre: 'Básico', maxUsuarios: 3 }, 2), null);
  assert.match(limiteUsuarios({ nombre: 'Básico', maxUsuarios: 3 }, 3)!, /hasta 3 usuarios/);
  assert.equal(limiteUsuarios({ nombre: 'Empresa', maxUsuarios: null }, 500), null);
});

test('slug de la empresa y administradores de la plataforma', () => {
  assert.equal(slugDesdeNombre('  Óptica Peñafiel & Hijos '), 'optica-penafiel-hijos');
  assert.equal(slugDesdeNombre('!!!'), 'empresa');
  assert.equal(esAdminPlataforma('Ana@X.com', ' ana@x.com , otro@y.com'), true);
  assert.equal(esAdminPlataforma('ana@x.com', undefined), false);
  assert.equal(esAdminPlataforma('ana@x.com', ''), false);
});
