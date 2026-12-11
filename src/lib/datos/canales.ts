import 'server-only';
import { randomBytes } from 'node:crypto';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { enEmpresa, puede, type Contexto } from '../contexto.ts';
import { auditar, responsablesAsignables, texto } from './comun.ts';
import { cifrar, descifrar } from '@/canales/cifrado.ts';
import { esCorreo, esRedSocial, esTipoCanal, normalizarCorreo, soloDigitos, TIPOS_CANAL, type TipoCanal } from '@/canales/comun.ts';
import { probarMeta, type CredencialesMeta } from '@/canales/meta.ts';
import type { CredencialesWhatsApp } from '@/canales/whatsapp.ts';
import { leerBuzon, type CredencialesCorreo, type EstadoBuzon } from '@/canales/correo.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import { recibirMensaje } from './conversaciones.ts';

/** Lo que se muestra de un canal. Las credenciales nunca forman parte. */
export interface VistaCanal {
  id: string;
  tipo: TipoCanal;
  nombre: string;
  identificador: string;
  activo: boolean;
  responsableId: string | null;
  responsable: string | null;
  /** WhatsApp, Messenger e Instagram: lo que se pega en Meta al configurar el webhook. No es secreto. */
  verifyToken: string | null;
  /** Messenger e Instagram: la app tiene aprobado «Human Agent». */
  agenteHumano: boolean;
  /** Correo: datos de servidor (sin la clave) para poder editarlos. */
  servidor: { smtpHost: string; smtpPuerto: number; imapHost: string; imapPuerto: number; usuario: string } | null;
  tieneCredenciales: boolean;
}

const SELECCION = {
  id: true,
  tipo: true,
  nombre: true,
  identificador: true,
  activo: true,
  credenciales: true,
  responsableId: true,
  responsable: { select: { usuario: { select: { nombre: true } } } },
} as const;

function aVista(c: {
  id: string;
  tipo: string;
  nombre: string;
  identificador: string;
  activo: boolean;
  credenciales: string | null;
  responsableId: string | null;
  responsable: { usuario: { nombre: string } } | null;
}): VistaCanal {
  const tipo = esTipoCanal(c.tipo) ? c.tipo : 'PRUEBA';
  let verifyToken: string | null = null;
  let servidor: VistaCanal['servidor'] = null;
  let agenteHumano = false;
  if (c.credenciales) {
    try {
      if (tipo === 'WHATSAPP') verifyToken = descifrar<CredencialesWhatsApp>(c.credenciales).verifyToken;
      if (esRedSocial(tipo)) {
        const m = descifrar<CredencialesMeta>(c.credenciales);
        verifyToken = m.verifyToken;
        agenteHumano = !!m.agenteHumano;
      }
      if (tipo === 'CORREO') {
        const { smtpHost, smtpPuerto, imapHost, imapPuerto, usuario } = descifrar<CredencialesCorreo>(c.credenciales);
        servidor = { smtpHost, smtpPuerto, imapHost, imapPuerto, usuario };
      }
    } catch {
      // Clave de cifrado cambiada: el canal queda sin credenciales utiles.
    }
  }
  return {
    id: c.id,
    tipo,
    nombre: c.nombre,
    identificador: c.identificador,
    activo: c.activo,
    responsableId: c.responsableId,
    responsable: c.responsable?.usuario.nombre ?? null,
    verifyToken,
    agenteHumano,
    servidor,
    tieneCredenciales: Boolean(c.credenciales),
  };
}

export async function listarCanales(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [canales, responsables] = await Promise.all([
      tx.canal.findMany({ select: SELECCION, orderBy: { creadoEn: 'asc' } }),
      responsablesAsignables(ctx, tx),
    ]);
    return { canales: canales.map(aVista), responsables };
  });
}

/** Canales activos por los que se puede escribir (para el selector al iniciar una conversación). */
export async function canalesActivos(tx: Tx) {
  const canales = await tx.canal.findMany({
    where: { activo: true },
    select: { id: true, tipo: true, nombre: true },
    orderBy: { creadoEn: 'asc' },
  });
  return canales.map((c) => ({ ...c, tipo: (esTipoCanal(c.tipo) ? c.tipo : 'PRUEBA') as TipoCanal }));
}

function entero(v: string, porDefecto: number): number {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 && n < 65536 ? n : porDefecto;
}

