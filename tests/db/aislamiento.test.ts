// Prueba contra Postgres real (npm run db:servidor) que el aislamiento entre
// empresas lo impone la base, no solo el codigo. Cada consulta aqui "olvida"
// filtrar por empresa a proposito.
//
//   npm run test:db

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { conEmpresa, comoEmpresa, comoSistema, desconectar } from '../../src/lib/db.ts';
import { crearEmpresa } from '../../src/lib/alta.ts';
import { GENERICA } from '../../src/nucleo/plantillas.ts';

const sufijo = Date.now().toString(36);
let A: { empresaId: string; usuarioId: string; contactoId: string };
let B: { empresaId: string; usuarioId: string; contactoId: string };

async function preparar(nombre: string) {
  const e = await crearEmpresa({
    nombre,
    slug: `${nombre}-${sufijo}`,
    plantilla: GENERICA,
    admin: { email: `${nombre}-${sufijo}@prueba.test`, nombre, password: 'x-no-importa' },
  });
  const usuarioId = await comoSistema(async (tx) =>
    (await tx.membresia.findUniqueOrThrow({ where: { id: e.adminMembresiaId } })).usuarioId,
  );
  const alcance = { empresaId: e.empresaId, usuarioId };
  const c = await conEmpresa(alcance, (tx) =>
    tx.contacto.create({ data: { empresaId: e.empresaId, nombres: `Cliente de ${nombre}` } }),
  );
  return { ...alcance, contactoId: c.id };
}

before(async () => {
  A = await preparar('empresa-a');
  B = await preparar('empresa-b');
});

after(async () => {
  await comoSistema(async (tx) => {
    await tx.empresa.deleteMany({ where: { id: { in: [A.empresaId, B.empresaId] } } });
    await tx.usuario.deleteMany({ where: { id: { in: [A.usuarioId, B.usuarioId] } } });
  });
  await desconectar();
});

test('una consulta sin filtro solo devuelve filas de la propia empresa', async () => {
  const contactos = await conEmpresa(A, (tx) => tx.contacto.findMany());
  assert.deepEqual(contactos.map((c) => c.id), [A.contactoId]);

  const etapas = await conEmpresa(A, (tx) => tx.etapa.findMany());
  assert.ok(etapas.length > 0);
  assert.ok(etapas.every((e) => e.empresaId === A.empresaId));
});

test('no se puede leer un registro de otra empresa aunque se conozca su id', async () => {
  const ajeno = await conEmpresa(A, (tx) => tx.contacto.findUnique({ where: { id: B.contactoId } }));
  assert.equal(ajeno, null);
});

test('no se puede modificar ni borrar un registro de otra empresa', async () => {
  const editados = await conEmpresa(A, (tx) =>
    tx.contacto.updateMany({ where: { id: B.contactoId }, data: { nombres: 'hackeado' } }),
  );
  assert.equal(editados.count, 0);

  const borrados = await conEmpresa(A, (tx) => tx.contacto.deleteMany({ where: { id: B.contactoId } }));
  assert.equal(borrados.count, 0);

  const intacto = await conEmpresa(B, (tx) => tx.contacto.findUnique({ where: { id: B.contactoId } }));
  assert.equal(intacto?.nombres, 'Cliente de empresa-b');
});

test('no se puede crear un registro a nombre de otra empresa', async () => {
  await assert.rejects(
    conEmpresa(A, (tx) => tx.contacto.create({ data: { empresaId: B.empresaId, nombres: 'intruso' } })),
  );
});

test('las actividades tampoco cruzan de empresa', async () => {
  await conEmpresa(B, (tx) =>
    tx.actividad.create({ data: { empresaId: B.empresaId, tipo: 'NOTA', titulo: 'secreto de B', contactoId: B.contactoId } }),
  );
  const desdeA = await conEmpresa(A, (tx) => tx.actividad.findMany({ where: { titulo: 'secreto de B' } }));
  assert.equal(desdeA.length, 0);
  // Ni colgarle a un contacto de B una actividad a nombre de A.
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.actividad.create({ data: { empresaId: B.empresaId, tipo: 'NOTA', titulo: 'intruso', contactoId: B.contactoId } }),
    ),
  );
});

