import 'server-only';
import { comoEmpresa, comoSistema } from '../db.ts';
import { enEmpresa, type Contexto } from '../contexto.ts';
import { cifrar, descifrar } from '@/canales/cifrado.ts';
import {
  borrarEvento,
  calendarioSimulado,
  canjearCodigo,
  enlaceParaConectar,
  ErrorCalendario,
  guardarEvento,
  leerOcupados,
  proveedorDisponible,
  renovar,
  revocar,
} from '../calendarios.ts';
import { firmarEstado, hayQueRenovar, leerEstado, PROVEEDORES_CALENDARIO, type Credenciales, type ProveedorCalendario } from '@/nucleo/calendarios-externos.ts';
import type { Ocupado } from '@/nucleo/agenda.ts';
import { urlPublica } from './cobros.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Cada persona conecta su Google Calendar u Outlook: lo que tiene ocupado allá
// cuenta para las reservas en línea, y sus citas de olú se copian allá.

function secreto(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('Falta SESSION_SECRET');
  return s;
}

type Conexion = {
  id: string;
  empresaId: string;
  membresiaId: string;
  proveedor: string;
  credenciales: string;
  estado: string;
};

// --- La pantalla de cada persona --------------------------------------------------------

export async function miCalendario(ctx: Contexto) {
  const c = await enEmpresa(ctx, (tx) =>
    tx.calendarioConectado.findUnique({
      where: { membresiaId: ctx.membresiaId },
      select: { proveedor: true, cuenta: true, leerOcupados: true, escribirCitas: true, estado: true, ultimoError: true, usadoEn: true, creadoEn: true },
    }),
  );
  return {
    conexion: c ? { ...c, proveedor: c.proveedor as ProveedorCalendario, nombre: PROVEEDORES_CALENDARIO[c.proveedor as ProveedorCalendario]?.nombre ?? c.proveedor } : null,
    disponibles: { GOOGLE: proveedorDisponible('GOOGLE'), MICROSOFT: proveedorDisponible('MICROSOFT') },
    simulado: calendarioSimulado(),
  };
}

/** Adónde mandar a la persona para que autorice. */
export function enlaceConectar(ctx: Contexto, proveedor: ProveedorCalendario): string {
  const estado = firmarEstado({ empresaId: ctx.empresaId, membresiaId: ctx.membresiaId, proveedor }, secreto(), Date.now());
  return enlaceParaConectar(proveedor, estado);
}

/** La vuelta del proveedor: guarda la conexión de quien tiene la sesión abierta (y de nadie más). */
export async function completarConexion(ctx: Contexto, proveedor: ProveedorCalendario, codigo: string, estadoTexto: string): Promise<Estado> {
  const e = leerEstado(estadoTexto, secreto(), Date.now());
  if (!e || e.proveedor !== proveedor || e.empresaId !== ctx.empresaId || e.membresiaId !== ctx.membresiaId) {
    return { error: 'El enlace para conectar venció o no es tuyo. Vuelve a intentarlo desde Agenda → Mi calendario.' };
  }
  let canje;
  try {
    canje = await canjearCodigo(proveedor, codigo);
  } catch (err) {
    return { error: err instanceof ErrorCalendario ? err.message : 'No se pudo conectar el calendario.' };
  }
  const credenciales = cifrar(canje.credenciales);
  const previa = await enEmpresa(ctx, (tx) => tx.calendarioConectado.findUnique({ where: { membresiaId: ctx.membresiaId }, select: { id: true, proveedor: true } }));
  await enEmpresa(ctx, async (tx) => {
    if (previa && previa.proveedor !== proveedor) {
      // Otro proveedor: las copias viejas quedan allá; las citas se copian al nuevo.
      await tx.cita.updateMany({ where: { eventoConexionId: previa.id }, data: { eventoExterno: null, eventoConexionId: null } });
      await tx.calendarioConectado.delete({ where: { id: previa.id } });
    }
    await tx.calendarioConectado.upsert({
      where: { membresiaId: ctx.membresiaId },
      create: { empresaId: ctx.empresaId, membresiaId: ctx.membresiaId, proveedor, cuenta: canje.cuenta, credenciales },
      update: { proveedor, cuenta: canje.cuenta, credenciales, estado: 'CONECTADO', ultimoError: null },
    });
    // Las citas que vienen se copian al calendario recién conectado.
    await tx.cita.updateMany({
      where: { responsableId: ctx.membresiaId, estado: { not: 'CANCELADA' }, fin: { gt: new Date() } },
      data: { porSincronizar: true },
    });
  });
  void sincronizarPendientes(true).catch((err) => console.error('[calendarios] copiar citas', err));
  return { ok: `Listo: ${PROVEEDORES_CALENDARIO[proveedor].nombre} (${canje.cuenta}) quedó conectado.` };
}

