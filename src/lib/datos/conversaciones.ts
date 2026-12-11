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
  esRedSocial,
  esTipoCanal,
  LARGO_MAXIMO,
  minutosDeVentana,
  normalizarCorreo,
  soloDigitos,
  ventanaAbierta,
  type TipoCanal,
} from '@/canales/comun.ts';
import { enviarPlantilla, enviarTexto, type CredencialesWhatsApp } from '@/canales/whatsapp.ts';
import { enviarMeta, ventanaMeta, type CredencialesMeta } from '@/canales/meta.ts';
import { enviarCorreo, type CredencialesCorreo } from '@/canales/correo.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import type { Evento } from '@/automatizaciones/reglas.ts';
import { emitir } from './automatizaciones.ts';
import { esPedidoDeBaja } from '@/campanas/reglas.ts';

/** Messenger / Instagram: ¿la app de Meta tiene aprobado «Human Agent» (responder hasta 7 días)? */
function conAgenteHumano(credenciales: string | null): boolean {
  if (!credenciales) return false;
  try {
    return !!descifrar<CredencialesMeta>(credenciales).agenteHumano;
  } catch {
    return false;
  }
}

const SIN_VENTANA_META = 'Pasaron más de 24 h desde el último mensaje del cliente: Meta ya no deja responder por aquí.';

export type Filtro = 'abiertas' | 'no-leidas' | 'cerradas';

function tipoDe(t: string): TipoCanal {
  return esTipoCanal(t) ? t : 'PRUEBA';
}

function nombreCompleto(c: { nombres: string; apellidos: string }) {
  return `${c.nombres} ${c.apellidos}`.trim();
}

/** Solo las conversaciones de contactos que el rol alcanza a ver. */
export async function filtroContacto(ctx: Contexto, tx: Tx) {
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
  /** El último mensaje lo escribió el asistente de IA. */
  porIA?: boolean;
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
        mensajes: { select: { cuerpo: true, sentido: true, porIA: true }, orderBy: { creadoEn: 'desc' }, take: 1 },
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
      porIA: !!f.mensajes[0]?.porIA,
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
  porIA: boolean;
  creadoEn: Date;
}

