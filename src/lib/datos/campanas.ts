import 'server-only';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { enEmpresa, filtroResponsable, puede, tieneAutomatizaciones, type Contexto } from '../contexto.ts';
import { auditar, responsablesAsignables, texto } from './comun.ts';
import { empresaAlDia } from './suscripcion.ts';
import { enviarAutomatico } from './conversaciones.ts';
import { registrarEvento } from './actividades.ts';
import { descifrar } from '@/canales/cifrado.ts';
import { enviarCorreo, type CredencialesCorreo } from '@/canales/correo.ts';
import { esTipoCanal, TIPOS_CAMPANA, type TipoCanal } from '@/canales/comun.ts';
import { rellenar } from '@/automatizaciones/reglas.ts';
import {
  calcularMetricas,
  describirSegmento,
  elegirDestinatarios,
  estaDeBaja,
  leerParametros,
  leerSegmento,
  leerTokenDeBaja,
  LOTE_POR_OMISION,
  filtroSegmento,
  pieDeBaja,
  revisarCampana,
  tokenDeBaja,
  TOPE_EN_PRUEBA,
  type Segmento,
} from '@/campanas/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import { leerDiseno, renderizar, revisarDiseno } from '@/correo/diseno.ts';
import { disenoDePlantilla, opcionesPlantillasCorreo, pieDeCampana } from './plantillas-correo.ts';

import { leerFiltro, whereFiltro } from '@/contactos/filtros.ts';

// Campañas masivas: un mensaje por un canal a los contactos de un segmento.
// Se arma como borrador, se revisa a quiénes llega, y al confirmar se fija la
// lista de destinatarios. Un proceso en segundo plano (el mismo de las
// automatizaciones) envía por lotes, para no saturar al proveedor.

const TOMA_MS = 5 * 60_000;

function tipoDe(t: string): TipoCanal {
  return esTipoCanal(t) ? t : 'PRUEBA';
}

function secretoBaja(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error('Falta SESSION_SECRET');
  return s;
}

function urlPublica(): string {
  return (process.env.URL_PUBLICA ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '');
}

function exigirPermiso(ctx: Contexto): string | null {
  if (!puede(ctx, 'CAMPANAS')) return 'No tienes permiso para manejar campañas.';
  if (!tieneAutomatizaciones(ctx)) return `Las campañas no vienen en el plan ${ctx.suscripcion.plan.nombre}.`;
  return null;
}

// --- Lectura ----------------------------------------------------------------

export async function listarCampanas(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.campana.findMany({
      orderBy: { creadoEn: 'desc' },
      take: 200,
      select: {
        id: true,
        nombre: true,
        estado: true,
        programadaPara: true,
        iniciadaEn: true,
        creadoEn: true,
        canal: { select: { nombre: true, tipo: true } },
      },
    });
    const cuentas = await tx.destinatarioCampana.groupBy({
      by: ['campanaId', 'estado'],
      where: { campanaId: { in: filas.map((f) => f.id) } },
      _count: true,
    });
    const respuestas = await tx.destinatarioCampana.groupBy({
      by: ['campanaId'],
      where: { campanaId: { in: filas.map((f) => f.id) }, respondioEn: { not: null } },
      _count: true,
    });
    return filas.map((f) => {
      const mias = cuentas.filter((c) => c.campanaId === f.id);
      const total = mias.reduce((s, c) => s + c._count, 0);
      const enviados = mias.filter((c) => c.estado === 'ENVIADO').reduce((s, c) => s + c._count, 0);
      return {
        ...f,
        total,
        enviados,
        respuestas: respuestas.find((r) => r.campanaId === f.id)?._count ?? 0,
      };
    });
  });
}

