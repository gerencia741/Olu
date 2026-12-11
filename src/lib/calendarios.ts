import 'server-only';
import {
  correoDeIdToken,
  enlaceAutorizacion,
  eventoGoogle,
  eventoMicrosoft,
  explicarErrorCalendario,
  ocupadosDeGoogle,
  ocupadosDeMicrosoft,
  pideReconectar,
  PROVEEDORES_CALENDARIO,
  rutaVuelta,
  type Credenciales,
  type DatosEvento,
  type ProveedorCalendario,
  type Tramo,
} from '@/nucleo/calendarios-externos.ts';
import { urlPublica } from './datos/cobros.ts';

// Llamadas a Google Calendar y Microsoft Graph. Las apps de OAuth son de olú
// (una para todas las empresas): GOOGLE_CLIENT_ID/SECRET y
// MICROSOFT_CLIENT_ID/SECRET. En desarrollo, CALENDARIO_SIMULADO=1 hace como
// si el proveedor respondiera, sin salir a la red.

export class ErrorCalendario extends Error {
  constructor(
    mensaje: string,
    readonly reconectar = false,
  ) {
    super(mensaje);
  }
}

export function calendarioSimulado(): boolean {
  return process.env.CALENDARIO_SIMULADO === '1' && process.env.NODE_ENV !== 'production';
}

function credencialesApp(p: ProveedorCalendario): { id: string; secreto: string } | null {
  const id = process.env[`${p}_CLIENT_ID`]?.trim();
  const secreto = process.env[`${p}_CLIENT_SECRET`]?.trim();
  return id && secreto ? { id, secreto } : null;
}

export function proveedorDisponible(p: ProveedorCalendario): boolean {
  return calendarioSimulado() || !!credencialesApp(p);
}

export function urlVuelta(p: ProveedorCalendario): string {
  return `${urlPublica()}${rutaVuelta(p)}`;
}

export function enlaceParaConectar(p: ProveedorCalendario, estado: string, pista?: string): string {
  if (calendarioSimulado()) return `${rutaVuelta(p)}?code=simulado&state=${encodeURIComponent(estado)}`;
  const app = credencialesApp(p);
  if (!app) throw new ErrorCalendario(`${PROVEEDORES_CALENDARIO[p].nombre} no está habilitado en este servidor.`);
  return enlaceAutorizacion(p, app.id, urlVuelta(p), estado, pista);
}

async function pedirToken(p: ProveedorCalendario, parametros: Record<string, string>) {
  const app = credencialesApp(p);
  if (!app) throw new ErrorCalendario(`${PROVEEDORES_CALENDARIO[p].nombre} no está habilitado en este servidor.`);
  const r = await fetch(PROVEEDORES_CALENDARIO[p].token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: app.id,
      client_secret: app.secreto,
      ...(p === 'MICROSOFT' ? { scope: PROVEEDORES_CALENDARIO.MICROSOFT.alcances.join(' ') } : {}),
      ...parametros,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await r.text();
  if (!r.ok) throw new ErrorCalendario(explicarErrorCalendario(r.status, texto), pideReconectar(r.status, texto));
  return JSON.parse(texto) as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string };
}

/** Cambia el código de la vuelta por tokens y averigua el correo de la cuenta. */
export async function canjearCodigo(p: ProveedorCalendario, codigo: string): Promise<{ credenciales: Credenciales; cuenta: string }> {
  if (calendarioSimulado()) {
    return { credenciales: { refresco: 'simulado', acceso: 'simulado', expira: Date.now() + 3_600_000 }, cuenta: `cuenta@${p.toLowerCase()}.simulado` };
  }
  const t = await pedirToken(p, { grant_type: 'authorization_code', code: codigo, redirect_uri: urlVuelta(p) });
  if (!t.refresh_token) throw new ErrorCalendario('El proveedor no entregó permiso permanente. Intenta conectar de nuevo.');
  const credenciales = { refresco: t.refresh_token, acceso: t.access_token, expira: Date.now() + t.expires_in * 1000 };
  let cuenta = correoDeIdToken(t.id_token);
  if (!cuenta && p === 'MICROSOFT') {
    const yo = (await api(p, credenciales.acceso, 'GET', 'https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName')) as {
      mail?: string;
      userPrincipalName?: string;
    };
    cuenta = yo.mail ?? yo.userPrincipalName ?? null;
  }
  return { credenciales, cuenta: cuenta ?? 'cuenta conectada' };
}

/** Un token de acceso nuevo con el de refresco. */
export async function renovar(p: ProveedorCalendario, c: Credenciales): Promise<Credenciales> {
  if (calendarioSimulado()) return { ...c, acceso: 'simulado', expira: Date.now() + 3_600_000 };
  const t = await pedirToken(p, { grant_type: 'refresh_token', refresh_token: c.refresco });
  return { refresco: t.refresh_token ?? c.refresco, acceso: t.access_token, expira: Date.now() + t.expires_in * 1000 };
}