export interface VistaConversacion {
  id: string;
  contacto: { id: string; nombre: string };
  canal: { nombre: string; tipo: TipoCanal; activo: boolean };
  canalId: string;
  direccion: string;
  cerrada: boolean;
  noLeida: boolean;
  /**
   * WhatsApp, Messenger e Instagram: si se puede escribir texto libre y por
   * cuántos minutos más. "agente": Messenger/Instagram pasadas las 24 h, con
   * el permiso Human Agent (hasta 7 días, solo personas).
   */
  ventana: { abierta: boolean; minutos: number; agente?: boolean } | null;
  asuntoSugerido: string | null;
  mensajes: VistaMensaje[];
  /** Estado del asistente de IA en esta conversación. */
  ia: { pausada: boolean; motivo: string | null; respuestas: number };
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
        canalId: true,
        iaPausada: true,
        iaMotivo: true,
        iaRespuestas: true,
        contacto: { select: { id: true, nombres: true, apellidos: true } },
        canal: { select: { nombre: true, tipo: true, activo: true, credenciales: true } },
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
        porIA: true,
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
      autor: m.autor?.usuario.nombre ?? (m.porIA ? 'Asistente de IA' : null),
      porIA: m.porIA,
      creadoEn: m.creadoEn,
    }));
    const tipo = tipoDe(c.canal.tipo);
    const ahora = new Date();
    const ultimoAsunto = [...mensajes].reverse().find((m) => m.asunto)?.asunto ?? null;
    return {
      id: c.id,
      contacto: { id: c.contacto.id, nombre: nombreCompleto(c.contacto) },
      canal: { nombre: c.canal.nombre, tipo, activo: c.canal.activo },
      canalId: c.canalId,
      direccion: c.direccion,
      cerrada: c.cerrada,
      noLeida: c.noLeida,
      ventana:
        tipo === 'WHATSAPP'
          ? { abierta: ventanaAbierta(c.ultimoEntranteEn, ahora), minutos: minutosDeVentana(c.ultimoEntranteEn, ahora) }
          : esRedSocial(tipo)
            ? (() => {
                const v = ventanaMeta(c.ultimoEntranteEn, ahora, conAgenteHumano(c.canal.credenciales));
                return { abierta: v.libre || v.agente, minutos: v.minutos, agente: v.agente };
              })()
            : null,
      asuntoSugerido: tipo === 'CORREO' ? (ultimoAsunto ? responderA(ultimoAsunto) : null) : null,
      mensajes,
      ia: { pausada: c.iaPausada, motivo: c.iaMotivo, respuestas: c.iaRespuestas },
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
    let conAgente = false;
    if (esRedSocial(tipo)) {
      const v = ventanaMeta(c.ultimoEntranteEn, new Date(), conAgenteHumano(c.canal.credenciales));
      if (!v.libre && !v.agente) return { error: SIN_VENTANA_META } as const;
      conAgente = v.agente;
    }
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
    // Si el asistente de IA responde solo, una persona del equipo que escribe toma la conversación.
    const ia = await tx.asistenteIA.findFirst({ where: { activo: true, modo: 'AUTOMATICO' }, select: { id: true } });
    await tx.conversacion.update({
      where: { id },
      data: {
        ultimoMensajeEn: new Date(),
        cerrada: false,
        noLeida: false,
        ...(ia ? { iaPausada: true, iaMotivo: `La tomó ${ctx.nombre}`, iaRespuestas: 0 } : {}),
      },
    });
    return {
      mensajeId: m.id,
      tipo,
      canal: c.canal,
      para: c.direccion,
      asunto,
      usarPlantilla,
      conAgente,
      enRespuestaA: ultimo?.sentido === 'ENTRANTE' ? ultimo.idExterno : null,
    } as const;
  });
  if ('error' in previo) return { error: previo.error };

  // La llamada al proveedor va fuera de la transacción: puede tardar.
  const r = await entregar({
    ...previo,
    cuerpo,
    plantilla,
    idioma,
    nombreRemitente: `${ctx.nombre} · ${ctx.empresa.nombre}`,
  });
  await enEmpresa(ctx, (tx) =>
    tx.mensaje.update({
      where: { id: previo.mensajeId },
      data: r.error ? { estado: 'FALLIDO', error: r.error } : { estado: 'ENVIADO', idExterno: r.idExterno },
    }),
  );
  return r.error ? { error: `No se envió: ${r.error}` } : { ok: 'Enviado.' };
}

/** Llama al proveedor del canal. Nunca lanza: devuelve el error en palabras. */
async function entregar(d: {
  tipo: TipoCanal;
  canal: { identificador: string; credenciales: string | null };
  para: string;
  asunto: string | null;
  cuerpo: string;
  html?: string;
  usarPlantilla: boolean;
  /** Messenger / Instagram fuera de las 24 h: etiqueta HUMAN_AGENT. */
  conAgente?: boolean;
  plantilla: string;
  idioma: string;
  enRespuestaA: string | null;
  nombreRemitente: string;
  parametros?: string[];
  cabeceras?: Record<string, string>;
}): Promise<{ idExterno: string; error?: undefined } | { error: string; idExterno?: undefined }> {
  try {
    if (d.tipo === 'PRUEBA') return { idExterno: `prueba-${randomBytes(8).toString('hex')}` };
    if (!d.canal.credenciales) throw new Error('El canal no tiene credenciales configuradas.');
    if (esRedSocial(d.tipo)) {
      return { idExterno: await enviarMeta(descifrar<CredencialesMeta>(d.canal.credenciales), d.para, d.cuerpo, !!d.conAgente) };
    }
    if (d.tipo === 'WHATSAPP') {
      const cred = descifrar<CredencialesWhatsApp>(d.canal.credenciales);
      return {
        idExterno: d.usarPlantilla
          ? await enviarPlantilla(cred, d.canal.identificador, d.para, d.plantilla, d.idioma, d.parametros)
          : await enviarTexto(cred, d.canal.identificador, d.para, d.cuerpo),
      };
    }
    return {
      idExterno: await enviarCorreo(descifrar<CredencialesCorreo>(d.canal.credenciales), {
        de: d.canal.identificador,
        nombreRemitente: d.nombreRemitente,
        para: d.para,
        asunto: d.asunto ?? '',
        texto: d.cuerpo,
        html: d.html,
        enRespuestaA: d.enRespuestaA,
        cabeceras: d.cabeceras,
      }),
    };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'No se pudo enviar').slice(0, 500) };
  }
}