test('canales, conversaciones y mensajes tampoco cruzan de empresa', async () => {
  const conv = await comoEmpresa(B.empresaId, async (tx) => {
    const canal = await tx.canal.create({
      data: { empresaId: B.empresaId, tipo: 'PRUEBA', nombre: 'canal de B', identificador: `b-${sufijo}`, credenciales: 'v1:x:y:z' },
    });
    const c = await tx.conversacion.create({
      data: { empresaId: B.empresaId, canalId: canal.id, contactoId: B.contactoId, direccion: '593990000000' },
    });
    await tx.mensaje.create({
      data: { empresaId: B.empresaId, conversacionId: c.id, sentido: 'ENTRANTE', cuerpo: 'mensaje de B', estado: 'RECIBIDO' },
    });
    return c;
  });
  // Lo que llega de afuera (comoEmpresa) queda en la empresa del canal.
  const desdeA = await conEmpresa(A, async (tx) => ({
    canales: await tx.canal.count({ where: { nombre: 'canal de B' } }),
    conversaciones: await tx.conversacion.count({ where: { id: conv.id } }),
    mensajes: await tx.mensaje.count({ where: { cuerpo: 'mensaje de B' } }),
  }));
  assert.deepEqual(desdeA, { canales: 0, conversaciones: 0, mensajes: 0 });
  // Ni meter un mensaje en una conversación de B desde A.
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.mensaje.create({
        data: { empresaId: B.empresaId, conversacionId: conv.id, sentido: 'SALIENTE', cuerpo: 'intruso', estado: 'ENVIADO' },
      }),
    ),
  );
  // comoEmpresa sin empresa no corre.
  await assert.rejects(comoEmpresa('', async () => null));
});

test('automatizaciones y sus ejecuciones tampoco cruzan de empresa', async () => {
  const ej = await comoEmpresa(B.empresaId, async (tx) => {
    const a = await tx.automatizacion.create({
      data: { empresaId: B.empresaId, nombre: `auto de B ${sufijo}`, disparador: 'CONTACTO_CREADO', filtro: {}, pasos: [] },
    });
    return tx.ejecucionAutomatizacion.create({
      data: { empresaId: B.empresaId, automatizacionId: a.id, contactoId: B.contactoId, pasos: [] },
    });
  });
  const desdeA = await conEmpresa(A, async (tx) => ({
    automatizaciones: await tx.automatizacion.count({ where: { id: ej.automatizacionId } }),
    ejecuciones: await tx.ejecucionAutomatizacion.count({ where: { id: ej.id } }),
  }));
  assert.deepEqual(desdeA, { automatizaciones: 0, ejecuciones: 0 });
  // Desde A no se puede tocar la ejecución de B (ni detenerla ni reanudarla).
  const cambiadas = await conEmpresa(A, (tx) =>
    tx.ejecucionAutomatizacion.updateMany({ where: { id: ej.id }, data: { estado: 'DETENIDA' } }),
  );
  assert.equal(cambiadas.count, 0);
});

