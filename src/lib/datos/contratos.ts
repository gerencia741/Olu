import 'server-only';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, numero as aNumero, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { iniciarConversacion } from './conversaciones.ts';
import { urlPublica } from './cobros.ts';
import { dineroExacto } from '../formato.ts';
import { diaLocal, localAUtc } from '@/nucleo/fechas.ts';
import { leerLineas, numeroVisible, totales, aMonto } from '@/cobros/reglas.ts';
import {
  fechaEnLetras,
  huellaContrato,
  LIMITES,
  numeroContrato,
  PLANTILLA_EJEMPLO,
  rellenarContrato,
  valorDeCampo,
  variablesSinLlenar,
} from '@/contratos/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Contratos: el equipo los arma (desde una plantilla o en blanco), los manda y
// el cliente los firma en /firmar/<token> (src/lib/datos/contratos-publico.ts).
// Cada quien ve los de los contactos a su alcance.

export function enlaceContrato(token: string): string {
  return `${urlPublica()}/firmar/${token}`;
}

function sinPermiso(ctx: Contexto): string | null {
  return puede(ctx, 'CONTRATOS') ? null : 'No tienes permiso para hacer contratos.';
}

async function alcance(ctx: Contexto, tx: Tx) {
  return { contacto: await filtroResponsable(ctx, tx) };
}

const textoLargo = (datos: FormData, llave: string, max: number) =>
  String(datos.get(llave) ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);

// --- Plantillas --------------------------------------------------------------------------

export async function listarPlantillas(ctx: Contexto) {
  return enEmpresa(ctx, (tx) =>
    tx.plantillaContrato.findMany({
      select: { id: true, nombre: true, titulo: true, activo: true, diasParaFirmar: true, actualizadoEn: true, _count: { select: { contratos: true } } },
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    }),
  );
}

export async function cargarPlantilla(ctx: Contexto, id: string) {
  return enEmpresa(ctx, (tx) => tx.plantillaContrato.findUnique({ where: { id } }));
}

/** Para una plantilla nueva: el ejemplo, listo para adaptar. */
export function plantillaNueva() {
  return { id: '', nombre: '', titulo: PLANTILLA_EJEMPLO.titulo, cuerpo: PLANTILLA_EJEMPLO.cuerpo, diasParaFirmar: 15 as number | null, activo: true };
}

export async function guardarPlantilla(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const nombre = texto(datos, 'nombre').slice(0, 120);
  const titulo = texto(datos, 'titulo').slice(0, LIMITES.titulo);
  const cuerpo = textoLargo(datos, 'cuerpo', LIMITES.cuerpo);
  const diasTexto = texto(datos, 'diasParaFirmar');
  const dias = diasTexto ? Number(diasTexto) : null;
  if (!nombre) return { error: 'Ponle un nombre a la plantilla.' };
  if (!cuerpo) return { error: 'Escribe el texto del contrato.' };
  if (dias !== null && (!Number.isInteger(dias) || dias < 1 || dias > 365)) return { error: 'Los días para firmar van de 1 a 365 (o déjalo vacío).' };
  const data = { nombre, titulo, cuerpo, diasParaFirmar: dias, activo: datos.get('activo') !== null || !id };
  return enEmpresa(ctx, async (tx) => {
    if (id) {
      const r = await tx.plantillaContrato.updateMany({ where: { id }, data });
      if (!r.count) return { error: 'La plantilla no existe.' };
      await auditar(ctx, tx, 'EDITAR', 'PlantillaContrato', id, nombre);
      return { ok: 'Guardada.', id };
    }
    const p = await tx.plantillaContrato.create({ data: { ...data, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'CREAR', 'PlantillaContrato', p.id, nombre);
    return { ok: 'Guardada.', id: p.id };
  });
}

/** Los contratos que salieron de ella conservan su texto. */
export async function eliminarPlantilla(ctx: Contexto, id: string): Promise<boolean> {
  if (sinPermiso(ctx)) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.plantillaContrato.deleteMany({ where: { id } });
    if (r.count) await auditar(ctx, tx, 'ELIMINAR', 'PlantillaContrato', id);
    return r.count > 0;
  });
}

// --- Lectura ------------------------------------------------------------------------------

