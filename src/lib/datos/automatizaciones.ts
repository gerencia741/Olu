import 'server-only';
import { z } from 'zod';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { enEmpresa, puede, tieneAutomatizaciones, type Contexto } from '../contexto.ts';
import { empresaAlDia } from './suscripcion.ts';
import { auditar } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { enviarAutomatico } from './conversaciones.ts';
import { moverPorAutomatizacion } from './oportunidades.ts';
import {
  CONDICIONES,
  coincide,
  despuesDeEsperar,
  DISPARADORES,
  momentoDeCita,
  esDisparador,
  DISPARADOR_DE_MODULO,
  PASO,
  PROFUNDIDAD_MAXIMA,
  rellenar,
  TIPOS_PASO,
  validar,
  type Evento,
  type Paso,
} from '@/automatizaciones/reglas.ts';
import { diaLocal, localAUtc, mostrarFechaHora } from '@/nucleo/fechas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

const ACTIVAS = ['EN_CURSO', 'ESPERANDO'];
/** Cuánto tiempo una ejecución queda tomada por un proceso antes de que otro pueda retomarla. */
const TOMA_MS = 2 * 60_000;
/** Pasos seguidos por vuelta (los ESPERAR cortan antes). */
const PASOS_POR_VUELTA = 40;

export interface Anotacion {
  paso: number;
  tipo: string;
  resultado: 'ok' | 'detenida' | 'error' | 'espera';
  detalle: string;
  en: string;
}

// --- Disparar ----------------------------------------------------------------

/**
 * Lo llaman las funciones que guardan, después de confirmar la transacción.
 * Pone en marcha las automatizaciones activas que correspondan.
 */
export async function emitir(
  empresaId: string,
  eventos: Evento[],
  opciones: { profundidad?: number; procesar?: boolean } = {},
): Promise<void> {
  const profundidad = opciones.profundidad ?? 0;
  if (!eventos.length || profundidad > PROFUNDIDAD_MAXIMA) return;

  let creadas = 0;
  try {
    creadas = await comoEmpresa(empresaId, async (tx) => {
      let n = 0;
      // Sin automatizaciones en el plan, o con la cuenta bloqueada, no arranca nada.
      if (!(await empresaAlDia(tx)).automatizaciones) return 0;
      const tipos = [...new Set(eventos.map((e) => e.tipo))];
      const candidatas = await tx.automatizacion.findMany({
        where: { activa: true, disparador: { in: tipos } },
        select: { id: true, disparador: true, filtro: true, pasos: true, unaVezPorContacto: true },
      });
      for (const e of eventos) {
        for (const a of candidatas.filter((c) => coincide(c.disparador, c.filtro, e))) {
          const citaId = e.tipo === 'CITA_AGENDADA' ? e.citaId : null;
          const previa = await tx.ejecucionAutomatizacion.findFirst({
            where: {
              automatizacionId: a.id,
              contactoId: e.contactoId,
              // Una sola vez en la vida; si no, una por cita, o al menos no dos a la vez.
              ...(a.unaVezPorContacto ? {} : citaId ? { citaId } : { estado: { in: ACTIVAS } }),
            },
            select: { id: true },
          });
          if (previa) continue;
          await tx.ejecucionAutomatizacion.create({
            data: {
              empresaId,
              automatizacionId: a.id,
              contactoId: e.contactoId,
              oportunidadId: e.tipo === 'OPORTUNIDAD_EN_ETAPA' ? e.oportunidadId : null,
              citaId,
              pasos: a.pasos as object,
              proximaEn: new Date(),
              profundidad,
            },
          });
          n++;
        }
      }
      return n;
    });
  } catch (e) {
    // Una automatización mal configurada no debe tumbar lo que la disparó.
    console.error('[automatizaciones] no se pudo disparar', e);
    return;
  }
  if (creadas && opciones.procesar !== false) programarProceso();
}