/** Lo que necesita el editor: canales, etiquetas y orígenes que existen, responsables. */
export async function datosEditor(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [canales, etiquetas, origenes, responsables, plantillasCorreo] = await Promise.all([
      // Messenger e Instagram no permiten mensajes masivos.
      tx.canal.findMany({ where: { activo: true, tipo: { in: TIPOS_CAMPANA } }, select: { id: true, nombre: true, tipo: true }, orderBy: { nombre: 'asc' } }),
      tx.$queryRaw<{ e: string }[]>`SELECT DISTINCT unnest("etiquetas") AS e FROM "Contacto" ORDER BY 1 LIMIT 300`,
      tx.contacto.findMany({ where: { origen: { not: null } }, distinct: ['origen'], select: { origen: true }, orderBy: { origen: 'asc' }, take: 100 }),
      responsablesAsignables(ctx, tx),
      opcionesPlantillasCorreo(tx),
    ]);
    const listas = await tx.listaContactos.findMany({
      where: { OR: [{ compartida: true }, { autorId: ctx.membresiaId }] },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
    return {
      canales,
      listas,
      etiquetas: etiquetas.map((x) => x.e),
      origenes: origenes.map((o) => o.origen!).filter(Boolean),
      responsables,
      plantillasCorreo,
    };
  });
}

/** La lista guardada del segmento, si este usuario la puede ver. */
async function listaDelSegmento(ctx: Contexto, tx: Tx, s: Segmento) {
  if (!s.listaId) return null;
  return tx.listaContactos.findFirst({
    where: { id: s.listaId, OR: [{ compartida: true }, { autorId: ctx.membresiaId }] },
    select: { id: true, nombre: true, filtro: true },
  });
}

/** Contactos del segmento que este usuario puede ver. */
async function candidatos(ctx: Contexto, tx: Tx, s: Segmento) {
  const lista = await listaDelSegmento(ctx, tx, s);
  // Si la lista se borró o ya no es visible, la campaña no llega a nadie (nunca a "todos").
  if (s.listaId && !lista) return [];
  const deLista = lista ? whereFiltro(leerFiltro(lista.filtro), ctx.empresa.zonaHoraria) : {};
  return tx.contacto.findMany({
    where: { AND: [filtroSegmento(s), deLista, await filtroResponsable(ctx, tx)] },
    select: { id: true, email: true, telefono: true, bajaCorreoEn: true, bajaWhatsappEn: true },
    orderBy: { creadoEn: 'asc' },
  });
}

export async function cargarCampana(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.campana.findUnique({
      where: { id },
      include: {
        canal: { select: { id: true, nombre: true, tipo: true, activo: true } },
        autor: { select: { usuario: { select: { nombre: true } } } },
        plantillaCorreo: { select: { id: true, nombre: true } },
      },
    });
    if (!c) return null;
    const segmento = leerSegmento(c.segmento);
    const tipo = tipoDe(c.canal.tipo);
    const responsable = segmento.responsableId
      ? (await tx.membresia.findUnique({ where: { id: segmento.responsableId }, select: { usuario: { select: { nombre: true } } } }))?.usuario.nombre
      : null;

    // Borrador: a quiénes llegaría hoy. Ya confirmada: lo que pasó con cada uno.
    const audiencia = c.estado === 'BORRADOR' ? elegirDestinatarios(tipo, await candidatos(ctx, tx, segmento)) : null;
    const destinatarios =
      c.estado === 'BORRADOR'
        ? []
        : await tx.destinatarioCampana.findMany({
            where: { campanaId: id },
            select: {
              id: true,
              direccion: true,
              estado: true,
              motivo: true,
              enviadoEn: true,
              respondioEn: true,
              bajaEn: true,
              conversacionId: true,
              mensaje: { select: { estado: true, error: true } },
              contacto: { select: { id: true, nombres: true, apellidos: true } },
            },
            orderBy: [{ enviadoEn: 'asc' }, { id: 'asc' }],
          });
    const metricas = calcularMetricas(
      destinatarios.map((d) => ({ estado: d.estado, estadoMensaje: d.mensaje?.estado ?? null, respondio: !!d.respondioEn, baja: !!d.bajaEn })),
    );
    return {
      ...c,
      tipo,
      segmento,
      descripcionSegmento: describirSegmento(segmento, responsable, (await listaDelSegmento(ctx, tx, segmento))?.nombre),
      audiencia: audiencia && { ...audiencia, incluidos: audiencia.incluidos.length },
      destinatarios: destinatarios.slice(0, 500),
      metricas,
      autor: c.autor?.usuario.nombre ?? null,
    };
  });
}

// --- Editar ---------------------------------------------------------------------