export async function listarContratos(ctx: Contexto, f: { estado?: string }) {
  return enEmpresa(ctx, async (tx) => {
    const base = await alcance(ctx, tx);
    const [filas, resumen] = await Promise.all([
      tx.contrato.findMany({
        where: { ...base, ...(f.estado ? { estado: f.estado } : {}) },
        select: {
          id: true,
          numero: true,
          titulo: true,
          estado: true,
          enviadoEn: true,
          vistoEn: true,
          firmadoEn: true,
          rechazadoEn: true,
          anuladoEn: true,
          venceEn: true,
          creadoEn: true,
          contacto: { select: { id: true, nombres: true, apellidos: true } },
        },
        orderBy: { numero: 'desc' },
        take: 300,
      }),
      tx.contrato.groupBy({ by: ['estado'], where: base, _count: true }),
    ]);
    return {
      filas: filas.map((c) => ({ ...c, numeroVisible: numeroContrato(c.numero) })),
      resumen: Object.fromEntries(resumen.map((r) => [r.estado, r._count])) as Record<string, number>,
    };
  });
}

/** Lo que necesita la pantalla de contrato nuevo. */
export async function datosNuevoContrato(ctx: Contexto, previo: { contactoId?: string; oportunidadId?: string; cotizacionId?: string }) {
  return enEmpresa(ctx, async (tx) => {
    const filtro = await filtroResponsable(ctx, tx);
    let contactoId = previo.contactoId ?? '';
    let oportunidadId = previo.oportunidadId ?? '';
    let cotizacionId = '';
    if (previo.cotizacionId) {
      const c = await tx.documentoCobro.findFirst({ where: { id: previo.cotizacionId, tipo: 'COTIZACION', contacto: filtro }, select: { id: true, contactoId: true, oportunidadId: true } });
      if (c) {
        contactoId = c.contactoId;
        cotizacionId = c.id;
        oportunidadId = c.oportunidadId ?? oportunidadId;
      }
    }
    if (oportunidadId && !contactoId) {
      const o = await tx.oportunidad.findFirst({ where: { id: oportunidadId, ...filtro }, select: { contactoId: true } });
      contactoId = o?.contactoId ?? '';
    }
    const [contactos, plantillas, oportunidades, cotizaciones] = await Promise.all([
      tx.contacto.findMany({ where: filtro, select: { id: true, nombres: true, apellidos: true }, orderBy: [{ nombres: 'asc' }, { apellidos: 'asc' }], take: 2000 }),
      tx.plantillaContrato.findMany({ where: { activo: true }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
      contactoId ? tx.oportunidad.findMany({ where: { contactoId, ...filtro }, select: { id: true, titulo: true }, orderBy: { creadoEn: 'desc' }, take: 50 }) : [],
      contactoId
        ? tx.documentoCobro.findMany({
            where: { contactoId, tipo: 'COTIZACION', estado: { not: 'BORRADOR' }, contacto: filtro },
            select: { id: true, numero: true, titulo: true, estado: true },
            orderBy: { numero: 'desc' },
            take: 30,
          })
        : [],
    ]);
    return {
      contactos: contactos.map((c) => ({ id: c.id, nombre: `${c.nombres} ${c.apellidos}`.trim() })),
      plantillas,
      oportunidades,
      cotizaciones: cotizaciones.map((c) => ({ id: c.id, nombre: `${numeroVisible('COTIZACION', c.numero)}${c.titulo ? ` · ${c.titulo}` : ''}` })),
      inicial: { contactoId, oportunidadId, cotizacionId },
    };
  });
}

/** Los valores de las {{variables}} para un contacto (y su oportunidad y cotización). */
async function variablesPara(ctx: Contexto, tx: Tx, contactoId: string, oportunidadId: string | null, cotizacionId: string | null) {
  const c = await tx.contacto.findUnique({
    where: { id: contactoId },
    select: {
      nombres: true,
      apellidos: true,
      email: true,
      telefono: true,
      campos: true,
      compania: { select: { nombre: true } },
      propietario: { select: { usuario: { select: { nombre: true } } } },
    },
  });
  if (!c) return {};
  const datos: Record<string, string | null> = {
    nombre: c.nombres,
    apellidos: c.apellidos,
    nombre_completo: `${c.nombres} ${c.apellidos}`.trim(),
    correo: c.email,
    telefono: c.telefono,
    compania: c.compania?.nombre ?? null,
    empresa: ctx.empresa.nombre,
    responsable: c.propietario?.usuario.nombre ?? null,
    fecha: fechaEnLetras(diaLocal(new Date(), ctx.empresa.zonaHoraria)),
  };
  // Campos personalizados: {{campo.clave}}. Los sensibles, solo si quien arma el contrato puede verlos.
  const valores = (c.campos && typeof c.campos === 'object' ? c.campos : {}) as Record<string, unknown>;
  for (const d of await definicionesVisibles(ctx, tx, 'CONTACTO')) datos[`campo.${d.clave}`] = valorDeCampo(valores[d.clave], d.tipo);
  if (oportunidadId) {
    const o = await tx.oportunidad.findUnique({ where: { id: oportunidadId }, select: { titulo: true, valor: true } });
    if (o) {
      datos.oportunidad = o.titulo;
      datos.valor = aNumero(o.valor) > 0 ? dineroExacto(aNumero(o.valor), ctx.empresa.moneda) : null;
    }
  }
  if (cotizacionId) {
    const q = await tx.documentoCobro.findUnique({ where: { id: cotizacionId }, select: { numero: true, total: true, moneda: true, lineas: true } });
    if (q) {
      const lineas = leerLineas(q.lineas);
      const t = totales(lineas);
      datos.cotizacion_numero = numeroVisible('COTIZACION', q.numero);
      datos.cotizacion_total = dineroExacto(aMonto(t.total), q.moneda);
      datos.cotizacion_detalle = lineas.map((l) => `- ${l.descripcion}${l.cantidad !== 1 ? ` (${l.cantidad})` : ''}`).join('\n') || null;
    }
  }
  return datos;
}

/** Variables disponibles para el contacto, para la ayuda del editor. */
export async function camposParaVariables(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => (await definicionesVisibles(ctx, tx, 'CONTACTO')).map((d) => ({ clave: `campo.${d.clave}`, etiqueta: d.etiqueta })));
}

export async function cargarContrato(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.contrato.findFirst({
      where: { id, ...(await alcance(ctx, tx)) },
      include: {
        contacto: { select: { id: true, nombres: true, apellidos: true, email: true } },
        oportunidad: { select: { id: true, titulo: true } },
        cotizacion: { select: { id: true, numero: true } },
        plantilla: { select: { id: true, nombre: true } },
        autor: { select: { usuario: { select: { nombre: true } } } },
      },
    });
    if (!c) return null;
    const canales = await tx.canal.findMany({ where: { activo: true }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } });
    return {
      ...c,
      numeroVisible: numeroContrato(c.numero),
      enlace: enlaceContrato(c.token),
      autor: c.autor?.usuario.nombre ?? null,
      faltan: variablesSinLlenar(`${c.titulo}\n${c.cuerpo}`),
      canales,
    };
  });
}

