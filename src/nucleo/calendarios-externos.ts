// Google Calendar y Outlook (Microsoft 365): lo que no habla con la red.
// Enlaces de autorización, el "state" firmado del OAuth, cómo se leen los
// ocupados y cómo se arma cada evento. Lo que llama a las APIs está en
// src/lib/calendarios.ts.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const PROVEEDORES_CALENDARIO = {
  GOOGLE: {
    nombre: 'Google Calendar',
    autorizar: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    // Solo eventos (crear/cambiar/borrar los suyos) y disponibilidad: olú no lee el contenido de las demás citas.
    alcances: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.freebusy'],
  },
  MICROSOFT: {
    nombre: 'Outlook',
    autorizar: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    alcances: ['openid', 'email', 'offline_access', 'User.Read', 'Calendars.ReadWrite'],
  },
} as const;

export type ProveedorCalendario = keyof typeof PROVEEDORES_CALENDARIO;

export function esProveedorCalendario(v: unknown): v is ProveedorCalendario {
  return typeof v === 'string' && v in PROVEEDORES_CALENDARIO;
}

/** Ruta en olú a la que vuelve el proveedor después de autorizar. */
export function rutaVuelta(p: ProveedorCalendario): string {
  return `/api/calendarios/${p.toLowerCase()}/vuelta`;
}

export function enlaceAutorizacion(p: ProveedorCalendario, clienteId: string, vuelta: string, estado: string, pista?: string): string {
  const c = PROVEEDORES_CALENDARIO[p];
  const q = new URLSearchParams({
    client_id: clienteId,
    redirect_uri: vuelta,
    response_type: 'code',
    scope: c.alcances.join(' '),
    state: estado,
  });
  if (p === 'GOOGLE') {
    // offline + consent: sin esto Google no entrega el token de refresco.
    q.set('access_type', 'offline');
    q.set('prompt', 'consent');
    q.set('include_granted_scopes', 'true');
  } else {
    q.set('response_mode', 'query');
    q.set('prompt', 'select_account');
  }
  if (pista) q.set('login_hint', pista);
  return `${c.autorizar}?${q.toString()}`;
}

// --- El "state" del OAuth: quién conecta, firmado y con vencimiento ------------------

export interface EstadoOAuth {
  empresaId: string;
  membresiaId: string;
  proveedor: ProveedorCalendario;
  /** Milisegundos. */
  vence: number;
  /** Aleatorio: dos intentos nunca dan el mismo texto. */
  n: string;
}

const VIGENCIA_ESTADO = 15 * 60_000;

function firma(cuerpo: string, secreto: string): string {
  return createHmac('sha256', secreto).update(`calendario:${cuerpo}`).digest('base64url');
}

export function firmarEstado(e: Omit<EstadoOAuth, 'vence' | 'n'>, secreto: string, ahora: number): string {
  const cuerpo = Buffer.from(JSON.stringify({ ...e, vence: ahora + VIGENCIA_ESTADO, n: randomBytes(8).toString('base64url') })).toString('base64url');
  return `${cuerpo}.${firma(cuerpo, secreto)}`;
}

export function leerEstado(texto: string, secreto: string, ahora: number): EstadoOAuth | null {
  const [cuerpo, f] = texto.split('.');
  if (!cuerpo || !f) return null;
  const esperada = Buffer.from(firma(cuerpo, secreto));
  const dada = Buffer.from(f);
  if (esperada.length !== dada.length || !timingSafeEqual(esperada, dada)) return null;
  try {
    const e = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as EstadoOAuth;
    if (!esProveedorCalendario(e.proveedor) || typeof e.vence !== 'number' || e.vence < ahora) return null;
    return e;
  } catch {
    return null;
  }
}

// --- Tokens ---------------------------------------------------------------------------

export interface Credenciales {
  refresco: string;
  acceso: string;
  /** Milisegundos. */
  expira: number;
}

/** El token de acceso se renueva un minuto antes de vencer. */
export function hayQueRenovar(c: Credenciales, ahora: number): boolean {
  return !c.acceso || c.expira - 60_000 <= ahora;
}

