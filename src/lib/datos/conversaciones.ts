import 'server-only';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { comoEmpresa, type Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, type Contexto } from '../contexto.ts';
import { texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { descifrar } from '@/canales/cifrado.ts';
import {
  esCorreo,
  esTipoCanal,
  LARGO_MAXIMO,
  minutosDeVentana,
  normalizarCorreo,
  soloDigitos,
  ventanaAbierta,
  type TipoCanal,
} from '@/canales/comun.ts';
import { enviarPlantilla, enviarTexto, type CredencialesWhatsApp } from '@/canales/whatsapp.ts';
import { enviarCorreo, type CredencialesCorreo } from '@/canales/correo.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export type Filtro = 'abiertas' | 'no-leidas' | 'cerradas';

function tipoDe(t: string): TipoCanal {
  return esTipoCanal(t) ? t : 'PRUEBA';
}

function nombreCompleto(c: { nombres: string; apellidos: string }) {
  return `${c.nombres} ${c.apellidos}`.trim();
}

/** Solo las conversaciones de contactos que el rol alcanza a ver. */
async function filtroContacto(ctx: Contexto, tx: Tx) {
  return { contacto: await filtroResponsable(ctx, tx) };
}

// --- Bandeja ---------------------------------------------------------------

export interface FilaConversacion {
  id: string;
  contacto: string;
  canal: string;
  tipo: TipoCanal;
  ultimoMensajeEn: Date;
  noLeida: boolean;
  cerrada: boolean;
  vistaPrevia: string;
  saliente: boolean;
}

export async function listarConversaciones(ctx: Contexto, filtro: Filtro): Promise<FilaConversacion[]> {
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.conversacion.findMany({
      where: {
        ...(await filtroContacto(ctx, tx)),
        ...(filtro === 'cerradas' ? { cerrada: true } : { cerrada: false }),
        ...(filtro === 'no-leidas' ? { noLeida: true } : {}),
      },
      select: {
        id: true,
        ultimoMensajeEn: true,
        noLeida: true,
        cerrada: true,
        contacto: { select: { nombres: true, apellidos: true } },
        canal: { select: { nombre: true, tipo: true } },
        mensajes: { select: { cuerpo: true, sentido: true }, orderBy: { creadoEn: 'desc' }, take: 1 },
      },
      orderBy: { ultimoMensajeEn: 'desc' },
      take: 100,
    });
    return filas.map((f) => ({
      id: f.id,
      contacto: nombreCompleto(f.contacto),
      canal: f.canal.nombre,
      tipo: tipoDe(f.canal.tipo),
      ultimoMensajeEn: f.ultimoMensajeEn,
      noLeida: f.noLeida,
      cerrada: f.cerrada,
      vistaPrevia: (f.mensajes[0]?.cuerpo ?? '').slice(0, 120),
      saliente: f.mensajes[0]?.sentido === 'SALIENTE',
    }));
  });
}

export async function contarNoLeidas(ctx: Contexto): Promise<number> {
  return enEmpresa(ctx, async (tx) =>
    tx.conversacion.count({ where: { ...(await filtroContacto(ctx, tx)), noLeida: true, cerrada: false } }),
  );
}

export interface VistaMensaje {
  id: string;
  saliente: boolean;
  asunto: string | null;
  cuerpo: string;
  estado: string;
  error: string | null;
  autor: string | null;
  creadoEn: Date;
}

export interface VistaConversacion {
  id: string;
  contacto: { id: string; nombre: string };
  canal: { nombre: string; tipo: TipoCanal; activo: boolean };
  direccion: string;
  cerrada: boolean;
  noLeida: boolean;
  /** WhatsApp: si se puede escribir texto libre y por cuantos minutos mas. */
  ventana: { abierta: boolean; minutos: number } | null;
  asuntoSugerido: string | null;
  mensajes: VistaMensaje[];
}