function leerFormulario(datos: FormData) {
  return {
    nombre: texto(datos, 'nombre').slice(0, 120),
    canalId: texto(datos, 'canalId'),
    asunto: texto(datos, 'asunto').slice(0, 200),
    texto: String(datos.get('texto') ?? '').replace(/\r\n/g, '\n').trim(),
    plantilla: texto(datos, 'plantilla'),
    idioma: texto(datos, 'idioma') || 'es',
    parametros: leerParametros(texto(datos, 'parametros')),
    plantillaCorreoId: texto(datos, 'plantillaCorreoId'),
    segmento: leerSegmento({
      etiquetas: datos.getAll('etiquetas').map(String),
      origen: texto(datos, 'origen'),
      responsableId: texto(datos, 'responsableId'),
      listaId: texto(datos, 'listaId'),
    }),
  };
}

export async function guardarCampana(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  const sinPermiso = exigirPermiso(ctx);
  if (sinPermiso) return { error: sinPermiso };
  const f = leerFormulario(datos);
  if (!f.nombre) return { error: 'Ponle un nombre a la campaña.' };

  return enEmpresa(ctx, async (tx) => {
    const canal = await tx.canal.findFirst({ where: { id: f.canalId, activo: true, tipo: { in: TIPOS_CAMPANA } }, select: { id: true } });
    if (!canal) return { error: 'Elige un canal activo de correo o WhatsApp (Messenger e Instagram no permiten campañas).' };
    if (f.segmento.responsableId && !(await responsablesAsignables(ctx, tx)).some((r) => r.id === f.segmento.responsableId)) {
      return { error: 'Ese responsable no está a tu alcance.' };
    }
    if (f.segmento.listaId && !(await listaDelSegmento(ctx, tx, f.segmento))) return { error: 'Esa lista ya no existe.' };
    if (f.plantillaCorreoId && !(await tx.plantillaCorreo.count({ where: { id: f.plantillaCorreoId } }))) {
      return { error: 'Ese correo con diseño ya no existe.' };
    }
    const data = {
      plantillaCorreoId: f.plantillaCorreoId || null,
      nombre: f.nombre,
      canalId: canal.id,
      asunto: f.asunto || null,
      texto: f.texto,
      plantilla: f.plantilla || null,
      idioma: f.idioma,
      parametros: f.parametros,
      segmento: f.segmento as object,
    };
    if (id) {
      const r = await tx.campana.updateMany({ where: { id, estado: 'BORRADOR' }, data });
      if (!r.count) return { error: 'Solo se puede editar una campaña en borrador.' };
      return { ok: 'Guardada.', id };
    }
    const nueva = await tx.campana.create({
      data: { ...data, empresaId: ctx.empresaId, autorId: ctx.membresiaId },
      select: { id: true },
    });
    await auditar(ctx, tx, 'CREAR', 'Campana', nueva.id, f.nombre);
    return { ok: 'Guardada.', id: nueva.id };
  });
}

export async function eliminarCampana(ctx: Contexto, id: string): Promise<boolean> {
  if (exigirPermiso(ctx)) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.campana.deleteMany({ where: { id, estado: 'BORRADOR' } });
    if (r.count) await auditar(ctx, tx, 'ELIMINAR', 'Campana', id);
    return r.count > 0;
  });
}

/** Contenido listo para enviar, ya revisado. */
function contenido(
  c: { nombre: string; asunto: string | null; texto: string; plantilla: string | null; idioma: string; parametros: string[]; plantillaCorreoId: string | null },
  tipo: TipoCanal,
) {
  return revisarCampana({
    nombre: c.nombre,
    tipoCanal: tipo,
    asunto: c.asunto ?? '',
    texto: c.texto,
    plantilla: c.plantilla ?? '',
    idioma: c.idioma,
    parametros: c.parametros,
    conDiseno: !!c.plantillaCorreoId,
  });
}