/** Corre los pasos pendientes después de responder, sin hacer esperar a quien hizo el pedido. */
function programarProceso() {
  const correr = () => procesarPendientes().catch((e) => console.error('[automatizaciones]', e));
  import('next/server')
    .then(({ after }) => {
      try {
        after(correr);
      } catch {
        // Fuera de un pedido (scripts, pruebas): se corre directamente.
        void correr();
      }
    })
    .catch(() => void correr());
}

// --- Procesar ------------------------------------------------------------------

let procesando: Promise<number> | null = null;

/**
 * Ejecuta lo que ya toca, de todas las empresas. La llaman el proceso en
 * segundo plano (src/instrumentation.ts), el cron y cada evento.
 */
export function procesarPendientes(limite = 50): Promise<number> {
  // En un mismo servidor, una sola vuelta a la vez; entre servidores, la toma por fila.
  procesando ??= vuelta(limite).finally(() => {
    procesando = null;
  });
  return procesando;
}

async function vuelta(limite: number): Promise<number> {
  let hechas = 0;
  for (let ronda = 0; ronda < 5; ronda++) {
    const ahora = new Date();
    const libres = { OR: [{ tomadaHasta: null }, { tomadaHasta: { lt: ahora } }] };
    // Única lectura sin empresa fija: qué toca y de quién. El trabajo va con comoEmpresa.
    const pendientes = await comoSistema((tx) =>
      tx.ejecucionAutomatizacion.findMany({
        where: { estado: { in: ACTIVAS }, proximaEn: { lte: ahora }, ...libres },
        select: { id: true, empresaId: true },
        orderBy: { proximaEn: 'asc' },
        take: limite,
      }),
    );
    if (!pendientes.length) break;
    for (const p of pendientes) {
      const tomada = await comoSistema((tx) =>
        tx.ejecucionAutomatizacion.updateMany({
          where: { id: p.id, ...libres },
          data: { tomadaHasta: new Date(Date.now() + TOMA_MS) },
        }),
      );
      if (tomada.count !== 1) continue;
      await ejecutar(p.empresaId, p.id).catch((e) => console.error('[automatizaciones] ejecución', p.id, e));
      hechas++;
    }
  }
  return hechas;
}

type Resultado =
  | { tipo: 'ok'; detalle: string; eventos?: Evento[]; oportunidadId?: string }
  | { tipo: 'detenida'; detalle: string }
  | { tipo: 'error'; detalle: string };