/** Marca leída una conversación que la persona tiene abierta. Devuelve si cambió algo. */
export async function marcarLeida(ctx: Contexto, id: string): Promise<boolean> {
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.conversacion.updateMany({
      where: { id, noLeida: true, ...(await filtroContacto(ctx, tx)) },
      data: { noLeida: false },
    });
    return r.count > 0;
  });
}

/** null si no existe o el rol no la alcanza. No la marca leída: eso lo hace marcarLeida al verla. */
export async function cargarConversacion(ctx: Contexto, id: string): Promise<VistaConversacion | null> {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.conversacion.findFirst({
      where: { id, ...(await filtroContacto(ctx, tx)) },
      select: {
        id: true,
        direccion: true,
        cerrada: true,
        noLeida: true,
        ultimoEntranteEn: true,
        contacto: { select: { id: true, nombres: true, apellidos: true } },
        canal: { select: { nombre: true, tipo: true, activo: true } },
      },
    });
    if (!c) return null;

    const ultimos = await tx.mensaje.findMany({
      where: { conversacionId: id },
      select: {
        id: true,
        sentido: true,
        asunto: true,
        cuerpo: true,
        estado: true,
        error: true,
        creadoEn: true,
        autor: { select: { usuario: { select: { nombre: true } } } },
      },
      orderBy: { creadoEn: 'desc' },
      take: 200,
    });
    const mensajes = ultimos.reverse().map((m) => ({
      id: m.id,
      saliente: m.sentido === 'SALIENTE',
      asunto: m.asunto,
      cuerpo: m.cuerpo,
      estado: m.estado,
      error: m.error,
      autor: m.autor?.usuario.nombre ?? null,
      creadoEn: m.creadoEn,
    }));
    const tipo = tipoDe(c.canal.tipo);
    const ahora = new Date();
    const ultimoAsunto = [...mensajes].reverse().find((m) => m.asunto)?.asunto ?? null;
    return {
      id: c.id,
      contacto: { id: c.contacto.id, nombre: nombreCompleto(c.contacto) },
      canal: { nombre: c.canal.nombre, tipo, activo: c.canal.activo },
      direccion: c.direccion,
      cerrada: c.cerrada,
      noLeida: c.noLeida,
      ventana:
        tipo === 'WHATSAPP'
          ? { abierta: ventanaAbierta(c.ultimoEntranteEn, ahora), minutos: minutosDeVentana(c.ultimoEntranteEn, ahora) }
          : null,
      asuntoSugerido: tipo === 'CORREO' ? (ultimoAsunto ? responderA(ultimoAsunto) : null) : null,
      mensajes,
    };
  });
}

function responderA(asunto: string): string {
  return /^(re|rv|fw|fwd):/i.test(asunto.trim()) ? asunto.trim() : `Re: ${asunto.trim()}`;
}

/** Para la ficha del contacto. */
export async function conversacionesDeContacto(tx: Tx, contactoId: string) {
  const filas = await tx.conversacion.findMany({
    where: { contactoId },
    select: {
      id: true,
      ultimoMensajeEn: true,
      noLeida: true,
      cerrada: true,
      canal: { select: { nombre: true, tipo: true } },
      _count: { select: { mensajes: true } },
    },
    orderBy: { ultimoMensajeEn: 'desc' },
  });
  return filas.map((f) => ({
    id: f.id,
    canal: f.canal.nombre,
    tipo: tipoDe(f.canal.tipo),
    ultimoMensajeEn: f.ultimoMensajeEn,
    noLeida: f.noLeida,
    cerrada: f.cerrada,
    mensajes: f._count.mensajes,
  }));
}

export async function cerrarConversacion(ctx: Contexto, id: string, cerrada: boolean) {
  await enEmpresa(ctx, async (tx) => {
    const c = await tx.conversacion.findFirst({ where: { id, ...(await filtroContacto(ctx, tx)) }, select: { id: true } });
    if (c) await tx.conversacion.update({ where: { id }, data: { cerrada, ...(cerrada ? { noLeida: false } : {}) } });
  });
}

// --- Enviar ----------------------------------------------------------------