export async function guardarCanal(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso para configurar canales.' };
  const nombre = texto(datos, 'nombre');
  const tipoTexto = texto(datos, 'tipo');
  const responsableId = texto(datos, 'responsableId') || null;
  if (!nombre) return { error: 'Ponle un nombre al canal.' };

  // Messenger / Instagram: un token nuevo se prueba con Meta antes de guardarlo
  // (fuera de la transacción: la llamada puede tardar).
  const tipoPrevio = id ? (await enEmpresa(ctx, (tx) => tx.canal.findUnique({ where: { id }, select: { tipo: true } })))?.tipo : tipoTexto;
  const tokenNuevo = texto(datos, 'token');
  const cuenta = soloDigitos(texto(datos, 'identificador'));
  if ((tipoPrevio === 'MESSENGER' || tipoPrevio === 'INSTAGRAM') && tokenNuevo && cuenta) {
    const p = await probarMeta(tokenNuevo, tipoPrevio, cuenta);
    if ('error' in p) return { error: `Meta no aceptó los datos: ${p.error}` };
  }

  return enEmpresa(ctx, async (tx) => {
    const actual = id ? await tx.canal.findUnique({ where: { id }, select: { tipo: true, credenciales: true } }) : null;
    if (id && !actual) return { error: 'El canal no existe.' };
    const tipo = actual?.tipo ?? tipoTexto;
    if (!esTipoCanal(tipo)) return { error: 'Elige el tipo de canal.' };

    if (responsableId) {
      const r = await tx.membresia.findFirst({ where: { id: responsableId, activo: true }, select: { id: true } });
      if (!r) return { error: 'El responsable no es válido.' };
    }

    // Lo que no se vuelve a escribir (token, clave) se conserva.
    const previas = actual?.credenciales ? descifrar<Record<string, unknown>>(actual.credenciales) : {};
    let identificador: string;
    let credenciales: string | null = null;

    if (tipo === 'WHATSAPP') {
      identificador = soloDigitos(texto(datos, 'identificador'));
      const token = texto(datos, 'token') || String(previas.token ?? '');
      const appSecret = texto(datos, 'appSecret') || String(previas.appSecret ?? '');
      if (!identificador) return { error: 'Falta el identificador del número (Phone number ID) que da Meta.' };
      if (!token || !appSecret) return { error: 'Faltan el token de acceso y el App Secret de Meta.' };
      const verifyToken = String(previas.verifyToken ?? '') || randomBytes(18).toString('base64url');
      credenciales = cifrar({ token, appSecret, verifyToken } satisfies CredencialesWhatsApp);
    } else if (esRedSocial(tipo)) {
      identificador = soloDigitos(texto(datos, 'identificador'));
      const token = texto(datos, 'token') || String(previas.token ?? '');
      const appSecret = texto(datos, 'appSecret') || String(previas.appSecret ?? '');
      const quien = tipo === 'MESSENGER' ? 'el id de la página de Facebook' : 'el id de la cuenta de Instagram';
      if (!identificador) return { error: `Falta ${quien}.` };
      if (!token || !appSecret) return { error: 'Faltan el token de la página y el App Secret de Meta.' };
      const verifyToken = String(previas.verifyToken ?? '') || randomBytes(18).toString('base64url');
      credenciales = cifrar({ token, appSecret, verifyToken, agenteHumano: datos.get('agenteHumano') === 'on' } satisfies CredencialesMeta);
    } else if (tipo === 'CORREO') {
      identificador = normalizarCorreo(texto(datos, 'identificador'));
      if (!esCorreo(identificador)) return { error: 'La dirección de correo no es válida.' };
      const c: CredencialesCorreo = {
        smtpHost: texto(datos, 'smtpHost'),
        smtpPuerto: entero(texto(datos, 'smtpPuerto'), 465),
        imapHost: texto(datos, 'imapHost'),
        imapPuerto: entero(texto(datos, 'imapPuerto'), 993),
        usuario: texto(datos, 'usuario') || identificador,
        clave: texto(datos, 'clave') || String(previas.clave ?? ''),
      };
      if (!c.smtpHost || !c.imapHost) return { error: 'Faltan los servidores SMTP e IMAP.' };
      if (!c.clave) return { error: 'Falta la clave del buzón (o una clave de aplicación).' };
      credenciales = cifrar(c);
    } else {
      identificador = actual ? '' : `prueba-${randomBytes(4).toString('hex')}`;
    }

    const duplicado = identificador
      ? await tx.canal.findFirst({
          where: { tipo, identificador, ...(id ? { id: { not: id } } : {}) },
          select: { id: true },
        })
      : null;
    if (duplicado) return { error: 'Ya hay un canal con ese número o esa dirección.' };

    if (id) {
      await tx.canal.update({
        where: { id },
        data: { nombre, responsableId, ...(identificador ? { identificador } : {}), ...(credenciales ? { credenciales } : {}) },
      });
      await auditar(ctx, tx, 'editar', 'Canal', id, nombre);
      return { ok: 'Canal guardado.' };
    }
    const nuevo = await tx.canal.create({
      data: { empresaId: ctx.empresaId, tipo, nombre, identificador, credenciales, responsableId },
      select: { id: true },
    });
    await auditar(ctx, tx, 'crear', 'Canal', nuevo.id, `${TIPOS_CANAL[tipo]}: ${nombre}`);
    return { ok: 'Canal creado.' };
  });
}

