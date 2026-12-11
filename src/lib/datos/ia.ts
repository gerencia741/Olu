import 'server-only';
import { comoEmpresa, type Tx } from '../db.ts';
import { enEmpresa, puede, tieneAutomatizaciones, type Contexto } from '../contexto.ts';
import { auditar } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { empresaAlDia } from './suscripcion.ts';
import { filtroContacto, responderPorIA } from './conversaciones.ts';
import { ErrorIA, iaDisponible, resumirConIA, responderConIA, type Uso } from '../ia.ts';
import {
  armarSistema,
  armarTurnos,
  CONFIG,
  criteriosATexto,
  depurarRespuesta,
  leerCriterios,
  mesDe,
  motivoParaNoResponder,
  notaDelMomento,
  type ConfigIA,
  type Criterio,
  type RespuestaIA,
} from '@/ia/reglas.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// El asistente de IA de cada empresa. Viene con los planes que traen
// automatizaciones y tiene un tope mensual de usos por empresa (IA_TOPE_MES).

export function topeDelMes(): number {
  return Number(process.env.IA_TOPE_MES) || 1500;
}

const ESPERA_MS = () => Number(process.env.IA_ESPERA_MS) || 6_000;

const PREDETERMINADA: ConfigIA = {
  activo: false,
  modo: 'SUGERIR',
  nombre: 'Asistente',
  canales: [],
  conocimiento: '',
  instrucciones: '',
  etiquetas: [],
  maxRespuestas: 6,
};

function leerConfig(fila: { activo: boolean; modo: string; nombre: string; canales: string[]; conocimiento: string; instrucciones: string; etiquetas: unknown; maxRespuestas: number } | null): ConfigIA {
  if (!fila) return PREDETERMINADA;
  const r = CONFIG.safeParse(fila);
  return r.success ? r.data : { ...PREDETERMINADA, ...fila, modo: fila.modo === 'AUTOMATICO' ? 'AUTOMATICO' : 'SUGERIR', etiquetas: [] };
}

async function usoDelMes(tx: Tx, ahora = new Date()): Promise<number> {
  const r = await tx.usoIA.aggregate({ where: { mes: mesDe(ahora) }, _sum: { llamadas: true } });
  return r._sum.llamadas ?? 0;
}

async function anotarUso(empresaId: string, tipo: 'RESPUESTA' | 'SUGERENCIA' | 'RESUMEN' | 'PRUEBA', u: Uso) {
  const mes = mesDe(new Date());
  await comoEmpresa(empresaId, (tx) =>
    tx.usoIA.upsert({
      where: { empresaId_mes_tipo: { empresaId, mes, tipo } },
      create: { empresaId, mes, tipo, llamadas: 1, entrada: u.entrada, salida: u.salida },
      update: { llamadas: { increment: 1 }, entrada: { increment: u.entrada }, salida: { increment: u.salida } },
    }),
  );
}

/** ¿Puede esta empresa usar la IA ahora? Devuelve el motivo si no. */
async function bloqueo(tx: Tx): Promise<string | null> {
  if (!iaDisponible()) return 'La IA no está configurada en este servidor.';
  const plan = await empresaAlDia(tx);
  if (!plan.alDia) return 'La cuenta tiene un pago pendiente.';
  if (!plan.automatizaciones) return 'El asistente de IA viene en los planes con automatizaciones.';
  if ((await usoDelMes(tx)) >= topeDelMes()) return `Se llegó al tope de ${topeDelMes()} usos de IA de este mes.`;
  return null;
}

// --- Configuración ---------------------------------------------------------------

export async function verConfigIA(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [fila, canales, uso] = await Promise.all([
      tx.asistenteIA.findUnique({ where: { empresaId: ctx.empresaId } }),
      tx.canal.findMany({ select: { id: true, nombre: true, tipo: true, activo: true }, orderBy: { nombre: 'asc' } }),
      tx.usoIA.findMany({ where: { mes: mesDe(new Date()) }, select: { tipo: true, llamadas: true } }),
    ]);
    const config = leerConfig(fila);
    return {
      config,
      criterios: criteriosATexto(config.etiquetas),
      canales,
      uso: { porTipo: Object.fromEntries(uso.map((u) => [u.tipo, u.llamadas])), total: uso.reduce((s, u) => s + u.llamadas, 0), tope: topeDelMes() },
      disponible: iaDisponible(),
    };
  });
}