/** Quita el permiso en el proveedor (Google lo permite; en Microsoft lo quita la persona en su cuenta). */
export async function revocar(p: ProveedorCalendario, c: Credenciales): Promise<void> {
  if (calendarioSimulado() || p !== 'GOOGLE') return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(c.refresco)}`, { method: 'POST', signal: AbortSignal.timeout(10_000) }).catch(() => {});
}

async function api(p: ProveedorCalendario, acceso: string, metodo: string, url: string, cuerpo?: unknown): Promise<unknown> {
  const r = await fetch(url, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${acceso}`,
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(p === 'MICROSOFT' ? { Prefer: 'outlook.timezone="UTC"' } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (metodo === 'DELETE' && (r.status === 404 || r.status === 410)) return null; // ya no estaba
  const texto = await r.text();
  if (!r.ok) throw new ErrorCalendario(explicarErrorCalendario(r.status, texto), pideReconectar(r.status, texto));
  return texto ? JSON.parse(texto) : null;
}

// --- Simulado ------------------------------------------------------------------------

const simulados: Map<string, DatosEvento> = ((globalThis as { __eventosSimulados?: Map<string, DatosEvento> }).__eventosSimulados ??= new Map());

/** Simulado: todos los días hay algo de 17:00 a 18:00 UTC (12:00 a 13:00 en Ecuador). */
function ocupadosSimulados(desde: Date, hasta: Date): Tramo[] {
  const tramos: Tramo[] = [];
  const d = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate()));
  for (; d < hasta; d.setUTCDate(d.getUTCDate() + 1)) {
    tramos.push({ inicio: new Date(d.getTime() + 17 * 3_600_000), fin: new Date(d.getTime() + 18 * 3_600_000) });
  }
  return tramos.filter((t) => t.fin > desde && t.inicio < hasta);
}

// --- Lo que usa olú ------------------------------------------------------------------

export async function leerOcupados(p: ProveedorCalendario, acceso: string, desde: Date, hasta: Date): Promise<Tramo[]> {
  if (calendarioSimulado()) return ocupadosSimulados(desde, hasta);
  if (p === 'GOOGLE') {
    const r = await api(p, acceso, 'POST', 'https://www.googleapis.com/calendar/v3/freeBusy', {
      timeMin: desde.toISOString(),
      timeMax: hasta.toISOString(),
      items: [{ id: 'primary' }],
    });
    return ocupadosDeGoogle(r);
  }
  const q = new URLSearchParams({ startDateTime: desde.toISOString(), endDateTime: hasta.toISOString(), $select: 'start,end,showAs,isCancelled', $top: '500' });
  return ocupadosDeMicrosoft(await api(p, acceso, 'GET', `https://graph.microsoft.com/v1.0/me/calendarView?${q.toString()}`));
}

/** Crea el evento (o lo cambia si ya existe) y devuelve su id. */
export async function guardarEvento(p: ProveedorCalendario, acceso: string, existente: string | null, d: DatosEvento): Promise<string> {
  if (calendarioSimulado()) {
    const id = existente ?? `sim-${simulados.size + 1}-${Date.now().toString(36)}`;
    simulados.set(id, d);
    console.log(`[calendario simulado] ${existente ? 'cambia' : 'crea'} ${id}: ${d.titulo} ${d.inicio.toISOString()}`);
    return id;
  }
  if (p === 'GOOGLE') {
    const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    if (existente) {
      try {
        await api(p, acceso, 'PATCH', `${base}/${encodeURIComponent(existente)}`, eventoGoogle(d));
        return existente;
      } catch (e) {
        if (!(e instanceof ErrorCalendario) || !/404|410/.test(e.message)) throw e; // lo borraron allá: se crea de nuevo
      }
    }
    return ((await api(p, acceso, 'POST', base, eventoGoogle(d))) as { id: string }).id;
  }
  const base = 'https://graph.microsoft.com/v1.0/me/events';
  if (existente) {
    try {
      await api(p, acceso, 'PATCH', `${base}/${encodeURIComponent(existente)}`, eventoMicrosoft(d));
      return existente;
    } catch (e) {
      if (!(e instanceof ErrorCalendario) || !/404/.test(e.message)) throw e;
    }
  }
  return ((await api(p, acceso, 'POST', base, eventoMicrosoft(d))) as { id: string }).id;
}

export async function borrarEvento(p: ProveedorCalendario, acceso: string, id: string): Promise<void> {
  if (calendarioSimulado()) {
    simulados.delete(id);
    console.log(`[calendario simulado] borra ${id}`);
    return;
  }
  const url =
    p === 'GOOGLE'
      ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`
      : `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(id)}`;
  await api(p, acceso, 'DELETE', url);
}