/** Responde en una conversación existente. */
export async function enviarEnConversacion(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const cuerpo = texto(datos, 'mensaje');
  const plantilla = texto(datos, 'plantilla');
  const idioma = texto(datos, 'idioma') || 'es';
  const asuntoEscrito = texto(datos, 'asunto');

  const previo = await enEmpresa(ctx, async (tx) => {
    const c = await tx.conversacion.findFirst({
      where: { id, ...(await filtroContacto(ctx, tx)) },
      select: {
        id: true,
        direccion: true,
        ultimoEntranteEn: true,
        canal: { select: { tipo: true, identificador: true, credenciales: true, activo: true, nombre: true } },
        mensajes: {
          where: { asunto: { not: null } },
          select: { asunto: true, idExterno: true, sentido: true },
          orderBy: { creadoEn: 'desc' },
          take: 1,
        },
      },
    });
    if (!c) return { error: 'La conversación no existe.' } as const;
    if (!c.canal.activo) return { error: `El canal ${c.canal.nombre} está desactivado.` } as const;

    const tipo = tipoDe(c.canal.tipo);
    const usarPlantilla = tipo === 'WHATSAPP' && !ventanaAbierta(c.ultimoEntranteEn, new Date());
    if (usarPlantilla && !plantilla) {
      return { error: 'Pasaron más de 24 h desde el último mensaje del cliente: WhatsApp solo permite una plantilla aprobada.' } as const;
    }
    if (!usarPlantilla && !cuerpo) return { error: 'Escribe el mensaje.' } as const;
    if (cuerpo.length > LARGO_MAXIMO[tipo]) return { error: `El mensaje pasa de ${LARGO_MAXIMO[tipo]} caracteres.` } as const;

    const ultimo = c.mensajes[0];
    const asunto =
      tipo === 'CORREO'
        ? asuntoEscrito || (ultimo?.asunto ? responderA(ultimo.asunto) : `Mensaje de ${ctx.empresa.nombre}`)
        : null;
    const guardado = usarPlantilla ? `Plantilla «${plantilla}» (${idioma})` : cuerpo;

    const m = await tx.mensaje.create({
      data: {
        empresaId: ctx.empresaId,
        conversacionId: id,
        sentido: 'SALIENTE',
        asunto,
        cuerpo: guardado,
        estado: 'PENDIENTE',
        autorId: ctx.membresiaId,
      },
      select: { id: true },
    });
    await tx.conversacion.update({ where: { id }, data: { ultimoMensajeEn: new Date(), cerrada: false, noLeida: false } });
    return {
      mensajeId: m.id,
      tipo,
      canal: c.canal,
      para: c.direccion,
      asunto,
      usarPlantilla,
      enRespuestaA: ultimo?.sentido === 'ENTRANTE' ? ultimo.idExterno : null,
    } as const;
  });
  if ('error' in previo) return { error: previo.error };

  // La llamada al proveedor va fuera de la transacción: puede tardar.
  let idExterno: string | null = null;
  let error: string | null = null;
  try {
    if (previo.tipo === 'PRUEBA') {
      idExterno = `prueba-${randomBytes(8).toString('hex')}`;
    } else if (!previo.canal.credenciales) {
      throw new Error('El canal no tiene credenciales configuradas.');
    } else if (previo.tipo === 'WHATSAPP') {
      const cred = descifrar<CredencialesWhatsApp>(previo.canal.credenciales);
      idExterno = previo.usarPlantilla
        ? await enviarPlantilla(cred, previo.canal.identificador, previo.para, plantilla, idioma)
        : await enviarTexto(cred, previo.canal.identificador, previo.para, cuerpo);
    } else {
      idExterno = await enviarCorreo(descifrar<CredencialesCorreo>(previo.canal.credenciales), {
        de: previo.canal.identificador,
        nombreRemitente: `${ctx.nombre} · ${ctx.empresa.nombre}`,
        para: previo.para,
        asunto: previo.asunto ?? '',
        texto: cuerpo,
        enRespuestaA: previo.enRespuestaA,
      });
    }
  } catch (e) {
    error = (e instanceof Error ? e.message : 'No se pudo enviar').slice(0, 500);
  }

  await enEmpresa(ctx, (tx) =>
    tx.mensaje.update({
      where: { id: previo.mensajeId },
      data: error ? { estado: 'FALLIDO', error } : { estado: 'ENVIADO', idExterno },
    }),
  );
  return error ? { error: `No se envió: ${error}` } : { ok: 'Enviado.' };
}

