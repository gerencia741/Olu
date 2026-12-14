import 'server-only';
import { comoEmpresa, comoSistema } from '../db.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { leerConfig } from './resenas.ts';
import { diaLocal, localAUtc } from '@/nucleo/fechas.ts';
import { esBaja, esEstrellas, LIMITES } from '@/resenas/reglas.ts';

// Lo que ve y hace el cliente en /resena/<token>, sin iniciar sesión.

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

async function buscar(token: string) {
  if (!TOKEN.test(token)) return null;
  return comoSistema((tx) => tx.solicitudResena.findUnique({ where: { token }, select: { id: true, empresaId: true } }));
}

export async function leerResenaPublica(token: string, contarVista: boolean) {
  const ref = await buscar(token);
  if (!ref) return null;
  return comoEmpresa(ref.empresaId, async (tx) => {
    const s = await tx.solicitudResena.findUnique({
      where: { id: ref.id },
      include: { empresa: { select: { nombre: true } }, contacto: { select: { nombres: true } } },
    });
    if (!s) return null;
    if (contarVista && !s.vistaEn) await tx.solicitudResena.update({ where: { id: s.id }, data: { vistaEn: new Date() } });
    const config = await leerConfig(tx);
    return {
      empresa: s.empresa.nombre,
      nombre: s.contacto.nombres,
      estrellas: s.estrellas,
      comentario: s.comentario,
      baja: s.estrellas !== null && esBaja(s.estrellas, config.umbral),
      hayGoogle: !!config.enlaceGoogle,
    };
  });
}

export type ResenaPublica = NonNullable<Awaited<ReturnType<typeof leerResenaPublica>>>;

/** El cliente elige sus estrellas (una sola vez). */
export async function calificar(token: string, estrellas: number): Promise<boolean> {
  if (!esEstrellas(estrellas)) return false;
  const ref = await buscar(token);
  if (!ref) return false;
  const r = await comoEmpresa(ref.empresaId, async (tx) => {
    const hecho = await tx.solicitudResena.updateMany({ where: { id: ref.id, estrellas: null }, data: { estrellas, respondidaEn: new Date() } });
    if (!hecho.count) return null;
    const s = await tx.solicitudResena.findUniqueOrThrow({
      where: { id: ref.id },
      include: { contacto: { select: { nombres: true, apellidos: true, propietarioId: true } }, empresa: { select: { zonaHoraria: true } } },
    });
    const config = await leerConfig(tx);
    const baja = esBaja(estrellas, config.umbral);
    const nombre = `${s.contacto.nombres} ${s.contacto.apellidos}`.trim();
    await registrarEvento({ empresaId: s.empresaId, membresiaId: null }, tx, {
      contactoId: s.contactoId,
      titulo: `Calificó con ${estrellas} estrella${estrellas === 1 ? '' : 's'} su experiencia`,
    });
    if (baja) {
      // Una calificación baja se atiende hoy: tarea para el responsable (o para quien la pidió).
      const zona = s.empresa.zonaHoraria;
      await tx.actividad.create({
        data: {
          empresaId: s.empresaId,
          tipo: 'TAREA',
          titulo: `Atender a ${nombre}: calificó con ${estrellas} estrella${estrellas === 1 ? '' : 's'}`,
          detalle: 'Revisa su comentario en Reseñas y llámale. Cuando lo resuelvas, márcala como atendida.',
          contactoId: s.contactoId,
          asignadoId: s.contacto.propietarioId ?? s.pedidaPorId,
          fecha: localAUtc(diaLocal(new Date(), zona), zona),
        },
      });
    }
    return { empresaId: s.empresaId, contactoId: s.contactoId, id: s.id };
  });
  if (!r) return false;
  try {
    await emitir(r.empresaId, [{ tipo: 'RESENA_RECIBIDA', contactoId: r.contactoId, solicitudId: r.id, estrellas }]);
  } catch (e) {
    console.error('[resenas] automatizaciones', e);
  }
  return true;
}

/** Comentario después de calificar (se puede corregir). */
export async function comentar(token: string, comentario: string): Promise<boolean> {
  const texto = comentario.replace(/\r\n/g, '\n').trim().slice(0, LIMITES.comentario);
  if (!texto) return false;
  const ref = await buscar(token);
  if (!ref) return false;
  return comoEmpresa(ref.empresaId, async (tx) => {
    const s = await tx.solicitudResena.findUnique({ where: { id: ref.id }, select: { contactoId: true, estrellas: true, comentario: true } });
    if (!s || s.estrellas === null) return false;
    await tx.solicitudResena.update({ where: { id: ref.id }, data: { comentario: texto } });
    if (!s.comentario) {
      await registrarEvento({ empresaId: ref.empresaId, membresiaId: null }, tx, { contactoId: s.contactoId, titulo: 'Dejó un comentario sobre su experiencia', detalle: texto });
    }
    return true;
  });
}

/** Anota que fue a Google y devuelve a dónde mandarlo. */
export async function irAGoogle(token: string): Promise<string | null> {
  const ref = await buscar(token);
  if (!ref) return null;
  return comoEmpresa(ref.empresaId, async (tx) => {
    const config = await leerConfig(tx);
    if (!config.enlaceGoogle) return null;
    await tx.solicitudResena.updateMany({ where: { id: ref.id, googleEn: null }, data: { googleEn: new Date() } });
    return config.enlaceGoogle;
  });
}
