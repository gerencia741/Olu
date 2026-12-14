import test from 'node:test';
import assert from 'node:assert/strict';
import { hashToken, nuevoToken, pareceToken, revisarClave, sesionAnteriorAlCambio, tokenVigente } from '../src/nucleo/tokens.ts';
import { revisarEntorno } from '../src/nucleo/entorno.ts';
import { leerRemitente } from '../src/nucleo/remitente.ts';

test('los enlaces de un solo uso: largos, al azar, y en la base solo su hash', () => {
  const ahora = Date.parse('2026-12-10T12:00:00Z');
  const a = nuevoToken('CLAVE', ahora);
  const b = nuevoToken('CLAVE', ahora);
  assert.notEqual(a.token, b.token);
  assert.ok(pareceToken(a.token));
  assert.equal(a.hash, hashToken(a.token));
  assert.notEqual(a.hash, a.token);
  assert.equal(a.venceEn.getTime() - ahora, 60 * 60_000); // una hora
  assert.equal(nuevoToken('VERIFICAR', ahora).venceEn.getTime() - ahora, 7 * 86_400_000);
  assert.equal(pareceToken('../../etc/passwd'), false);
  assert.equal(pareceToken(''), false);
});

test('un enlace sirve solo si no venció y no se usó', () => {
  const ahora = Date.now();
  assert.equal(tokenVigente({ venceEn: new Date(ahora + 1000), usadoEn: null }, ahora), true);
  assert.equal(tokenVigente({ venceEn: new Date(ahora - 1), usadoEn: null }, ahora), false);
  assert.equal(tokenVigente({ venceEn: new Date(ahora + 1000), usadoEn: new Date() }, ahora), false);
  assert.equal(tokenVigente(null, ahora), false);
});

test('cambiar la clave cierra las sesiones abiertas antes', () => {
  const cambio = new Date('2026-12-10T12:00:00Z');
  const seg = (iso: string) => Date.parse(iso) / 1000;
  assert.equal(sesionAnteriorAlCambio(seg('2026-12-10T11:00:00Z'), cambio), true);
  assert.equal(sesionAnteriorAlCambio(seg('2026-12-10T12:00:05Z'), cambio), false);
  assert.equal(sesionAnteriorAlCambio(seg('2026-12-10T11:00:00Z'), null), false);
  assert.equal(sesionAnteriorAlCambio(undefined, cambio), true);
});

test('reglas de la contraseña nueva', () => {
  assert.match(revisarClave('corta', 'corta', 'a@b.co')!, /al menos 8/);
  assert.match(revisarClave('larguísima1', 'larguísima2', 'a@b.co')!, /no coinciden/);
  assert.match(revisarClave('ana@x.com', 'ana@x.com', 'Ana@X.com')!, /tu correo/);
  assert.equal(revisarClave('una clave buena', 'una clave buena', 'a@b.co'), null);
});

const base = {
  DATABASE_URL: 'postgresql://u:p@db.ejemplo.com/crm',
  SESSION_SECRET: 'x'.repeat(40),
  CIFRADO_SECRET: Buffer.alloc(32, 1).toString('base64'),
  URL_PUBLICA: 'https://crm.ejemplo.com',
  CORREO_SMTP_HOST: 'smtp.ejemplo.com',
  CORREO_REMITENTE: 'olú <no-responder@ejemplo.com>',
  ADMIN_PLATAFORMA: 'yo@ejemplo.com',
};

test('el entorno de producción completo arranca sin errores', () => {
  const r = revisarEntorno(base, true);
  assert.deepEqual(r.errores, []);
  assert.ok(r.avisos.some((a) => /Sin Stripe/.test(a)));
});

test('al entorno de producción incompleto no se le deja arrancar', () => {
  const sin = (k: keyof typeof base) => revisarEntorno({ ...base, [k]: undefined }, true).errores.join(' ');
  assert.match(sin('SESSION_SECRET'), /SESSION_SECRET/);
  assert.match(sin('CIFRADO_SECRET'), /CIFRADO_SECRET/);
  assert.match(sin('URL_PUBLICA'), /URL_PUBLICA/);
  assert.match(sin('CORREO_SMTP_HOST'), /correo del sistema/);
  assert.match(revisarEntorno({ ...base, URL_PUBLICA: 'http://crm.ejemplo.com' }, true).errores.join(' '), /https/);
  assert.match(revisarEntorno({ ...base, STRIPE_SECRET_KEY: 'sk_live_x' }, true).errores.join(' '), /juntas/);
  assert.match(revisarEntorno({ ...base, AUTOMATIZACIONES_PROCESO: 'apagado' }, true).errores.join(' '), /CRON_SECRET/);
  // En desarrollo, sin correo ni URL pública solo hay avisos.
  assert.deepEqual(revisarEntorno({ ...base, URL_PUBLICA: undefined, CORREO_SMTP_HOST: undefined }, false).errores, []);
});

test('el correo del sistema puede salir por la API de Brevo en vez de SMTP', () => {
  const r = revisarEntorno({ ...base, CORREO_SMTP_HOST: undefined, CORREO_BREVO_API_KEY: 'xkeysib-prueba' }, true);
  assert.deepEqual(r.errores, []);
  assert.match(revisarEntorno({ ...base, CORREO_SMTP_HOST: undefined, CORREO_REMITENTE: undefined, CORREO_BREVO_API_KEY: 'x' }, true).errores.join(' '), /correo del sistema/);
});

test('el remitente se separa en nombre y correo', () => {
  assert.deepEqual(leerRemitente('olú <hola@x.com>'), { nombre: 'olú', email: 'hola@x.com' });
  assert.deepEqual(leerRemitente('"Financial Freedom" <a@b.ec>'), { nombre: 'Financial Freedom', email: 'a@b.ec' });
  assert.deepEqual(leerRemitente('<a@b.ec>'), { email: 'a@b.ec' });
  assert.deepEqual(leerRemitente(' a@b.ec '), { email: 'a@b.ec' });
});
