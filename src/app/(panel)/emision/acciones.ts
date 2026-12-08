'use server';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/prisma.ts';
import { exigirSesion } from '@/lib/permisos.ts';
import { leerPolizaPdf } from '@/lib/pdf-poliza.ts';
import { compararConPdf, type Discrepancia } from '@/dominio/verificacion-pdf.ts';

const MAX_PDF = 20 * 1024 * 1024;

const Entrada = z.object({
  numeroPoliza: z.string().trim().min(3, 'El número de póliza es obligatorio'),
  nombres: z.string().trim().min(2, 'Escribe los nombres del cliente'),
  apellidos: z.string().trim().min(2, 'Escribe los apellidos del cliente'),
  documento: z.string().trim().min(5, 'Escribe la cédula o pasaporte del cliente'),
  email: z.string().trim().email('Correo inválido').optional().or(z.literal('')),
  telefono: z.string().trim().optional(),
  productoCodigo: z.string().trim().min(1, 'Elige el producto'),
  prima: z.coerce.number().positive('La prima debe ser mayor a cero'),
  frecuencia: z.enum(['MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL']),
  fechaEmision: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de emisión inválida'),
  observaciones: z.string().trim().optional(),
});

export interface EstadoEmision {
  error?: string;
  /** Diferencias entre lo tecleado y el PDF. Bloquean el guardado la primera vez. */
  discrepancias?: Discrepancia[];
  /** El PDF no se pudo leer: se guarda igual pero sin verificar. */
  pdfIlegible?: boolean;
  /**
   * Ruta del PDF ya subido. Se devuelve al formulario para que, si el asesor
   * corrige y reenvia, no tenga que volver a adjuntar el archivo: el input de
   * tipo file no conserva su valor entre envios.
   */
  rutaPdfGuardada?: string;
}

async function guardarPdf(archivo: File, numeroPoliza: string): Promise<{ ruta: string; datos: Uint8Array }> {
  const datos = new Uint8Array(await archivo.arrayBuffer());
  const carpeta = path.join(process.cwd(), 'subidas');
  await mkdir(carpeta, { recursive: true });

  const seguro = numeroPoliza.replace(/[^A-Za-z0-9._-]/g, '_');
  const nombre = `${seguro}-${randomUUID().slice(0, 8)}.pdf`;
  await writeFile(path.join(carpeta, nombre), datos);
  return { ruta: `subidas/${nombre}`, datos };
}

export async function registrarEmision(
  _previo: EstadoEmision,
  datos: FormData,
): Promise<EstadoEmision> {
  const sesion = await exigirSesion();

  const leido = Entrada.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { error: leido.error.issues[0].message };
  const d = leido.data;

  const producto = await prisma.producto.findUnique({ where: { codigo: d.productoCodigo } });
  if (!producto || !producto.activo) return { error: 'El producto seleccionado no está disponible' };

  // En aporte único no hay frecuencia que valga: es una sola entrega.
  const frecuencia = producto.modalidad === 'APORTE_UNICO' ? 'ANUAL' : d.frecuencia;

  const repetida = await prisma.poliza.findUnique({ where: { numeroPoliza: d.numeroPoliza } });
  if (repetida) return { error: `La póliza ${d.numeroPoliza} ya está registrada` };

  // --- Verificación contra el PDF -------------------------------------------
  const archivo = datos.get('pdf');
  const rutaPrevia = String(datos.get('rutaPdfPrevia') ?? '');
  let rutaPdf: string | null = null;
  let contenidoPdf: Uint8Array | null = null;
  let pdfIlegible = false;

  if (archivo instanceof File && archivo.size > 0) {
    if (archivo.size > MAX_PDF) return { error: 'El PDF supera los 20 MB' };
    const guardado = await guardarPdf(archivo, d.numeroPoliza);
    rutaPdf = guardado.ruta;
    contenidoPdf = guardado.datos;
  } else if (rutaPrevia.startsWith('subidas/')) {
    // Reenvío tras una corrección: el archivo ya está en el servidor.
    try {
      contenidoPdf = new Uint8Array(await readFile(path.join(process.cwd(), rutaPrevia)));
      rutaPdf = rutaPrevia;
    } catch {
      return { error: 'Se perdió el PDF cargado. Vuelve a adjuntarlo.' };
    }
  }

  if (contenidoPdf) {
    const esPdf = new TextDecoder().decode(contenidoPdf.slice(0, 5)) === '%PDF-';
    if (!esPdf) return { error: 'El archivo cargado no es un PDF' };

    const delPdf = await leerPolizaPdf(contenidoPdf);
    if (delPdf.paginasLeidas === 0) {
      pdfIlegible = true;
    } else {
      const fallas = compararConPdf(
        {
          numeroPoliza: d.numeroPoliza,
          nombreCliente: `${d.nombres} ${d.apellidos}`,
          productoCodigo: d.productoCodigo,
          prima: d.prima,
          frecuencia,
          fechaEmision: d.fechaEmision,
        },
        delPdf,
      );
      // Se puede guardar igual, pero a propósito: hay que confirmarlo y queda auditado.
      if (fallas.length > 0 && datos.get('forzar') !== 'si') {
        return { discrepancias: fallas, rutaPdfGuardada: rutaPdf ?? undefined };
      }
      if (fallas.length > 0) {
        await prisma.auditoria.create({
          data: {
            usuarioId: sesion.id,
            accion: 'EMISION_CON_DISCREPANCIAS',
            entidad: 'Poliza',
            entidadId: d.numeroPoliza,
            detalle: JSON.stringify(fallas),
          },
        });
      }
    }
  }

  // --- Cliente ---------------------------------------------------------------
  const existente = await prisma.cliente.findUnique({ where: { documento: d.documento } });
  if (existente && existente.asesorId !== sesion.id && sesion.rol !== 'ADMIN') {
    return { error: 'Ese cliente ya está registrado con otro asesor. Habla con gerencia.' };
  }

  const cliente =
    existente ??
    (await prisma.cliente.create({
      data: {
        nombres: d.nombres,
        apellidos: d.apellidos,
        documento: d.documento,
        email: d.email || null,
        telefono: d.telefono || null,
        asesorId: sesion.id,
      },
    }));

  const poliza = await prisma.poliza.create({
    data: {
      numeroPoliza: d.numeroPoliza,
      clienteId: cliente.id,
      asesorId: existente ? existente.asesorId : sesion.id,
      productoCodigo: producto.codigo,
      prima: d.prima,
      frecuencia,
      fechaEmision: new Date(`${d.fechaEmision}T00:00:00.000Z`),
      // Congelamos los factores vigentes hoy: si mañana cambia la tabla,
      // esta póliza conserva la comisión con la que se vendió.
      factoresAplicados: producto.factores,
      archivoPdf: rutaPdf,
      observaciones: d.observaciones || null,
    },
  });

  await prisma.auditoria.create({
    data: {
      usuarioId: sesion.id,
      accion: 'EMISION_REGISTRADA',
      entidad: 'Poliza',
      entidadId: poliza.id,
      detalle: pdfIlegible ? 'PDF ilegible: no se pudo verificar' : null,
    },
  });

  revalidatePath('/');
  revalidatePath('/polizas');
  redirect(`/polizas/${poliza.id}`);
}