async function ejecutar(empresaId: string, id: string): Promise<void> {
  const ej = await comoEmpresa(empresaId, (tx) =>
    tx.ejecucionAutomatizacion.findUnique({
      where: { id },
      select: {
        id: true,
        contactoId: true,
        oportunidadId: true,
        citaId: true,
        pasos: true,
        paso: true,
        estado: true,
        profundidad: true,
        registro: true,
        creadoEn: true,
        automatizacion: { select: { activa: true } },
      },
    }),
  );
  if (!ej || !ACTIVAS.includes(ej.estado)) return;

  const registro = (Array.isArray(ej.registro) ? ej.registro : []) as unknown as Anotacion[];
  const guardar = (data: Record<string, unknown>) =>
    comoEmpresa(empresaId, (tx) =>
      tx.ejecucionAutomatizacion.update({ where: { id }, data: { ...data, registro: registro as object } }),
    );

  // Cuenta bloqueada o plan sin automatizaciones: se pospone, no se pierde.
  if (!(await comoEmpresa(empresaId, empresaAlDia)).automatizaciones) {
    await guardar({ tomadaHasta: null, proximaEn: new Date(Date.now() + 6 * 3_600_000) });
    return;
  }

  // Si alguien la pausó mientras esperaba, no sigue.
  if (!ej.automatizacion.activa) {
    registro.push(nota(ej.paso, 'PAUSA', 'detenida', 'La automatización se desactivó.'));
    await guardar({ estado: 'DETENIDA', tomadaHasta: null, proximaEn: null });
    return;
  }

  const pasos = z.array(PASO).safeParse(ej.pasos);
  if (!pasos.success) {
    await guardar({ estado: 'FALLIDA', error: 'Pasos inválidos', tomadaHasta: null, proximaEn: null });
    return;
  }

  let oportunidadId = ej.oportunidadId;
  let i = ej.paso;
  for (let hechos = 0; i < pasos.data.length && hechos < PASOS_POR_VUELTA; hechos++) {
    const p = pasos.data[i];
    if (p.tipo === 'ESPERAR') {
      const cuando = despuesDeEsperar(p, new Date());
      registro.push(nota(i, p.tipo, 'espera', `Hasta ${cuando.toISOString()}`));
      await guardar({ paso: i + 1, estado: 'ESPERANDO', proximaEn: cuando, tomadaHasta: null, oportunidadId });
      return;
    }

    if (p.tipo === 'ESPERAR_CITA') {
      const cita = ej.citaId
        ? await comoEmpresa(empresaId, (tx) => tx.cita.findUnique({ where: { id: ej.citaId! }, select: { inicio: true, estado: true } }))
        : null;
      const ahora = new Date();
      let corte: Resultado | null = null;
      if (!cita) corte = { tipo: 'error', detalle: 'No hay cita: este paso solo sirve si la dispara «Se agenda una cita».' };
      else if (cita.estado === 'CANCELADA') corte = { tipo: 'detenida', detalle: 'La cita se canceló.' };
      else if (p.momento === 'ANTES' && cita.inicio <= ahora) corte = { tipo: 'detenida', detalle: 'La cita ya pasó.' };
      if (corte) {
        registro.push(nota(i, p.tipo, corte.tipo, corte.detalle));
        const estado = corte.tipo === 'error' ? 'FALLIDA' : 'DETENIDA';
        await guardar({ paso: i, estado, error: corte.tipo === 'error' ? corte.detalle : null, tomadaHasta: null, proximaEn: null, oportunidadId });
        return;
      }
      const cuando = momentoDeCita(p, cita!.inicio);
      if (cuando.getTime() > ahora.getTime() + 1000) {
        // Se queda en este mismo paso: al despertar vuelve a mirar la cita (pudo moverse o cancelarse).
        registro.push(nota(i, p.tipo, 'espera', `Hasta ${cuando.toISOString()}`));
        await guardar({ paso: i, estado: 'ESPERANDO', proximaEn: cuando, tomadaHasta: null, oportunidadId });
        return;
      }
      registro.push(nota(i, p.tipo, 'ok', 'Llegó el momento.'));
      i++;
      await guardar({ paso: i, estado: 'EN_CURSO', oportunidadId });
      continue;
    }

    let r: Resultado;
    try {
      r = await correrPaso(empresaId, p, { contactoId: ej.contactoId, oportunidadId, citaId: ej.citaId, desde: ej.creadoEn });
    } catch (e) {
      r = { tipo: 'error', detalle: e instanceof Error ? e.message.slice(0, 300) : 'Error inesperado' };
    }
    registro.push(nota(i, p.tipo, r.tipo, r.detalle));
    if (r.tipo === 'error') {
      await guardar({ paso: i, estado: 'FALLIDA', error: r.detalle, tomadaHasta: null, proximaEn: null, oportunidadId });
      return;
    }
    if (r.tipo === 'detenida') {
      await guardar({ paso: i + 1, estado: 'DETENIDA', tomadaHasta: null, proximaEn: null, oportunidadId });
      return;
    }
    if (r.oportunidadId) oportunidadId = r.oportunidadId;
    i++;
    await guardar({ paso: i, estado: 'EN_CURSO', oportunidadId });
    // Lo que este paso provocó puede disparar otras automatizaciones (con tope de cadena).
    if (r.eventos?.length) await emitir(empresaId, r.eventos, { profundidad: ej.profundidad + 1, procesar: false });
  }

  if (i >= pasos.data.length) {
    await guardar({ estado: 'TERMINADA', tomadaHasta: null, proximaEn: null, oportunidadId });
  } else {
    // Tope de pasos por vuelta: sigue en la próxima.
    await guardar({ estado: 'EN_CURSO', tomadaHasta: null, proximaEn: new Date(), oportunidadId });
  }
}

