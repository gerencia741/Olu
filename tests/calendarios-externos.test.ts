import test from 'node:test';
import assert from 'node:assert/strict';
import {
  correoDeIdToken,
  enlaceAutorizacion,
  eventoGoogle,
  eventoMicrosoft,
  firmarEstado,
  hayQueRenovar,
  leerEstado,
  ocupadosDeGoogle,
  ocupadosDeMicrosoft,
  pideReconectar,
} from '../src/nucleo/calendarios-externos.ts';

const S = 'x'.repeat(40);
const base = { empresaId: 'e1', membresiaId: 'm1', proveedor: 'GOOGLE' as const };

test('Calendarios: el state firmado se lee, vence y no se puede alterar', () => {
  const t0 = 1_800_000_000_000;
  const s = firmarEstado(base, S, t0);
  assert.deepEqual({ ...leerEstado(s, S, t0 + 1000), vence: 0, n: '' }, { ...base, vence: 0, n: '' });
  assert.equal(leerEstado(s, S, t0 + 16 * 60_000), null, 'vencido');
  assert.equal(leerEstado(s, 'y'.repeat(40), t0), null, 'otro secreto');
  const [cuerpo, firma] = s.split('.');
  const otro = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(cuerpo!, 'base64url').toString()), membresiaId: 'm2' })).toString('base64url');
  assert.equal(leerEstado(`${otro}.${firma}`, S, t0), null, 'alterado');
  assert.equal(leerEstado('basura', S, t0), null);
  assert.notEqual(firmarEstado(base, S, t0), s, 'cada intento es distinto');
});

test('Calendarios: enlaces de autorización', () => {
  const g = new URL(enlaceAutorizacion('GOOGLE', 'cid', 'https://olu.test/api/calendarios/google/vuelta', 'EST'));
  assert.equal(g.origin, 'https://accounts.google.com');
  assert.equal(g.searchParams.get('access_type'), 'offline');
  assert.equal(g.searchParams.get('prompt'), 'consent');
  assert.match(g.searchParams.get('scope')!, /calendar\.events/);
  assert.match(g.searchParams.get('scope')!, /calendar\.freebusy/);
  assert.equal(g.searchParams.get('state'), 'EST');
  const m = new URL(enlaceAutorizacion('MICROSOFT', 'cid', 'https://olu.test/v', 'EST'));
  assert.equal(m.hostname, 'login.microsoftonline.com');
  assert.match(m.searchParams.get('scope')!, /offline_access/);
  assert.match(m.searchParams.get('scope')!, /Calendars\.ReadWrite/);
});

test('Calendarios: ocupados de Google y de Microsoft', () => {
  const g = ocupadosDeGoogle({ calendars: { primary: { busy: [{ start: '2026-12-14T15:00:00Z', end: '2026-12-14T16:00:00Z' }, { start: 'x', end: 'y' }] } } });
  assert.equal(g.length, 1);
  assert.equal(g[0]!.inicio.toISOString(), '2026-12-14T15:00:00.000Z');
  assert.deepEqual(ocupadosDeGoogle({}), []);
  const m = ocupadosDeMicrosoft({
    value: [
      { showAs: 'busy', start: { dateTime: '2026-12-14T15:00:00.0000000' }, end: { dateTime: '2026-12-14T16:30:00.0000000' } },
      { showAs: 'free', start: { dateTime: '2026-12-14T17:00:00' }, end: { dateTime: '2026-12-14T18:00:00' } },
      { showAs: 'tentative', isCancelled: true, start: { dateTime: '2026-12-14T19:00:00' }, end: { dateTime: '2026-12-14T20:00:00' } },
      { showAs: 'oof', start: { dateTime: '2026-12-15T00:00:00' }, end: { dateTime: '2026-12-16T00:00:00' } },
    ],
  });
  assert.equal(m.length, 2);
  assert.equal(m[0]!.fin.toISOString(), '2026-12-14T16:30:00.000Z', 'sin zona se lee como UTC');
});

test('Calendarios: eventos, tokens y errores', () => {
  const d = { titulo: 'Test drive', contacto: 'Ana Pérez', inicio: new Date('2026-12-14T15:00:00Z'), fin: new Date('2026-12-14T15:45:00Z'), lugar: null, notas: 'Trae licencia', enlace: 'https://olu.test/contactos/1' };
  const g = eventoGoogle(d);
  assert.equal(g.summary, 'Test drive · Ana Pérez');
  assert.match(g.description, /Trae licencia/);
  assert.equal(g.location, undefined);
  const m = eventoMicrosoft(d);
  assert.deepEqual(m.start, { dateTime: '2026-12-14T15:00:00.000', timeZone: 'UTC' });
  assert.equal(hayQueRenovar({ refresco: 'r', acceso: 'a', expira: 1_000_000 }, 1_000_000 - 30_000), true);
  assert.equal(hayQueRenovar({ refresco: 'r', acceso: 'a', expira: 1_000_000 }, 1_000_000 - 120_000), false);
  const idToken = `x.${Buffer.from(JSON.stringify({ email: 'ana@ejemplo.test' })).toString('base64url')}.y`;
  assert.equal(correoDeIdToken(idToken), 'ana@ejemplo.test');
  assert.equal(correoDeIdToken('no'), null);
  assert.equal(pideReconectar(400, '{"error":"invalid_grant"}'), true);
  assert.equal(pideReconectar(500, ''), false);
});