export type VistaContrato = NonNullable<Awaited<ReturnType<typeof cargarContrato>>>;

export async function contratosDeContacto(ctx: Contexto, contactoId: string) {
  if (!puede(ctx, 'CONTRATOS')) return null;
  return enEmpresa(ctx, async (tx) => {
    const cs = await tx.contrato.findMany({
      where: { contactoId, ...(await alcance(ctx, tx)) },
      select: { id: true, numero: true, titulo: true, estado: true, firmadoEn: true },
      orderBy: { creadoEn: 'desc' },
      take: 20,
    });
    return cs.map((c) => ({ ...c, numeroVisible: numeroContrato(c.numero) }));
  });
}

// --- Crear y editar ------------------------------------------------------------------------

async function crearConNumero(tx: Tx, empresaId: string, data: Omit<Prisma.ContratoUncheckedCreateInput, 'numero' | 'empresaId' | 'token'>) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contratos:${empresaId}`}))`;
  const ultimo = await tx.contrato.aggregate({ _max: { numero: true } });
  return tx.contrato.create({
    data: { ...data, empresaId, numero: (ultimo._max.numero ?? 0) + 1, token: randomBytes(24).toString('base64url') },
    select: { id: true, numero: true },
  });
}

/** Crea el borrador: el texto de la plantilla con las variables ya llenas. */
export async function crearContrato(ctx: Contexto, datos: FormData): Promise<Estado & { id?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const contactoId = texto(datos, 'contactoId');
  const plantillaId = texto(datos, 'plantillaId');
  return enEmpresa(ctx, async (tx) => {
    const contacto = await tx.contacto.findUnique({ where: { id: contactoId }, select: { id: true, propietarioId: true } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Elige un contacto.' };
    let oportunidadId: string | null = texto(datos, 'oportunidadId') || null;
    if (oportunidadId && !(await tx.oportunidad.count({ where: { id: oportunidadId, contactoId } }))) return { error: 'Esa oportunidad no es de este contacto.' };
    const cotizacionId = texto(datos, 'cotizacionId') || null;
    if (cotizacionId) {
      const q = await tx.documentoCobro.findFirst({ where: { id: cotizacionId, contactoId, tipo: 'COTIZACION' }, select: { oportunidadId: true } });
      if (!q) return { error: 'Esa cotización no es de este contacto.' };
      oportunidadId ??= q.oportunidadId;
    }
    const plantilla = plantillaId ? await tx.plantillaContrato.findUnique({ where: { id: plantillaId } }) : null;
    if (plantillaId && !plantilla) return { error: 'La plantilla ya no existe.' };
    const valores = await variablesPara(ctx, tx, contactoId, oportunidadId, cotizacionId);
    const titulo = rellenarContrato(plantilla?.titulo || 'Contrato', valores).slice(0, LIMITES.titulo);
    const cuerpo = plantilla ? rellenarContrato(plantilla.cuerpo, valores).slice(0, LIMITES.cuerpo) : '';
    const nuevo = await crearConNumero(tx, ctx.empresaId, {
      contactoId,
      oportunidadId,
      cotizacionId,
      plantillaId: plantilla?.id ?? null,
      titulo,
      cuerpo,
      // El plazo de la plantilla corre desde que se manda (ver emitirContrato).
      autorId: ctx.membresiaId,
    });
    await auditar(ctx, tx, 'CREAR', 'Contrato', nuevo.id, numeroContrato(nuevo.numero));
    return { ok: 'Creado.', id: nuevo.id };
  });
}

async function contratoAlcance(ctx: Contexto, tx: Tx, id: string) {
  return tx.contrato.findFirst({ where: { id, ...(await alcance(ctx, tx)) } });
}

export async function guardarContrato(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const titulo = texto(datos, 'titulo').slice(0, LIMITES.titulo);
  const cuerpo = textoLargo(datos, 'cuerpo', LIMITES.cuerpo);
  const venceTexto = texto(datos, 'venceEn');
  if (!titulo) return { error: 'Ponle un título.' };
  if (!cuerpo) return { error: 'Escribe el texto del contrato.' };
  // Vence al terminar ese día, en la zona de la empresa.
  const venceEn = venceTexto ? localAUtc(`${venceTexto}T23:59`, ctx.empresa.zonaHoraria) : null;
  if (venceTexto && (!venceEn || venceEn.getTime() < Date.now())) return { error: 'La fecha límite para firmar tiene que ser futura.' };
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.contrato.updateMany({ where: { id, estado: 'BORRADOR', ...(await alcance(ctx, tx)) }, data: { titulo, cuerpo, venceEn } });
    if (!r.count) return { error: 'Solo se puede editar un borrador.' };
    return { ok: 'Guardado.' };
  });
}