function nota(paso: number, tipo: string, resultado: Anotacion['resultado'], detalle: string): Anotacion {
  return { paso, tipo, resultado, detalle, en: new Date().toISOString() };
}

async function datosContacto(tx: Tx, empresaId: string, contactoId: string, citaId: string | null = null) {
  const [c, empresa, cita] = await Promise.all([
    tx.contacto.findUnique({
      where: { id: contactoId },
      select: {
        id: true,
        nombres: true,
        apellidos: true,
        etiquetas: true,
        propietarioId: true,
        propietario: { select: { usuario: { select: { nombre: true } } } },
      },
    }),
    tx.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true, zonaHoraria: true } }),
    citaId ? tx.cita.findUnique({ where: { id: citaId }, select: { inicio: true, lugar: true, responsable: { select: { usuario: { select: { nombre: true } } } } } }) : null,
  ]);
  if (!c) return null;
  const zona = empresa?.zonaHoraria ?? 'America/Guayaquil';
  return {
    contacto: c,
    zona,
    variables: {
      ...(cita
        ? {
            cita_fecha: mostrarFechaHora(cita.inicio, zona, false),
            cita_hora: new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeStyle: 'short' }).format(cita.inicio),
            cita_lugar: cita.lugar ?? '',
            cita_con: cita.responsable?.usuario.nombre ?? '',
          }
        : {}),
      nombre: c.nombres,
      apellidos: c.apellidos,
      nombre_completo: `${c.nombres} ${c.apellidos}`.trim(),
      empresa: empresa?.nombre ?? '',
      responsable: c.propietario?.usuario.nombre ?? '',
    },
  };
}

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function correrPaso(
  empresaId: string,
  p: Exclude<Paso, { tipo: 'ESPERAR' | 'ESPERAR_CITA' }>,
  e: { contactoId: string; oportunidadId: string | null; citaId: string | null; desde: Date },
): Promise<Resultado> {
  const sistema = { empresaId, membresiaId: null };

  if (p.tipo === 'ENVIAR_MENSAJE') {
    const d = await comoEmpresa(empresaId, (tx) => datosContacto(tx, empresaId, e.contactoId, e.citaId));
    if (!d) return { tipo: 'error', detalle: 'El contacto ya no existe.' };
    const r = await enviarAutomatico(empresaId, {
      contactoId: e.contactoId,
      canalId: p.canalId,
      texto: rellenar(p.texto, d.variables),
      asunto: rellenar(p.asunto, d.variables),
      plantilla: p.plantilla,
      idioma: p.idioma,
    });
    return r.ok ? { tipo: 'ok', detalle: 'Mensaje enviado.' } : { tipo: 'error', detalle: r.error };
  }

  return comoEmpresa(empresaId, async (tx): Promise<Resultado> => {
    const d = await datosContacto(tx, empresaId, e.contactoId, e.citaId);
    if (!d) return { tipo: 'error', detalle: 'El contacto ya no existe.' };
    const { contacto } = d;

    switch (p.tipo) {
      case 'CONDICION': {
        let cumple: boolean;
        if (p.si === 'NO_RESPONDIO') {
          const respuesta = await tx.mensaje.findFirst({
            where: { sentido: 'ENTRANTE', creadoEn: { gt: e.desde }, conversacion: { contactoId: contacto.id } },
            select: { id: true },
          });
          cumple = !respuesta;
        } else if (p.si === 'SIN_RESPONSABLE') {
          cumple = !contacto.propietarioId;
        } else {
          const tiene = contacto.etiquetas.some((t) => igual(t, p.etiqueta));
          cumple = p.si === 'TIENE_ETIQUETA' ? tiene : !tiene;
        }
        const que = `${CONDICIONES[p.si]}${p.etiqueta && p.si.includes('ETIQUETA') ? ` «${p.etiqueta}»` : ''}`;
        return cumple ? { tipo: 'ok', detalle: `Se cumple: ${que}.` } : { tipo: 'detenida', detalle: `No se cumplió: ${que}.` };
      }

      case 'CREAR_TAREA': {
        let asignadoId: string | null = null;
        if (p.asignarA === 'RESPONSABLE') {
          asignadoId = contacto.propietarioId;
        } else {
          const m = await tx.membresia.findFirst({ where: { id: p.asignarA, activo: true }, select: { id: true } });
          if (!m) return { tipo: 'error', detalle: 'La persona elegida ya no está activa.' };
          asignadoId = m.id;
        }
        const dia = diaLocal(new Date(Date.now() + p.venceEnDias * 86_400_000), d.zona);
        const titulo = rellenar(p.titulo, d.variables);
        await tx.actividad.create({
          data: {
            empresaId,
            tipo: 'TAREA',
            titulo,
            contactoId: contacto.id,
            oportunidadId: e.oportunidadId,
            asignadoId,
            fecha: localAUtc(dia, d.zona),
          },
        });
        return { tipo: 'ok', detalle: `Tarea «${titulo}» para el ${dia}${asignadoId ? '' : ' (sin asignar)'}.` };
      }

      case 'ASIGNAR': {
        if (p.soloSiSinResponsable && contacto.propietarioId) {
          return { tipo: 'ok', detalle: 'Ya tenía responsable: no se cambió.' };
        }
        const activos = await tx.membresia.findMany({
          where: { id: { in: p.personas }, activo: true },
          select: { id: true, usuario: { select: { nombre: true } } },
        });
        if (!activos.length) return { tipo: 'error', detalle: 'Ninguna de las personas elegidas está activa.' };
        let elegido = activos.find((a) => a.id === p.personas.find((x) => activos.some((a2) => a2.id === x)))!;
        if (p.modo === 'REPARTIR') {
          const cargas = await tx.contacto.groupBy({
            by: ['propietarioId'],
            where: { propietarioId: { in: activos.map((a) => a.id) } },
            _count: { _all: true },
          });
          const carga = (mid: string) => cargas.find((c) => c.propietarioId === mid)?._count._all ?? 0;
          elegido = [...activos].sort((a, b) => carga(a.id) - carga(b.id) || p.personas.indexOf(a.id) - p.personas.indexOf(b.id))[0];
        }
        if (elegido.id === contacto.propietarioId) return { tipo: 'ok', detalle: `Ya era de ${elegido.usuario.nombre}.` };
        await tx.contacto.update({ where: { id: contacto.id }, data: { propietarioId: elegido.id } });
        await registrarEvento(sistema, tx, {
          contactoId: contacto.id,
          titulo: `Responsable asignado a ${elegido.usuario.nombre}`,
          detalle: 'Por una automatización',
        });
        return { tipo: 'ok', detalle: `Asignado a ${elegido.usuario.nombre}.` };
      }

      case 'ETIQUETA': {
        const tiene = contacto.etiquetas.some((t) => igual(t, p.etiqueta));
        if (p.accion === 'AGREGAR' && !tiene) {
          await tx.contacto.update({ where: { id: contacto.id }, data: { etiquetas: [...contacto.etiquetas, p.etiqueta] } });
        }
        if (p.accion === 'QUITAR' && tiene) {
          await tx.contacto.update({
            where: { id: contacto.id },
            data: { etiquetas: contacto.etiquetas.filter((t) => !igual(t, p.etiqueta)) },
          });
        }
        return { tipo: 'ok', detalle: `${p.accion === 'AGREGAR' ? 'Etiqueta agregada' : 'Etiqueta quitada'}: ${p.etiqueta}.` };
      }

      case 'MOVER_OPORTUNIDAD': {
        if (!e.oportunidadId) return { tipo: 'error', detalle: 'No hay oportunidad: el disparador no trae una y ningún paso la creó.' };
        const r = await moverPorAutomatizacion(tx, empresaId, e.oportunidadId, p.etapaId);
        if ('error' in r) return { tipo: 'error', detalle: r.error };
        return { tipo: 'ok', detalle: r.evento ? 'Oportunidad movida.' : 'Ya estaba en esa etapa.', eventos: r.evento ? [r.evento] : [] };
      }

      case 'CREAR_OPORTUNIDAD': {
        const etapa = await tx.etapa.findUnique({ where: { id: p.etapaId }, select: { id: true, embudoId: true, tipo: true, nombre: true } });
        if (!etapa) return { tipo: 'error', detalle: 'La etapa ya no existe.' };
        const titulo = rellenar(p.titulo, d.variables);
        const o = await tx.oportunidad.create({
          data: {
            empresaId,
            titulo,
            contactoId: contacto.id,
            embudoId: etapa.embudoId,
            etapaId: etapa.id,
            estado: etapa.tipo,
            propietarioId: contacto.propietarioId,
            cerradaEn: etapa.tipo === 'ABIERTA' ? null : new Date(),
          },
          select: { id: true },
        });
        await registrarEvento(sistema, tx, {
          contactoId: contacto.id,
          oportunidadId: o.id,
          titulo: `Oportunidad creada en "${etapa.nombre}"`,
          detalle: 'Por una automatización',
        });
        return {
          tipo: 'ok',
          detalle: `Oportunidad «${titulo}» creada.`,
          oportunidadId: o.id,
          eventos: [{ tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: contacto.id, oportunidadId: o.id, etapaId: etapa.id }],
        };
      }

      case 'NOTA': {
        const texto = rellenar(p.texto, d.variables);
        await tx.actividad.create({
          data: {
            empresaId,
            tipo: 'NOTA',
            titulo: texto.split('\n')[0].slice(0, 120),
            detalle: texto,
            contactoId: contacto.id,
            oportunidadId: e.oportunidadId,
          },
        });
        return { tipo: 'ok', detalle: 'Nota agregada.' };
      }
    }
  });
}