function puedeConfigurar(ctx: Contexto): string | null {
  if (!puede(ctx, 'CONFIGURAR')) return 'No tienes permiso para configurar la empresa.';
  if (!tieneAutomatizaciones(ctx)) return 'El asistente de IA viene en los planes con automatizaciones.';
  return null;
}

export async function guardarConfigIA(ctx: Contexto, datos: FormData): Promise<Estado> {
  const no = puedeConfigurar(ctx);
  if (no) return { error: no };
  const { criterios, errores } = leerCriterios(String(datos.get('etiquetas') ?? ''));
  if (errores.length) return { error: errores.slice(0, 3).join(' ') };
  const r = CONFIG.safeParse({
    activo: datos.get('activo') === 'on',
    modo: String(datos.get('modo')),
    nombre: String(datos.get('nombre') ?? ''),
    canales: datos.getAll('canales').map(String),
    conocimiento: String(datos.get('conocimiento') ?? '').replace(/\r\n/g, '\n').trim(),
    instrucciones: String(datos.get('instrucciones') ?? '').replace(/\r\n/g, '\n').trim(),
    etiquetas: criterios,
    maxRespuestas: Math.floor(Number(datos.get('maxRespuestas'))),
  });
  if (!r.success) {
    const i = r.error.issues[0];
    const campo: Record<string, string> = { conocimiento: 'Lo que sabe', instrucciones: 'Indicaciones', nombre: 'Nombre', maxRespuestas: 'Respuestas seguidas' };
    return { error: `${campo[String(i.path[0])] ?? 'Revisa los datos'}: ${i.message}` };
  }
  const c = r.data;
  if (c.activo && !iaDisponible()) return { error: 'La IA no está configurada en este servidor (falta ANTHROPIC_API_KEY).' };
  await enEmpresa(ctx, async (tx) => {
    const validos = new Set((await tx.canal.findMany({ select: { id: true } })).map((x) => x.id));
    const data = { ...c, canales: c.canales.filter((x) => validos.has(x)), etiquetas: c.etiquetas as object };
    await tx.asistenteIA.upsert({ where: { empresaId: ctx.empresaId }, create: { empresaId: ctx.empresaId, ...data }, update: data });
    await auditar(ctx, tx, 'CONFIGURAR_IA', 'AsistenteIA', ctx.empresaId, `${c.activo ? 'encendido' : 'apagado'} · ${c.modo}`);
  });
  return { ok: c.activo ? (c.modo === 'AUTOMATICO' ? 'Guardado: la IA responde sola en los canales elegidos.' : 'Guardado: la IA sugiere respuestas.') : 'Guardado (apagado).' };
}

/** Prueba con un mensaje inventado, sin enviar nada. Usa lo que está escrito en el formulario. */
export async function probarIA(ctx: Contexto, datos: FormData): Promise<Estado & { respuesta?: RespuestaIA }> {
  const no = puedeConfigurar(ctx);
  if (no) return { error: no };
  const mensaje = String(datos.get('prueba') ?? '').trim().slice(0, 2000);
  if (!mensaje) return { error: 'Escribe un mensaje de prueba, como lo escribiría un cliente.' };
  const { criterios } = leerCriterios(String(datos.get('etiquetas') ?? ''));
  const config = {
    nombre: String(datos.get('nombre') ?? '').trim() || 'Asistente',
    conocimiento: String(datos.get('conocimiento') ?? '').slice(0, 20_000),
    instrucciones: String(datos.get('instrucciones') ?? '').slice(0, 3_000),
    etiquetas: criterios,
  };
  const freno = await enEmpresa(ctx, bloqueo);
  if (freno) return { error: freno };
  try {
    const { respuesta, uso } = await responderConIA({
      sistema: armarSistema(config, ctx.empresa.nombre),
      turnos: [{ role: 'user', content: mensaje }],
      nota: notaDelMomento({ canal: 'WHATSAPP', cliente: 'Cliente de prueba', ahora: new Date(), zona: ctx.empresa.zonaHoraria }),
    });
    await anotarUso(ctx.empresaId, 'PRUEBA', uso);
    return { ok: 'Así respondería.', respuesta: depurarRespuesta(respuesta, criterios, 'WHATSAPP') };
  } catch (e) {
    return { error: e instanceof ErrorIA ? e.message : 'No se pudo probar.' };
  }
}