/** Deja el contrato listo para firmar: el texto ya no cambia y se guarda su huella. */
export async function emitirContrato(ctx: Contexto, id: string): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  return enEmpresa(ctx, async (tx) => {
    const c = await contratoAlcance(ctx, tx, id);
    if (!c) return { error: 'No existe.' };
    if (c.estado !== 'BORRADOR') return { ok: 'Ya estaba listo.' };
    if (!c.cuerpo.trim()) return { error: 'El contrato no tiene texto.' };
    const faltan = variablesSinLlenar(`${c.titulo}\n${c.cuerpo}`);
    if (faltan.length) return { error: `Quedan datos sin llenar: ${faltan.join(', ')}. Edítalo y escríbelos a mano.` };
    let venceEn = c.venceEn;
    if (!venceEn && c.plantillaId) {
      const p = await tx.plantillaContrato.findUnique({ where: { id: c.plantillaId }, select: { diasParaFirmar: true } });
      if (p?.diasParaFirmar) venceEn = new Date(Date.now() + p.diasParaFirmar * 86_400_000);
    }
    await tx.contrato.update({ where: { id }, data: { estado: 'ENVIADO', huella: huellaContrato(c.titulo, c.cuerpo), enviadoEn: new Date(), venceEn } });
    await registrarEvento(ctx, tx, { contactoId: c.contactoId, oportunidadId: c.oportunidadId, titulo: `Contrato ${numeroContrato(c.numero)} listo para firmar: ${c.titulo}` });
    return { ok: 'Listo para firmar. Mándale el enlace.' };
  });
}