// --- Pantallas ----------------------------------------------------------------

export async function listarAutomatizaciones(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [lista, cuentas] = await Promise.all([
      tx.automatizacion.findMany({
        select: { id: true, nombre: true, activa: true, disparador: true, pasos: true, actualizadoEn: true },
        orderBy: { creadoEn: 'asc' },
      }),
      tx.ejecucionAutomatizacion.groupBy({ by: ['automatizacionId', 'estado'], _count: { _all: true } }),
    ]);
    return lista.map((a) => {
      const de = (estados: string[]) =>
        cuentas
          .filter((c) => c.automatizacionId === a.id && estados.includes(c.estado))
          .reduce((s, c) => s + c._count._all, 0);
      return {
        id: a.id,
        nombre: a.nombre,
        activa: a.activa,
        disparador: esDisparador(a.disparador) ? DISPARADORES[a.disparador] : a.disparador,
        pasos: Array.isArray(a.pasos) ? a.pasos.length : 0,
        enCurso: de(ACTIVAS),
        terminadas: de(['TERMINADA', 'DETENIDA']),
        fallidas: de(['FALLIDA']),
      };
    });
  });
}

/** Lo que el editor necesita para los selectores. */
export async function opcionesEditor(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [canales, etapas, personas, formularios, calendarios] = await Promise.all([
      tx.canal.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipo: true }, orderBy: { creadoEn: 'asc' } }),
      tx.etapa.findMany({
        select: { id: true, nombre: true, tipo: true, embudo: { select: { nombre: true } } },
        orderBy: [{ embudo: { nombre: 'asc' } }, { orden: 'asc' }],
      }),
      tx.membresia.findMany({
        where: { activo: true },
        select: { id: true, usuario: { select: { nombre: true } } },
        orderBy: { usuario: { nombre: 'asc' } },
      }),
      tx.formulario.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
      tx.calendario.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
    ]);
    const productosSeguro = ctx.empresa.modulos.includes('SEGUROS')
      ? await tx.producto.findMany({ where: { seguro: { isNot: null } }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } })
      : [];
    return {
      canales,
      formularios,
      calendarios,
      productosSeguro,
      modulos: ctx.empresa.modulos as string[],
      etapas: etapas.map((e) => ({ id: e.id, tipo: e.tipo, nombre: `${e.embudo.nombre} · ${e.nombre}` })),
      personas: personas.map((p) => ({ id: p.id, nombre: p.usuario.nombre })),
    };
  });
}