/**
 * Escribe a un contacto por un canal. Si ya hay conversación con esa
 * dirección, sigue en ella. Devuelve el id de la conversación.
 */
export async function iniciarConversacion(
  ctx: Contexto,
  contactoId: string,
  datos: FormData,
): Promise<Estado & { conversacionId?: string }> {
  const canalId = texto(datos, 'canalId');
  const hilo = await enEmpresa(ctx, async (tx) => {
    const contacto = await tx.contacto.findUnique({
      where: { id: contactoId },
      select: { id: true, telefono: true, email: true, propietarioId: true },
    });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'El contacto no existe.' };
    const canal = await tx.canal.findFirst({ where: { id: canalId, activo: true }, select: { id: true, tipo: true, nombre: true } });
    if (!canal) return { error: 'Elige un canal activo.' };

    const tipo = tipoDe(canal.tipo);
    const telefono = soloDigitos(contacto.telefono ?? '');
    const correo = contacto.email ? normalizarCorreo(contacto.email) : '';
    const direccion = tipo === 'CORREO' ? correo : tipo === 'WHATSAPP' ? telefono : telefono || correo;
    if (!direccion) {
      return { error: tipo === 'CORREO' ? 'El contacto no tiene correo.' : 'El contacto no tiene teléfono.' };
    }

    const existente = await tx.conversacion.findUnique({
      where: { canalId_direccion: { canalId: canal.id, direccion } },
      select: { id: true, contactoId: true },
    });
    if (existente && existente.contactoId !== contacto.id) {
      return { error: `Esa dirección ya está en la conversación de otro contacto por ${canal.nombre}.` };
    }
    if (existente) return { id: existente.id };
    const nueva = await tx.conversacion.create({
      data: { empresaId: ctx.empresaId, canalId: canal.id, contactoId: contacto.id, direccion },
      select: { id: true },
    });
    await registrarEvento(ctx, tx, { contactoId: contacto.id, titulo: `Conversación iniciada por ${canal.nombre}` });
    return { id: nueva.id };
  });
  if ('error' in hilo) return { error: hilo.error };
  const r = await enviarEnConversacion(ctx, hilo.id, datos);
  return { ...r, conversacionId: hilo.id };
}

// --- Recibir (webhooks, buzón, simulador) -----------------------------------

export interface Entrante {
  /** Teléfono (solo dígitos) o correo normalizado. */
  de: string;
  nombre: string | null;
  texto: string;
  asunto: string | null;
  idExterno: string;
  fecha: Date;
}

const ORIGEN: Record<TipoCanal, string> = { WHATSAPP: 'WhatsApp', CORREO: 'Correo', PRUEBA: 'Canal de prueba' };

