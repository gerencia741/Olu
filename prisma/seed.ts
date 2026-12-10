/**
 * Carga de demostracion: dos empresas de industrias distintas sobre el mismo
 * CRM, para ver que el sistema no esta atado a ningun producto.
 *
 *   - Financial Freedom  (plantilla SEGUROS)
 *   - Autos del Valle    (plantilla AUTOS, empresa ficticia)
 *
 * gerencia@titania.com.ec es administrador en las dos, para probar el cambio
 * de empresa. Clave de arranque de todos: Cambiar123*
 *
 * Correr:  npm run db:seed   (no hace nada si las empresas ya existen)
 */
import { comoSistema, desconectar, type Tx } from '../src/lib/db.ts';
import { agregarMiembro, crearEmpresa } from '../src/lib/alta.ts';
import { AUTOS, SEGUROS } from '../src/nucleo/plantillas.ts';
import { CATALOGO } from '../src/modulos/seguros/catalogo-productos.ts';
import { demoSeguros } from './demo-seguros.ts';

const CLAVE = 'Cambiar123*';
const persona = (email: string, nombre: string) => ({ email, nombre, password: CLAVE });

async function main() {
  const existe = await comoSistema((tx) => tx.empresa.findUnique({ where: { slug: 'financial-freedom' } }));
  if (existe) {
    console.log('La semilla ya estaba cargada. Para empezar de cero: npx prisma migrate reset');
    return;
  }

  await financialFreedom();
  await autosDelValle();
  console.log('Listo. Entra con gerencia@titania.com.ec / Cambiar123*');
}

async function financialFreedom() {
  const ff = await crearEmpresa({
    nombre: 'Financial Freedom',
    slug: 'financial-freedom',
    plantilla: SEGUROS,
    admin: persona('gerencia@titania.com.ec', 'Gerencia'),
    // La empresa dueña de olú no paga.
    suscripcion: { planCodigo: 'EMPRESA', estado: 'CORTESIA' },
  });

  await comoSistema(async (tx) => {
    const e = ff.empresaId;
    const coach = await agregarMiembro(tx, e, ff.roles['Coach'], persona('coach@financialfreedom.ec', 'Coach Demo'));
    const a1 = await agregarMiembro(tx, e, ff.roles['Asesor'], persona('asesor1@financialfreedom.ec', 'Ana Asesora'), coach.id);
    const a2 = await agregarMiembro(tx, e, ff.roles['Asesor'], persona('asesor2@financialfreedom.ec', 'Bruno Asesor'), coach.id);

    for (const p of CATALOGO) {
      await tx.producto.create({
        data: {
          empresaId: e,
          nombre: p.nombre,
          sku: p.codigo,
          categoria: p.modalidad === 'APORTE_UNICO' ? 'Aporte único' : 'Prima periódica',
          // Modalidad, plazo y comisión van en la tabla de comisión (demo-seguros.ts).
          campos: { aseguradora: 'Investors Trust' },
        },
      });
    }

    const etapas = await etapasPorNombre(tx, e);
    await demo(tx, e, [
      { nombres: 'María', apellidos: 'Paredes', email: 'maria.paredes@ejemplo.com', propietario: a1.id,
        campos: { documento_de_identidad: '1712345678', ocupacion: 'Médica', ingreso_mensual: 4200 },
        oportunidad: { titulo: 'EVO 20 – María Paredes', etapa: etapas['Póliza emitida'], valor: 6000,
          campos: { prima: 500, frecuencia_de_pago: 'Mensual', numero_de_poliza: 'EV-100231', comision_esperada: 4956 } } },
      { nombres: 'Jorge', apellidos: 'Salazar', email: 'jorge.salazar@ejemplo.com', propietario: a1.id,
        campos: { ocupacion: 'Ingeniero' },
        oportunidad: { titulo: 'Plan de ahorro – Jorge Salazar', etapa: etapas['Propuesta presentada'], valor: 3600,
          campos: { prima: 300, frecuencia_de_pago: 'Mensual', comision_esperada: 2900 } } },
      { nombres: 'Lucía', apellidos: 'Andrade', telefono: '+593 99 123 4567', propietario: a2.id,
        oportunidad: { titulo: 'PLATS – Lucía Andrade', etapa: etapas['Cita agendada'], valor: 25000,
          campos: { prima: 25000, frecuencia_de_pago: 'Única', comision_esperada: 1250 } } },
      { nombres: 'Pedro', apellidos: 'Villacís', email: 'pedro.v@ejemplo.com', propietario: a2.id },
    ]);
    await demoSeguros(tx, e);
  });
  console.log('Financial Freedom: 4 usuarios, catálogo de Investors con comisiones, 4 contactos y 3 pólizas de prueba.');
}