export async function activarCanal(ctx: Contexto, id: string, activo: boolean) {
  if (!puede(ctx, 'CONFIGURAR')) return;
  await enEmpresa(ctx, async (tx) => {
    await tx.canal.update({ where: { id }, data: { activo } });
    await auditar(ctx, tx, activo ? 'activar' : 'desactivar', 'Canal', id);
  });
}

/** Borra el canal y sus conversaciones. Los contactos quedan. */
export async function eliminarCanal(ctx: Contexto, id: string) {
  if (!puede(ctx, 'CONFIGURAR') || !puede(ctx, 'ELIMINAR')) return;
  await enEmpresa(ctx, async (tx) => {
    // Como sus conversaciones, las campañas del canal se van con él.
    await tx.campana.deleteMany({ where: { canalId: id } });
    await tx.canal.delete({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Canal', id);
  });
}

/** Canal de prueba: hace como si un cliente escribiera. */
export async function simularEntrante(ctx: Contexto, canalId: string, datos: FormData): Promise<Estado> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso.' };
  const de = texto(datos, 'de');
  const nombre = texto(datos, 'nombre') || null;
  const mensaje = texto(datos, 'mensaje');
  if (!de || !mensaje) return { error: 'Escribe el teléfono o correo de quien escribe y el mensaje.' };
  const canal = await enEmpresa(ctx, (tx) =>
    tx.canal.findFirst({ where: { id: canalId, tipo: 'PRUEBA' }, select: { id: true } }),
  );
  if (!canal) return { error: 'Solo los canales de prueba pueden simular mensajes.' };
  await recibirMensaje(ctx.empresaId, canalId, {
    de: esCorreo(de) ? normalizarCorreo(de) : soloDigitos(de),
    nombre,
    texto: mensaje,
    asunto: null,
    idExterno: `prueba-${randomBytes(8).toString('hex')}`,
    fecha: new Date(),
  });
  return { ok: 'Mensaje recibido. Míralo en Conversaciones.' };
}

// --- Para lo que llega de afuera (sin sesión) -----------------------------

/**
 * Busca el canal de un webhook por su id (va en la URL). Es la unica lectura
 * sin empresa fija: de aqui sale la empresa con la que se procesa el resto.
 */
export async function canalParaWebhook(id: string) {
  const c = await comoSistema((tx) =>
    tx.canal.findUnique({
      where: { id },
      select: { id: true, empresaId: true, tipo: true, identificador: true, activo: true, credenciales: true },
    }),
  );
  if (!c || !c.activo || !c.credenciales) return null;
  return { ...c, credenciales: c.credenciales };
}

/** Lee los buzones de correo activos. Con empresaId, solo los de esa empresa. */
export async function sincronizarCorreo(empresaId?: string): Promise<{ leidos: number; errores: string[] }> {
  const canales = await comoSistema((tx) =>
    tx.canal.findMany({
      where: { tipo: 'CORREO', activo: true, ...(empresaId ? { empresaId } : {}) },
      select: { id: true, empresaId: true, nombre: true, credenciales: true, estado: true },
    }),
  );
  let leidos = 0;
  const errores: string[] = [];
  for (const c of canales) {
    if (!c.credenciales) continue;
    try {
      const r = await leerBuzon(descifrar<CredencialesCorreo>(c.credenciales), (c.estado ?? {}) as EstadoBuzon);
      for (const correo of r.correos) {
        await recibirMensaje(c.empresaId, c.id, correo);
        leidos++;
      }
      await comoEmpresa(c.empresaId, (tx) =>
        tx.canal.update({ where: { id: c.id }, data: { estado: r.estado as object } }),
      );
    } catch (e) {
      errores.push(`${c.nombre}: ${e instanceof Error ? e.message : 'error al leer el buzón'}`);
    }
  }
  return { leidos, errores };
}

/** Para los webhooks de Meta: si el cliente ya tiene conversación, no hace falta pedir su nombre. */
export async function yaConversa(empresaId: string, canalId: string, direccion: string): Promise<boolean> {
  const c = await comoEmpresa(empresaId, (tx) =>
    tx.conversacion.findUnique({ where: { canalId_direccion: { canalId, direccion } }, select: { id: true } }),
  );
  return !!c;
}
