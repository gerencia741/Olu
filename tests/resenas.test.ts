import test from 'node:test';
import assert from 'node:assert/strict';
import { diasParaPedir, esBaja, esEstrellas, normalizarEnlaceGoogle, parametrosPlantilla, resumir } from '../src/resenas/reglas.ts';
import { coincide, PASO } from '../src/automatizaciones/reglas.ts';

test('el enlace de Google acepta https o un Place ID, y nada más', () => {
  assert.deepEqual(normalizarEnlaceGoogle(''), { ok: true, enlace: '' });
  assert.deepEqual(normalizarEnlaceGoogle(' https://g.page/r/abc123/review '), { ok: true, enlace: 'https://g.page/r/abc123/review' });
  assert.deepEqual(normalizarEnlaceGoogle('ChIJN1t_tDeuEmsRUsoyG83frY4'), {
    ok: true,
    enlace: 'https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4',
  });
  assert.equal(normalizarEnlaceGoogle('http://g.page/r/abc').ok, false);
  assert.equal(normalizarEnlaceGoogle('javascript:alert(1)').ok, false);
  assert.equal(normalizarEnlaceGoogle('g.page/r/abc').ok, false);
});

test('no se le vuelve a pedir antes de los días configurados', () => {
  const ahora = new Date('2026-12-14T12:00:00Z');
  assert.equal(diasParaPedir(null, 90, ahora), 0);
  assert.equal(diasParaPedir(new Date('2026-12-04T12:00:00Z'), 90, ahora), 80);
  assert.equal(diasParaPedir(new Date('2026-09-01T12:00:00Z'), 90, ahora), 0);
  assert.equal(diasParaPedir(new Date('2026-12-14T11:00:00Z'), 0, ahora), 0);
});

test('baja es por debajo del umbral; las estrellas van de 1 a 5', () => {
  assert.equal(esBaja(3, 4), true);
  assert.equal(esBaja(4, 4), false);
  assert.equal(esEstrellas(0), false);
  assert.equal(esEstrellas(5), true);
  assert.equal(esEstrellas(4.5), false);
  assert.deepEqual(parametrosPlantilla('', 'https://x'), ['cliente', 'https://x']);
});

test('el resumen cuenta respuestas, promedio, reparto e idas a Google', () => {
  const r = resumir([
    { estrellas: 5, googleEn: new Date() },
    { estrellas: 4, googleEn: null },
    { estrellas: 2, googleEn: null },
    { estrellas: null, googleEn: null },
  ]);
  assert.deepEqual(r, { enviadas: 4, respondidas: 3, promedio: 3.7, distribucion: [0, 1, 0, 1, 1], aGoogle: 1 });
  assert.equal(resumir([]).promedio, null);
});

test('el disparador de reseña filtra por estrellas y el paso se valida', () => {
  const e = { tipo: 'RESENA_RECIBIDA' as const, contactoId: 'c', solicitudId: 's', estrellas: 2 };
  assert.equal(coincide('RESENA_RECIBIDA', { desde: 1, hasta: 3 }, e), true);
  assert.equal(coincide('RESENA_RECIBIDA', { desde: 4, hasta: 5 }, e), false);
  assert.equal(coincide('RESENA_RECIBIDA', {}, e), true);
  assert.equal(coincide('RESENA_RECIBIDA', { desde: 5, hasta: 1 }, e), false);
  assert.equal(PASO.safeParse({ tipo: 'PEDIR_RESENA', canalId: 'k1' }).success, true);
  assert.equal(PASO.safeParse({ tipo: 'PEDIR_RESENA', canalId: 'k1', plantilla: 'Con Mayúsculas' }).success, false);
});
