import 'server-only';
import { comoEmpresa, type Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, responsablesAsignables, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { contactoDesdeAfuera, empresaPorSlug, leerPersona, revisarEnvio } from './publico.ts';
import { llevarAlCalendario, ocupadosExternos } from './calendarios-conectados.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import {
  elegirPersona,
  esEstadoCita,
  espaciosDelDia,
  espaciosDesde,
  esSlug,
  HORARIO,
  leerHorario,
  slugDesde,
  sumarDias,
  type EstadoCita,
  type Horario,
  type Ocupado,
  type ReglasReserva,
} from '@/nucleo/agenda.ts';
import { diaLocal, localAUtc, mostrarFechaHora } from '@/nucleo/fechas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

const ACTIVA = { not: 'CANCELADA' };

// --- Citas en el panel -----------------------------------------------------------

export interface VistaCita {
  id: string;
  titulo: string;
  inicio: Date;
  fin: Date;
  lugar: string | null;
  notas: string | null;
  estado: EstadoCita;
  origen: string;
  contacto: { id: string; nombre: string };
  responsable: string | null;
  calendario: string | null;
}

const INCLUIR = {
  contacto: { select: { id: true, nombres: true, apellidos: true } },
  responsable: { select: { usuario: { select: { nombre: true } } } },
  calendario: { select: { nombre: true } },
} as const;

type FilaCita = Awaited<ReturnType<Tx['cita']['findMany']>>[number] & {
  contacto: { id: string; nombres: string; apellidos: string };
  responsable: { usuario: { nombre: string } } | null;
  calendario: { nombre: string } | null;
};

function aVista(c: FilaCita): VistaCita {
  return {
    id: c.id,
    titulo: c.titulo,
    inicio: c.inicio,
    fin: c.fin,
    lugar: c.lugar,
    notas: c.notas,
    estado: esEstadoCita(c.estado) ? c.estado : 'PROGRAMADA',
    origen: c.origen,
    contacto: { id: c.contacto.id, nombre: `${c.contacto.nombres} ${c.contacto.apellidos}`.trim() },
    responsable: c.responsable?.usuario.nombre ?? null,
    calendario: c.calendario?.nombre ?? null,
  };
}

/** Citas de una semana. "mias": las que atiendo. "equipo": las de quienes alcanza mi rol. */
export async function listarCitas(ctx: Contexto, desde: Date, hasta: Date, de: 'mias' | 'equipo') {
  return enEmpresa(ctx, async (tx) => {
    const quien =
      de === 'mias' || ctx.rol.alcance === 'PROPIO'
        ? { responsableId: ctx.membresiaId }
        : ctx.rol.alcance === 'TODO'
          ? {}
          : { responsableId: (await filtroResponsable(ctx, tx)).propietarioId };
    const filas = await tx.cita.findMany({
      where: { ...quien, inicio: { gte: desde, lt: hasta } },
      include: INCLUIR,
      orderBy: { inicio: 'asc' },
      take: 1000,
    });
    return filas.map(aVista);
  });
}

/** Mis citas de hoy que siguen programadas (para la barra lateral). */
export async function contarCitasHoy(ctx: Contexto): Promise<number> {
  const zona = ctx.empresa.zonaHoraria;
  const hoy = diaLocal(new Date(), zona);
  const desde = localAUtc(`${hoy}T00:00`, zona)!;
  const hasta = localAUtc(`${sumarDias(hoy, 1)}T00:00`, zona)!;
  return enEmpresa(ctx, (tx) =>
    tx.cita.count({ where: { responsableId: ctx.membresiaId, estado: 'PROGRAMADA', inicio: { gte: desde, lt: hasta } } }),
  );
}

export async function citasDeContacto(tx: Tx, contactoId: string): Promise<VistaCita[]> {
  const filas = await tx.cita.findMany({ where: { contactoId }, include: INCLUIR, orderBy: { inicio: 'desc' }, take: 50 });
  return filas.map(aVista);
}

/** Una cita que el usuario puede tocar: la atiende o ve a su contacto. */
async function alcanzable(ctx: Contexto, tx: Tx, id: string) {
  const c = await tx.cita.findUnique({ where: { id }, include: { contacto: { select: { propietarioId: true } } } });
  if (!c) return null;
  if (c.responsableId === ctx.membresiaId) return c;
  return (await alcanzaA(ctx, tx, c.contacto.propietarioId)) ? c : null;
}