/** Manda el enlace por un canal (abre o sigue la conversación con el contacto). */
export async function enviarContrato(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const c = await enEmpresa(ctx, async (tx) => contratoAlcance(ctx, tx, id));
  if (!c) return { error: 'No existe.' };
  if (c.estado === 'BORRADOR') {
    const r = await emitirContrato(ctx, id);
    if (r.error) return r;
  } else if (c.estado !== 'ENVIADO') return { error: 'Este contrato ya no está para firmar.' };
  const mensaje = String(datos.get('texto') ?? '').trim();
  if (!mensaje.includes('/firmar/')) return { error: 'Deja el enlace en el mensaje: es lo que el cliente abre para firmar.' };
  const envio = new FormData();
  envio.set('canalId', texto(datos, 'canalId'));
  envio.set('texto', mensaje);
  envio.set('asunto', `${c.titulo} (${numeroContrato(c.numero)}) de ${ctx.empresa.nombre}`);
  const r = await iniciarConversacion(ctx, c.contactoId, envio);
  if (r.error) return { error: r.error };
  await enEmpresa(ctx, (tx) => tx.contrato.update({ where: { id }, data: { enviadoEn: new Date() } }));
  return { ok: 'Enviado. La respuesta del cliente llega a Conversaciones.' };
}

/** Un contrato por firmar deja de valer: el enlace ya no permite firmarlo. */
export async function anularContrato(ctx: Contexto, id: string): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  return enEmpresa(ctx, async (tx) => {
    const c = await contratoAlcance(ctx, tx, id);
    if (!c) return { error: 'No existe.' };
    const r = await tx.contrato.updateMany({ where: { id, estado: 'ENVIADO' }, data: { estado: 'ANULADO', anuladoEn: new Date() } });
    if (!r.count) return { error: 'Solo se anula un contrato que está por firmar.' };
    await auditar(ctx, tx, 'ANULAR', 'Contrato', id, numeroContrato(c.numero));
    await registrarEvento(ctx, tx, { contactoId: c.contactoId, oportunidadId: c.oportunidadId, titulo: `Contrato ${numeroContrato(c.numero)} anulado` });
    return { ok: 'Anulado. El enlace ya no permite firmarlo.' };
  });
}

/** Copia como borrador (para corregir uno rechazado o anulado, o reutilizarlo). */
export async function duplicarContrato(ctx: Contexto, id: string): Promise<string | null> {
  if (sinPermiso(ctx)) return null;
  return enEmpresa(ctx, async (tx) => {
    const c = await contratoAlcance(ctx, tx, id);
    if (!c) return null;
    const nuevo = await crearConNumero(tx, ctx.empresaId, {
      contactoId: c.contactoId,
      oportunidadId: c.oportunidadId,
      cotizacionId: c.cotizacionId,
      plantillaId: c.plantillaId,
      titulo: c.titulo,
      cuerpo: c.cuerpo,
      autorId: ctx.membresiaId,
    });
    await auditar(ctx, tx, 'CREAR', 'Contrato', nuevo.id, `${numeroContrato(nuevo.numero)} copia de ${numeroContrato(c.numero)}`);
    return nuevo.id;
  });
}

export async function eliminarBorradorContrato(ctx: Contexto, id: string): Promise<boolean> {
  if (sinPermiso(ctx)) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.contrato.deleteMany({ where: { id, estado: 'BORRADOR', ...(await alcance(ctx, tx)) } });
    if (r.count) await auditar(ctx, tx, 'ELIMINAR', 'Contrato', id);
    return r.count > 0;
  });
}
