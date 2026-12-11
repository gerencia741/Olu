import test from 'node:test';
import assert from 'node:assert/strict';
import { armarSistema, armarTurnos, depurarRespuesta, leerCriterios, motivoParaNoResponder, notaDelMomento, type EstadoAuto } from '../src/ia/reglas.ts';

test('IA: criterios de etiquetas por línea', () => {
  const r = leerCriterios('interesado: pregunta precios\n\nvip: compra más de 3 autos\nmal');
  assert.deepEqual(r.criterios.map((c) => c.etiqueta), ['interesado', 'vip']);
  assert.equal(r.errores.length, 1);
  assert.match(leerCriterios('a: algo\nA: otra cosa').errores[0], /se repite/);
});

test('IA: turnos juntan mensajes seguidos y terminan en el cliente', () => {
  const t = armarTurnos([
    { sentido: 'SALIENTE', cuerpo: 'Campaña de bienvenida' },
    { sentido: 'ENTRANTE', cuerpo: 'Hola' },
    { sentido: 'ENTRANTE', cuerpo: '¿Precio?' },
    { sentido: 'SALIENTE', cuerpo: 'Te cuento' },
    { sentido: 'ENTRANTE', cuerpo: '  ' },
    { sentido: 'ENTRANTE', cuerpo: 'ok, ¿y el sábado?' },
  ]);
  assert.deepEqual(t, [
    { role: 'user', content: 'Hola\n\n¿Precio?' },
    { role: 'assistant', content: 'Te cuento' },
    { role: 'user', content: 'ok, ¿y el sábado?' },
  ]);
  assert.equal(armarTurnos([{ sentido: 'ENTRANTE', cuerpo: 'Hola' }, { sentido: 'SALIENTE', cuerpo: 'Hola!' }]), null);
  assert.equal(armarTurnos([]), null);
});

test('IA: solo etiquetas permitidas, texto recortado y motivo al pasar a persona', () => {
  const permitidas = [{ etiqueta: 'Interesado', cuando: 'pregunta precios' }];
  const d = depurarRespuesta(
    { responder: true, respuesta: 'x'.repeat(2000), pasarAPersona: true, motivo: ' ', etiquetas: ['interesado', 'inventada', 'INTERESADO'] },
    permitidas,
    'WHATSAPP',
  );
  assert.deepEqual(d.etiquetas, ['Interesado']);
  assert.equal(d.respuesta.length, 1500);
  assert.ok(d.motivo.length > 0);
  assert.equal(depurarRespuesta({ responder: true, respuesta: '  ', pasarAPersona: false, motivo: 'x', etiquetas: [] }, [], 'CORREO').responder, false);
});

test('IA: el sistema es estable y la nota avisa la última respuesta', () => {
  const c = { nombre: 'Ana', conocimiento: 'Abrimos de 9 a 18.', instrucciones: '', etiquetas: [] };
  assert.equal(armarSistema(c, 'Autos'), armarSistema(c, 'Autos'));
  assert.match(armarSistema(c, 'Autos'), /Abrimos de 9 a 18/);
  assert.match(armarSistema({ ...c, conocimiento: '' }, 'Autos'), /todavía no escribió nada/);
  const nota = notaDelMomento({ canal: 'WHATSAPP', cliente: 'Luis', ahora: new Date('2026-12-11T15:00:00Z'), zona: 'America/Guayaquil', respuestasSeguidas: 5, maximo: 6 });
  assert.match(nota, /WhatsApp/);
  assert.match(nota, /última respuesta/);
});

test('IA: cuándo responde sola', () => {
  const base: EstadoAuto = { activo: true, modo: 'AUTOMATICO', canales: [], canalId: 'c1', pausada: false, respuestasSeguidas: 0, maxRespuestas: 6, ultimoEsDelCliente: true, usoDelMes: 0, topeDelMes: 10 };
  assert.equal(motivoParaNoResponder(base), null);
  assert.equal(motivoParaNoResponder({ ...base, modo: 'SUGERIR' }), 'apagado');
  assert.equal(motivoParaNoResponder({ ...base, canales: ['c2'] }), 'canal');
  assert.equal(motivoParaNoResponder({ ...base, canales: ['c1'] }), null);
  assert.equal(motivoParaNoResponder({ ...base, pausada: true }), 'pausada');
  assert.equal(motivoParaNoResponder({ ...base, ultimoEsDelCliente: false }), 'ya respondida');
  assert.equal(motivoParaNoResponder({ ...base, respuestasSeguidas: 6 }), 'tope de la conversación');
  assert.equal(motivoParaNoResponder({ ...base, usoDelMes: 10 }), 'tope del mes');
});