/** Correo de prueba a quien arma la campaña, con sus propios datos en las variables. */
export async function enviarPrueba(ctx: Contexto, id: string): Promise<Estado> {
  const sinPermiso = exigirPermiso(ctx);
  if (sinPermiso) return { error: sinPermiso };
  const previo = await enEmpresa(ctx, async (tx) => {
    const c = await tx.campana.findUnique({
      where: { id },
      include: { canal: { select: { tipo: true, identificador: true, credenciales: true, activo: true } } },
    });
    if (!c) return { error: 'La campaña no existe.' } as const;
    if (tipoDe(c.canal.tipo) !== 'CORREO') return { error: 'La prueba se envía solo en campañas de correo.' } as const;
    const errores = contenido(c, 'CORREO');
    if (errores.length) return { error: errores.join(' ') } as const;
    const yo = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { email: true } });
    if (!yo) return { error: 'No encontramos tu correo.' } as const;
    const plantilla = c.plantillaCorreoId ? await disenoDePlantilla(tx, c.plantillaCorreoId) : null;
    if (c.plantillaCorreoId && !plantilla) return { error: 'El correo con diseño ya no existe.' } as const;
    return { c, para: yo.email, plantilla } as const;
  });
  if ('error' in previo) return { error: previo.error };
  const { c, para, plantilla } = previo;
  if (!c.canal.credenciales) return { error: 'El canal no tiene credenciales configuradas.' };
  const [nombre, ...resto] = ctx.nombre.split(' ');
  const vars = { nombre, apellidos: resto.join(' '), nombre_completo: ctx.nombre, empresa: ctx.empresa.nombre, responsable: ctx.nombre };
  const asunto = rellenar(c.asunto || plantilla?.asunto || '', vars);
  const conDiseno = plantilla && renderizar(plantilla.diseno, { asunto, vars, pie: pieDeCampana(ctx.empresa.nombre, `${urlPublica()}/baja/prueba`) });
  try {
    await enviarCorreo(descifrar<CredencialesCorreo>(c.canal.credenciales), {
      de: c.canal.identificador,
      nombreRemitente: ctx.empresa.nombre,
      para,
      asunto: `[Prueba] ${asunto}`,
      texto: conDiseno ? conDiseno.texto : rellenar(c.texto, vars) + pieDeBaja(ctx.empresa.nombre, `${urlPublica()}/baja/prueba`),
      html: conDiseno ? conDiseno.html : undefined,
    });
  } catch (e) {
    return { error: `No se envió: ${e instanceof Error ? e.message : 'error del servidor de correo'}` };
  }
  return { ok: `Te enviamos la prueba a ${para}.` };
}

// --- Confirmar, programar, cancelar -------------------------------------------------

/**
 * Fija la lista de destinatarios y deja la campaña lista para salir ahora o
 * a la hora indicada. Los destinatarios se eligen con el alcance de quien la
 * confirma: nadie envía a contactos que no puede ver.
 */
export async function confirmarCampana(ctx: Contexto, id: string, cuando: Date | null): Promise<Estado> {
  const sinPermiso = exigirPermiso(ctx);
  if (sinPermiso) return { error: sinPermiso };
  if (!ctx.correoVerificado) return { error: 'Antes de enviar campañas, confirma tu correo con el enlace que te enviamos.' };
  if (cuando && cuando.getTime() < Date.now() - 60_000) return { error: 'La fecha programada ya pasó.' };

  const r = await enEmpresa(ctx, async (tx) => {
    const c = await tx.campana.findUnique({ where: { id }, include: { canal: { select: { tipo: true, activo: true, nombre: true } } } });
    if (!c || c.estado !== 'BORRADOR') return { error: 'Esta campaña ya no está en borrador.' };
    if (!c.canal.activo) return { error: `El canal ${c.canal.nombre} está desactivado.` };
    const tipo = tipoDe(c.canal.tipo);
    const errores = contenido(c, tipo);
    if (errores.length) return { error: errores.join(' ') };

    // Correo con diseño: se fija una copia, así editar la plantilla no cambia lo que sale.
    let diseno: object | null = null;
    let asunto = c.asunto;
    if (tipo === 'CORREO' && c.plantillaCorreoId) {
      const p = await disenoDePlantilla(tx, c.plantillaCorreoId);
      if (!p) return { error: 'El correo con diseño ya no existe: elige otro.' };
      const malos = revisarDiseno(p.diseno);
      if (malos.length) return { error: `Revisa el correo con diseño: ${malos.join(' ')}` };
      diseno = p.diseno;
      asunto = c.asunto || p.asunto || null;
      if (!asunto) return { error: 'Escribe el asunto del correo.' };
    }

    const audiencia = elegirDestinatarios(tipo, await candidatos(ctx, tx, leerSegmento(c.segmento)));
    if (!audiencia.incluidos.length) return { error: 'La campaña no llega a ningún contacto: revisa el segmento.' };
    if (ctx.suscripcion.estado === 'PRUEBA' && audiencia.incluidos.length > TOPE_EN_PRUEBA) {
      return {
        error: `Durante la prueba gratis una campaña llega hasta ${TOPE_EN_PRUEBA} contactos (esta llegaría a ${audiencia.incluidos.length}). Elige un plan o achica el segmento.`,
      };
    }

    await tx.destinatarioCampana.createMany({
      data: audiencia.incluidos.map((d) => ({ empresaId: ctx.empresaId, campanaId: id, contactoId: d.contactoId, direccion: d.direccion })),
    });
    await tx.campana.update({
      where: { id },
      data: { estado: 'PROGRAMADA', programadaPara: cuando ?? new Date(), asunto, ...(diseno ? { diseno } : {}) },
    });
    await auditar(ctx, tx, cuando ? 'PROGRAMAR' : 'ENVIAR', 'Campana', id, `${audiencia.incluidos.length} destinatarios`);
    return { ok: cuando ? `Programada para ${audiencia.incluidos.length} contactos.` : `Enviando a ${audiencia.incluidos.length} contactos.` };
  });
  if (r.ok && !cuando) programarProceso();
  return r;
}