export async function cargarAutomatizacion(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const a = await tx.automatizacion.findUnique({ where: { id } });
    if (!a) return null;
    const ejecuciones = await tx.ejecucionAutomatizacion.findMany({
      where: { automatizacionId: id },
      select: {
        id: true,
        estado: true,
        paso: true,
        proximaEn: true,
        error: true,
        registro: true,
        creadoEn: true,
        contacto: { select: { id: true, nombres: true, apellidos: true } },
      },
      orderBy: { creadoEn: 'desc' },
      take: 30,
    });
    return {
      automatizacion: {
        id: a.id,
        nombre: a.nombre,
        activa: a.activa,
        disparador: a.disparador,
        filtro: a.filtro as Record<string, unknown>,
        pasos: a.pasos as unknown as Paso[],
        unaVezPorContacto: a.unaVezPorContacto,
      },
      ejecuciones: ejecuciones.map((x) => ({
        id: x.id,
        estado: x.estado,
        paso: x.paso,
        proximaEn: x.proximaEn,
        error: x.error,
        creadoEn: x.creadoEn,
        contacto: { id: x.contacto.id, nombre: `${x.contacto.nombres} ${x.contacto.apellidos}`.trim() },
        registro: ((Array.isArray(x.registro) ? x.registro : []) as unknown as Anotacion[]).map((n) => ({
          ...n,
          tipo: TIPOS_PASO[n.tipo as keyof typeof TIPOS_PASO] ?? n.tipo,
        })),
      })),
    };
  });
}

