import test from 'node:test';
import assert from 'node:assert/strict';
import { explicarError, leerWebhookMeta, ventanaMeta } from '../src/canales/meta.ts';
import { esRedSocial, TIPOS_CAMPANA } from '../src/canales/comun.ts';

const PAGINA = '1122334455';

test('Meta: lee mensajes de Messenger e ignora ecos y borrados', () => {
  const r = leerWebhookMeta({
    object: 'page',
    entry: [
      {
        id: PAGINA,
        messaging: [
          { sender: { id: '9001' }, recipient: { id: PAGINA }, timestamp: 1765000000000, message: { mid: 'm1', text: 'Hola' } },
          { sender: { id: PAGINA }, recipient: { id: '9001' }, timestamp: 1765000001000, message: { mid: 'm2', text: 'Eco', is_echo: true } },
          { sender: { id: '9001' }, recipient: { id: PAGINA }, timestamp: 1765000002000, message: { mid: 'm3', is_deleted: true } },
          { sender: { id: '9001' }, recipient: { id: PAGINA }, timestamp: 1765000003000, message: { mid: 'm4', attachments: [{ type: 'image' }] } },
          { sender: { id: '9001' }, recipient: { id: PAGINA }, timestamp: 1765000004000, postback: { mid: 'p1', title: 'Empezar' } },
          { sender: { id: '9001' }, recipient: { id: PAGINA }, delivery: { mids: ['s1', 's2'] } },
        ],
      },
    ],
  });
  assert.equal(r.tipo, 'MESSENGER');
  assert.deepEqual(r.mensajes.map((m) => [m.idExterno, m.texto, m.de, m.cuenta]), [
    ['m1', 'Hola', '9001', PAGINA],
    ['m4', '[Imagen]', '9001', PAGINA],
    ['p1', 'Empezar', '9001', PAGINA],
  ]);
  assert.equal(r.mensajes[0].fecha.getTime(), 1765000000000);
  assert.deepEqual(r.estados.map((e) => [e.idExterno, e.estado]), [['s1', 'ENTREGADO'], ['s2', 'ENTREGADO']]);
});

test('Meta: Instagram, historias y leído', () => {
  const r = leerWebhookMeta({
    object: 'instagram',
    entry: [
      {
        id: '1784',
        messaging: [
          { sender: { id: '55' }, recipient: { id: '1784' }, timestamp: 1, message: { mid: 'i1', text: '¿Precio?', reply_to: { story: { id: 'x' } } } },
          { sender: { id: '55' }, recipient: { id: '1784' }, read: { mid: 'i0' } },
        ],
      },
    ],
  });
  assert.equal(r.tipo, 'INSTAGRAM');
  assert.equal(r.mensajes[0].texto, '¿Precio?\n[Respondió a una historia]');
  assert.deepEqual(r.estados, [{ cuenta: '1784', idExterno: 'i0', estado: 'LEIDO' }]);
  assert.equal(leerWebhookMeta({ object: 'whatsapp_business_account', entry: [] }).tipo, null);
  assert.deepEqual(leerWebhookMeta('basura').mensajes, []);
});

test('Meta: ventana de 24 h y 7 días con Human Agent', () => {
  const ahora = new Date('2026-12-11T12:00:00Z');
  const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);
  assert.deepEqual(ventanaMeta(hace(1), ahora, false), { libre: true, agente: false, minutos: 23 * 60 });
  assert.deepEqual(ventanaMeta(hace(30), ahora, false), { libre: false, agente: false, minutos: 0 });
  assert.deepEqual(ventanaMeta(hace(30), ahora, true), { libre: false, agente: true, minutos: (168 - 30) * 60 });
  assert.equal(ventanaMeta(hace(170), ahora, true).agente, false);
  assert.equal(ventanaMeta(null, ahora, true).libre, false);
});

test('Meta: errores en palabras y canales sin campañas', () => {
  assert.match(explicarError({ code: 10, error_subcode: 2018278 }, 400), /24 h/);
  assert.match(explicarError({ code: 190 }, 401), /token/);
  assert.match(explicarError(undefined, 500), /500/);
  assert.equal(esRedSocial('MESSENGER'), true);
  assert.equal(esRedSocial('WHATSAPP'), false);
  assert.ok(!TIPOS_CAMPANA.includes('INSTAGRAM'));
});