export async function desconectarCalendario(ctx: Contexto): Promise<Estado> {
  const c = await enEmpresa(ctx, (tx) => tx.calendarioConectado.findUnique({ where: { membresiaId: ctx.membresiaId } }));
  if (!c) return { error: 'No tienes un calendario conectado.' };
  try {
    await revocar(c.proveedor as ProveedorCalendario, descifrar<Credenciales>(c.credenciales));
  } catch (e) {
    console.error('[calendarios] revocar', e);
  }
  await enEmpresa(ctx, async (tx) => {
    await tx.cita.updateMany({ where: { eventoConexionId: c.id }, data: { eventoExterno: null, eventoConexionId: null } });
    await tx.calendarioConectado.delete({ where: { id: c.id } });
  });
  return { ok: 'Calendario desconectado. Las citas que ya se copiaron se quedan allá.' };
}

export async function guardarOpcionesCalendario(ctx: Contexto, datos: FormData): Promise<Estado> {
  const leer = datos.get('leerOcupados') === 'on';
  const escribir = datos.get('escribirCitas') === 'on';
  const n = await enEmpresa(ctx, async (tx) => {
    const r = await tx.calendarioConectado.updateMany({ where: { membresiaId: ctx.membresiaId }, data: { leerOcupados: leer, escribirCitas: escribir } });
    if (r.count && escribir) {
      await tx.cita.updateMany({ where: { responsableId: ctx.membresiaId, estado: { not: 'CANCELADA' }, fin: { gt: new Date() }, eventoExterno: null }, data: { porSincronizar: true } });
    }
    return r.count;
  });
  if (!n) return { error: 'No tienes un calendario conectado.' };
  if (escribir) void sincronizarPendientes(true).catch((err) => console.error('[calendarios] copiar citas', err));
  return { ok: 'Guardado.' };
}

// --- Credenciales vivas -------------------------------------------------------------------

/** Corre una llamada con un token vigente; anota el error si la hay (y si hay que volver a conectar). */
async function conAcceso<T>(c: Conexion, fn: (acceso: string, proveedor: ProveedorCalendario) => Promise<T>): Promise<T> {
  const proveedor = c.proveedor as ProveedorCalendario;
  try {
    let cred = descifrar<Credenciales>(c.credenciales);
    if (hayQueRenovar(cred, Date.now())) {
      cred = await renovar(proveedor, cred);
      await comoEmpresa(c.empresaId, (tx) => tx.calendarioConectado.update({ where: { id: c.id }, data: { credenciales: cifrar(cred) } }));
    }
    const r = await fn(cred.acceso, proveedor);
    await comoEmpresa(c.empresaId, (tx) => tx.calendarioConectado.update({ where: { id: c.id }, data: { usadoEn: new Date(), ultimoError: null } }));
    return r;
  } catch (e) {
    const mensaje = e instanceof ErrorCalendario ? e.message : 'No se pudo hablar con el calendario.';
    const reconectar = e instanceof ErrorCalendario && e.reconectar;
    await comoEmpresa(c.empresaId, (tx) =>
      tx.calendarioConectado.update({ where: { id: c.id }, data: { ultimoError: mensaje, ...(reconectar ? { estado: 'ERROR' } : {}) } }),
    ).catch(() => {});
    throw e;
  }
}

// --- Ocupados para las reservas ---------------------------------------------------------

const cache = new Map<string, { hasta: number; tramos: Ocupado[] }>();
const VIGENCIA_CACHE = 60_000;

/**
 * Lo ocupado en los calendarios conectados de estas personas. Si un calendario
 * no responde, se sigue sin él (la reserva no se cae por eso) y queda anotado.
 */
export async function ocupadosExternos(empresaId: string, personas: string[], desde: Date, hasta: Date): Promise<Ocupado[]> {
  if (!personas.length) return [];
  const conexiones = await comoEmpresa(empresaId, (tx) =>
    tx.calendarioConectado.findMany({
      where: { membresiaId: { in: personas }, estado: 'CONECTADO', leerOcupados: true },
      select: { id: true, empresaId: true, membresiaId: true, proveedor: true, credenciales: true, estado: true },
    }),
  );
  const ahora = Date.now();
  const partes = await Promise.all(
    conexiones.map(async (c) => {
      const clave = `${c.id}:${desde.getTime()}:${hasta.getTime()}`;
      const guardado = cache.get(clave);
      if (guardado && guardado.hasta > ahora) return guardado.tramos;
      try {
        const tramos = (await conAcceso(c, (acceso, p) => leerOcupados(p, acceso, desde, hasta))).map((t) => ({ personaId: c.membresiaId, inicio: t.inicio, fin: t.fin }));
        if (cache.size > 500) cache.clear();
        cache.set(clave, { hasta: ahora + VIGENCIA_CACHE, tramos });
        return tramos;
      } catch (e) {
        console.error('[calendarios] ocupados', c.id, e instanceof Error ? e.message : e);
        return [];
      }
    }),
  );
  return partes.flat();
}

