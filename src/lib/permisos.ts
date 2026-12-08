import 'server-only';
import { redirect } from 'next/navigation';
import { leerSesion, type Sesion } from './sesion.ts';
import { prisma } from './prisma.ts';
import type { Rol } from '../dominio/tipos.ts';

export async function exigirSesion(): Promise<Sesion> {
  const sesion = await leerSesion();
  if (!sesion) redirect('/login');
  return sesion;
}

export async function exigirAdmin(): Promise<Sesion> {
  const sesion = await exigirSesion();
  if (sesion.rol !== 'ADMIN') redirect('/');
  return sesion;
}

/** Solo gerencia ve lo que Investors le paga a FF. */
export function puedeVerComisiones(rol: Rol): boolean {
  return rol === 'ADMIN';
}

/**
 * Que asesores puede ver cada quien.
 * null significa "todos" (admin). El coach ve a su equipo y a si mismo.
 */
export async function asesoresVisibles(sesion: Sesion): Promise<string[] | null> {
  if (sesion.rol === 'ADMIN') return null;
  if (sesion.rol === 'ASESOR') return [sesion.id];

  const equipo = await prisma.usuario.findMany({
    where: { coachId: sesion.id },
    select: { id: true },
  });
  return [sesion.id, ...equipo.map((u) => u.id)];
}

/** Filtro de Prisma que aplica el alcance del rol. Va en TODA consulta de polizas. */
export async function filtroPolizas(sesion: Sesion) {
  const ids = await asesoresVisibles(sesion);
  return ids === null ? {} : { asesorId: { in: ids } };
}

/**
 * Nota sobre visibilidad: el recorte de los campos de comision NO se hace aqui
 * sino en consultas.ts, al construir el modelo de vista. La razon es que todo
 * objeto que una pagina de servidor entrega al arbol de React viaja al
 * navegador dentro del payload, aunque no se pinte: la unica forma segura de
 * ocultar una comision es no ponerla en el objeto.
 */