test('campañas y sus destinatarios tampoco cruzan de empresa', async () => {
  const d = await comoEmpresa(B.empresaId, async (tx) => {
    const canal = await tx.canal.create({
      data: { empresaId: B.empresaId, tipo: 'PRUEBA', nombre: 'campañas de B', identificador: `camp-b-${sufijo}` },
    });
    const campana = await tx.campana.create({ data: { empresaId: B.empresaId, nombre: `campaña de B ${sufijo}`, canalId: canal.id, texto: 'hola' } });
    return tx.destinatarioCampana.create({
      data: { empresaId: B.empresaId, campanaId: campana.id, contactoId: B.contactoId, direccion: 'b@prueba.test' },
    });
  });
  const desdeA = await conEmpresa(A, async (tx) => ({
    campanas: await tx.campana.count({ where: { id: d.campanaId } }),
    destinatarios: await tx.destinatarioCampana.count({ where: { id: d.id } }),
  }));
  assert.deepEqual(desdeA, { campanas: 0, destinatarios: 0 });
  // Desde A no se puede cancelar la campaña de B ni meterle destinatarios.
  const cambiadas = await conEmpresa(A, (tx) => tx.campana.updateMany({ where: { id: d.campanaId }, data: { estado: 'CANCELADA' } }));
  assert.equal(cambiadas.count, 0);
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.destinatarioCampana.create({ data: { empresaId: B.empresaId, campanaId: d.campanaId, contactoId: A.contactoId, direccion: 'x@y.z' } }),
    ),
  );
});

test('listas guardadas e importaciones tampoco cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => ({
    lista: await tx.listaContactos.create({ data: { empresaId: B.empresaId, nombre: `lista de B ${sufijo}`, filtro: { etiquetas: ['vip'] } } }),
    imp: await tx.importacion.create({ data: { empresaId: B.empresaId, archivo: 'b.csv' } }),
  }));
  const desdeA = await conEmpresa(A, async (tx) => ({
    listas: await tx.listaContactos.count({ where: { id: deB.lista.id } }),
    importaciones: await tx.importacion.count({ where: { id: deB.imp.id } }),
  }));
  assert.deepEqual(desdeA, { listas: 0, importaciones: 0 });
  const cambiadas = await conEmpresa(A, (tx) => tx.listaContactos.updateMany({ where: { id: deB.lista.id }, data: { nombre: 'robada' } }));
  assert.equal(cambiadas.count, 0);
  // Un contacto de A no se puede colgar de una importación de B (para luego "deshacerla").
  await assert.rejects(
    conEmpresa(A, (tx) => tx.importacion.create({ data: { empresaId: B.empresaId, archivo: 'x.csv' } })),
  );
});

test('correos con diseño tampoco cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, (tx) =>
    tx.plantillaCorreo.create({ data: { empresaId: B.empresaId, nombre: `correo de B ${sufijo}`, diseno: { bloques: [] } } }),
  );
  assert.equal(await conEmpresa(A, (tx) => tx.plantillaCorreo.count({ where: { id: deB.id } })), 0);
  const cambiadas = await conEmpresa(A, (tx) => tx.plantillaCorreo.updateMany({ where: { id: deB.id }, data: { nombre: 'robada' } }));
  assert.equal(cambiadas.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.plantillaCorreo.create({ data: { empresaId: B.empresaId, nombre: 'x', diseno: {} } })));
  await comoEmpresa(B.empresaId, (tx) => tx.plantillaCorreo.delete({ where: { id: deB.id } }));
});

