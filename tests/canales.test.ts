import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { mismoTelefono, quitarCitado, ventanaAbierta, minutosDeVentana } from '../src/canales/comun.ts';
import { firmaValida, leerWebhook } from '../src/canales/whatsapp.ts';
import { cifrar, descifrar } from '../src/canales/cifrado.ts';

test('el mismo telefono escrito local o internacional coincide', () => {
  assert.ok(mismoTelefono('593991234567', '099 123 4567'));
  assert.ok(mismoTelefono('+593 99 123 4567', '0991234567'));
  assert.ok(!mismoTelefono('593991234567', '0991234568'));
  assert.ok(!mismoTelefono('12345', '012345'), 'numeros cortos solo si son identicos');
});

test('la ventana de WhatsApp dura 24 horas desde el ultimo mensaje del cliente', () => {
  const ahora = new Date('2026-12-08T12:00:00Z');
  assert.equal(ventanaAbierta(null, ahora), false);
  assert.equal(ventanaAbierta(new Date('2026-12-07T12:00:01Z'), ahora), true);
  assert.equal(ventanaAbierta(new Date('2026-12-07T12:00:00Z'), ahora), false);
  assert.equal(minutosDeVentana(new Date('2026-12-08T11:00:00Z'), ahora), 23 * 60);
});

test('la firma del webhook se valida con el App Secret', () => {
  const cuerpo = '{"entry":[]}';
  const firma = 'sha256=' + createHmac('sha256', 'secreto').update(cuerpo).digest('hex');
  assert.ok(firmaValida(cuerpo, firma, 'secreto'));
  assert.ok(!firmaValida(cuerpo + ' ', firma, 'secreto'), 'cuerpo alterado');
  assert.ok(!firmaValida(cuerpo, firma, 'otro'), 'otro secreto');
  assert.ok(!firmaValida(cuerpo, null, 'secreto'), 'sin firma');
  assert.ok(!firmaValida(cuerpo, 'sha256=abc', 'secreto'), 'firma corta');
});

test('lee mensajes y estados del webhook de Meta', () => {
  const { mensajes, estados } = leerWebhook({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '1111' },
              contacts: [{ wa_id: '593991234567', profile: { name: 'Jorge' } }],
              messages: [
                { from: '593991234567', id: 'wamid.A', timestamp: '1796700000', type: 'text', text: { body: 'Hola 👋' } },
                { from: '593991234567', id: 'wamid.B', timestamp: '1796700001', type: 'image', image: { caption: 'mi cédula' } },
                { from: '593991234567', id: 'wamid.C', timestamp: '1796700002', type: 'audio' },
              ],
              statuses: [
                { id: 'wamid.X', status: 'read' },
                { id: 'wamid.Y', status: 'failed', errors: [{ title: 'Re-engagement message' }] },
                { id: 'wamid.Z', status: 'desconocido' },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(
    mensajes.map((m) => [m.de, m.nombre, m.texto]),
    [
      ['593991234567', 'Jorge', 'Hola 👋'],
      ['593991234567', 'Jorge', '[Imagen] mi cédula'],
      ['593991234567', 'Jorge', '[Audio]'],
    ],
  );
  assert.equal(mensajes[0].fecha.toISOString(), new Date(1796700000 * 1000).toISOString());
  assert.deepEqual(
    estados.map((e) => [e.idExterno, e.estado, e.error]),
    [
      ['wamid.X', 'LEIDO', null],
      ['wamid.Y', 'FALLIDO', 'Re-engagement message'],
    ],
  );
});

test('un webhook con forma inesperada no rompe', () => {
  assert.deepEqual(leerWebhook(null), { mensajes: [], estados: [] });
  assert.deepEqual(leerWebhook({ entry: [{ changes: [{ value: {} }] }] }), { mensajes: [], estados: [] });
});

test('quita la parte citada de una respuesta de correo', () => {
  assert.equal(
    quitarCitado('Perfecto, mañana firmo.\n\nEl lun, 7 dic 2026 a las 10:00, Ana <ana@x.com> escribió:\n> Hola Jorge'),
    'Perfecto, mañana firmo.',
  );
  assert.equal(quitarCitado('Ok\r\n\r\nOn Mon, Dec 7, 2026 at 10:00 AM Ana\r\n<ana@x.com> wrote:\r\n> hi'), 'Ok');
  assert.equal(quitarCitado('Gracias\n-----Original Message-----\nFrom: x'), 'Gracias');
  assert.equal(quitarCitado('> todo citado'), '> todo citado', 'si no queda nada, deja el original');
});

test('las credenciales cifradas no se leen sin la clave', () => {
  const clave = randomBytes(32);
  const cifrado = cifrar({ token: 'EAAG-secreto' }, clave);
  assert.ok(!cifrado.includes('EAAG'));
  assert.deepEqual(descifrar(cifrado, clave), { token: 'EAAG-secreto' });
  assert.throws(() => descifrar(cifrado, randomBytes(32)));
  const [v, iv, tag, cuerpo] = cifrado.split(':');
  const alterado = [v, iv, tag, Buffer.from('x' + cuerpo).toString('base64')].join(':');
  assert.throws(() => descifrar(alterado, clave), 'detecta alteraciones');
});