/** Detiene lo que falta por enviar. Lo enviado, enviado está. */
export async function cancelarCampana(ctx: Contexto, id: string): Promise<boolean> {
  if (exigirPermiso(ctx)) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.campana.updateMany({
      where: { id, estado: { in: ['PROGRAMADA', 'ENVIANDO'] } },
      data: { estado: 'CANCELADA', terminadaEn: new Date() },
    });
    if (!r.count) return false;
    await tx.destinatarioCampana.updateMany({ where: { campanaId: id, estado: 'PENDIENTE' }, data: { estado: 'OMITIDO', motivo: 'Campaña cancelada' } });
    await auditar(ctx, tx, 'CANCELAR', 'Campana', id);
    return true;
  });
}

/** Copia como borrador nuevo (para repetirla o corregirla). */
export async function duplicarCampana(ctx: Contexto, id: string): Promise<string | null> {
  if (exigirPermiso(ctx)) return null;
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.campana.findUnique({ where: { id } });
    if (!c) return null;
    const nueva = await tx.campana.create({
      data: {
        empresaId: ctx.empresaId,
        nombre: `${c.nombre} (copia)`.slice(0, 120),
        canalId: c.canalId,
        asunto: c.asunto,
        texto: c.texto,
        plantilla: c.plantilla,
        idioma: c.idioma,
        parametros: c.parametros,
        plantillaCorreoId: c.plantillaCorreoId,
        segmento: c.segmento as object,
        autorId: ctx.membresiaId,
      },
      select: { id: true },
    });
    return nueva.id;
  });
}

// --- Envío en segundo plano --------------------------------------------------------

function programarProceso() {
  const correr = () => procesarCampanas().catch((e) => console.error('[campanas]', e));
  import('next/server')
    .then(({ after }) => {
      try {
        after(correr);
      } catch {
        void correr();
      }
    })
    .catch(() => void correr());
}

let procesando: Promise<number> | null = null;

/**
 * Envía el siguiente lote de cada campaña que toca. La llaman el proceso del
 * servidor (src/instrumentacion-node.ts) y el cron de /api/automatizaciones.
 */
export function procesarCampanas(): Promise<number> {
  procesando ??= vuelta().finally(() => {
    procesando = null;
  });
  return procesando;
}

async function vuelta(): Promise<number> {
  const ahora = new Date();
  const libres = { OR: [{ tomadaHasta: null }, { tomadaHasta: { lt: ahora } }] };
  const tocan = await comoSistema((tx) =>
    tx.campana.findMany({
      where: { estado: { in: ['PROGRAMADA', 'ENVIANDO'] }, programadaPara: { lte: ahora }, ...libres },
      select: { id: true, empresaId: true },
      orderBy: { programadaPara: 'asc' },
      take: 20,
    }),
  );
  let enviados = 0;
  for (const t of tocan) {
    const tomada = await comoSistema((tx) =>
      tx.campana.updateMany({ where: { id: t.id, ...libres }, data: { tomadaHasta: new Date(Date.now() + TOMA_MS) } }),
    );
    if (tomada.count !== 1) continue;
    try {
      enviados += await enviarLote(t.empresaId, t.id);
    } catch (e) {
      console.error('[campanas] lote', t.id, e);
    } finally {
      await comoSistema((tx) => tx.campana.update({ where: { id: t.id }, data: { tomadaHasta: null } }));
    }
  }
  return enviados;
}