/**
 * Envío que hace una automatización: sin persona detrás, por el canal elegido,
 * siguiendo la conversación existente o abriendo una. Devuelve el error en
 * palabras si no se pudo (sin teléfono, fuera de la ventana de WhatsApp...).
 */
export async function enviarAutomatico(
  empresaId: string,
  d: {
    contactoId: string;
    canalId: string;
    texto: string;
    asunto: string;
    plantilla: string;
    idioma: string;
    /** Correo con diseño: el texto se guarda en la conversación y el HTML solo sale. */
    html?: string;
  },
  opciones: {
    /** Campañas de WhatsApp: siempre plantilla, aunque la ventana esté abierta. */
    siemprePlantilla?: boolean;
    parametros?: string[];
    cabeceras?: Record<string, string>;
    /** Las campañas no reabren conversaciones cerradas ni las suben en la bandeja. */
    masivo?: boolean;
    /** Dirección ya elegida (la de la campaña). */
    direccion?: string;
  } = {},
): Promise<{ ok: true; mensajeId: string; conversacionId: string } | { ok: false; error: string; mensajeId?: string; conversacionId?: string }> {
  const previo = await comoEmpresa(empresaId, async (tx) => {
    const [contacto, canal, empresa] = await Promise.all([
      tx.contacto.findUnique({ where: { id: d.contactoId }, select: { id: true, telefono: true, email: true } }),
      tx.canal.findUnique({
        where: { id: d.canalId },
        select: { id: true, tipo: true, nombre: true, identificador: true, credenciales: true, activo: true },
      }),
      tx.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true } }),
    ]);
    if (!contacto) return { error: 'El contacto ya no existe.' };
    if (!canal || !canal.activo) return { error: 'El canal no existe o está desactivado.' };

    const tipo = tipoDe(canal.tipo);
    const telefono = soloDigitos(contacto.telefono ?? '');
    const correo = contacto.email ? normalizarCorreo(contacto.email) : '';
    // Messenger / Instagram: solo se sigue una conversación que empezó el cliente, dentro de las 24 h.
    const social = esRedSocial(tipo)
      ? await tx.conversacion.findFirst({
          where: { canalId: canal.id, contactoId: contacto.id },
          select: { direccion: true, ultimoEntranteEn: true },
          orderBy: { ultimoEntranteEn: { sort: 'desc', nulls: 'last' } },
        })
      : null;
    if (esRedSocial(tipo)) {
      if (!social) return { error: `El contacto nunca escribió por ${canal.nombre}: en Messenger e Instagram el cliente escribe primero.` };
      if (!ventanaMeta(social.ultimoEntranteEn, new Date(), false).libre) return { error: SIN_VENTANA_META };
    }
    const direccion =
      social?.direccion ?? opciones.direccion ?? (tipo === 'CORREO' ? correo : tipo === 'WHATSAPP' ? telefono : telefono || correo);
    if (!direccion) return { error: tipo === 'CORREO' ? 'El contacto no tiene correo.' : 'El contacto no tiene teléfono.' };

    let conv = await tx.conversacion.findUnique({
      where: { canalId_direccion: { canalId: canal.id, direccion } },
      select: { id: true, contactoId: true, ultimoEntranteEn: true },
    });
    if (conv && conv.contactoId !== contacto.id) return { error: 'Esa dirección es de otro contacto.' };

    const usarPlantilla =
      tipo === 'WHATSAPP' && (!!opciones.siemprePlantilla || !ventanaAbierta(conv?.ultimoEntranteEn ?? null, new Date()));
    if (usarPlantilla && !d.plantilla) {
      return { error: 'Fuera de la ventana de 24 h de WhatsApp y el paso no tiene plantilla.' };
    }
    if (!usarPlantilla && !d.texto) return { error: 'El paso no tiene texto.' };

    conv ??= await tx.conversacion.create({
      data: { empresaId, canalId: canal.id, contactoId: contacto.id, direccion },
      select: { id: true, contactoId: true, ultimoEntranteEn: true },
    });
    const anterior = await tx.mensaje.findFirst({
      where: { conversacionId: conv.id, asunto: { not: null } },
      select: { asunto: true, idExterno: true, sentido: true },
      orderBy: { creadoEn: 'desc' },
    });
    const asunto =
      tipo === 'CORREO'
        ? d.asunto || (anterior?.asunto ? responderA(anterior.asunto) : `Mensaje de ${empresa?.nombre ?? ''}`.trim())
        : null;
    const parametros = opciones.parametros ?? [];
    const m = await tx.mensaje.create({
      data: {
        empresaId,
        conversacionId: conv.id,
        sentido: 'SALIENTE',
        asunto,
        cuerpo: usarPlantilla
          ? `Plantilla «${d.plantilla}» (${d.idioma})${parametros.length ? `: ${parametros.join(' · ')}` : ''}`
          : d.texto,
        estado: 'PENDIENTE',
      },
      select: { id: true },
    });
    if (!opciones.masivo) {
      await tx.conversacion.update({ where: { id: conv.id }, data: { ultimoMensajeEn: new Date(), cerrada: false } });
    }
    return {
      mensajeId: m.id,
      conversacionId: conv.id,
      tipo,
      canal,
      para: direccion,
      asunto,
      usarPlantilla,
      enRespuestaA: opciones.masivo ? null : anterior?.sentido === 'ENTRANTE' ? anterior.idExterno : null,
      nombreRemitente: empresa?.nombre ?? 'olú',
    };
  });
  if ('error' in previo) return { ok: false, error: previo.error ?? 'No se pudo enviar.' };

  const r = await entregar({
    ...previo,
    cuerpo: d.texto,
    html: previo.tipo === 'CORREO' ? d.html : undefined,
    plantilla: d.plantilla,
    idioma: d.idioma,
    parametros: opciones.parametros,
    cabeceras: opciones.cabeceras,
  });
  await comoEmpresa(empresaId, (tx) =>
    tx.mensaje.update({
      where: { id: previo.mensajeId },
      data: r.error ? { estado: 'FALLIDO', error: r.error } : { estado: 'ENVIADO', idExterno: r.idExterno },
    }),
  );
  const ids = { mensajeId: previo.mensajeId, conversacionId: previo.conversacionId };
  return r.error ? { ok: false, error: r.error, ...ids } : { ok: true, ...ids };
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
    if (esRedSocial(tipo)) {
      const previa = await tx.conversacion.findFirst({
        where: { canalId: canal.id, contactoId: contacto.id },
        select: { id: true },
        orderBy: { ultimoMensajeEn: 'desc' },
      });
      if (previa) return { id: previa.id };
      return { error: `En ${canal.nombre} el cliente tiene que escribir primero: Meta no deja empezar la conversación.` };
    }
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