async function choque(tx: Tx, responsableId: string, inicio: Date, fin: Date, salvo?: string) {
  return tx.cita.findFirst({
    where: {
      responsableId,
      estado: ACTIVA,
      inicio: { lt: fin },
      fin: { gt: inicio },
      ...(salvo ? { id: { not: salvo } } : {}),
    },
    select: { titulo: true, inicio: true },
  });
}

export async function agendarCita(ctx: Contexto, datos: FormData): Promise<Estado> {
  const zona = ctx.empresa.zonaHoraria;
  const titulo = texto(datos, 'titulo').slice(0, 200);
  if (!titulo) return { error: 'Ponle un título a la cita.' };
  const inicio = localAUtc(texto(datos, 'inicio'), zona);
  if (!inicio || !/T\d{2}:\d{2}$/.test(texto(datos, 'inicio'))) return { error: 'Elige el día y la hora.' };
  const duracion = Math.floor(Number(texto(datos, 'duracion')));
  if (!(duracion >= 5 && duracion <= 600)) return { error: 'La duración va de 5 a 600 minutos.' };
  const fin = new Date(inicio.getTime() + duracion * 60_000);

  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx): Promise<Estado> => {
    const contacto = await tx.contacto.findUnique({ where: { id: texto(datos, 'contactoId') } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Contacto no encontrado.' };
    const pedido = texto(datos, 'responsableId');
    const asignables = await responsablesAsignables(ctx, tx);
    const responsableId = asignables.some((a) => a.id === pedido) ? pedido : ctx.membresiaId;

    const otra = await choque(tx, responsableId, inicio, fin);
    if (otra && texto(datos, 'aunAsi') !== '1') {
      return {
        error: `A esa hora ya hay otra cita: «${otra.titulo}» (${mostrarFechaHora(otra.inicio, zona)}). Marca «Agendar igual» si es a propósito.`,
      };
    }
    const cita = await tx.cita.create({
      data: {
        empresaId: ctx.empresaId,
        contactoId: contacto.id,
        responsableId,
        titulo,
        inicio,
        fin,
        lugar: texto(datos, 'lugar').slice(0, 300) || null,
        notas: texto(datos, 'notas').slice(0, 2000) || null,
        origen: 'EQUIPO',
        porSincronizar: true,
      },
      select: { id: true },
    });
    await registrarEvento(ctx, tx, { contactoId: contacto.id, titulo: `Cita agendada: ${titulo}`, detalle: mostrarFechaHora(inicio, zona) });
    await tx.contacto.update({ where: { id: contacto.id }, data: { actualizadoEn: new Date() } });
    eventos.push({ tipo: 'CITA_AGENDADA', contactoId: contacto.id, citaId: cita.id, calendarioId: null });
    return { ok: `Cita agendada para el ${mostrarFechaHora(inicio, zona)}.` };
  });
  await llevarAlCalendario(ctx.empresaId, eventos.find((e) => e.tipo === 'CITA_AGENDADA')?.citaId);
  await emitir(ctx.empresaId, eventos);
  return r;
}

export async function cambiarEstadoCita(ctx: Contexto, id: string, estado: string): Promise<boolean> {
  if (!esEstadoCita(estado)) return false;
  let cambio = false;
  const r = await enEmpresa(ctx, async (tx) => {
    const c = await alcanzable(ctx, tx, id);
    if (!c || c.estado === estado) return !!c;
    cambio = true;
    await tx.cita.update({ where: { id }, data: { estado, porSincronizar: true } });
    const titulos: Record<EstadoCita, string> = {
      PROGRAMADA: 'Cita reactivada',
      REALIZADA: 'Cita realizada',
      NO_ASISTIO: 'No asistió a la cita',
      CANCELADA: 'Cita cancelada',
    };
    await registrarEvento(ctx, tx, { contactoId: c.contactoId, titulo: `${titulos[estado]}: ${c.titulo}` });
    // Un recordatorio que esperaba esta cita se entera ya (y se detiene si se canceló).
    if (estado === 'CANCELADA' || estado === 'PROGRAMADA') await despertarRecordatorios(tx, id);
    return true;
  });
  if (cambio) await llevarAlCalendario(ctx.empresaId, id);
  return r;
}