/** El correo que viene en el id_token (llegó directo del proveedor por TLS: no hace falta verificar la firma). */
export function correoDeIdToken(idToken: string | undefined): string | null {
  const parte = idToken?.split('.')[1];
  if (!parte) return null;
  try {
    const d = JSON.parse(Buffer.from(parte, 'base64url').toString('utf8')) as { email?: string; preferred_username?: string };
    return d.email ?? d.preferred_username ?? null;
  } catch {
    return null;
  }
}

// --- Ocupados -------------------------------------------------------------------------

export interface Tramo {
  inicio: Date;
  fin: Date;
}

function tramoValido(t: Tramo): boolean {
  return !Number.isNaN(t.inicio.getTime()) && !Number.isNaN(t.fin.getTime()) && t.fin > t.inicio;
}

/** Respuesta de POST /calendar/v3/freeBusy. */
export function ocupadosDeGoogle(r: unknown, calendario = 'primary'): Tramo[] {
  const busy = (r as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> })?.calendars?.[calendario]?.busy ?? [];
  return busy.map((b) => ({ inicio: new Date(b.start), fin: new Date(b.end) })).filter(tramoValido);
}

/** Fecha de Graph con Prefer: outlook.timezone="UTC" (viene sin zona). */
function fechaGraph(v: string | undefined): Date {
  if (!v) return new Date(Number.NaN);
  return new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(v) ? v : `${v}Z`);
}

/** Respuesta de GET /me/calendarView: cuenta todo lo que no esté libre ni cancelado. */
export function ocupadosDeMicrosoft(r: unknown): Tramo[] {
  const eventos = (r as { value?: { showAs?: string; isCancelled?: boolean; start?: { dateTime: string }; end?: { dateTime: string } }[] })?.value ?? [];
  return eventos
    .filter((e) => e.showAs !== 'free' && e.showAs !== 'workingElsewhere' && !e.isCancelled)
    .map((e) => ({ inicio: fechaGraph(e.start?.dateTime), fin: fechaGraph(e.end?.dateTime) }))
    .filter(tramoValido);
}

// --- Eventos --------------------------------------------------------------------------

export interface DatosEvento {
  titulo: string;
  contacto: string;
  inicio: Date;
  fin: Date;
  lugar: string | null;
  notas: string | null;
  enlace: string;
}

function descripcion(d: DatosEvento): string {
  return [`Con ${d.contacto}.`, d.notas ?? '', `Ficha en olú: ${d.enlace}`].filter(Boolean).join('\n\n');
}

export function eventoGoogle(d: DatosEvento) {
  return {
    summary: `${d.titulo} · ${d.contacto}`.slice(0, 250),
    description: descripcion(d),
    location: d.lugar ?? undefined,
    start: { dateTime: d.inicio.toISOString() },
    end: { dateTime: d.fin.toISOString() },
    source: { title: 'olú', url: d.enlace },
    extendedProperties: { private: { origen: 'olu' } },
  };
}

function fechaParaGraph(f: Date) {
  return { dateTime: f.toISOString().slice(0, 23), timeZone: 'UTC' };
}

export function eventoMicrosoft(d: DatosEvento) {
  return {
    subject: `${d.titulo} · ${d.contacto}`.slice(0, 250),
    body: { contentType: 'text', content: descripcion(d) },
    location: d.lugar ? { displayName: d.lugar } : undefined,
    start: fechaParaGraph(d.inicio),
    end: fechaParaGraph(d.fin),
    showAs: 'busy',
  };
}

/** Explica en palabras lo que respondió el proveedor. */
export function explicarErrorCalendario(estado: number, cuerpo: string): string {
  if (estado === 400 && /invalid_grant/.test(cuerpo)) return 'Se quitó el permiso o venció la conexión: vuelve a conectar el calendario.';
  if (estado === 401) return 'El permiso ya no vale: vuelve a conectar el calendario.';
  if (estado === 403) return 'El calendario no dio permiso para esto (revisa los permisos al conectar).';
  if (estado === 429) return 'El calendario pidió esperar (demasiadas consultas). Se reintenta solo.';
  if (estado >= 500) return 'El calendario no respondió. Se reintenta solo.';
  return `El calendario respondió ${estado}.`;
}

/** ¿El error obliga a conectar de nuevo? */
export function pideReconectar(estado: number, cuerpo: string): boolean {
  return estado === 401 || (estado === 400 && /invalid_grant/.test(cuerpo));
}