test('cotizaciones, cobros, pagos y formas de pago tampoco cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const doc = await tx.documentoCobro.create({
      data: { empresaId: B.empresaId, tipo: 'COBRO', numero: 900_000 + Math.floor(Math.random() * 99_999), contactoId: B.contactoId, moneda: 'USD', total: 10, estado: 'PENDIENTE', token: `tok-${sufijo}-b-xxxxxxxxxxxx` },
    });
    const pago = await tx.pago.create({ data: { empresaId: B.empresaId, documentoId: doc.id, monto: 10, metodo: 'TRANSFERENCIA' } });
    const intento = await tx.intentoPago.create({ data: { empresaId: B.empresaId, documentoId: doc.id, proveedor: 'STRIPE', idExterno: `cs_${sufijo}`, monto: 10 } });
    const proveedor = await tx.proveedorPago.upsert({
      where: { empresaId_tipo: { empresaId: B.empresaId, tipo: 'TRANSFERENCIA' } },
      create: { empresaId: B.empresaId, tipo: 'TRANSFERENCIA', instrucciones: 'cuenta secreta de B' },
      update: {},
    });
    return { doc: doc.id, pago: pago.id, intento: intento.id, proveedor: proveedor.id };
  });
  const vistos = await conEmpresa(A, async (tx) => [
    await tx.documentoCobro.count({ where: { id: deB.doc } }),
    await tx.pago.count({ where: { id: deB.pago } }),
    await tx.intentoPago.count({ where: { id: deB.intento } }),
    await tx.proveedorPago.count({ where: { id: deB.proveedor } }),
  ]);
  assert.deepEqual(vistos, [0, 0, 0, 0]);
  const marcados = await conEmpresa(A, (tx) => tx.documentoCobro.updateMany({ where: { id: deB.doc }, data: { estado: 'PAGADO' } }));
  assert.equal(marcados.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.pago.create({ data: { empresaId: B.empresaId, documentoId: deB.doc, monto: 1, metodo: 'OTRO' } })));
  await comoEmpresa(B.empresaId, async (tx) => {
    await tx.documentoCobro.delete({ where: { id: deB.doc } });
    await tx.proveedorPago.delete({ where: { id: deB.proveedor } });
  });
});

test('los calendarios conectados (y sus tokens) no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const m = await tx.membresia.findFirstOrThrow({ where: { usuarioId: B.usuarioId } });
    return tx.calendarioConectado.create({ data: { empresaId: B.empresaId, membresiaId: m.id, proveedor: 'GOOGLE', cuenta: 'b@prueba.test', credenciales: 'v1:x:y:z' } });
  });
  assert.equal(await conEmpresa(A, (tx) => tx.calendarioConectado.count({ where: { id: deB.id } })), 0);
  const cambiados = await conEmpresa(A, (tx) => tx.calendarioConectado.updateMany({ where: { id: deB.id }, data: { estado: 'ERROR' } }));
  assert.equal(cambiados.count, 0);
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.calendarioConectado.create({ data: { empresaId: B.empresaId, membresiaId: deB.membresiaId, proveedor: 'GOOGLE', cuenta: 'x', credenciales: 'x' } }),
    ),
  );
  await comoEmpresa(B.empresaId, (tx) => tx.calendarioConectado.delete({ where: { id: deB.id } }));
});

test('los contratos y sus plantillas (con la firma) no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const plantilla = await tx.plantillaContrato.create({ data: { empresaId: B.empresaId, nombre: 'Servicios', cuerpo: 'Texto' } });
    const contrato = await tx.contrato.create({
      data: { empresaId: B.empresaId, numero: 1, contactoId: B.contactoId, plantillaId: plantilla.id, titulo: 'Contrato', cuerpo: 'Texto', token: `tok-${sufijo}-contrato`, firmaNombre: 'Cliente B' },
    });
    return { plantilla, contrato };
  });
  assert.equal(await conEmpresa(A, (tx) => tx.plantillaContrato.count({ where: { id: deB.plantilla.id } })), 0);
  assert.equal(await conEmpresa(A, (tx) => tx.contrato.count({ where: { token: deB.contrato.token } })), 0);
  const cambiados = await conEmpresa(A, (tx) => tx.contrato.updateMany({ where: { id: deB.contrato.id }, data: { estado: 'FIRMADO' } }));
  assert.equal(cambiados.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.plantillaContrato.create({ data: { empresaId: B.empresaId, nombre: 'x', cuerpo: 'x' } })));
  await assert.rejects(
    conEmpresa(A, (tx) => tx.contrato.create({ data: { empresaId: B.empresaId, numero: 2, contactoId: B.contactoId, titulo: 'x', cuerpo: 'x', token: `tok-${sufijo}-otro` } })),
  );
  await comoEmpresa(B.empresaId, async (tx) => {
    await tx.contrato.delete({ where: { id: deB.contrato.id } });
    await tx.plantillaContrato.delete({ where: { id: deB.plantilla.id } });
  });
});

