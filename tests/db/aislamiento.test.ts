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
