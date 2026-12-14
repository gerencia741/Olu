import 'server-only';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { comoEmpresa, type Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { enviarAutomatico, iniciarConversacion } from './conversaciones.ts';
import { urlPublica } from './cobros.ts';
import { rellenar } from '@/automatizaciones/reglas.ts';
import { diasParaPedir, LIMITES, MENSAJE_PREDETERMINADO, normalizarEnlaceGoogle, parametrosPlantilla, resumir } from '@/resenas/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Reseñas: el equipo (o una automatización) le manda al contacto un enlace
// /resena/<token>; lo que contesta llega aquí (src/lib/datos/resenas-publico.ts).

export function enlaceResena(token: string): string {
  return `${urlPublica()}/resena/${token}`;
}

const nuevoToken = () => randomBytes(18).toString('base64url');

export async function leerConfig(tx: Tx) {
  const c = await tx.configResenas.findFirst();
  return {
    enlaceGoogle: c?.enlaceGoogle ?? '',
    umbral: c?.umbral ?? 4,
    diasEntre: c?.diasEntre ?? 90,
    mensaje: c?.mensaje || MENSAJE_PREDETERMINADO,
  };
}

// --- Configuración --------------------------------------------------------------------

export async function configuracionResenas(ctx: Contexto) {
  return enEmpresa(ctx, (tx) => leerConfig(tx));
}

export async function guardarConfigResenas(ctx: Contexto, datos: FormData): Promise<Estado> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'Solo quien configura la empresa puede cambiar esto.' };
  const enlace = normalizarEnlaceGoogle(texto(datos, 'enlaceGoogle'));
  if (!enlace.ok) return { error: enlace.error };
  const umbral = Number(texto(datos, 'umbral'));
  const diasEntre = Number(texto(datos, 'diasEntre'));
  const mensaje = String(datos.get('mensaje') ?? '').trim().slice(0, LIMITES.mensaje);
  if (![3, 4, 5].includes(umbral)) return { error: 'Elige desde cuántas estrellas.' };
  if (!Number.isInteger(diasEntre) || diasEntre < 0 || diasEntre > 730) return { error: 'Los días entre pedidos van de 0 a 730.' };
  if (mensaje && !mensaje.includes('{{enlace_resena}}')) return { error: 'El mensaje tiene que llevar {{enlace_resena}}: es el enlace que abre el cliente.' };
  const data = { enlaceGoogle: enlace.enlace, umbral, diasEntre, mensaje };
  return enEmpresa(ctx, async (tx) => {
    await tx.configResenas.upsert({ where: { empresaId: ctx.empresaId }, create: { ...data, empresaId: ctx.empresaId }, update: data });
    await auditar(ctx, tx, 'CONFIGURAR', 'ConfigResenas', ctx.empresaId);
    return { ok: 'Guardado.' };
  });
}

// --- Lectura -------------------------------------------------------------------------------

export const FILTROS_RESENA = {
  todas: 'Todas',
  atender: 'Por atender',
  buenas: 'Buenas',
  bajas: 'Bajas',
  sin: 'Sin respuesta',
} as const;
export type FiltroResena = keyof typeof FILTROS_RESENA;

export async function listarResenas(ctx: Contexto, filtro: FiltroResena) {
  return enEmpresa(ctx, async (tx) => {
    const config = await leerConfig(tx);
    const base: Prisma.SolicitudResenaWhereInput = { contacto: await filtroResponsable(ctx, tx) };
    const bajas = { estrellas: { lt: config.umbral } };
    const where: Prisma.SolicitudResenaWhereInput = {
      ...base,
      ...(filtro === 'atender' ? { ...bajas, atendidaEn: null } : {}),
      ...(filtro === 'bajas' ? bajas : {}),
      ...(filtro === 'buenas' ? { estrellas: { gte: config.umbral } } : {}),
      ...(filtro === 'sin' ? { respondidaEn: null } : {}),
    };
    const [filas, todas, porAtender] = await Promise.all([
      tx.solicitudResena.findMany({
        where,
        select: {
          id: true,
          origen: true,
          canal: true,
          creadoEn: true,
          vistaEn: true,
          estrellas: true,
          comentario: true,
          respondidaEn: true,
          googleEn: true,
          atendidaEn: true,
          contacto: { select: { id: true, nombres: true, apellidos: true } },
          pedidaPor: { select: { usuario: { select: { nombre: true } } } },
          atendidaPor: { select: { usuario: { select: { nombre: true } } } },
        },
        orderBy: { creadoEn: 'desc' },
        take: 300,
      }),
      tx.solicitudResena.findMany({ where: base, select: { estrellas: true, googleEn: true }, take: 10_000 }),
      tx.solicitudResena.count({ where: { ...base, ...bajas, atendidaEn: null } }),
    ]);
    return { filas, resumen: resumir(todas), porAtender, config };
  });
}