// --- En una conversación -----------------------------------------------------------

/** Todo lo que hace falta para pedirle una respuesta a la IA sobre una conversación. */
async function contextoConversacion(tx: Tx, conversacionId: string) {
  const c = await tx.conversacion.findUnique({
    where: { id: conversacionId },
    select: {
      id: true,
      canalId: true,
      cerrada: true,
      iaPausada: true,
      iaRespuestas: true,
      contactoId: true,
      canal: { select: { tipo: true } },
      contacto: { select: { nombres: true, apellidos: true, etiquetas: true } },
      empresa: { select: { nombre: true, zonaHoraria: true } },
      mensajes: { select: { id: true, sentido: true, cuerpo: true }, orderBy: { creadoEn: 'desc' }, take: 40 },
    },
  });
  if (!c) return null;
  const fila = await tx.asistenteIA.findFirst();
  const historial = [...c.mensajes].reverse().map((m) => ({ id: m.id, sentido: m.sentido === 'ENTRANTE' ? ('ENTRANTE' as const) : ('SALIENTE' as const), cuerpo: m.cuerpo }));
  return {
    c,
    config: leerConfig(fila),
    historial,
    ultimo: historial.at(-1) ?? null,
    cliente: `${c.contacto.nombres} ${c.contacto.apellidos}`.trim(),
  };
}

type Ctx = NonNullable<Awaited<ReturnType<typeof contextoConversacion>>>;

function pedido(x: Ctx) {
  const turnos = armarTurnos(x.historial);
  if (!turnos) return null;
  return {
    sistema: armarSistema(x.config, x.c.empresa.nombre),
    turnos,
    nota: notaDelMomento({
      canal: x.c.canal.tipo,
      cliente: x.cliente,
      ahora: new Date(),
      zona: x.c.empresa.zonaHoraria,
      respuestasSeguidas: x.c.iaRespuestas,
      maximo: x.config.maxRespuestas,
    }),
  };
}

/** Propone una respuesta al último mensaje del cliente; no envía nada. */
export async function sugerirRespuesta(ctx: Contexto, conversacionId: string): Promise<Estado & { texto?: string; aviso?: string }> {
  const r = await enEmpresa(ctx, async (tx) => {
    const visible = await tx.conversacion.count({ where: { id: conversacionId, ...(await filtroContacto(ctx, tx)) } });
    if (!visible) return { error: 'La conversación no existe.' };
    const freno = await bloqueo(tx);
    if (freno) return { error: freno };
    const x = await contextoConversacion(tx, conversacionId);
    if (!x?.config.activo) return { error: 'El asistente de IA está apagado (Configuración → IA).' };
    const p = pedido(x);
    if (!p) return { error: 'El último mensaje ya es del equipo: no hay nada que responder.' };
    return { x, p };
  });
  if ('error' in r) return { error: r.error };
  try {
    const { respuesta, uso } = await responderConIA(r.p);
    await anotarUso(ctx.empresaId, 'SUGERENCIA', uso);
    const d = depurarRespuesta(respuesta, r.x.config.etiquetas, r.x.c.canal.tipo);
    const aviso = d.pasarAPersona ? `La IA sugiere que lo atienda una persona: ${d.motivo}` : undefined;
    if (!d.responder) return { ok: 'La IA cree que este mensaje no necesita respuesta.', aviso };
    return { ok: 'Sugerencia lista: revísala antes de enviar.', texto: d.respuesta, aviso };
  } catch (e) {
    return { error: e instanceof ErrorIA ? e.message : 'No se pudo sugerir.' };
  }
}