export async function reprogramarCita(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const zona = ctx.empresa.zonaHoraria;
  const inicio = localAUtc(texto(datos, 'inicio'), zona);
  if (!inicio || !/T\d{2}:\d{2}$/.test(texto(datos, 'inicio'))) return { error: 'Elige el día y la hora.' };
  const r = await enEmpresa(ctx, async (tx): Promise<Estado> => {
    const c = await alcanzable(ctx, tx, id);
    if (!c) return { error: 'Cita no encontrada.' };
    const fin = new Date(inicio.getTime() + (c.fin.getTime() - c.inicio.getTime()));
    if (c.responsableId) {
      const otra = await choque(tx, c.responsableId, inicio, fin, id);
      if (otra) return { error: `A esa hora ya hay otra cita: «${otra.titulo}».` };
    }
    await tx.cita.update({ where: { id }, data: { inicio, fin, estado: 'PROGRAMADA', porSincronizar: true } });
    await registrarEvento(ctx, tx, {
      contactoId: c.contactoId,
      titulo: `Cita movida: ${c.titulo}`,
      detalle: `De ${mostrarFechaHora(c.inicio, zona)} a ${mostrarFechaHora(inicio, zona)}`,
    });
    await despertarRecordatorios(tx, id);
    return { ok: `Movida al ${mostrarFechaHora(inicio, zona)}.` };
  });
  if (r.ok) await llevarAlCalendario(ctx.empresaId, id);
  return r;
}

/** Las automatizaciones que esperan esta cita vuelven a mirarla ahora (nueva hora o cancelada). */
async function despertarRecordatorios(tx: Tx, citaId: string) {
  await tx.ejecucionAutomatizacion.updateMany({ where: { citaId, estado: 'ESPERANDO' }, data: { proximaEn: new Date() } });
}

// --- Calendarios de reserva (configuración) ------------------------------------------

export async function listarCalendarios(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [lista, empresa, proximas] = await Promise.all([
      tx.calendario.findMany({ orderBy: { creadoEn: 'asc' } }),
      tx.empresa.findUnique({ where: { id: ctx.empresaId }, select: { slug: true } }),
      tx.cita.groupBy({
        by: ['calendarioId'],
        where: { estado: 'PROGRAMADA', inicio: { gte: new Date() } },
        _count: { _all: true },
      }),
    ]);
    return lista.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      slug: c.slug,
      duracionMin: c.duracionMin,
      activo: c.activo,
      personas: c.personas.length,
      proximas: proximas.find((p) => p.calendarioId === c.id)?._count._all ?? 0,
      ruta: `/r/${empresa?.slug}/${c.slug}`,
    }));
  });
}

export async function cargarCalendario(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.calendario.findUnique({ where: { id } });
    if (!c) return null;
    const empresa = await tx.empresa.findUnique({ where: { id: ctx.empresaId }, select: { slug: true } });
    return { ...c, horario: leerHorario(c.horario), ruta: `/r/${empresa?.slug}/${c.slug}` };
  });
}

export async function personasActivas(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) =>
    (
      await tx.membresia.findMany({
        where: { activo: true },
        select: { id: true, usuario: { select: { nombre: true } }, calendarioConectado: { select: { proveedor: true, estado: true, leerOcupados: true } } },
        orderBy: { usuario: { nombre: 'asc' } },
      })
    ).map((m) => {
      const k = m.calendarioConectado;
      // Para avisar en el calendario de reservas qué agendas externas cuentan.
      const calendario = k ? `${k.proveedor === 'GOOGLE' ? 'Google Calendar' : 'Outlook'}${k.estado !== 'CONECTADO' ? ' (hay que volver a conectarlo)' : !k.leerOcupados ? ' (sin leer ocupados)' : ''}` : null;
      return { id: m.id, nombre: m.usuario.nombre, calendario };
    }),
  );
}

