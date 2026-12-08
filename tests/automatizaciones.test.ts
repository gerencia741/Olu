import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coincide, despuesDeEsperar, rellenar, validar } from '../src/automatizaciones/reglas.ts';

const base = { nombre: 'Bienvenida', unaVezPorContacto: true };

test('valida una automatización completa', () => {
  const r = validar({
    ...base,
    disparador: 'MENSAJE_RECIBIDO',
    filtro: { canalId: 'c1', contiene: 'precio, cotizar', soloPrimero: true },
    pasos: [
      { tipo: 'ENVIAR_MENSAJE', canalId: 'c1', texto: 'Hola {{nombre}}' },
      { tipo: 'ESPERAR', cantidad: 2, unidad: 'DIAS' },
      { tipo: 'CONDICION', si: 'NO_RESPONDIO' },
      { tipo: 'CREAR_TAREA', titulo: 'Llamar', venceEnDias: 0, asignarA: 'RESPONSABLE' },
    ],
  });
  assert.ok(r.ok, r.ok ? '' : r.error);
});

test('explica en palabras qué falta y en qué paso', () => {
  const sinPasos = validar({ ...base, disparador: 'CONTACTO_CREADO', filtro: {}, pasos: [] });
  assert.deepEqual(sinPasos, { ok: false, error: 'Agrega al menos un paso.' });

  const mensajeVacio = validar({
    ...base,
    disparador: 'CONTACTO_CREADO',
    filtro: {},
    pasos: [{ tipo: 'NOTA', texto: 'ok' }, { tipo: 'ENVIAR_MENSAJE', canalId: 'c1', texto: '' }],
  });
  assert.deepEqual(mensajeVacio, { ok: false, error: 'Paso 2: Escribe el mensaje o una plantilla.' });

  const etapa = validar({ ...base, disparador: 'OPORTUNIDAD_EN_ETAPA', filtro: {}, pasos: [{ tipo: 'NOTA', texto: 'x' }] });
  assert.equal(etapa.ok, false);

  const raro = validar({ ...base, disparador: 'BORRAR_TODO', filtro: {}, pasos: [{ tipo: 'NOTA', texto: 'x' }] });
  assert.deepEqual(raro, { ok: false, error: 'Elige cuándo empieza.' });

  const pasoInventado = validar({ ...base, disparador: 'CONTACTO_CREADO', filtro: {}, pasos: [{ tipo: 'BORRAR_BASE' }] });
  assert.equal(pasoInventado.ok, false);
});

test('el mensaje dispara según canal, palabras (sin importar tildes) y si es el primero', () => {
  const filtro = { canalId: 'c1', contiene: 'cotización, precio', soloPrimero: false };
  const evento = { tipo: 'MENSAJE_RECIBIDO', contactoId: 'x', canalId: 'c1', texto: 'Quiero una COTIZACION', primero: false } as const;
  assert.ok(coincide('MENSAJE_RECIBIDO', filtro, evento));
  assert.ok(!coincide('MENSAJE_RECIBIDO', filtro, { ...evento, canalId: 'c2' }));
  assert.ok(!coincide('MENSAJE_RECIBIDO', filtro, { ...evento, texto: 'hola' }));
  assert.ok(!coincide('MENSAJE_RECIBIDO', { ...filtro, soloPrimero: true }, evento));
  assert.ok(coincide('MENSAJE_RECIBIDO', {}, { ...evento, texto: 'lo que sea' }), 'sin filtro: cualquier mensaje');
  assert.ok(!coincide('CONTACTO_CREADO', {}, evento), 'otro disparador');
});

test('contacto creado filtra por origen; etapa por la etapa elegida', () => {
  const c = { tipo: 'CONTACTO_CREADO', contactoId: 'x', origen: 'WhatsApp' } as const;
  assert.ok(coincide('CONTACTO_CREADO', { origen: 'whatsapp' }, c));
  assert.ok(!coincide('CONTACTO_CREADO', { origen: 'Facebook' }, c));
  assert.ok(coincide('CONTACTO_CREADO', {}, { ...c, origen: null }));
  const o = { tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: 'x', oportunidadId: 'o', etapaId: 'e1' } as const;
  assert.ok(coincide('OPORTUNIDAD_EN_ETAPA', { etapaId: 'e1' }, o));
  assert.ok(!coincide('OPORTUNIDAD_EN_ETAPA', { etapaId: 'e2' }, o));
  assert.ok(!coincide('OPORTUNIDAD_EN_ETAPA', {}, o), 'sin etapa elegida no dispara');
});

test('rellena variables y deja las desconocidas', () => {
  assert.equal(
    rellenar('Hola {{nombre}}, soy {{ responsable }} de {{empresa}}. {{otra}}', {
      nombre: 'Jorge',
      responsable: 'Ana',
      empresa: 'olú',
    }),
    'Hola Jorge, soy Ana de olú. {{otra}}',
  );
  assert.equal(rellenar('Hola {{apellidos}}!', { apellidos: null }), 'Hola !');
});

test('esperar suma minutos, horas o días', () => {
  const t = new Date('2026-12-08T12:00:00Z');
  assert.equal(despuesDeEsperar({ tipo: 'ESPERAR', cantidad: 30, unidad: 'MINUTOS' }, t).toISOString(), '2026-12-08T12:30:00.000Z');
  assert.equal(despuesDeEsperar({ tipo: 'ESPERAR', cantidad: 2, unidad: 'DIAS' }, t).toISOString(), '2026-12-10T12:00:00.000Z');
});