test('las encuestas y sus respuestas no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const encuesta = await tx.encuesta.create({ data: { empresaId: B.empresaId, nombre: 'Encuesta B', slug: `enc-${sufijo}`, titulo: 'B' } });
    const respuesta = await tx.respuestaEncuesta.create({ data: { empresaId: B.empresaId, encuestaId: encuesta.id, contactoId: B.contactoId, respuestas: { p1: 'Sí' }, puntaje: 7 } });
    return { encuesta, respuesta };
  });
  assert.equal(await conEmpresa(A, (tx) => tx.encuesta.count({ where: { id: deB.encuesta.id } })), 0);
  assert.equal(await conEmpresa(A, (tx) => tx.respuestaEncuesta.count({ where: { id: deB.respuesta.id } })), 0);
  const cambiadas = await conEmpresa(A, (tx) => tx.encuesta.updateMany({ where: { id: deB.encuesta.id }, data: { activo: false } }));
  assert.equal(cambiadas.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.respuestaEncuesta.create({ data: { empresaId: B.empresaId, encuestaId: deB.encuesta.id, respuestas: {} } })));
  await comoEmpresa(B.empresaId, (tx) => tx.encuesta.delete({ where: { id: deB.encuesta.id } }));
});

test('las reseñas y su configuración no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const config = await tx.configResenas.create({ data: { empresaId: B.empresaId, enlaceGoogle: 'https://g.page/r/b/review' } });
    const solicitud = await tx.solicitudResena.create({ data: { empresaId: B.empresaId, contactoId: B.contactoId, token: `res-${sufijo}-b`, estrellas: 2, comentario: 'Mal servicio' } });
    return { config, solicitud };
  });
  assert.equal(await conEmpresa(A, (tx) => tx.configResenas.count({ where: { id: deB.config.id } })), 0);
  assert.equal(await conEmpresa(A, (tx) => tx.solicitudResena.count({ where: { token: deB.solicitud.token } })), 0);
  const cambiados = await conEmpresa(A, (tx) => tx.solicitudResena.updateMany({ where: { id: deB.solicitud.id }, data: { atendidaEn: new Date() } }));
  assert.equal(cambiados.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.solicitudResena.create({ data: { empresaId: B.empresaId, contactoId: B.contactoId, token: `res-${sufijo}-x` } })));
  await comoEmpresa(B.empresaId, async (tx) => {
    await tx.solicitudResena.delete({ where: { id: deB.solicitud.id } });
    await tx.configResenas.delete({ where: { id: deB.config.id } });
  });
});

test('los cobros recurrentes no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, (tx) =>
    tx.cobroRecurrente.create({
      data: { empresaId: B.empresaId, contactoId: B.contactoId, titulo: 'mensualidad de B', moneda: 'USD', total: 30, frecuencia: 'MENSUAL', diaInicio: '2030-01-15' },
    }),
  );
  assert.equal(await conEmpresa(A, (tx) => tx.cobroRecurrente.count({ where: { id: deB.id } })), 0);
  const cambiados = await conEmpresa(A, (tx) => tx.cobroRecurrente.updateMany({ where: { id: deB.id }, data: { estado: 'CANCELADO' } }));
  assert.equal(cambiados.count, 0);
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.cobroRecurrente.create({ data: { empresaId: B.empresaId, contactoId: B.contactoId, titulo: 'x', moneda: 'USD', frecuencia: 'MENSUAL', diaInicio: '2030-01-15' } }),
    ),
  );
  await comoEmpresa(B.empresaId, (tx) => tx.cobroRecurrente.delete({ where: { id: deB.id } }));
});