/** Revisa que canales, etapas y personas existan en esta empresa (la base lo impide igual, pero con mejor mensaje). */
async function referenciasValidas(tx: Tx, filtro: Record<string, unknown>, pasos: Paso[]): Promise<string | null> {
  const canales = new Set<string>();
  const etapas = new Set<string>();
  const personas = new Set<string>();
  if (typeof filtro.canalId === 'string' && filtro.canalId) canales.add(filtro.canalId);
  if (typeof filtro.etapaId === 'string' && filtro.etapaId) etapas.add(filtro.etapaId);
  if (typeof filtro.formularioId === 'string' && filtro.formularioId) {
    if (!(await tx.formulario.count({ where: { id: filtro.formularioId } }))) return 'El formulario elegido no existe.';
  }
  if (typeof filtro.calendarioId === 'string' && filtro.calendarioId) {
    if (!(await tx.calendario.count({ where: { id: filtro.calendarioId } }))) return 'El calendario elegido no existe.';
  }
  if (typeof filtro.productoId === 'string' && filtro.productoId) {
    if (!(await tx.producto.count({ where: { id: filtro.productoId } }))) return 'El producto elegido no existe.';
  }
  for (const p of pasos) {
    if (p.tipo === 'ENVIAR_MENSAJE') canales.add(p.canalId);
    if (p.tipo === 'MOVER_OPORTUNIDAD' || p.tipo === 'CREAR_OPORTUNIDAD') etapas.add(p.etapaId);
    if (p.tipo === 'CREAR_TAREA' && p.asignarA !== 'RESPONSABLE') personas.add(p.asignarA);
    if (p.tipo === 'ASIGNAR') p.personas.forEach((x) => personas.add(x));
  }
  const [c, e, m] = await Promise.all([
    tx.canal.count({ where: { id: { in: [...canales] } } }),
    tx.etapa.count({ where: { id: { in: [...etapas] } } }),
    tx.membresia.count({ where: { id: { in: [...personas] }, activo: true } }),
  ]);
  if (c !== canales.size) return 'Uno de los canales elegidos no existe.';
  if (e !== etapas.size) return 'Una de las etapas elegidas no existe.';
  if (m !== personas.size) return 'Una de las personas elegidas no existe o está inactiva.';
  return null;
}

