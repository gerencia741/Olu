import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EJEMPLO,
  PREGUNTAS,
  rangoPuntaje,
  resultadoPara,
  resumirRespuestas,
  revisarRespuestas,
  siguiente,
  validarEncuesta,
  preguntaNueva,
  type Pregunta,
} from '../src/encuestas/reglas.ts';
import { coincide } from '../src/automatizaciones/reglas.ts';

const ps = EJEMPLO.preguntas;

test('el ejemplo es válido y su puntaje, siguiendo los saltos, va de 0 a 60', () => {
  assert.equal(validarEncuesta(ps, EJEMPLO.resultados).ok, true);
  assert.deepEqual(rangoPuntaje(ps), { min: 0, max: 60 });
});

test('los saltos siguen la opción elegida y terminan al final', () => {
  assert.equal(siguiente(ps, 0, 'Este mes'), 1);
  assert.equal(siguiente(ps, 0, 'Solo estoy averiguando'), 2);
  assert.equal(siguiente(ps, 3, undefined), -1);
  const conFin: Pregunta[] = [{ ...ps[0], opciones: ps[0].opciones.map((o, i) => (i === 2 ? { ...o, ir: 'FIN' } : o)) }, ps[1]];
  assert.equal(siguiente(conFin, 0, 'Solo estoy averiguando'), -1);
});

test('solo cuenta el camino que tomó la persona', () => {
  const r = revisarRespuestas(ps, { p1: 'Solo estoy averiguando', p2: 'Más de $5.000', p3: 10 });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.camino, ['p1', 'p3', 'p4']);
  assert.deepEqual(r.respuestas, { p1: 'Solo estoy averiguando', p3: 10 });
  assert.equal(r.puntaje, 0);

  const caliente = revisarRespuestas(ps, { p1: 'Este mes', p2: 'Más de $5.000', p4: '  Urgente ' });
  assert.ok(caliente.ok && caliente.puntaje === 60 && caliente.respuestas.p4 === 'Urgente');
  assert.equal(caliente.ok && resultadoPara(EJEMPLO.resultados, caliente.puntaje)?.etiqueta, 'prospecto-caliente');
});

test('obligatorias, opciones inventadas y valores fuera de rango no pasan', () => {
  assert.match((revisarRespuestas(ps, { p1: 'Este mes' }) as { error: string }).error, /Falta responder/);
  assert.equal(revisarRespuestas(ps, { p1: 'Mañana' }).ok, false);
  assert.equal(revisarRespuestas(ps, { p1: 'Solo estoy averiguando', p3: 11 }).ok, false);
  assert.equal(revisarRespuestas(ps, { p1: 'Solo estoy averiguando', p3: 4.5 }).ok, false);
  const varias = [{ ...preguntaNueva('VARIAS', []), titulo: 'Qué te interesa' }];
  const v = revisarRespuestas(varias, { p1: ['Opción 2', 'Opción 1', 'Opción 2'] });
  assert.ok(v.ok && JSON.stringify(v.respuestas.p1) === '["Opción 1","Opción 2"]');
  assert.equal(revisarRespuestas(varias, { p1: ['Otra'] }).ok, false);
});

test('la definición no acepta saltos hacia atrás, ids repetidos ni sí/no con tres opciones', () => {
  const atras = ps.map((p, i) => (i === 1 ? { ...p, opciones: p.opciones.map((o) => ({ ...o, ir: 'p1' })) } : p));
  assert.equal(PREGUNTAS.safeParse(atras).success, false);
  assert.equal(PREGUNTAS.safeParse([ps[0], { ...ps[1], id: 'p1' }]).success, false);
  const sn = preguntaNueva('SI_NO', []);
  assert.equal(PREGUNTAS.safeParse([{ ...sn, titulo: 'x', opciones: [...sn.opciones, { texto: 'Tal vez', puntos: 0, ir: '' }] }]).success, false);
  assert.equal(PREGUNTAS.safeParse([{ ...preguntaNueva('TEXTO', []), titulo: 'x', opciones: [{ texto: 'a', puntos: 0, ir: '' }] }]).success, false);
  const r = validarEncuesta([{ ...ps[0], titulo: '' }], []);
  assert.ok(!r.ok && r.error.startsWith('Pregunta 1:'));
  assert.equal(validarEncuesta(ps, [{ desde: 10, hasta: 0, titulo: 'x', texto: '', etiqueta: '' }]).ok, false);
});

test('el resumen cuenta opciones, promedio, NPS y textos', () => {
  const r = resumirRespuestas(ps, [
    { p1: 'Este mes', p2: 'Más de $5.000', p3: 10, p4: 'Hola' },
    { p1: 'Este mes', p2: 'Menos de $1.000', p3: 9 },
    { p1: 'Solo estoy averiguando', p3: 3 },
  ]);
  assert.deepEqual(r[0].conteo.map((c) => c.veces), [2, 0, 1]);
  assert.equal(r[1].respondieron, 2);
  assert.equal(r[2].promedio, 7.3);
  assert.equal(r[2].nps, 33);
  assert.deepEqual(r[3].textos, ['Hola']);
});

test('el disparador de encuesta filtra por encuesta y rango de puntaje', () => {
  const e = { tipo: 'ENCUESTA_RESPONDIDA' as const, contactoId: 'c', encuestaId: 'e1', puntaje: 45 };
  assert.equal(coincide('ENCUESTA_RESPONDIDA', {}, e), true);
  assert.equal(coincide('ENCUESTA_RESPONDIDA', { encuestaId: 'e2' }, e), false);
  assert.equal(coincide('ENCUESTA_RESPONDIDA', { encuestaId: 'e1', desde: 40, hasta: null }, e), true);
  assert.equal(coincide('ENCUESTA_RESPONDIDA', { desde: 50 }, e), false);
  assert.equal(coincide('ENCUESTA_RESPONDIDA', { desde: 50, hasta: 10 }, e), false);
});

test('el rango de puntaje sigue los saltos', () => {
  const p1 = { ...preguntaNueva('SI_NO', []), titulo: 'a', opciones: [{ texto: 'Sí', puntos: 10, ir: 'FIN' }, { texto: 'No', puntos: 0, ir: '' }] };
  const p2 = { ...preguntaNueva('OPCION', [p1]), titulo: 'b', opciones: [{ texto: 'x', puntos: 50, ir: '' }, { texto: 'y', puntos: -5, ir: '' }] };
  assert.deepEqual(rangoPuntaje([p1, p2]), { min: -5, max: 50 });
});