async function autosDelValle() {
  const av = await crearEmpresa({
    nombre: 'Autos del Valle (demo)',
    slug: 'autos-del-valle',
    plantilla: AUTOS,
    admin: persona('gerencia@titania.com.ec', 'Gerencia'),
  });

  await comoSistema(async (tx) => {
    const e = av.empresaId;
    const jefe = await agregarMiembro(tx, e, av.roles['Jefe de ventas'], persona('jefe@autosdelvalle.test', 'Carla Jefa de Ventas'));
    const v1 = await agregarMiembro(tx, e, av.roles['Vendedor'], persona('vendedor1@autosdelvalle.test', 'Diego Vendedor'), jefe.id);
    const v2 = await agregarMiembro(tx, e, av.roles['Vendedor'], persona('vendedor2@autosdelvalle.test', 'Elena Vendedora'), jefe.id);

    const autos = [
      { nombre: 'Toyota Corolla Cross XLI 2025', sku: 'INV-001', precio: 31990, existencias: 3,
        campos: { marca: 'Toyota', modelo: 'Corolla Cross', anio: 2025, condicion: 'Nuevo', color: 'Blanco', costo: 27800 } },
      { nombre: 'Kia Sportage LX 2025', sku: 'INV-002', precio: 29490, existencias: 2,
        campos: { marca: 'Kia', modelo: 'Sportage', anio: 2025, condicion: 'Nuevo', color: 'Gris', costo: 25900 } },
      { nombre: 'Chevrolet Onix 2022 (usado)', sku: 'USA-014', precio: 14500, existencias: 1,
        campos: { marca: 'Chevrolet', modelo: 'Onix', anio: 2022, condicion: 'Usado', color: 'Rojo', kilometraje: 38000, vin_chasis: '9BGKS48R0NG123456', costo: 11900 } },
    ];
    const productos = [];
    for (const a of autos) {
      productos.push(await tx.producto.create({ data: { empresaId: e, categoria: 'Vehículos', ...a } }));
    }

    const etapas = await etapasPorNombre(tx, e);
    await demo(tx, e, [
      { nombres: 'Andrés', apellidos: 'Mora', email: 'andres.mora@ejemplo.com', propietario: v1.id, origen: 'Facebook',
        campos: { cedula: '0912345678', forma_de_pago_preferida: 'Crédito' },
        oportunidad: { titulo: 'Corolla Cross – Andrés Mora', etapa: etapas['Test drive'], valor: 31990, producto: productos[0].id,
          campos: { fecha_de_test_drive: '2026-12-12', requiere_financiamiento: true, margen: 4190 } } },
      { nombres: 'Sofía', apellidos: 'Cevallos', telefono: '+593 98 765 4321', propietario: v1.id, origen: 'Showroom',
        campos: { forma_de_pago_preferida: 'Contado', auto_que_entrega_en_parte_de_pago: 'Hyundai Accent 2016' },
        oportunidad: { titulo: 'Sportage – Sofía Cevallos', etapa: etapas['Cotización'], valor: 29490, producto: productos[1].id,
          campos: { requiere_financiamiento: false, margen: 3590 } } },
      { nombres: 'Raúl', apellidos: 'Benítez', email: 'raul.b@ejemplo.com', propietario: v2.id, origen: 'Web',
        oportunidad: { titulo: 'Onix usado – Raúl Benítez', etapa: etapas['Lead nuevo'], valor: 14500, producto: productos[2].id,
          campos: { margen: 2600 } } },
    ]);
  });
  console.log('Autos del Valle: 4 usuarios, 3 vehículos en inventario y 3 contactos de prueba.');

  // Los usuarios de demostración no tienen buzón real: se dan por confirmados.
  await comoSistema((tx) => tx.usuario.updateMany({ where: { correoVerificadoEn: null }, data: { correoVerificadoEn: new Date() } }));
}

async function etapasPorNombre(tx: Tx, empresaId: string) {
  const etapas = await tx.etapa.findMany({ where: { empresaId } });
  return Object.fromEntries(etapas.map((e) => [e.nombre, e]));
}

interface Demo {
  nombres: string;
  apellidos: string;
  email?: string;
  telefono?: string;
  origen?: string;
  propietario: string;
  campos?: Record<string, unknown>;
  oportunidad?: {
    titulo: string;
    etapa: { id: string; embudoId: string; tipo: string };
    valor: number;
    producto?: string;
    campos?: Record<string, unknown>;
  };
}

async function demo(tx: Tx, empresaId: string, contactos: Demo[]) {
  for (const c of contactos) {
    const contacto = await tx.contacto.create({
      data: {
        empresaId,
        nombres: c.nombres,
        apellidos: c.apellidos,
        email: c.email,
        telefono: c.telefono,
        origen: c.origen,
        propietarioId: c.propietario,
        campos: (c.campos ?? {}) as object,
      },
    });
    await tx.actividad.create({
      data: { empresaId, tipo: 'SISTEMA', titulo: 'Contacto creado', contactoId: contacto.id, autorId: c.propietario },
    });
    const o = c.oportunidad;
    if (!o) continue;
    const op = await tx.oportunidad.create({
      data: {
        empresaId,
        titulo: o.titulo,
        contactoId: contacto.id,
        embudoId: o.etapa.embudoId,
        etapaId: o.etapa.id,
        estado: o.etapa.tipo,
        cerradaEn: o.etapa.tipo === 'ABIERTA' ? null : new Date(),
        propietarioId: c.propietario,
        valor: o.valor,
        campos: (o.campos ?? {}) as object,
        lineas: o.producto
          ? { create: { empresaId, productoId: o.producto, cantidad: 1, precioUnitario: o.valor } }
          : undefined,
      },
    });
    // Una tarea por oportunidad abierta, la primera ya vencida, para ver la agenda con datos.
    if (o.etapa.tipo === 'ABIERTA') {
      const dias = tareasCreadas++ === 0 ? -1 : tareasCreadas;
      await tx.actividad.create({
        data: {
          empresaId,
          tipo: 'TAREA',
          titulo: `Dar seguimiento a ${c.nombres}`,
          contactoId: contacto.id,
          oportunidadId: op.id,
          autorId: c.propietario,
          asignadoId: c.propietario,
          fecha: new Date(Date.now() + dias * 86_400_000),
        },
      });
    }
  }
}

let tareasCreadas = 0;

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(desconectar);