test('el asistente de IA y su uso no cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const asistente = await tx.asistenteIA.upsert({
      where: { empresaId: B.empresaId },
      create: { empresaId: B.empresaId, conocimiento: 'precios secretos de B' },
      update: {},
    });
    const uso = await tx.usoIA.create({ data: { empresaId: B.empresaId, mes: `t-${sufijo}`.slice(0, 20), tipo: 'PRUEBA', llamadas: 1 } });
    return { asistente: asistente.id, uso: uso.id };
  });
  const vistos = await conEmpresa(A, async (tx) => [
    await tx.asistenteIA.count({ where: { id: deB.asistente } }),
    await tx.usoIA.count({ where: { id: deB.uso } }),
  ]);
  assert.deepEqual(vistos, [0, 0]);
  const cambiados = await conEmpresa(A, (tx) => tx.asistenteIA.updateMany({ where: { id: deB.asistente }, data: { activo: true } }));
  assert.equal(cambiados.count, 0);
  await assert.rejects(conEmpresa(A, (tx) => tx.usoIA.create({ data: { empresaId: B.empresaId, mes: 'x', tipo: 'PRUEBA' } })));
  await comoEmpresa(B.empresaId, async (tx) => {
    await tx.asistenteIA.delete({ where: { id: deB.asistente } });
    await tx.usoIA.delete({ where: { id: deB.uso } });
  });
});

test('calendarios, citas, formularios, respuestas y páginas tampoco cruzan de empresa', async () => {
  const slug = `captura-${sufijo}`;
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const calendario = await tx.calendario.create({ data: { empresaId: B.empresaId, nombre: 'Agenda de B', slug } });
    const inicio = new Date('2030-01-07T15:00:00Z');
    const cita = await tx.cita.create({
      data: {
        empresaId: B.empresaId, calendarioId: calendario.id, contactoId: B.contactoId,
        titulo: 'cita de B', inicio, fin: new Date(inicio.getTime() + 30 * 60_000),
      },
    });
    const formulario = await tx.formulario.create({ data: { empresaId: B.empresaId, nombre: 'Form de B', slug, titulo: 'Hola' } });
    const pagina = await tx.pagina.create({ data: { empresaId: B.empresaId, nombre: 'Página de B', slug, titulo: 'Hola', publicada: true } });
    const envio = await tx.envioFormulario.create({
      data: { empresaId: B.empresaId, formularioId: formulario.id, contactoId: B.contactoId, paginaId: pagina.id, datos: { mensaje: 'secreto de B' } },
    });
    return { calendario: calendario.id, cita: cita.id, formulario: formulario.id, pagina: pagina.id, envio: envio.id };
  });

  const vistos = await conEmpresa(A, async (tx) => ({
    calendarios: await tx.calendario.count({ where: { id: deB.calendario } }),
    citas: await tx.cita.count({ where: { id: deB.cita } }),
    formularios: await tx.formulario.count({ where: { id: deB.formulario } }),
    envios: await tx.envioFormulario.count({ where: { id: deB.envio } }),
    paginas: await tx.pagina.count({ where: { id: deB.pagina } }),
  }));
  assert.deepEqual(vistos, { calendarios: 0, citas: 0, formularios: 0, envios: 0, paginas: 0 });

  // Sin usuario (como en las páginas públicas) tampoco se ve lo de B.
  const publicoDesdeA = await comoEmpresa(A.empresaId, (tx) => tx.pagina.findFirst({ where: { slug } }));
  assert.equal(publicoDesdeA, null);

  // Desde A no se puede cancelar la cita de B ni contar visitas en su página.
  const cambios = await conEmpresa(A, async (tx) => ({
    citas: (await tx.cita.updateMany({ where: { id: deB.cita }, data: { estado: 'CANCELADA' } })).count,
    paginas: (await tx.pagina.updateMany({ where: { id: deB.pagina }, data: { visitas: { increment: 1 } } })).count,
  }));
  assert.deepEqual(cambios, { citas: 0, paginas: 0 });

  // Cada empresa tiene sus propias direcciones: A puede usar el mismo slug que B.
  const propio = await conEmpresa(A, (tx) =>
    tx.calendario.create({ data: { empresaId: A.empresaId, nombre: 'Agenda de A', slug } }),
  );
  assert.equal(propio.slug, slug);
});

