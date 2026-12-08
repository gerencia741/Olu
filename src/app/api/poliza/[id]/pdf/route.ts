import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma.ts';
import { leerSesion } from '@/lib/sesion.ts';
import { filtroPolizas } from '@/lib/permisos.ts';

/**
 * Entrega el PDF de una emisión. Los archivos NO viven en /public: se sirven
 * por aquí para poder exigir sesión y respetar el alcance de cada rol.
 */
export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await leerSesion();
  if (!sesion) return new NextResponse('No autorizado', { status: 401 });

  const { id } = await params;
  const alcance = await filtroPolizas(sesion);
  const poliza = await prisma.poliza.findFirst({
    where: { id, ...alcance },
    select: { archivoPdf: true, numeroPoliza: true },
  });

  if (!poliza?.archivoPdf) return new NextResponse('No encontrado', { status: 404 });

  // El nombre viene de la base, pero normalizamos igual para no salir de la carpeta.
  const relativa = path.normalize(poliza.archivoPdf).replace(/^([/\\])+/, '');
  const carpeta = path.join(process.cwd(), 'subidas');
  const completa = path.join(process.cwd(), relativa);
  if (!completa.startsWith(carpeta)) return new NextResponse('No encontrado', { status: 404 });

  try {
    const datos = await readFile(completa);
    return new NextResponse(new Uint8Array(datos), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${poliza.numeroPoliza}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return new NextResponse('El archivo ya no está en el servidor', { status: 410 });
  }
}