function entero(datos: FormData, k: string, min: number, max: number): number | null {
  const n = Number(texto(datos, k));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Horario desde los campos "h<dia>-<tramo>-desde" / "-hasta" del formulario. */
function leerHorarioDeFormulario(datos: FormData): { ok: true; horario: Horario } | { ok: false; error: string } {
  const crudo: Record<string, [string, string][]> = {};
  for (let d = 0; d < 7; d++) {
    if (texto(datos, `h${d}-activo`) !== '1') continue;
    const tramos: [string, string][] = [];
    for (let t = 0; t < 2; t++) {
      const a = texto(datos, `h${d}-${t}-desde`);
      const b = texto(datos, `h${d}-${t}-hasta`);
      if (a || b) tramos.push([a, b]);
    }
    if (tramos.length) crudo[String(d)] = tramos;
  }
  const r = HORARIO.safeParse(crudo);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Revisa el horario.' };
  if (!Object.keys(r.data).length) return { ok: false, error: 'Marca al menos un día de atención.' };
  return { ok: true, horario: r.data };
}

export async function guardarCalendario(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso.' };
  const nombre = texto(datos, 'nombre').slice(0, 120);
  if (!nombre) return { error: 'Ponle un nombre.' };
  const slug = texto(datos, 'slug') || slugDesde(nombre);
  if (!esSlug(slug)) return { error: 'La dirección solo lleva minúsculas, números y guiones.' };
  const duracionMin = entero(datos, 'duracionMin', 5, 480);
  const margenMin = entero(datos, 'margenMin', 0, 120);
  const avisoHoras = entero(datos, 'avisoHoras', 0, 720);
  const diasAdelante = entero(datos, 'diasAdelante', 1, 365);
  if (duracionMin === null) return { error: 'La duración va de 5 a 480 minutos.' };
  if (margenMin === null) return { error: 'El margen va de 0 a 120 minutos.' };
  if (avisoHoras === null) return { error: 'La anticipación va de 0 a 720 horas.' };
  if (diasAdelante === null) return { error: 'Se puede reservar de 1 a 365 días hacia adelante.' };
  const horario = leerHorarioDeFormulario(datos);
  if (!horario.ok) return { error: horario.error };
  const pedidas = [...new Set(datos.getAll('personas').map(String))];
  if (!pedidas.length) return { error: 'Elige quién atiende.' };

  return enEmpresa(ctx, async (tx) => {
    const activas = await tx.membresia.count({ where: { id: { in: pedidas }, activo: true } });
    if (activas !== pedidas.length) return { error: 'Una de las personas no existe o está inactiva.' };
    const repetido = await tx.calendario.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
    if (repetido) return { error: 'Ya hay otro calendario con esa dirección.' };
    const data = {
      nombre,
      slug,
      descripcion: texto(datos, 'descripcion').slice(0, 1000) || null,
      lugar: texto(datos, 'lugar').slice(0, 300) || null,
      duracionMin,
      margenMin,
      avisoHoras,
      diasAdelante,
      personas: pedidas,
      horario: horario.horario,
      activo: texto(datos, 'activo') === '1',
    };
    if (id) {
      const r = await tx.calendario.updateMany({ where: { id }, data });
      if (!r.count) return { error: 'No existe.' };
      await auditar(ctx, tx, 'editar', 'Calendario', id, nombre);
      return { ok: 'Guardado.', id };
    }
    const c = await tx.calendario.create({ data: { ...data, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'crear', 'Calendario', c.id, nombre);
    return { ok: 'Creado.', id: c.id };
  });
}

export async function eliminarCalendario(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'CONFIGURAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.calendario.findUnique({ where: { id }, select: { nombre: true } });
    if (!c) return false;
    // Las citas quedan; solo pierden el vínculo con el calendario.
    await tx.calendario.delete({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Calendario', id, c.nombre);
    return true;
  });
}

// --- Reservas desde afuera ------------------------------------------------------------

function reglasDe(c: { horario: unknown; duracionMin: number; margenMin: number; avisoHoras: number; diasAdelante: number; personas: string[] }, zona: string): ReglasReserva {
  return {
    horario: leerHorario(c.horario),
    zona,
    duracionMin: c.duracionMin,
    margenMin: c.margenMin,
    avisoHoras: c.avisoHoras,
    diasAdelante: c.diasAdelante,
    personas: c.personas,
  };
}

/** Citas de olú más lo ocupado en los calendarios conectados (que se consulta antes, fuera de la transacción). */
async function ocupacion(tx: Tx, personas: string[], desde: Date, hasta: Date, externos: Ocupado[] = []): Promise<Ocupado[]> {
  const filas = await tx.cita.findMany({
    where: { responsableId: { in: personas }, estado: ACTIVA, inicio: { lt: hasta }, fin: { gt: desde } },
    select: { responsableId: true, inicio: true, fin: true },
  });
  return [...filas.map((f) => ({ personaId: f.responsableId!, inicio: f.inicio, fin: f.fin })), ...externos.filter((e) => personas.includes(e.personaId))];
}

/** Quién atiende en un calendario de reservas (para pedir sus ocupados antes de la transacción). */
async function personasDe(empresaId: string, slug: string): Promise<string[]> {
  const c = await comoEmpresa(empresaId, (tx) => tx.calendario.findFirst({ where: { slug, activo: true }, select: { personas: true } }));
  return c?.personas ?? [];
}

const DIAS_VISTA = 7;

/** Lo que muestra la página pública: el calendario y los espacios libres de una semana. */
export async function calendarioPublico(empresaSlug: string, slug: string, desdePedido?: string) {
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return null;
  const hoyPedido = diaLocal(new Date(), empresa.zonaHoraria);
  const desdeExterno = localAUtc(`${desdePedido && /^\d{4}-\d{2}-\d{2}$/.test(desdePedido) && desdePedido > hoyPedido ? desdePedido : hoyPedido}T00:00`, empresa.zonaHoraria)!;
  const externos = await ocupadosExternos(
    empresa.id,
    await personasDe(empresa.id, slug),
    new Date(desdeExterno.getTime() - 86_400_000),
    new Date(desdeExterno.getTime() + (DIAS_VISTA + 1) * 86_400_000),
  );
  return comoEmpresa(empresa.id, async (tx) => {
    const c = await tx.calendario.findFirst({ where: { slug, activo: true } });
    if (!c) return null;
    const personas = await tx.membresia.findMany({ where: { id: { in: c.personas }, activo: true }, select: { id: true } });
    const reglas = { ...reglasDe(c, empresa.zonaHoraria), personas: c.personas.filter((p) => personas.some((x) => x.id === p)) };
    const ahora = new Date();
    const hoy = diaLocal(ahora, empresa.zonaHoraria);
    const ultimo = sumarDias(hoy, c.diasAdelante);
    let desde = desdePedido && /^\d{4}-\d{2}-\d{2}$/.test(desdePedido) ? desdePedido : hoy;
    if (desde < hoy) desde = hoy;
    if (desde > ultimo) desde = ultimo;
    const inicioRango = localAUtc(`${desde}T00:00`, empresa.zonaHoraria)!;
    const finRango = localAUtc(`${sumarDias(desde, DIAS_VISTA)}T00:00`, empresa.zonaHoraria)!;
    const ocupado = await ocupacion(tx, reglas.personas, new Date(inicioRango.getTime() - 86_400_000), new Date(finRango.getTime() + 86_400_000), externos);
    const dias = espaciosDesde(desde, DIAS_VISTA, reglas, ocupado, ahora).map((d) => ({
      dia: d.dia,
      espacios: d.espacios.map((e) => e.inicio.toISOString()),
    }));
    return {
      empresa: { nombre: empresa.nombre, zona: empresa.zonaHoraria },
      calendario: { nombre: c.nombre, descripcion: c.descripcion, duracionMin: c.duracionMin, lugar: c.lugar },
      dias,
      anterior: desde > hoy ? sumarDias(desde, -DIAS_VISTA) : null,
      siguiente: sumarDias(desde, DIAS_VISTA) <= ultimo ? sumarDias(desde, DIAS_VISTA) : null,
    };
  });
}

export type ResultadoReserva = Estado & { confirmada?: { cuando: string; con: string | null; lugar: string | null } };

export async function reservar(empresaSlug: string, slug: string, datos: FormData): Promise<ResultadoReserva> {
  const filtro = await revisarEnvio(datos, `r:${empresaSlug}/${slug}`);
  if (filtro && 'error' in filtro) return filtro;
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return { error: 'Este enlace ya no existe.' };
  const persona = leerPersona(datos);
  if ('error' in persona) return persona;
  if (!persona.email && !persona.telefono) return { error: 'Déjanos tu correo o tu teléfono para confirmarte.' };
  const inicio = new Date(texto(datos, 'inicio'));
  if (Number.isNaN(inicio.getTime())) return { error: 'Elige un horario.' };
  const notas = texto(datos, 'notas').slice(0, 1000) || null;
  const zona = empresa.zonaHoraria;
  if (filtro && 'robot' in filtro) return { ok: 'Listo.', confirmada: { cuando: mostrarFechaHora(inicio, zona), con: null, lugar: null } };

  // Lo ocupado en Google u Outlook se consulta antes (es por la red y no debe alargar el bloqueo).
  const externos = await ocupadosExternos(empresa.id, await personasDe(empresa.id, slug), new Date(inicio.getTime() - 86_400_000), new Date(inicio.getTime() + 2 * 86_400_000));

  const eventos: Evento[] = [];
  const r = await comoEmpresa(empresa.id, async (tx): Promise<ResultadoReserva> => {
    // Dos personas reservando a la vez no pueden quedarse con el mismo espacio.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reservas:${empresa.id}`}))`;
    const c = await tx.calendario.findFirst({ where: { slug, activo: true } });
    if (!c) return { error: 'Este calendario ya no recibe reservas.' };
    const activos = await tx.membresia.findMany({ where: { id: { in: c.personas }, activo: true }, select: { id: true } });
    const reglas = { ...reglasDe(c, zona), personas: c.personas.filter((p) => activos.some((x) => x.id === p)) };
    const dia = diaLocal(inicio, zona);
    const ocupado = await ocupacion(tx, reglas.personas, new Date(inicio.getTime() - 86_400_000), new Date(inicio.getTime() + 2 * 86_400_000), externos);
    const espacio = espaciosDelDia(dia, reglas, ocupado, new Date()).find((e) => e.inicio.getTime() === inicio.getTime());
    if (!espacio) return { error: 'Ese horario se acaba de ocupar. Elige otro, por favor.' };

    const desdeDia = localAUtc(`${dia}T00:00`, zona)!;
    const hastaDia = localAUtc(`${sumarDias(dia, 1)}T00:00`, zona)!;
    const delDia = await tx.cita.groupBy({
      by: ['responsableId'],
      where: { responsableId: { in: espacio.libres }, estado: ACTIVA, inicio: { gte: desdeDia, lt: hastaDia } },
      _count: { _all: true },
    });
    const cuenta = Object.fromEntries(delDia.map((x) => [x.responsableId!, x._count._all]));
    const responsableId = elegirPersona(espacio.libres, c.personas, cuenta)!;

    const cuando = mostrarFechaHora(inicio, zona);
    const contacto = await contactoDesdeAfuera(
      tx,
      empresa.id,
      { ...persona, campos: {}, etiquetas: [] },
      { responsableId, origen: `Reserva: ${c.nombre}`, detalle: `Reservó para el ${cuando}` },
    );
    const cita = await tx.cita.create({
      data: {
        empresaId: empresa.id,
        calendarioId: c.id,
        contactoId: contacto.id,
        responsableId,
        titulo: c.nombre,
        inicio: espacio.inicio,
        fin: espacio.fin,
        lugar: c.lugar,
        notas,
        origen: 'RESERVA',
        porSincronizar: true,
      },
      select: { id: true },
    });
    if (contacto.nuevo) eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: contacto.id, origen: `Reserva: ${c.nombre}` });
    eventos.push({ tipo: 'CITA_AGENDADA', contactoId: contacto.id, citaId: cita.id, calendarioId: c.id });
    const con = await tx.membresia.findUnique({ where: { id: responsableId }, select: { usuario: { select: { nombre: true } } } });
    return { ok: 'Reservada.', confirmada: { cuando, con: con?.usuario.nombre ?? null, lugar: c.lugar } };
  });
  await llevarAlCalendario(empresa.id, eventos.find((e) => e.tipo === 'CITA_AGENDADA')?.citaId);
  await emitir(empresa.id, eventos);
  return r;
}