/** Resume la conversación y lo deja como nota en el historial del contacto. */
export async function resumirConversacion(ctx: Contexto, conversacionId: string): Promise<Estado> {
  const r = await enEmpresa(ctx, async (tx) => {
    const visible = await tx.conversacion.count({ where: { id: conversacionId, ...(await filtroContacto(ctx, tx)) } });
    if (!visible) return { error: 'La conversación no existe.' };
    const freno = await bloqueo(tx);
    if (freno) return { error: freno };
    const x = await contextoConversacion(tx, conversacionId);
    if (!x) return { error: 'La conversación no existe.' };
    // Para resumir da igual quién habló último: se agrega una línea del cliente si hace falta.
    const turnos = armarTurnos([...x.historial, ...(x.ultimo?.sentido === 'SALIENTE' ? [{ sentido: 'ENTRANTE' as const, cuerpo: '(fin de la conversación)' }] : [])]);
    if (!turnos) return { error: 'No hay mensajes para resumir.' };
    return { x, turnos };
  });
  if ('error' in r) return { error: r.error };
  try {
    const { resumen, uso } = await resumirConIA({
      turnos: r.turnos,
      empresa: r.x.c.empresa.nombre,
      nota: `Resume la conversación anterior para el equipo. Cliente: ${r.x.cliente || 'sin nombre'}.`,
    });
    await anotarUso(ctx.empresaId, 'RESUMEN', uso);
    await enEmpresa(ctx, (tx) =>
      tx.actividad.create({
        data: { empresaId: ctx.empresaId, tipo: 'NOTA', titulo: 'Resumen de la conversación (IA)', detalle: resumen, contactoId: r.x.c.contactoId, autorId: ctx.membresiaId },
      }),
    );
    return { ok: 'Resumen guardado como nota en la ficha del contacto.' };
  } catch (e) {
    return { error: e instanceof ErrorIA ? e.message : 'No se pudo resumir.' };
  }
}

export async function reanudarIA(ctx: Contexto, conversacionId: string, reanudar: boolean): Promise<void> {
  await enEmpresa(ctx, async (tx) => {
    await tx.conversacion.updateMany({
      where: { id: conversacionId, ...(await filtroContacto(ctx, tx)) },
      data: reanudar ? { iaPausada: false, iaMotivo: null, iaRespuestas: 0 } : { iaPausada: true, iaMotivo: `La pausó ${ctx.nombre}` },
    });
  });
  // Si el cliente ya está esperando, la IA le responde.
  if (reanudar) programarRespuestaIA(ctx.empresaId, conversacionId, 0);
}

// --- Responder solo ---------------------------------------------------------------

const temporizadores = new Map<string, ReturnType<typeof setTimeout>>();
const enCurso = new Set<string>();

/**
 * Llega un mensaje: se espera unos segundos (el cliente suele escribir en
 * varios mensajes) y se responde todo junto. Un mensaje nuevo reinicia la espera.
 */
export function programarRespuestaIA(empresaId: string, conversacionId: string, esperaMs = ESPERA_MS()): void {
  if (!iaDisponible()) return;
  const previo = temporizadores.get(conversacionId);
  if (previo) clearTimeout(previo);
  temporizadores.set(
    conversacionId,
    setTimeout(() => {
      temporizadores.delete(conversacionId);
      responderSolo(empresaId, conversacionId).catch((e) => console.error('[ia] respuesta automática', conversacionId, e));
    }, esperaMs),
  );
}

async function pasarAPersona(empresaId: string, x: Ctx, motivo: string) {
  await comoEmpresa(empresaId, async (tx) => {
    await tx.conversacion.update({ where: { id: x.c.id }, data: { iaPausada: true, iaMotivo: motivo, noLeida: true } });
    await registrarEvento({ empresaId, membresiaId: null }, tx, { contactoId: x.c.contactoId, titulo: 'La IA pasó la conversación al equipo', detalle: motivo });
  });
  await emitir(empresaId, [{ tipo: 'IA_PASA_A_PERSONA', contactoId: x.c.contactoId, conversacionId: x.c.id, motivo }]);
}

async function ponerEtiquetas(empresaId: string, x: Ctx, etiquetas: string[]) {
  const nuevas = etiquetas.filter((e) => !x.c.contacto.etiquetas.some((t) => t.toLowerCase() === e.toLowerCase()));
  if (!nuevas.length) return;
  await comoEmpresa(empresaId, async (tx) => {
    await tx.contacto.update({ where: { id: x.c.contactoId }, data: { etiquetas: { push: nuevas } } });
    await registrarEvento({ empresaId, membresiaId: null }, tx, { contactoId: x.c.contactoId, titulo: `La IA le puso: ${nuevas.join(', ')}` });
  });
  const eventos: Evento[] = nuevas.map((etiqueta) => ({ tipo: 'ETIQUETA_AGREGADA', contactoId: x.c.contactoId, etiqueta }));
  await emitir(empresaId, eventos);
}