export async function guardarAutomatizacion(
  ctx: Contexto,
  id: string | null,
  json: string,
): Promise<Estado & { id?: string }> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso para configurar automatizaciones.' };
  if (!tieneAutomatizaciones(ctx)) return { error: `El plan  no incluye automatizaciones.` };
  let entrada: unknown;
  try {
    entrada = JSON.parse(json);
  } catch {
    return { error: 'No se pudo leer la automatización.' };
  }
  const v = validar(entrada);
  if (!v.ok) return { error: v.error };
  const { nombre, disparador, filtro, pasos, unaVezPorContacto } = v.valor;
  const modulo = DISPARADOR_DE_MODULO[disparador];
  if (modulo && !(ctx.empresa.modulos as string[]).includes(modulo)) return { error: 'Ese disparador es de un módulo que no está encendido.' };

  return enEmpresa(ctx, async (tx) => {
    const malo = await referenciasValidas(tx, filtro, pasos);
    if (malo) return { error: malo };
    const datos = { nombre, disparador, filtro: filtro as object, pasos: pasos as object, unaVezPorContacto };
    if (id) {
      const r = await tx.automatizacion.updateMany({ where: { id }, data: datos });
      if (!r.count) return { error: 'La automatización no existe.' };
      await auditar(ctx, tx, 'editar', 'Automatizacion', id, nombre);
      return { ok: 'Guardada. Lo que ya está en curso sigue con los pasos con que empezó.', id };
    }
    const a = await tx.automatizacion.create({ data: { ...datos, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'crear', 'Automatizacion', a.id, nombre);
    return { ok: 'Creada. Actívala cuando esté lista.', id: a.id };
  });
}

export async function activarAutomatizacion(ctx: Contexto, id: string, activa: boolean) {
  if (!puede(ctx, 'CONFIGURAR')) return;
  if (activa && !tieneAutomatizaciones(ctx)) return;
  await enEmpresa(ctx, async (tx) => {
    await tx.automatizacion.updateMany({ where: { id }, data: { activa } });
    await auditar(ctx, tx, activa ? 'activar' : 'pausar', 'Automatizacion', id);
  });
}

export async function eliminarAutomatizacion(ctx: Contexto, id: string) {
  if (!puede(ctx, 'CONFIGURAR')) return;
  await enEmpresa(ctx, async (tx) => {
    await tx.automatizacion.deleteMany({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Automatizacion', id);
  });
}

/** Saca a un contacto de una automatización en curso. */
export async function detenerEjecucion(ctx: Contexto, id: string) {
  if (!puede(ctx, 'CONFIGURAR')) return;
  await enEmpresa(ctx, async (tx) => {
    const ej = await tx.ejecucionAutomatizacion.findUnique({ where: { id }, select: { registro: true, paso: true, estado: true } });
    if (!ej || !ACTIVAS.includes(ej.estado)) return;
    const registro = [...((ej.registro ?? []) as unknown as Anotacion[]), nota(ej.paso, 'MANUAL', 'detenida', `Detenida por ${ctx.nombre}.`)];
    await tx.ejecucionAutomatizacion.update({
      where: { id },
      data: { estado: 'DETENIDA', proximaEn: null, tomadaHasta: null, registro: registro as object },
    });
  });
}