test('pólizas, tablas de comisión, PDFs y depósitos tampoco cruzan de empresa', async () => {
  const deB = await comoEmpresa(B.empresaId, async (tx) => {
    const producto = await tx.producto.create({ data: { empresaId: B.empresaId, nombre: `Plan de B ${sufijo}` } });
    const tabla = await tx.productoSeguro.create({
      data: { empresaId: B.empresaId, productoId: producto.id, modalidad: 'PRIMA_PERIODICA', plazoAnios: 10, factores: [0.5] },
    });
    const poliza = await tx.poliza.create({
      data: {
        empresaId: B.empresaId, numero: `B-${sufijo}`, contactoId: B.contactoId, productoId: producto.id,
        prima: 100, frecuencia: 'MENSUAL', fechaEmision: new Date('2026-01-01T00:00:00Z'),
        modalidad: 'PRIMA_PERIODICA', plazoAnios: 10, factores: [0.5],
      },
    });
    const pdf = await tx.documentoPoliza.create({
      data: { empresaId: B.empresaId, polizaId: poliza.id, nombre: 'b.pdf', tamano: 5, contenido: new Uint8Array(Buffer.from('%PDF-')) },
    });
    const cobro = await tx.cobroComision.create({
      data: { empresaId: B.empresaId, polizaId: poliza.id, fecha: new Date('2026-02-01T00:00:00Z'), monto: 50 },
    });
    return { tabla: tabla.id, poliza: poliza.id, pdf: pdf.id, cobro: cobro.id };
  });

  const vistos = await conEmpresa(A, async (tx) => ({
    tablas: await tx.productoSeguro.count({ where: { id: deB.tabla } }),
    polizas: await tx.poliza.count({ where: { id: deB.poliza } }),
    pdfs: await tx.documentoPoliza.count({ where: { id: deB.pdf } }),
    cobros: await tx.cobroComision.count({ where: { id: deB.cobro } }),
  }));
  assert.deepEqual(vistos, { tablas: 0, polizas: 0, pdfs: 0, cobros: 0 });

  // Desde A no se puede dar de baja la póliza de B, ni cambiar su tabla, ni borrar sus depósitos.
  const cambios = await conEmpresa(A, async (tx) => ({
    polizas: (await tx.poliza.updateMany({ where: { id: deB.poliza }, data: { estado: 'CAIDA' } })).count,
    tablas: (await tx.productoSeguro.updateMany({ where: { id: deB.tabla }, data: { factores: [0.99] } })).count,
    cobros: (await tx.cobroComision.deleteMany({ where: { id: deB.cobro } })).count,
  }));
  assert.deepEqual(cambios, { polizas: 0, tablas: 0, cobros: 0 });

  // Y no se puede registrar un depósito a nombre de B.
  await assert.rejects(
    conEmpresa(A, (tx) =>
      tx.cobroComision.create({ data: { empresaId: B.empresaId, polizaId: deB.poliza, fecha: new Date(), monto: 1 } }),
    ),
  );
});