export async function responderSolo(empresaId: string, conversacionId: string): Promise<string> {
  if (enCurso.has(conversacionId)) {
    // Ya está respondiendo: se vuelve a mirar cuando termine.
    programarRespuestaIA(empresaId, conversacionId);
    return 'en curso';
  }
  enCurso.add(conversacionId);
  try {
    const listo = await comoEmpresa(empresaId, async (tx) => {
      const x = await contextoConversacion(tx, conversacionId);
      if (!x) return { motivo: 'no existe' };
      const freno = await bloqueo(tx);
      const motivo = motivoParaNoResponder({
        activo: x.config.activo && !freno,
        modo: x.config.modo,
        canales: x.config.canales,
        canalId: x.c.canalId,
        pausada: x.c.iaPausada,
        respuestasSeguidas: x.c.iaRespuestas,
        maxRespuestas: x.config.maxRespuestas,
        ultimoEsDelCliente: x.ultimo?.sentido === 'ENTRANTE',
        usoDelMes: 0,
        topeDelMes: 1,
      });
      return { x, motivo };
    });
    if (!listo.x) return listo.motivo;
    const x = listo.x;
    if (listo.motivo === 'tope de la conversación') {
      await pasarAPersona(empresaId, x, `La IA ya respondió ${x.config.maxRespuestas} veces seguidas.`);
      return listo.motivo;
    }
    if (listo.motivo) return listo.motivo;
    const p = pedido(x);
    if (!p) return 'nada que responder';

    let resultado: Awaited<ReturnType<typeof responderConIA>>;
    try {
      resultado = await responderConIA(p);
    } catch (e) {
      // Que el cliente no quede esperando: lo ve el equipo.
      await pasarAPersona(empresaId, x, e instanceof ErrorIA ? `La IA no pudo responder: ${e.message}` : 'La IA no pudo responder.');
      return 'error de la IA';
    }
    const { respuesta, uso } = resultado;
    await anotarUso(empresaId, 'RESPUESTA', uso);
    const d = depurarRespuesta(respuesta, x.config.etiquetas, x.c.canal.tipo);

    // Mientras pensaba pudo llegar otro mensaje o escribir alguien del equipo.
    const ahora = await comoEmpresa(empresaId, (tx) =>
      tx.conversacion.findUnique({
        where: { id: conversacionId },
        select: { iaPausada: true, mensajes: { select: { id: true }, orderBy: { creadoEn: 'desc' }, take: 1 } },
      }),
    );
    if (!ahora || ahora.iaPausada || ahora.mensajes[0]?.id !== x.ultimo?.id) return 'cambió mientras pensaba';

    if (d.responder) {
      const r = await responderPorIA(empresaId, conversacionId, d.respuesta);
      if (!r.ok) {
        await pasarAPersona(empresaId, x, `La IA no pudo enviar su respuesta: ${r.error}`);
        return 'no se envió';
      }
      await comoEmpresa(empresaId, (tx) => tx.conversacion.update({ where: { id: conversacionId }, data: { iaRespuestas: { increment: 1 } } }));
    }
    await ponerEtiquetas(empresaId, x, d.etiquetas);
    if (d.pasarAPersona) await pasarAPersona(empresaId, x, d.motivo);
    return d.responder ? 'respondió' : 'sin respuesta';
  } catch (e) {
    console.error('[ia]', e);
    return 'error';
  } finally {
    enCurso.delete(conversacionId);
  }
}

export type { Criterio };

/** Para la pantalla de una conversación: si hay asistente y cómo trabaja. */
export async function asistenteDeEmpresa(ctx: Contexto): Promise<{ modo: 'SUGERIR' | 'AUTOMATICO'; canales: string[] } | null> {
  if (!iaDisponible() || !tieneAutomatizaciones(ctx)) return null;
  const fila = await enEmpresa(ctx, (tx) => tx.asistenteIA.findFirst({ where: { activo: true }, select: { modo: true, canales: true } }));
  return fila ? { modo: fila.modo === 'AUTOMATICO' ? 'AUTOMATICO' : 'SUGERIR', canales: fila.canales } : null;
}