/** Para la ficha del contacto. */
export async function resenasDeContacto(ctx: Contexto, contactoId: string) {
  return enEmpresa(ctx, async (tx) =>
    tx.solicitudResena.findMany({
      where: { contactoId, contacto: await filtroResponsable(ctx, tx) },
      select: { id: true, creadoEn: true, estrellas: true, respondidaEn: true, comentario: true },
      orderBy: { creadoEn: 'desc' },
      take: 5,
    }),
  );
}

/** Lo que necesita la pantalla de pedir una reseña. */
export async function datosPedir(ctx: Contexto, contactoId: string) {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.contacto.findUnique({ where: { id: contactoId }, select: { id: true, nombres: true, apellidos: true, email: true, telefono: true, propietarioId: true } });
    if (!c || !(await alcanzaA(ctx, tx, c.propietarioId))) return null;
    const [config, canales, ultima] = await Promise.all([
      leerConfig(tx),
      tx.canal.findMany({ where: { activo: true, tipo: { in: ['WHATSAPP', 'CORREO', 'PRUEBA'] } }, select: { id: true, nombre: true, tipo: true }, orderBy: { nombre: 'asc' } }),
      tx.solicitudResena.findFirst({ where: { contactoId }, select: { creadoEn: true, estrellas: true }, orderBy: { creadoEn: 'desc' } }),
    ]);
    return { contacto: c, config, canales, ultima, faltanDias: diasParaPedir(ultima?.creadoEn ?? null, config.diasEntre, new Date()) };
  });
}

// --- Pedir ---------------------------------------------------------------------------------

function variables(c: { nombres: string; apellidos: string }, empresa: string, enlace: string) {
  return { nombre: c.nombres, apellidos: c.apellidos, nombre_completo: `${c.nombres} ${c.apellidos}`.trim(), empresa, enlace_resena: enlace };
}

/** Lo pide alguien del equipo: por un canal, o solo crea el enlace para copiarlo. */
export async function pedirResena(ctx: Contexto, contactoId: string, datos: FormData): Promise<Estado & { enlace?: string }> {
  const canalId = texto(datos, 'canalId');
  const plantilla = String(datos.get('texto') ?? '').trim().slice(0, LIMITES.mensaje);
  const forzar = datos.get('forzar') === 'si';
  const previo = await datosPedir(ctx, contactoId);
  if (!previo) return { error: 'El contacto no existe.' };
  if (previo.faltanDias > 0 && !forzar) {
    return { error: `Ya se le pidió una reseña hace poco. Podrás pedirle de nuevo en ${previo.faltanDias} día${previo.faltanDias === 1 ? '' : 's'} (o marca «Pedir igual»).` };
  }
  if (canalId && !plantilla.includes('{{enlace_resena}}')) return { error: 'Deja {{enlace_resena}} en el mensaje: ahí va el enlace.' };
  const canal = canalId ? previo.canales.find((x) => x.id === canalId) : null;
  if (canalId && !canal) return { error: 'Elige un canal activo.' };

  const s = await enEmpresa(ctx, (tx) =>
    tx.solicitudResena.create({
      data: { empresaId: ctx.empresaId, contactoId, token: nuevoToken(), origen: 'MANUAL', canal: canal?.nombre ?? null, pedidaPorId: ctx.membresiaId },
      select: { id: true, token: true },
    }),
  );
  const enlace = enlaceResena(s.token);
  if (canal) {
    const envio = new FormData();
    envio.set('canalId', canal.id);
    envio.set('texto', rellenar(plantilla, variables(previo.contacto, ctx.empresa.nombre, enlace)));
    envio.set('asunto', `¿Cómo te fue con ${ctx.empresa.nombre}?`);
    const r = await iniciarConversacion(ctx, contactoId, envio);
    if (r.error) {
      // Si no salió, el enlace no queda dando vueltas.
      await enEmpresa(ctx, (tx) => tx.solicitudResena.delete({ where: { id: s.id } }));
      return { error: r.error };
    }
  }
  await enEmpresa(ctx, (tx) => registrarEvento(ctx, tx, { contactoId, titulo: canal ? `Se le pidió una reseña por ${canal.nombre}` : 'Se creó un enlace para pedirle una reseña' }));
  return canal ? { ok: 'Enviado. Lo que conteste aparece en Reseñas.', enlace } : { ok: `Enlace creado, cópialo y mándaselo: ${enlace}`, enlace };
}

