// Reglas de las campañas masivas. Lógica pura: sin base ni servidor.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { esCorreo, normalizarCorreo, soloDigitos, type TipoCanal } from '../canales/comun.ts';
import { VARIABLES } from '../automatizaciones/reglas.ts';

export const ESTADOS_CAMPANA = {
  BORRADOR: 'Borrador',
  PROGRAMADA: 'Programada',
  ENVIANDO: 'Enviando',
  ENVIADA: 'Enviada',
  CANCELADA: 'Cancelada',
} as const;
export type EstadoCampana = keyof typeof ESTADOS_CAMPANA;

export function nombreEstado(estado: string): string {
  return ESTADOS_CAMPANA[estado as EstadoCampana] ?? estado;
}

/** Mientras la cuenta está en prueba, una campaña no puede pasar de aquí (freno al spam). */
export const TOPE_EN_PRUEBA = 100;
/** Mensajes por campaña en cada vuelta del proceso (cada 30 s por omisión). */
export const LOTE_POR_OMISION = 20;

// --- Segmento --------------------------------------------------------------

export interface Segmento {
  /** El contacto debe tener todas estas etiquetas. */
  etiquetas: string[];
  origen: string | null;
  responsableId: string | null;
  /** Una lista guardada de contactos: su filtro se suma a los de arriba. */
  listaId: string | null;
}

export const SEGMENTO_VACIO: Segmento = { etiquetas: [], origen: null, responsableId: null, listaId: null };

export function leerSegmento(v: unknown): Segmento {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const etiquetas = Array.isArray(o.etiquetas)
    ? [...new Set(o.etiquetas.filter((e): e is string => typeof e === 'string' && !!e.trim()).map((e) => e.trim()))].slice(0, 20)
    : [];
  const cadena = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  return { etiquetas, origen: cadena(o.origen), responsableId: cadena(o.responsableId), listaId: cadena(o.listaId) };
}

/** Filtro de Prisma para los contactos del segmento (se suma al de alcance del rol). */
export function filtroSegmento(s: Segmento) {
  return {
    ...(s.etiquetas.length ? { etiquetas: { hasEvery: s.etiquetas } } : {}),
    ...(s.origen ? { origen: s.origen } : {}),
    ...(s.responsableId ? { propietarioId: s.responsableId } : {}),
  };
}

export function describirSegmento(s: Segmento, responsable?: string | null, lista?: string | null): string {
  const partes: string[] = [];
  if (s.listaId) partes.push(`de la lista «${lista ?? 'eliminada'}»`);
  if (s.etiquetas.length) partes.push(`con ${s.etiquetas.length === 1 ? 'la etiqueta' : 'las etiquetas'} ${s.etiquetas.join(', ')}`);
  if (s.origen) partes.push(`que llegaron por ${s.origen}`);
  if (s.responsableId) partes.push(`a cargo de ${responsable ?? 'una persona'}`);
  return partes.length ? `Contactos ${partes.join(', ')}` : 'Todos los contactos';
}

// --- Destinatarios ------------------------------------------------------------

export interface ContactoCandidato {
  id: string;
  email: string | null;
  telefono: string | null;
  bajaCorreoEn: Date | null;
  bajaWhatsappEn: Date | null;
}

/** A dónde se le escribe por este tipo de canal, o null si no hay cómo. */
export function direccionPara(tipo: TipoCanal, c: Pick<ContactoCandidato, 'email' | 'telefono'>): string | null {
  const correo = c.email && esCorreo(normalizarCorreo(c.email)) ? normalizarCorreo(c.email) : '';
  const telefono = soloDigitos(c.telefono ?? '');
  const tel = telefono.length >= 7 ? telefono : '';
  if (tipo === 'CORREO') return correo || null;
  if (tipo === 'WHATSAPP') return tel || null;
  return tel || correo || null;
}

export function estaDeBaja(tipo: TipoCanal, c: Pick<ContactoCandidato, 'bajaCorreoEn' | 'bajaWhatsappEn'>): boolean {
  if (tipo === 'CORREO') return !!c.bajaCorreoEn;
  if (tipo === 'WHATSAPP') return !!c.bajaWhatsappEn;
  return false;
}

export interface Audiencia {
  incluidos: { contactoId: string; direccion: string }[];
  sinDireccion: number;
  deBaja: number;
  repetidos: number;
}

/** Quiénes reciben la campaña: con dirección, sin baja y una sola vez por dirección. */
export function elegirDestinatarios(tipo: TipoCanal, contactos: ContactoCandidato[]): Audiencia {
  const r: Audiencia = { incluidos: [], sinDireccion: 0, deBaja: 0, repetidos: 0 };
  const vistas = new Set<string>();
  for (const c of contactos) {
    const direccion = direccionPara(tipo, c);
    if (!direccion) r.sinDireccion++;
    else if (estaDeBaja(tipo, c)) r.deBaja++;
    else if (vistas.has(direccion)) r.repetidos++;
    else {
      vistas.add(direccion);
      r.incluidos.push({ contactoId: c.id, direccion });
    }
  }
  return r;
}

// --- Contenido ------------------------------------------------------------------