const ORIGEN: Record<TipoCanal, string> = {
  WHATSAPP: 'WhatsApp',
  CORREO: 'Correo',
  MESSENGER: 'Facebook',
  INSTAGRAM: 'Instagram',
  PRUEBA: 'Canal de prueba',
};

/** Contacto por correo o teléfono (mismo criterio que mismoTelefono). */
export async function buscarContacto(tx: Tx, de: string): Promise<string | null> {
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
  let eventos: Evento[];
  let conversacionId: string | null = null;
  try {
    eventos = await comoEmpresa(empresaId, async (tx): Promise<Evento[]> => {
      const canal = await tx.canal.findUnique({
        where: { id: canalId },
        select: { id: true, tipo: true, nombre: true, responsableId: true },
      });
      if (!canal) return [];
      const repetido = await tx.mensaje.findUnique({
        where: { empresaId_idExterno: { empresaId, idExterno: e.idExterno } },
        select: { id: true },
      });
      if (repetido) return [];
      const salen: Evento[] = [];

      const sistema = { empresaId, membresiaId: null };
      let conv = await tx.conversacion.findUnique({
        where: { canalId_direccion: { canalId, direccion: e.de } },
        select: { id: true, ultimoEntranteEn: true, contactoId: true },
      });
      const primero = !conv;
      if (!conv) {
        // En Messenger e Instagram "de" es el id que da Meta, no un teléfono: no se busca por él.
        const social = esRedSocial(tipoDe(canal.tipo));
        let contactoId = social ? null : await buscarContacto(tx, e.de);
        if (!contactoId) {
          const nuevo = await tx.contacto.create({
            data: {
              empresaId,
              nombres: e.nombre?.slice(0, 120) || (social ? `Cliente de ${ORIGEN[tipoDe(canal.tipo)]}` : e.de),
              ...(social ? {} : esCorreo(e.de) ? { email: e.de } : { telefono: `+${e.de}` }),
              origen: ORIGEN[tipoDe(canal.tipo)],
              propietarioId: canal.responsableId,
            },
            select: { id: true },
          });
          contactoId = nuevo.id;
          salen.push({ tipo: 'CONTACTO_CREADO', contactoId, origen: ORIGEN[tipoDe(canal.tipo)] });
          await registrarEvento(sistema, tx, { contactoId, titulo: 'Contacto creado', detalle: `Escribió por ${canal.nombre}` });
        } else {
          await registrarEvento(sistema, tx, { contactoId, titulo: `Escribió por ${canal.nombre}` });
        }
        conv = await tx.conversacion.create({
          data: { empresaId, canalId, contactoId, direccion: e.de },
          select: { id: true, ultimoEntranteEn: true, contactoId: true },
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
      await anotarRespuestaACampana(tx, empresaId, tipoDe(canal.tipo), conv.id, conv.contactoId, e.texto, e.fecha);
      conversacionId = conv.id;
      salen.push({ tipo: 'MENSAJE_RECIBIDO', contactoId: conv.contactoId, canalId, texto: e.texto, primero });
      return salen;
    });
  } catch (error) {
    // Dos avisos del mismo cliente a la vez: el segundo choca al crear la
    // conversación. Se reintenta una vez y ya la encuentra.
    if (intento === 0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return recibirMensaje(empresaId, canalId, e, 1);
    }
    throw error;
  }
  // Ya guardado: ahora pueden correr las automatizaciones.
  await emitir(empresaId, eventos);
  // Y el asistente de IA, si responde solo (espera unos segundos por si el cliente sigue escribiendo).
  if (conversacionId) {
    const id: string = conversacionId;
    void import('./ia.ts').then((m) => m.programarRespuestaIA(empresaId, id)).catch((err) => console.error('[ia]', err));
  }
}

/**
 * Respuesta que escribe el asistente de IA en una conversación. Sigue la
 * conversación (mismo canal y dirección); nunca usa plantillas de WhatsApp.
 */
export async function responderPorIA(
  empresaId: string,
  conversacionId: string,
  cuerpo: string,
): Promise<{ ok: true; mensajeId: string } | { ok: false; error: string }> {
  const previo = await comoEmpresa(empresaId, async (tx) => {
    const c = await tx.conversacion.findUnique({
      where: { id: conversacionId },
      select: {
        direccion: true,
        ultimoEntranteEn: true,
        canal: { select: { tipo: true, identificador: true, credenciales: true, activo: true } },
        empresa: { select: { nombre: true } },
        mensajes: { where: { asunto: { not: null } }, select: { asunto: true, idExterno: true, sentido: true }, orderBy: { creadoEn: 'desc' }, take: 1 },
      },
    });
    if (!c || !c.canal.activo) return { error: 'El canal no está activo.' };
    const tipo = tipoDe(c.canal.tipo);
    if (tipo === 'WHATSAPP' && !ventanaAbierta(c.ultimoEntranteEn, new Date())) return { error: 'Fuera de la ventana de 24 h de WhatsApp.' };
    if (esRedSocial(tipo) && !ventanaMeta(c.ultimoEntranteEn, new Date(), false).libre) return { error: SIN_VENTANA_META };
    const ultimo = c.mensajes[0];
    const asunto = tipo === 'CORREO' ? (ultimo?.asunto ? responderA(ultimo.asunto) : `Mensaje de ${c.empresa.nombre}`) : null;
    const m = await tx.mensaje.create({
      data: { empresaId, conversacionId, sentido: 'SALIENTE', asunto, cuerpo, estado: 'PENDIENTE', porIA: true },
      select: { id: true },
    });
    await tx.conversacion.update({ where: { id: conversacionId }, data: { ultimoMensajeEn: new Date(), cerrada: false } });
    return {
      mensajeId: m.id,
      tipo,
      canal: c.canal,
      para: c.direccion,
      asunto,
      enRespuestaA: ultimo?.sentido === 'ENTRANTE' ? ultimo.idExterno : null,
      nombreRemitente: c.empresa.nombre,
    };
  });
  if ('error' in previo) return { ok: false, error: previo.error ?? 'No se pudo enviar.' };
  const r = await entregar({ ...previo, cuerpo, usarPlantilla: false, plantilla: '', idioma: 'es' });
  await comoEmpresa(empresaId, (tx) =>
    tx.mensaje.update({
      where: { id: previo.mensajeId },
      data: r.error ? { estado: 'FALLIDO', error: r.error } : { estado: 'ENVIADO', idExterno: r.idExterno },
    }),
  );
  return r.error ? { ok: false, error: r.error } : { ok: true, mensajeId: previo.mensajeId };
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

const DIAS_RESPUESTA = 14;

/**
 * Si el mensaje contesta a una campaña reciente, cuenta como respuesta. Si es
 * solo "BAJA" (o STOP, SALIR...), el contacto deja de recibir campañas por ese canal.
 */
async function anotarRespuestaACampana(
  tx: Tx,
  empresaId: string,
  tipo: TipoCanal, conversacionId: string, contactoId: string, texto: string, fecha: Date) {
  const desde = new Date(fecha.getTime() - DIAS_RESPUESTA * 86_400_000);
  const d = await tx.destinatarioCampana.findFirst({
    where: { conversacionId, enviadoEn: { gte: desde, lte: fecha } },
    orderBy: { enviadoEn: 'desc' },
    select: { id: true, respondioEn: true, bajaEn: true },
  });
  const baja = (tipo === 'CORREO' || tipo === 'WHATSAPP') && esPedidoDeBaja(texto);
  if (d && (!d.respondioEn || (baja && !d.bajaEn))) {
    await tx.destinatarioCampana.update({
      where: { id: d.id },
      data: { respondioEn: d.respondioEn ?? fecha, ...(baja ? { bajaEn: d.bajaEn ?? fecha } : {}) },
    });
  }
  if (baja) {
    await tx.contacto.update({
      where: { id: contactoId },
      data: tipo === 'CORREO' ? { bajaCorreoEn: fecha } : { bajaWhatsappEn: fecha },
    });
    await registrarEvento({ empresaId, membresiaId: null }, tx, {
      contactoId,
      titulo: `Pidió no recibir campañas por ${tipo === 'CORREO' ? 'correo' : 'WhatsApp'}`,
    });
  }
}