test('cada empresa ve solo su suscripción y no puede cambiarla', async () => {
  // El alta deja una prueba gratis del plan Profesional.
  const propia = await conEmpresa(A, (tx) => tx.suscripcion.findMany({ include: { plan: true } }));
  assert.equal(propia.length, 1);
  assert.equal(propia[0].empresaId, A.empresaId);
  assert.equal(propia[0].estado, 'PRUEBA');
  assert.equal(propia[0].plan.codigo, 'PROFESIONAL');
  assert.ok(propia[0].pruebaHasta && propia[0].pruebaHasta > new Date());

  // La de B no se ve ni conociendo su empresa.
  assert.equal(await conEmpresa(A, (tx) => tx.suscripcion.count({ where: { empresaId: B.empresaId } })), 0);

  // Ni la propia se puede tocar: plan y estado solo los cambian el alta, Stripe y la consola.
  await assert.rejects(
    conEmpresa(A, (tx) => tx.suscripcion.updateMany({ data: { estado: 'CORTESIA' } })),
    /permission denied/,
  );
  await assert.rejects(
    conEmpresa(A, (tx) => tx.suscripcion.create({ data: { empresaId: A.empresaId, planId: propia[0].planId, estado: 'CORTESIA' } })),
    /permission denied/,
  );
  await assert.rejects(conEmpresa(A, (tx) => tx.plan.updateMany({ data: { precioUsuario: 0 } })), /permission denied/);

  // El catálogo de planes se lee; los eventos de Stripe no.
  assert.ok((await conEmpresa(A, (tx) => tx.plan.count())) >= 3);
  await assert.rejects(conEmpresa(A, (tx) => tx.eventoStripe.count()), /permission denied/);
  assert.equal((await comoSistema((tx) => tx.suscripcion.findUniqueOrThrow({ where: { empresaId: A.empresaId } }))).estado, 'PRUEBA');
});

test('los enlaces de recuperar clave y confirmar correo no los ve la aplicación', async () => {
  await comoSistema((tx) =>
    tx.tokenAcceso.create({
      data: { usuarioId: A.usuarioId, tipo: 'CLAVE', hash: `prueba-${sufijo}`, venceEn: new Date(Date.now() + 60_000) },
    }),
  );
  await assert.rejects(conEmpresa(A, (tx) => tx.tokenAcceso.count()), /permission denied/);
  // Sí ve si su correo está confirmado (para el aviso), pero no el hash de la clave.
  const yo = await conEmpresa(A, (tx) =>
    tx.usuario.findUnique({ where: { id: A.usuarioId }, select: { correoVerificadoEn: true, claveCambiadaEn: true } }),
  );
  assert.ok(yo);
  await assert.rejects(conEmpresa(A, (tx) => tx.usuario.findUnique({ where: { id: A.usuarioId }, select: { passwordHash: true } })), /permission denied/);
});

test('la aplicacion nunca puede leer las claves de los usuarios', async () => {
  await assert.rejects(
    conEmpresa(A, (tx) => tx.usuario.findUnique({ where: { id: A.usuarioId }, select: { passwordHash: true } })),
  );
});

test('quien pertenece a dos empresas no ve, desde una, su membresia en la otra', async () => {
  // El admin de A se suma tambien a B.
  const rolB = await conEmpresa(B, (tx) => tx.rol.findFirstOrThrow());
  const enB = await comoSistema((tx) =>
    tx.membresia.create({ data: { empresaId: B.empresaId, usuarioId: A.usuarioId, rolId: rolB.id } }),
  );
  try {
    const desdeA = await conEmpresa(A, (tx) => tx.membresia.findMany({ where: { usuarioId: A.usuarioId } }));
    assert.equal(desdeA.length, 1);
    assert.equal(desdeA[0].empresaId, A.empresaId);
    const empresas = await conEmpresa(A, (tx) => tx.empresa.findMany());
    assert.deepEqual(empresas.map((e) => e.id), [A.empresaId]);
  } finally {
    await comoSistema((tx) => tx.membresia.delete({ where: { id: enB.id } }));
  }
});

test('solo se ven las empresas a las que se pertenece', async () => {
  const empresas = await conEmpresa(A, (tx) => tx.empresa.findMany());
  assert.deepEqual(empresas.map((e) => e.id), [A.empresaId]);

  const usuarios = await conEmpresa(A, (tx) => tx.usuario.findMany({ select: { id: true } }));
  assert.deepEqual(usuarios.map((u) => u.id), [A.usuarioId]);
});