export interface EntradaCampana {
  nombre: string;
  tipoCanal: TipoCanal;
  asunto: string;
  texto: string;
  plantilla: string;
  idioma: string;
  parametros: string[];
  /** Correo con diseño: el texto sale de los bloques, no hace falta escribirlo. */
  conDiseno?: boolean;
}

const LARGO_TEXTO = 20_000;

/** Errores de contenido, en palabras. Vacío si se puede enviar. */
export function revisarCampana(c: EntradaCampana): string[] {
  const e: string[] = [];
  if (!c.nombre) e.push('Ponle un nombre a la campaña.');
  if (c.tipoCanal === 'WHATSAPP') {
    if (!/^[a-z0-9_]{1,512}$/.test(c.plantilla)) {
      e.push('Escribe el nombre de la plantilla aprobada en Meta (minúsculas, números y guion bajo).');
    }
    if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(c.idioma)) e.push('El idioma de la plantilla va como es, es_MX o en_US.');
    const raras = c.parametros.filter((p) => !(VARIABLES as readonly string[]).includes(p));
    if (raras.length) e.push(`Estas variables no existen: ${raras.join(', ')}.`);
    if (c.parametros.length > 10) e.push('Una plantilla admite hasta 10 variables.');
  } else {
    // Con diseño, el asunto puede venir de la plantilla (se revisa al confirmar).
    if (c.tipoCanal === 'CORREO' && !c.asunto && !c.conDiseno) e.push('Escribe el asunto del correo.');
    if (!c.texto && !(c.tipoCanal === 'CORREO' && c.conDiseno)) e.push('Escribe el mensaje.');
    if (c.texto.length > LARGO_TEXTO) e.push(`El mensaje pasa de ${LARGO_TEXTO} caracteres.`);
  }
  return e;
}

/** "nombre, empresa" → ['nombre', 'empresa'] */
export function leerParametros(v: string): string[] {
  return v
    .split(/[,\s]+/)
    .map((p) => p.replace(/[{}]/g, '').trim().toLowerCase())
    .filter(Boolean);
}

export function pieDeBaja(empresa: string, url: string): string {
  return `\n\n—\nRecibes este correo porque eres contacto de ${empresa}. Si no quieres recibir más, abre este enlace: ${url}`;
}

// --- Bajas ------------------------------------------------------------------

/**
 * WhatsApp: el cliente contesta BAJA (o STOP, SALIR...) para no recibir más
 * campañas. Solo cuenta si el mensaje es esa palabra sola.
 */
export function esPedidoDeBaja(texto: string): boolean {
  return /^\s*(baja|darme de baja|stop|salir|no más|no mas|unsubscribe|cancelar)\s*[.!]*\s*$/i.test(texto);
}

function firma(destinatarioId: string, secreto: string): string {
  return createHmac('sha256', secreto).update(`baja:${destinatarioId}`).digest('base64url').slice(0, 24);
}

/** Enlace de baja de un destinatario: su id y una firma, sin nada guardado aparte. */
export function tokenDeBaja(destinatarioId: string, secreto: string): string {
  return `${destinatarioId}.${firma(destinatarioId, secreto)}`;
}

/** El id del destinatario si el enlace es auténtico; null si no. */
export function leerTokenDeBaja(token: string, secreto: string): string | null {
  const m = /^([a-z0-9]{10,40})\.([A-Za-z0-9_-]{24})$/.exec(token);
  if (!m) return null;
  const esperado = Buffer.from(firma(m[1], secreto));
  const recibido = Buffer.from(m[2]);
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido) ? m[1] : null;
}

// --- Métricas -----------------------------------------------------------------

export interface Metricas {
  total: number;
  pendientes: number;
  enviados: number;
  entregados: number;
  leidos: number;
  fallidos: number;
  omitidos: number;
  respuestas: number;
  bajas: number;
}

/**
 * Cuenta por destinatario. Lo enviado avanza con el aviso del proveedor
 * (WhatsApp avisa entregado y leído; el correo se queda en enviado).
 */
export function calcularMetricas(
  filas: { estado: string; estadoMensaje: string | null; respondio: boolean; baja: boolean }[],
): Metricas {
  const m: Metricas = { total: filas.length, pendientes: 0, enviados: 0, entregados: 0, leidos: 0, fallidos: 0, omitidos: 0, respuestas: 0, bajas: 0 };
  for (const f of filas) {
    if (f.respondio) m.respuestas++;
    if (f.baja) m.bajas++;
    if (f.estado === 'PENDIENTE') m.pendientes++;
    else if (f.estado === 'OMITIDO') m.omitidos++;
    else if (f.estado === 'FALLIDO' || f.estadoMensaje === 'FALLIDO') m.fallidos++;
    else {
      m.enviados++;
      if (f.estadoMensaje === 'ENTREGADO' || f.estadoMensaje === 'LEIDO') m.entregados++;
      if (f.estadoMensaje === 'LEIDO') m.leidos++;
    }
  }
  return m;
}

export function porcentaje(parte: number, total: number): string {
  return total ? `${Math.round((parte / total) * 100)} %` : '—';
}
