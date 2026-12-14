import 'server-only';
import { pedirResenaAutomatica } from './resenas.ts';
import { z } from 'zod';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { enEmpresa, puede, tieneAutomatizaciones, type Contexto } from '../contexto.ts';
import { empresaAlDia } from './suscripcion.ts';
import { auditar } from './comun.ts';
import { disenoDePlantilla, opcionesPlantillasCorreo } from './plantillas-correo.ts';
import { renderizar } from '@/correo/diseno.ts';
import { registrarEvento } from './actividades.ts';
import { enviarAutomatico } from './conversaciones.ts';
import { moverPorAutomatizacion } from './oportunidades.ts';
import {
  coincide,
  compilar,
  describirCondicion,
  despuesDeEsperar,
  DISPARADORES,
  DISPARADORES_DE_TIEMPO,
  evaluarCondicion,
  FILTROS,
  momentoDeCita,
  esDisparador,
  DISPARADOR_DE_MODULO,
  ocurrenciaDeFecha,
  PASO,
  PROFUNDIDAD_MAXIMA,
  PROGRAMA,
  recorrer,
  rellenar,
  TIPOS_PASO,
  validar,
  type Condicion,
  type Evento,
  type Instruccion,
  type Paso,
} from '@/automatizaciones/reglas.ts';
import { nuevoSecreto } from '@/automatizaciones/webhook.ts';
import { enviarWebhook } from '../webhook-saliente.ts';
import { recortar, visibles } from '@/nucleo/campos.ts';
import { definiciones } from './comun.ts';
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
        for (const a of candidatas.filter((c) => coincide(c.disparador, c.filtro, e, c.id))) {
          const citaId = e.tipo === 'CITA_AGENDADA' ? e.citaId : null;
          // Por tiempo: cada ocurrencia (una fecha, una racha sin actividad) dispara una vez.
          const clave = 'clave' in e ? e.clave : null;
          const previa = await tx.ejecucionAutomatizacion.findFirst({
            where: {
              automatizacionId: a.id,
              contactoId: e.contactoId,
              // Una sola vez en la vida; si no, una por cita u ocurrencia, o al menos no dos a la vez.
              ...(a.unaVezPorContacto ? {} : citaId ? { citaId } : clave ? { clave } : { estado: { in: ACTIVAS } }),
            },
            select: { id: true },
          });
          if (previa) continue;
          const arbol = z.array(PASO).safeParse(a.pasos);
          if (!arbol.success) continue;
          await tx.ejecucionAutomatizacion.create({
            data: {
              empresaId,
              automatizacionId: a.id,
              contactoId: e.contactoId,
              oportunidadId: 'oportunidadId' in e && e.oportunidadId ? e.oportunidadId : null,
              citaId,
              clave,
              // Las ramas se aplanan con saltos (ver compilar en reglas.ts).
              pasos: compilar(arbol.data) as object,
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

  const pasos = PROGRAMA.safeParse(ej.pasos);
  if (!pasos.success) {
    await guardar({ estado: 'FALLIDA', error: 'Pasos inválidos', tomadaHasta: null, proximaEn: null });
    return;
  }

  let oportunidadId = ej.oportunidadId;
  let i = ej.paso;
  for (let hechos = 0; i < pasos.data.length && hechos < PASOS_POR_VUELTA; hechos++) {
    const p = pasos.data[i] as Instruccion;
    if (p.tipo === '_SALTAR') {
      i = p.destino;
      continue;
    }
    if (p.tipo === '_SI') {
      const r = await comoEmpresa(empresaId, (tx) => evaluar(tx, empresaId, p, ej.contactoId, ej.creadoEn));
      registro.push(nota(i, 'SI', 'ok', r.detalle + (r.cumple ? ' Sigue por «sí».' : ' Sigue por «si no».')));
      i = r.cumple ? i + 1 : p.destino;
      await guardar({ paso: i, estado: 'EN_CURSO', oportunidadId });
      continue;
    }
    if (p.tipo === 'TERMINAR') {
      registro.push(nota(i, p.tipo, 'ok', 'Terminó aquí.'));
      i = pasos.data.length;
      break;
    }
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

/** Evalúa una condición sobre el contacto, y la cuenta en palabras para el registro. */
async function evaluar(tx: Tx, empresaId: string, c: Condicion, contactoId: string, desde: Date) {
  const contacto = await tx.contacto.findUnique({
    where: { id: contactoId },
    select: { etiquetas: true, propietarioId: true, email: true, telefono: true, origen: true, campos: true },
  });
  if (!contacto) return { cumple: false, detalle: 'El contacto ya no existe.' };
  const [respuesta, abierta, defs] = await Promise.all([
    c.si === 'NO_RESPONDIO'
      ? tx.mensaje.findFirst({ where: { sentido: 'ENTRANTE', creadoEn: { gt: desde }, conversacion: { contactoId } }, select: { id: true } })
      : null,
    c.si === 'OPORTUNIDAD_ABIERTA' ? tx.oportunidad.findFirst({ where: { contactoId, estado: 'ABIERTA' }, select: { id: true } }) : null,
    c.si === 'CAMPO' ? definiciones(tx, 'CONTACTO') : [],
  ]);
  const cumple = evaluarCondicion(c, {
    ...contacto,
    campos: (contacto.campos && typeof contacto.campos === 'object' ? contacto.campos : {}) as Record<string, unknown>,
    respondio: !!respuesta,
    oportunidadAbierta: !!abierta,
  });
  const que = describirCondicion(c, defs.find((d) => d.clave === c.campo)?.etiqueta);
  void empresaId;
  return { cumple, detalle: cumple ? `Se cumple: ${que}.` : `No se cumple: ${que}.` };
}

async function correrPaso(
  empresaId: string,
  p: Exclude<Instruccion, { tipo: 'ESPERAR' | 'ESPERAR_CITA' | '_SI' | '_SALTAR' | 'TERMINAR' }>,
  e: { contactoId: string; oportunidadId: string | null; citaId: string | null; desde: Date; automatizacionId?: string },
): Promise<Resultado> {
  const sistema = { empresaId, membresiaId: null };

  if (p.tipo === 'WEBHOOK') {
    const datos = await comoEmpresa(empresaId, async (tx) => {
      const [c, empresa, defs] = await Promise.all([
        tx.contacto.findUnique({
          where: { id: e.contactoId },
          include: { propietario: { select: { usuario: { select: { nombre: true, email: true } } } } },
        }),
        tx.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true } }),
        definiciones(tx, 'CONTACTO'),
      ]);
      if (!c || !empresa) return null;
      return { c, empresa, defs: visibles(defs, false) };
    });
    if (!datos) return { tipo: 'error', detalle: 'El contacto ya no existe.' };
    const { c, empresa, defs } = datos;
    const secreto = await secretoWebhook(empresaId);
    // Los campos sensibles no salen del CRM por un webhook.
    const cuerpo = {
      evento: 'automatizacion',
      empresa: empresa.nombre,
      enviadoEn: new Date().toISOString(),
      contacto: {
        id: c.id,
        nombres: c.nombres,
        apellidos: c.apellidos,
        email: c.email,
        telefono: c.telefono,
        origen: c.origen,
        etiquetas: c.etiquetas,
        responsable: c.propietario ? { nombre: c.propietario.usuario.nombre, email: c.propietario.usuario.email } : null,
        campos: recortar(c.campos, defs),
        creadoEn: c.creadoEn.toISOString(),
      },
      oportunidadId: e.oportunidadId,
    };
    const r = await enviarWebhook(p.url, cuerpo, secreto);
    return r.ok ? { tipo: 'ok', detalle: `${r.detalle} ${new URL(p.url).host}` } : { tipo: 'error', detalle: r.detalle };
  }

  if (p.tipo === 'PEDIR_RESENA') {
    const r = await pedirResenaAutomatica(empresaId, e.contactoId, p);
    return r.ok ? { tipo: 'ok', detalle: r.detalle } : { tipo: 'error', detalle: r.detalle };
  }

  if (p.tipo === 'ENVIAR_MENSAJE') {
    const previo = await comoEmpresa(empresaId, async (tx) => {
      const d = await datosContacto(tx, empresaId, e.contactoId, e.citaId);
      const canal = await tx.canal.findUnique({ where: { id: p.canalId }, select: { tipo: true } });
      const diseno = p.plantillaCorreoId && canal?.tipo === 'CORREO' ? await disenoDePlantilla(tx, p.plantillaCorreoId) : null;
      return { d, diseno, faltaDiseno: !!p.plantillaCorreoId && canal?.tipo === 'CORREO' && !diseno };
    });
    const { d, diseno } = previo;
    if (!d) return { tipo: 'error', detalle: 'El contacto ya no existe.' };
    if (previo.faltaDiseno) return { tipo: 'error', detalle: 'El correo con diseño elegido ya no existe.' };
    const asunto = rellenar(p.asunto || diseno?.asunto || '', d.variables);
    const conDiseno = diseno && renderizar(diseno.diseno, { asunto, vars: d.variables });
    const r = await enviarAutomatico(empresaId, {
      contactoId: e.contactoId,
      canalId: p.canalId,
      texto: conDiseno ? conDiseno.texto : rellenar(p.texto, d.variables),
      html: conDiseno ? conDiseno.html : undefined,
      asunto,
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
        const r = await evaluar(tx, empresaId, p, contacto.id, e.desde);
        return r.cumple ? { tipo: 'ok', detalle: r.detalle } : { tipo: 'detenida', detalle: r.detalle };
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
          return {
            tipo: 'ok',
            detalle: `Etiqueta agregada: ${p.etiqueta}.`,
            eventos: [{ tipo: 'ETIQUETA_AGREGADA', contactoId: contacto.id, etiqueta: p.etiqueta }],
          };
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

/**
 * El secreto con que se firman los webhooks que salen; se crea la primera vez.
 * La app no puede modificar la fila de su empresa (RLS), así que se escribe
 * como sistema, solo ese campo y solo si está vacío.
 */
export async function secretoWebhook(empresaId: string): Promise<string> {
  return comoSistema(async (tx) => {
    await tx.empresa.updateMany({ where: { id: empresaId, secretoWebhook: null }, data: { secretoWebhook: nuevoSecreto() } });
    const e = await tx.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { secretoWebhook: true } });
    return e.secretoWebhook!;
  });
}

/** Lo que el editor necesita para los selectores. */
export async function opcionesEditor(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [canales, etapas, personas, formularios, calendarios, encuestas] = await Promise.all([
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
      tx.encuesta.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
    ]);
    const camposContacto = (await definiciones(tx, 'CONTACTO')).map((d) => ({ clave: d.clave, etiqueta: d.etiqueta, tipo: d.tipo, opciones: d.opciones }));
    const productosSeguro = ctx.empresa.modulos.includes('SEGUROS')
      ? await tx.producto.findMany({ where: { seguro: { isNot: null } }, select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } })
      : [];
    return {
      canales,
      formularios,
      calendarios,
      encuestas,
      productosSeguro,
      camposContacto,
      plantillasCorreo: await opcionesPlantillasCorreo(tx),
      secretoWebhook: await secretoWebhook(ctx.empresaId),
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
  if (typeof filtro.encuestaId === 'string' && filtro.encuestaId) {
    if (!(await tx.encuesta.count({ where: { id: filtro.encuestaId } }))) return 'La encuesta elegida no existe.';
  }
  if (typeof filtro.formularioId === 'string' && filtro.formularioId) {
    if (!(await tx.formulario.count({ where: { id: filtro.formularioId } }))) return 'El formulario elegido no existe.';
  }
  if (typeof filtro.calendarioId === 'string' && filtro.calendarioId) {
    if (!(await tx.calendario.count({ where: { id: filtro.calendarioId } }))) return 'El calendario elegido no existe.';
  }
  if (typeof filtro.productoId === 'string' && filtro.productoId) {
    if (!(await tx.producto.count({ where: { id: filtro.productoId } }))) return 'El producto elegido no existe.';
  }
  const campos = new Set<string>();
  const disenos = new Set<string>();
  if (typeof filtro.campo === 'string' && filtro.campo) {
    const defs = await definiciones(tx, 'CONTACTO');
    const def = defs.find((d) => d.clave === filtro.campo);
    if (!def) return 'El campo de fecha elegido no existe.';
    if (def.tipo !== 'FECHA') return 'El campo elegido no es de tipo fecha.';
  }
  recorrer(pasos, (p) => {
    if (p.tipo === 'ENVIAR_MENSAJE' || p.tipo === 'PEDIR_RESENA') canales.add(p.canalId);
    if (p.tipo === 'ENVIAR_MENSAJE' && p.plantillaCorreoId) disenos.add(p.plantillaCorreoId);
    if (p.tipo === 'MOVER_OPORTUNIDAD' || p.tipo === 'CREAR_OPORTUNIDAD') etapas.add(p.etapaId);
    if (p.tipo === 'CREAR_TAREA' && p.asignarA !== 'RESPONSABLE') personas.add(p.asignarA);
    if (p.tipo === 'ASIGNAR') p.personas.forEach((x) => personas.add(x));
    if ((p.tipo === 'SI' || p.tipo === 'CONDICION') && p.si === 'CAMPO') campos.add(p.campo);
  });
  if (campos.size) {
    const claves = new Set((await definiciones(tx, 'CONTACTO')).map((d) => d.clave));
    if ([...campos].some((c) => !claves.has(c))) return 'Uno de los campos de una condición ya no existe.';
  }
  const [c, e, m] = await Promise.all([
    tx.canal.count({ where: { id: { in: [...canales] } } }),
    tx.etapa.count({ where: { id: { in: [...etapas] } } }),
    tx.membresia.count({ where: { id: { in: [...personas] }, activo: true } }),
  ]);
  if (c !== canales.size) return 'Uno de los canales elegidos no existe.';
  if (e !== etapas.size) return 'Una de las etapas elegidas no existe.';
  if (m !== personas.size) return 'Una de las personas elegidas no existe o está inactiva.';
  if (disenos.size && (await tx.plantillaCorreo.count({ where: { id: { in: [...disenos] } } })) !== disenos.size) {
    return 'Uno de los correos con diseño elegidos ya no existe.';
  }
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
    if (disparador === 'WEBHOOK_RECIBIDO') {
      // La dirección secreta la pone el servidor y no cambia al editar.
      const previo = id ? await tx.automatizacion.findUnique({ where: { id }, select: { filtro: true } }) : null;
      const token = (previo?.filtro as { token?: unknown } | null)?.token;
      filtro.token = typeof token === 'string' && token.length >= 20 ? token : nuevoSecreto(18);
    }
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

// --- Disparadores por tiempo ------------------------------------------------------

let ultimaRevision = 0;
const REVISAR_CADA_MS = 10 * 60_000;

function horaLocal(fecha: Date, zona: string): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: zona, hour: 'numeric', hourCycle: 'h23' }).format(fecha));
}

/**
 * Revisa fechas de contactos, contactos sin actividad y oportunidades
 * estancadas. Cada ocurrencia lleva una clave, así que revisar dos veces no
 * dispara dos veces. La llaman el proceso en segundo plano y el cron.
 */
export async function revisarDisparadoresDeTiempo(forzar = false): Promise<number> {
  if (!forzar && Date.now() - ultimaRevision < REVISAR_CADA_MS) return 0;
  ultimaRevision = Date.now();
  const activas = await comoSistema((tx) =>
    tx.automatizacion.findMany({
      where: { activa: true, disparador: { in: [...DISPARADORES_DE_TIEMPO] } },
      select: { id: true, empresaId: true, disparador: true, filtro: true },
    }),
  );
  let total = 0;
  for (const empresaId of new Set(activas.map((a) => a.empresaId))) {
    try {
      const eventos = await comoEmpresa(empresaId, (tx) => eventosDeTiempo(tx, activas.filter((a) => a.empresaId === empresaId)));
      for (let i = 0; i < eventos.length; i += 200) await emitir(empresaId, eventos.slice(i, i + 200), { procesar: false });
      total += eventos.length;
    } catch (e) {
      console.error('[automatizaciones] disparadores por tiempo', empresaId, e);
    }
  }
  if (total) void procesarPendientes().catch((e) => console.error('[automatizaciones]', e));
  return total;
}

const TOPE_POR_REVISION = 2000;

async function eventosDeTiempo(tx: Tx, autos: { id: string; disparador: string; filtro: unknown }[]): Promise<Evento[]> {
  if (!(await empresaAlDia(tx)).automatizaciones) return [];
  const empresa = await tx.empresa.findFirst({ select: { zonaHoraria: true } });
  const zona = empresa?.zonaHoraria ?? 'America/Guayaquil';
  const ahora = new Date();
  const hoy = diaLocal(ahora, zona);
  const eventos: Evento[] = [];

  for (const a of autos) {
    if (a.disparador === 'FECHA_CONTACTO') {
      const f = FILTROS.FECHA_CONTACTO.safeParse(a.filtro ?? {});
      if (!f.success || horaLocal(ahora, zona) < f.data.hora) continue;
      const filas = await tx.$queryRaw<{ id: string; v: string }[]>`
        SELECT id, "campos"->>${f.data.campo} AS v FROM "Contacto"
        WHERE "campos"->>${f.data.campo} IS NOT NULL`;
      for (const c of filas) {
        const clave = ocurrenciaDeFecha(c.v, hoy, f.data);
        if (clave) eventos.push({ tipo: 'FECHA_CONTACTO', contactoId: c.id, automatizacionId: a.id, clave });
      }
    } else if (a.disparador === 'SIN_ACTIVIDAD') {
      const f = FILTROS.SIN_ACTIVIDAD.safeParse(a.filtro ?? {});
      if (!f.success) continue;
      const limite = new Date(ahora.getTime() - f.data.dias * 86_400_000);
      // Actividad: mensajes en cualquier sentido, notas, llamadas, tareas (no el historial automático).
      const filas = await tx.$queryRaw<{ id: string; ultima: Date }[]>`
        SELECT id, ultima FROM (
          SELECT c.id, GREATEST(
            c."creadoEn",
            COALESCE((SELECT max(v."ultimoMensajeEn") FROM "Conversacion" v WHERE v."contactoId" = c.id), c."creadoEn"),
            COALESCE((SELECT max(x."creadoEn") FROM "Actividad" x WHERE x."contactoId" = c.id AND x."tipo" <> 'SISTEMA'), c."creadoEn")
          ) AS ultima
          FROM "Contacto" c
        ) t
        WHERE ultima < ${limite}
        LIMIT ${TOPE_POR_REVISION}`;
      for (const c of filas) {
        eventos.push({ tipo: 'SIN_ACTIVIDAD', contactoId: c.id, automatizacionId: a.id, clave: `desde ${c.ultima.toISOString()}` });
      }
    } else if (a.disparador === 'OPORTUNIDAD_ESTANCADA') {
      const f = FILTROS.OPORTUNIDAD_ESTANCADA.safeParse(a.filtro ?? {});
      if (!f.success) continue;
      const limite = new Date(ahora.getTime() - f.data.dias * 86_400_000);
      const ops = await tx.oportunidad.findMany({
        where: { estado: 'ABIERTA', enEtapaDesde: { lte: limite }, ...(f.data.etapaId ? { etapaId: f.data.etapaId } : {}) },
        select: { id: true, contactoId: true, enEtapaDesde: true },
        take: TOPE_POR_REVISION,
      });
      for (const o of ops) {
        eventos.push({
          tipo: 'OPORTUNIDAD_ESTANCADA',
          contactoId: o.contactoId,
          oportunidadId: o.id,
          automatizacionId: a.id,
          clave: `${o.id}@${o.enEtapaDesde.toISOString()}`,
        });
      }
    }
  }
  return eventos;
}

// --- Webhook de entrada ---------------------------------------------------------------

/** La automatización que escucha en esta dirección secreta (si está activa). */
export async function automatizacionPorToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(token)) return null;
  return comoSistema((tx) =>
    tx.automatizacion.findFirst({
      where: { disparador: 'WEBHOOK_RECIBIDO', activa: true, filtro: { path: ['token'], equals: token } },
      select: { id: true, empresaId: true, nombre: true },
    }),
  );
}