// --- Copiar las citas al calendario ------------------------------------------------------

/** Lleva una cita al calendario de quien atiende: la crea, la cambia o la borra si se canceló. */
export async function sincronizarCita(empresaId: string, citaId: string): Promise<void> {
  const cita = await comoEmpresa(empresaId, (tx) =>
    tx.cita.findUnique({
      where: { id: citaId },
      include: {
        contacto: { select: { id: true, nombres: true, apellidos: true } },
        responsable: { select: { calendarioConectado: { select: { id: true, empresaId: true, membresiaId: true, proveedor: true, credenciales: true, estado: true, escribirCitas: true } } } },
      },
    }),
  );
  if (!cita) return;
  const destino = cita.responsable?.calendarioConectado;
  const usable = destino && destino.estado === 'CONECTADO' && destino.escribirCitas ? destino : null;
  const cancelada = cita.estado === 'CANCELADA';
  let eventoExterno = cita.eventoExterno;
  let eventoConexionId = cita.eventoConexionId;

  // La copia vieja se borra si la cita se canceló o cambió de persona.
  if (eventoExterno && eventoConexionId && (cancelada || eventoConexionId !== usable?.id)) {
    const vieja = await comoEmpresa(empresaId, (tx) => tx.calendarioConectado.findUnique({ where: { id: eventoConexionId! } }));
    if (vieja && vieja.estado === 'CONECTADO') {
      const id = eventoExterno;
      await conAcceso(vieja, (acceso, p) => borrarEvento(p, acceso, id));
    }
    eventoExterno = null;
    eventoConexionId = null;
  }

  if (!cancelada && usable) {
    const existente = eventoConexionId === usable.id ? eventoExterno : null;
    eventoExterno = await conAcceso(usable, (acceso, p) =>
      guardarEvento(p, acceso, existente, {
        titulo: cita.titulo,
        contacto: `${cita.contacto.nombres} ${cita.contacto.apellidos}`.trim(),
        inicio: cita.inicio,
        fin: cita.fin,
        lugar: cita.lugar,
        notas: cita.notas,
        enlace: `${urlPublica()}/contactos/${cita.contacto.id}`,
      }),
    );
    eventoConexionId = usable.id;
  }

  // El id del evento se guarda siempre (para no duplicarlo); sigue pendiente si la cita cambió mientras tanto.
  // SQL directo para no mover actualizadoEn.
  await comoEmpresa(
    empresaId,
    (tx) => tx.$executeRaw`
      UPDATE "Cita" SET "eventoExterno" = ${eventoExterno}, "eventoConexionId" = ${eventoConexionId},
        "porSincronizar" = CASE WHEN "actualizadoEn" = ${cita.actualizadoEn.toISOString().slice(0, 23)}::timestamp(3) THEN false ELSE "porSincronizar" END
      WHERE "id" = ${citaId}`,
  );
}

/** Después de cambiar una cita: la lleva al calendario sin que un error ahí afecte al que la cambió. */
export async function llevarAlCalendario(empresaId: string, citaId: string | undefined): Promise<void> {
  if (!citaId) return;
  try {
    await sincronizarCita(empresaId, citaId);
  } catch (e) {
    console.error('[calendarios] cita', citaId, e instanceof Error ? e.message : e);
  }
}

let ultimaRonda = 0;

/** Cada minuto: las citas con cambios que no llegaron al calendario (se reintentan hasta un día). */
export async function sincronizarPendientes(ya = false): Promise<number> {
  const ahora = Date.now();
  if (!ya && ahora - ultimaRonda < 60_000) return 0;
  ultimaRonda = ahora;
  const pendientes = await comoSistema((tx) =>
    tx.cita.findMany({ where: { porSincronizar: true }, select: { id: true, empresaId: true, actualizadoEn: true }, orderBy: { actualizadoEn: 'asc' }, take: 50 }),
  );
  let n = 0;
  for (const p of pendientes) {
    try {
      await sincronizarCita(p.empresaId, p.id);
      n++;
    } catch (e) {
      console.error('[calendarios] pendiente', p.id, e instanceof Error ? e.message : e);
      if (p.actualizadoEn.getTime() < ahora - 86_400_000) {
        await comoEmpresa(p.empresaId, (tx) => tx.cita.update({ where: { id: p.id }, data: { porSincronizar: false } })).catch(() => {});
      }
    }
  }
  return n;
}
