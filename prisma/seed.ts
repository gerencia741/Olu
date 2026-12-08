/**
 * Carga inicial: tabla de comisiones vigente, usuarios de arranque y
 * unos pocos datos de demostracion para poder ver el sistema funcionando.
 *
 * Correr:  npm run db:seed
 * Los datos de demostracion se borran con:  npm run db:limpiar-demo
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { CATALOGO } from '../src/datos/catalogo-productos.ts';

const prisma = new PrismaClient();

/** Clave temporal de arranque. Cambiala apenas entres. */
const CLAVE_INICIAL = 'Cambiar123*';

async function main() {
  for (const p of CATALOGO) {
    await prisma.producto.upsert({
      where: { codigo: p.codigo },
      update: {
        nombre: p.nombre,
        modalidad: p.modalidad,
        plazoAnios: p.plazoAnios,
        factores: JSON.stringify(p.factoresPorAnio),
      },
      create: {
        codigo: p.codigo,
        nombre: p.nombre,
        modalidad: p.modalidad,
        plazoAnios: p.plazoAnios,
        factores: JSON.stringify(p.factoresPorAnio),
      },
    });
  }
  console.log(`Productos cargados: ${CATALOGO.length}`);

  const hash = await bcrypt.hash(CLAVE_INICIAL, 10);

  const admin = await prisma.usuario.upsert({
    where: { email: 'gerencia@titania.com.ec' },
    update: {},
    create: {
      nombre: 'Gerencia',
      email: 'gerencia@titania.com.ec',
      passwordHash: hash,
      rol: 'ADMIN',
    },
  });

  const coach = await prisma.usuario.upsert({
    where: { email: 'coach@financialfreedom.ec' },
    update: {},
    create: {
      nombre: 'Coach Demo',
      email: 'coach@financialfreedom.ec',
      passwordHash: hash,
      rol: 'COACH',
    },
  });

  const asesores = [];
  for (const [i, nombre] of ['Asesor Uno', 'Asesor Dos'].entries()) {
    const email = `asesor${i + 1}@financialfreedom.ec`;
    asesores.push(
      await prisma.usuario.upsert({
        where: { email },
        update: {},
        create: { nombre, email, passwordHash: hash, rol: 'ASESOR', coachId: coach.id },
      }),
    );
  }
  console.log(`Usuarios: admin ${admin.email}, coach ${coach.email}, ${asesores.length} asesores`);

  // --- Datos de demostracion -------------------------------------------------
  const demo = [
    { doc: 'DEMO-0001', nombres: 'Maria', apellidos: 'Perez', prod: 'EVO_20', prima: 500, frec: 'MENSUAL', emision: '2025-03-10', asesor: 0 },
    { doc: 'DEMO-0002', nombres: 'Juan', apellidos: 'Gomez', prod: 'SP_15', prima: 300, frec: 'MENSUAL', emision: '2025-08-01', asesor: 0 },
    { doc: 'DEMO-0003', nombres: 'Ana', apellidos: 'Lopez', prod: 'EVO_10', prima: 1200, frec: 'TRIMESTRAL', emision: '2026-01-20', asesor: 1 },
    { doc: 'DEMO-0004', nombres: 'Carlos', apellidos: 'Ruiz', prod: 'PLATS', prima: 150000, frec: 'ANUAL', emision: '2026-02-05', asesor: 1 },
  ];

  for (const [i, d] of demo.entries()) {
    const producto = await prisma.producto.findUniqueOrThrow({ where: { codigo: d.prod } });
    const cliente = await prisma.cliente.upsert({
      where: { documento: d.doc },
      update: {},
      create: {
        nombres: d.nombres,
        apellidos: d.apellidos,
        documento: d.doc,
        asesorId: asesores[d.asesor].id,
      },
    });
    await prisma.poliza.upsert({
      where: { numeroPoliza: `DEMO-P-${i + 1}` },
      update: {},
      create: {
        numeroPoliza: `DEMO-P-${i + 1}`,
        clienteId: cliente.id,
        asesorId: asesores[d.asesor].id,
        productoCodigo: d.prod,
        prima: d.prima,
        frecuencia: d.frec,
        fechaEmision: new Date(d.emision),
        factoresAplicados: producto.factores,
      },
    });
  }
  console.log(`Datos de demostracion: ${demo.length} clientes con poliza`);
  console.log(`\nClave inicial de todos los usuarios: ${CLAVE_INICIAL}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
