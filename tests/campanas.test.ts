import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularMetricas,
  describirSegmento,
  direccionPara,
  elegirDestinatarios,
  esPedidoDeBaja,
  filtroSegmento,
  leerParametros,
  leerSegmento,
  leerTokenDeBaja,
  revisarCampana,
  tokenDeBaja,
} from '../src/campanas/reglas.ts';

const c = (id: string, email: string | null, telefono: string | null, baja: { correo?: boolean; wa?: boolean } = {}) => ({
  id,
  email,
  telefono,
  bajaCorreoEn: baja.correo ? new Date() : null,
  bajaWhatsappEn: baja.wa ? new Date() : null,
});

test('el segmento se lee con cuidado y se vuelve filtro', () => {
  const s = leerSegmento({ etiquetas: ['VIP', ' VIP ', '', 3], origen: ' Web ', responsableId: '' });
  assert.deepEqual(s, { etiquetas: ['VIP'], origen: 'Web', responsableId: null, listaId: null });
  assert.deepEqual(filtroSegmento(s), { etiquetas: { hasEvery: ['VIP'] }, origen: 'Web' });
  assert.deepEqual(leerSegmento('basura'), { etiquetas: [], origen: null, responsableId: null, listaId: null });
  assert.equal(describirSegmento(leerSegmento({})), 'Todos los contactos');
  assert.match(describirSegmento(s), /etiqueta VIP.*Web/);
});

test('la dirección depende del canal', () => {
  assert.equal(direccionPara('CORREO', { email: ' Ana@X.com ', telefono: '099 123 4567' }), 'ana@x.com');
  assert.equal(direccionPara('WHATSAPP', { email: 'ana@x.com', telefono: '+593 99 123 4567' }), '593991234567');
  assert.equal(direccionPara('CORREO', { email: 'no-es-correo', telefono: null }), null);
  assert.equal(direccionPara('WHATSAPP', { email: null, telefono: '123' }), null);
});

test('a quiénes llega: sin dirección, de baja y repetidos quedan fuera', () => {
  const a = elegirDestinatarios('CORREO', [
    c('1', 'ana@x.com', null),
    c('2', null, '0991234567'),
    c('3', 'luis@x.com', null, { correo: true }),
    c('4', 'ANA@x.com', null),
    c('5', 'eva@x.com', null, { wa: true }),
  ]);
  assert.deepEqual(a.incluidos, [
    { contactoId: '1', direccion: 'ana@x.com' },
    { contactoId: '5', direccion: 'eva@x.com' },
  ]);
  assert.equal(a.sinDireccion, 1);
  assert.equal(a.deBaja, 1);
  assert.equal(a.repetidos, 1);
  // La baja de WhatsApp no saca a nadie del correo, y viceversa.
  assert.equal(elegirDestinatarios('WHATSAPP', [c('5', null, '0991112222', { correo: true })]).incluidos.length, 1);
});

test('el contenido se revisa según el canal', () => {
  const base = { nombre: 'Promo', asunto: 'Hola', texto: 'Hola {{nombre}}', plantilla: '', idioma: 'es', parametros: [] };
  assert.deepEqual(revisarCampana({ ...base, tipoCanal: 'CORREO' }), []);
  assert.match(revisarCampana({ ...base, tipoCanal: 'CORREO', asunto: '' }).join(), /asunto/);
  assert.match(revisarCampana({ ...base, tipoCanal: 'WHATSAPP' }).join(), /plantilla/);
  assert.deepEqual(revisarCampana({ ...base, tipoCanal: 'WHATSAPP', plantilla: 'promo_diciembre', parametros: ['nombre'] }), []);
  assert.match(revisarCampana({ ...base, tipoCanal: 'WHATSAPP', plantilla: 'promo', parametros: ['cedula'] }).join(), /cedula/);
  assert.match(revisarCampana({ ...base, tipoCanal: 'WHATSAPP', plantilla: 'promo', idioma: 'español' }).join(), /idioma/);
  assert.deepEqual(leerParametros('{{nombre}}, Empresa  responsable'), ['nombre', 'empresa', 'responsable']);
});

test('el enlace de baja no se puede falsificar', () => {
  const secreto = 's'.repeat(40);
  const t = tokenDeBaja('clx1234567890abcdef', secreto);
  assert.equal(leerTokenDeBaja(t, secreto), 'clx1234567890abcdef');
  assert.equal(leerTokenDeBaja(t, 'otro'.repeat(10)), null);
  assert.equal(leerTokenDeBaja(t.replace('clx1', 'clx2'), secreto), null);
  assert.equal(leerTokenDeBaja('../../x', secreto), null);
});

test('BAJA por WhatsApp solo cuenta si es la palabra sola', () => {
  for (const s of ['BAJA', 'baja.', ' Stop ', 'salir!', 'No más']) assert.equal(esPedidoDeBaja(s), true, s);
  for (const s of ['quiero saber si hay baja de precio', 'stop, espera', '']) assert.equal(esPedidoDeBaja(s), false, s);
});

test('métricas por destinatario', () => {
  const m = calcularMetricas([
    { estado: 'ENVIADO', estadoMensaje: 'LEIDO', respondio: true, baja: false },
    { estado: 'ENVIADO', estadoMensaje: 'ENTREGADO', respondio: false, baja: true },
    { estado: 'ENVIADO', estadoMensaje: 'FALLIDO', respondio: false, baja: false },
    { estado: 'FALLIDO', estadoMensaje: null, respondio: false, baja: false },
    { estado: 'OMITIDO', estadoMensaje: null, respondio: false, baja: false },
    { estado: 'PENDIENTE', estadoMensaje: null, respondio: false, baja: false },
  ]);
  assert.deepEqual(m, { total: 6, pendientes: 1, enviados: 2, entregados: 2, leidos: 1, fallidos: 2, omitidos: 1, respuestas: 1, bajas: 1 });
});

test('Campañas: con correo con diseño no hace falta texto ni asunto propio', async () => {
  const { revisarCampana } = await import('../src/campanas/reglas.ts');
  const base = { nombre: 'x', tipoCanal: 'CORREO' as const, asunto: '', texto: '', plantilla: '', idioma: 'es', parametros: [] };
  assert.deepEqual(revisarCampana({ ...base, conDiseno: true }), []);
  assert.deepEqual(revisarCampana(base), ['Escribe el asunto del correo.', 'Escribe el mensaje.']);
});