async function enviarLote(empresaId: string, campanaId: string): Promise<number> {
  // Cuenta bloqueada o plan sin campañas: se pospone, no se pierde.
  if (!(await comoEmpresa(empresaId, empresaAlDia)).automatizaciones) return 0;

  const lote = Math.max(1, Number(process.env.CAMPANAS_LOTE) || LOTE_POR_OMISION);
  const c = await comoEmpresa(empresaId, async (tx) => {
    const campana = await tx.campana.findUnique({
      where: { id: campanaId },
      include: { canal: { select: { tipo: true, activo: true } }, empresa: { select: { nombre: true } } },
    });
    if (!campana || !['PROGRAMADA', 'ENVIANDO'].includes(campana.estado)) return null;
    if (campana.estado === 'PROGRAMADA') {
      await tx.campana.update({ where: { id: campanaId }, data: { estado: 'ENVIANDO', iniciadaEn: new Date() } });
    }
    const pendientes = await tx.destinatarioCampana.findMany({
      where: { campanaId, estado: 'PENDIENTE' },
      take: lote,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        direccion: true,
        contacto: {
          select: {
            id: true,
            nombres: true,
            apellidos: true,
            bajaCorreoEn: true,
            bajaWhatsappEn: true,
            propietario: { select: { usuario: { select: { nombre: true } } } },
          },
        },
      },
    });
    return { campana, pendientes };
  });
  if (!c) return 0;
  const { campana, pendientes } = c;
  const tipo = tipoDe(campana.canal.tipo);

  if (!pendientes.length) {
    await comoEmpresa(empresaId, (tx) =>
      tx.campana.update({ where: { id: campanaId }, data: { estado: 'ENVIADA', terminadaEn: new Date() } }),
    );
    return 0;
  }

  let enviados = 0;
  for (const d of pendientes) {
    const marcar = (data: { estado: string; motivo?: string | null; enviadoEn?: Date; mensajeId?: string; conversacionId?: string }) =>
      comoEmpresa(empresaId, (tx) => tx.destinatarioCampana.update({ where: { id: d.id }, data }));

    if (!campana.canal.activo) {
      await marcar({ estado: 'OMITIDO', motivo: 'El canal está desactivado' });
      continue;
    }
    // Pudo darse de baja entre que se confirmó la campaña y ahora.
    if (estaDeBaja(tipo, d.contacto)) {
      await marcar({ estado: 'OMITIDO', motivo: 'Se dio de baja' });
      continue;
    }
    const vars = {
      nombre: d.contacto.nombres,
      apellidos: d.contacto.apellidos,
      nombre_completo: `${d.contacto.nombres} ${d.contacto.apellidos}`.trim(),
      empresa: campana.empresa.nombre,
      responsable: d.contacto.propietario?.usuario.nombre ?? campana.empresa.nombre,
    };
    const urlBaja = `${urlPublica()}/baja/${tokenDeBaja(d.id, secretoBaja())}`;
    const asunto = rellenar(campana.asunto ?? '', vars);
    const conDiseno =
      tipo === 'CORREO' && campana.diseno
        ? renderizar(leerDiseno(campana.diseno), { asunto, vars, pie: pieDeCampana(campana.empresa.nombre, urlBaja) })
        : null;
    const cuerpo = conDiseno
      ? conDiseno.texto
      : tipo === 'CORREO'
        ? rellenar(campana.texto, vars) + pieDeBaja(campana.empresa.nombre, urlBaja)
        : rellenar(campana.texto, vars);

    const r = await enviarAutomatico(
      empresaId,
      {
        contactoId: d.contacto.id,
        canalId: campana.canalId,
        texto: cuerpo,
        html: conDiseno?.html,
        asunto,
        plantilla: campana.plantilla ?? '',
        idioma: campana.idioma,
      },
      {
        masivo: true,
        direccion: d.direccion,
        siemprePlantilla: tipo === 'WHATSAPP',
        parametros: campana.parametros.map((p) => (vars as Record<string, string>)[p] ?? ''),
        cabeceras:
          tipo === 'CORREO'
            ? {
                'List-Unsubscribe': `<${urlPublica()}/api/baja/${tokenDeBaja(d.id, secretoBaja())}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              }
            : undefined,
      },
    );
    await marcar(
      r.ok
        ? { estado: 'ENVIADO', motivo: null, enviadoEn: new Date(), mensajeId: r.mensajeId, conversacionId: r.conversacionId }
        : {
            estado: 'FALLIDO',
            motivo: r.error.slice(0, 300),
            enviadoEn: new Date(),
            ...(r.mensajeId ? { mensajeId: r.mensajeId } : {}),
            ...(r.conversacionId ? { conversacionId: r.conversacionId } : {}),
          },
    );
    if (r.ok) enviados++;
  }
  return enviados;
}

// --- Bajas desde el enlace del correo ----------------------------------------------

/** Qué muestra la página de baja. null si el enlace no es válido. */
export async function leerBaja(token: string): Promise<{ empresa: string; direccion: string; yaDeBaja: boolean } | null> {
  const id = leerTokenDeBaja(token, secretoBaja());
  if (!id) return null;
  return comoSistema(async (tx) => {
    const d = await tx.destinatarioCampana.findUnique({
      where: { id },
      select: { direccion: true, empresa: { select: { nombre: true } }, contacto: { select: { bajaCorreoEn: true } } },
    });
    if (!d) return null;
    return { empresa: d.empresa.nombre, direccion: ocultar(d.direccion), yaDeBaja: !!d.contacto.bajaCorreoEn };
  });
}

/** Da de baja del correo al contacto del enlace. Idempotente. */
export async function darDeBaja(token: string): Promise<boolean> {
  const id = leerTokenDeBaja(token, secretoBaja());
  if (!id) return false;
  const d = await comoSistema((tx) =>
    tx.destinatarioCampana.findUnique({ where: { id }, select: { empresaId: true, contactoId: true } }),
  );
  if (!d) return false;
  await comoEmpresa(d.empresaId, async (tx) => {
    const ahora = new Date();
    const c = await tx.contacto.findUnique({ where: { id: d.contactoId }, select: { bajaCorreoEn: true } });
    if (!c) return;
    await tx.destinatarioCampana.updateMany({ where: { id, bajaEn: null }, data: { bajaEn: ahora } });
    if (c.bajaCorreoEn) return;
    await tx.contacto.update({ where: { id: d.contactoId }, data: { bajaCorreoEn: ahora } });
    await registrarEvento({ empresaId: d.empresaId, membresiaId: null }, tx, {
      contactoId: d.contactoId,
      titulo: 'Pidió no recibir campañas por correo',
      detalle: 'Desde el enlace de baja de una campaña',
    });
  });
  return true;
}

/** a****@dominio.com: lo justo para que la persona reconozca su correo. */
function ocultar(direccion: string): string {
  const [usuario, dominio] = direccion.split('@');
  if (!dominio) return direccion.length > 4 ? `${'•'.repeat(direccion.length - 4)}${direccion.slice(-4)}` : direccion;
  return `${usuario.slice(0, 1)}${'•'.repeat(Math.max(1, usuario.length - 1))}@${dominio}`;
}

// --- Desde la ficha del contacto ------------------------------------------------------

/** Volver a recibir campañas por un canal (solo si la persona lo pidió). */
export async function quitarBaja(ctx: Contexto, contactoId: string, tipo: 'CORREO' | 'WHATSAPP'): Promise<boolean> {
  if (!puede(ctx, 'CAMPANAS')) return false;
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.contacto.findFirst({ where: { id: contactoId, ...(await filtroResponsable(ctx, tx)) }, select: { id: true } });
    if (!c) return false;
    await tx.contacto.update({ where: { id: contactoId }, data: tipo === 'CORREO' ? { bajaCorreoEn: null } : { bajaWhatsappEn: null } });
    await auditar(ctx, tx, 'QUITAR_BAJA', 'Contacto', contactoId, tipo);
    return true;
  });
}