/** Paso de automatización «Pedir reseña». Respeta los días entre pedidos. */
export async function pedirResenaAutomatica(
  empresaId: string,
  contactoId: string,
  p: { canalId: string; texto: string; plantilla: string; idioma: string },
): Promise<{ ok: true; detalle: string } | { ok: false; detalle: string }> {
  const previo = await comoEmpresa(empresaId, async (tx) => {
    const [c, empresa, config, ultima] = await Promise.all([
      tx.contacto.findUnique({ where: { id: contactoId }, select: { nombres: true, apellidos: true } }),
      tx.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true } }),
      leerConfig(tx),
      tx.solicitudResena.findFirst({ where: { contactoId }, select: { creadoEn: true }, orderBy: { creadoEn: 'desc' } }),
    ]);
    return c && empresa ? { c, empresa: empresa.nombre, config, faltan: diasParaPedir(ultima?.creadoEn ?? null, config.diasEntre, new Date()) } : null;
  });
  if (!previo) return { ok: false, detalle: 'El contacto ya no existe.' };
  if (previo.faltan > 0) return { ok: true, detalle: `No se pidió: ya se le pidió una reseña hace poco (se puede de nuevo en ${previo.faltan} días).` };
  const s = await comoEmpresa(empresaId, async (tx) => {
    const canal = await tx.canal.findUnique({ where: { id: p.canalId }, select: { nombre: true } });
    return tx.solicitudResena.create({ data: { empresaId, contactoId, token: nuevoToken(), origen: 'AUTOMATIZACION', canal: canal?.nombre ?? null }, select: { id: true, token: true } });
  });
  const enlace = enlaceResena(s.token);
  const cuerpo = (p.texto || previo.config.mensaje).includes('{{enlace_resena}}') ? p.texto || previo.config.mensaje : `${p.texto || previo.config.mensaje} {{enlace_resena}}`;
  const r = await enviarAutomatico(
    empresaId,
    {
      contactoId,
      canalId: p.canalId,
      texto: rellenar(cuerpo, variables(previo.c, previo.empresa, enlace)),
      asunto: `¿Cómo te fue con ${previo.empresa}?`,
      plantilla: p.plantilla,
      idioma: p.idioma || 'es',
    },
    { parametros: parametrosPlantilla(previo.c.nombres, enlace) },
  );
  if (!r.ok) {
    await comoEmpresa(empresaId, (tx) => tx.solicitudResena.delete({ where: { id: s.id } }));
    return { ok: false, detalle: r.error };
  }
  await comoEmpresa(empresaId, (tx) => registrarEvento({ empresaId, membresiaId: null }, tx, { contactoId, titulo: 'Una automatización le pidió una reseña' }));
  return { ok: true, detalle: 'Reseña pedida.' };
}

/** El equipo ya atendió una calificación baja. */
export async function marcarAtendida(ctx: Contexto, id: string): Promise<Estado> {
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.solicitudResena.updateMany({
      where: { id, atendidaEn: null, respondidaEn: { not: null }, contacto: await filtroResponsable(ctx, tx) },
      data: { atendidaEn: new Date(), atendidaPorId: ctx.membresiaId },
    });
    if (!r.count) return { error: 'No se pudo marcar.' };
    const s = await tx.solicitudResena.findUnique({ where: { id }, select: { contactoId: true, estrellas: true } });
    if (s) await registrarEvento(ctx, tx, { contactoId: s.contactoId, titulo: `Reseña de ${s.estrellas} estrella${s.estrellas === 1 ? '' : 's'} atendida` });
    return { ok: 'Marcada como atendida.' };
  });
}