async function buscarContacto(tx: Tx, de: string): Promise<string | null> {
  if (esCorreo(de)) {
    const c = await tx.contacto.findFirst({
      where: { email: { equals: de, mode: 'insensitive' } },
      select: { id: true },
      orderBy: { creadoEn: 'asc' },
    });
    return c?.id ?? null;
  }
  // Mismo criterio que mismoTelefono(): últimos 9 dígitos, o idénticos si es corto.
  const digitos = soloDigitos(de);
  if (!digitos) return null;
  const filas =
    digitos.length >= 9
      ? await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "Contacto"
          WHERE length(regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g')) >= 9
            AND right(regexp_replace(telefono, '[^0-9]', '', 'g'), 9) = ${digitos.slice(-9)}
          ORDER BY "creadoEn" LIMIT 1`
      : await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "Contacto"
          WHERE regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g') = ${digitos}
          ORDER BY "creadoEn" LIMIT 1`;
  return filas[0]?.id ?? null;
}

/**
 * Guarda un mensaje que llegó por un canal. Si quien escribe no está en el
 * CRM, lo crea como contacto a cargo del responsable del canal. Ignora
 * duplicados (los proveedores reintentan).
 */
export async function recibirMensaje(empresaId: string, canalId: string, e: Entrante, intento = 0): Promise<void> {
  try {
    await comoEmpresa(empresaId, async (tx) => {
      const canal = await tx.canal.findUnique({
        where: { id: canalId },
        select: { id: true, tipo: true, nombre: true, responsableId: true },
      });
      if (!canal) return;
      const repetido = await tx.mensaje.findUnique({
        where: { empresaId_idExterno: { empresaId, idExterno: e.idExterno } },
        select: { id: true },
      });
      if (repetido) return;

      const sistema = { empresaId, membresiaId: null };
      let conv = await tx.conversacion.findUnique({
        where: { canalId_direccion: { canalId, direccion: e.de } },
        select: { id: true, ultimoEntranteEn: true },
      });
      if (!conv) {
        let contactoId = await buscarContacto(tx, e.de);
        if (!contactoId) {
          const nuevo = await tx.contacto.create({
            data: {
              empresaId,
              nombres: e.nombre?.slice(0, 120) || e.de,
              ...(esCorreo(e.de) ? { email: e.de } : { telefono: `+${e.de}` }),
              origen: ORIGEN[tipoDe(canal.tipo)],
              propietarioId: canal.responsableId,
            },
            select: { id: true },
          });
          contactoId = nuevo.id;
          await registrarEvento(sistema, tx, { contactoId, titulo: 'Contacto creado', detalle: `Escribió por ${canal.nombre}` });
        } else {
          await registrarEvento(sistema, tx, { contactoId, titulo: `Escribió por ${canal.nombre}` });
        }
        conv = await tx.conversacion.create({
          data: { empresaId, canalId, contactoId, direccion: e.de },
          select: { id: true, ultimoEntranteEn: true },
        });
      }

      await tx.mensaje.create({
        data: {
          empresaId,
          conversacionId: conv.id,
          sentido: 'ENTRANTE',
          asunto: e.asunto,
          cuerpo: e.texto,
          estado: 'RECIBIDO',
          idExterno: e.idExterno,
          creadoEn: e.fecha,
        },
      });
      const masReciente = !conv.ultimoEntranteEn || e.fecha > conv.ultimoEntranteEn;
      await tx.conversacion.update({
        where: { id: conv.id },
        data: {
          noLeida: true,
          cerrada: false,
          ...(masReciente ? { ultimoEntranteEn: e.fecha, ultimoMensajeEn: e.fecha } : {}),
        },
      });
    });
  } catch (error) {
    // Dos avisos del mismo cliente a la vez: el segundo choca al crear la
    // conversación. Se reintenta una vez y ya la encuentra.
    if (intento === 0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return recibirMensaje(empresaId, canalId, e, 1);
    }
    throw error;
  }
}

const ORDEN_ESTADO: Record<string, number> = { PENDIENTE: 0, ENVIADO: 1, ENTREGADO: 2, LEIDO: 3, FALLIDO: 4 };

/** Enviado → entregado → leído (o fallido), según avisa el proveedor. Nunca retrocede. */
export async function actualizarEstado(empresaId: string, idExterno: string, estado: string, error: string | null) {
  await comoEmpresa(empresaId, async (tx) => {
    const m = await tx.mensaje.findUnique({
      where: { empresaId_idExterno: { empresaId, idExterno } },
      select: { id: true, estado: true, sentido: true },
    });
    if (!m || m.sentido !== 'SALIENTE') return;
    if ((ORDEN_ESTADO[estado] ?? 0) <= (ORDEN_ESTADO[m.estado] ?? 0)) return;
    await tx.mensaje.update({ where: { id: m.id }, data: { estado, error } });
  });
}
