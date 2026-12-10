// Filtros de contactos: la búsqueda de la lista, las listas guardadas, la
// exportación y el segmento de las campañas usan este mismo filtro. Lógica
// pura: se convierte a un "where" de Prisma que luego se suma al alcance del rol.

import { localAUtc } from '../nucleo/fechas.ts';

export interface FiltroContactos {
  /** Texto libre: nombre, apellidos, correo, teléfono o etiqueta. */
  q: string;
  /** Debe tener todas estas etiquetas. */
  etiquetas: string[];
  origen: string | null;
  /** Una membresía, o 'NINGUNO' para los que no tienen responsable. */
  responsableId: string | null;
  /** yyyy-mm-dd, en la zona horaria de la empresa. */
  creadoDesde: string | null;
  creadoHasta: string | null;
  tiene: 'CORREO' | 'TELEFONO' | 'NADA' | null;
  oportunidad: 'ABIERTA' | 'NINGUNA' | 'GANADA' | null;
}

export const FILTRO_VACIO: FiltroContactos = {
  q: '',
  etiquetas: [],
  origen: null,
  responsableId: null,
  creadoDesde: null,
  creadoHasta: null,
  tiene: null,
  oportunidad: null,
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function cadena(v: unknown, max = 200): string | null {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
}

function elegir<T extends string>(v: unknown, opciones: readonly T[]): T | null {
  return typeof v === 'string' && (opciones as readonly string[]).includes(v) ? (v as T) : null;
}

/** De un objeto cualquiera (JSON guardado, parámetros de la URL) a un filtro válido. */
export function leerFiltro(v: unknown): FiltroContactos {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const lista = Array.isArray(o.etiquetas) ? o.etiquetas : typeof o.etiquetas === 'string' ? [o.etiquetas] : [];
  const fecha = (x: unknown) => {
    const s = cadena(x, 10);
    return s && FECHA.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
  };
  return {
    q: cadena(o.q) ?? '',
    etiquetas: [...new Set(lista.filter((e): e is string => typeof e === 'string' && !!e.trim()).map((e) => e.trim()))].slice(0, 20),
    origen: cadena(o.origen),
    responsableId: cadena(o.responsableId, 40),
    creadoDesde: fecha(o.creadoDesde),
    creadoHasta: fecha(o.creadoHasta),
    tiene: elegir(o.tiene, ['CORREO', 'TELEFONO', 'NADA'] as const),
    oportunidad: elegir(o.oportunidad, ['ABIERTA', 'NINGUNA', 'GANADA'] as const),
  };
}

/** Parámetros de la URL (?etiquetas=a&etiquetas=b&origen=...) a filtro. */
export function filtroDesdeParams(p: Record<string, string | string[] | undefined>): FiltroContactos {
  return leerFiltro({ ...p, etiquetas: p.etiquetas });
}

/** Filtro a parámetros de la URL, sin lo vacío. */
export function filtroAParams(f: FiltroContactos): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  for (const e of f.etiquetas) p.append('etiquetas', e);
  if (f.origen) p.set('origen', f.origen);
  if (f.responsableId) p.set('responsableId', f.responsableId);
  if (f.creadoDesde) p.set('creadoDesde', f.creadoDesde);
  if (f.creadoHasta) p.set('creadoHasta', f.creadoHasta);
  if (f.tiene) p.set('tiene', f.tiene);
  if (f.oportunidad) p.set('oportunidad', f.oportunidad);
  return p;
}

export function filtroActivo(f: FiltroContactos): boolean {
  return filtroAParams(f).size > 0;
}

/** El "where" de Prisma. Va SIEMPRE junto al filtro de alcance del rol. */
export function whereFiltro(f: FiltroContactos, zona: string) {
  const y: object[] = [];
  if (f.q) {
    y.push({
      OR: [
        { nombres: { contains: f.q, mode: 'insensitive' } },
        { apellidos: { contains: f.q, mode: 'insensitive' } },
        { email: { contains: f.q, mode: 'insensitive' } },
        { telefono: { contains: f.q } },
        { etiquetas: { has: f.q } },
      ],
    });
  }
  if (f.etiquetas.length) y.push({ etiquetas: { hasEvery: f.etiquetas } });
  if (f.origen) y.push({ origen: f.origen });
  if (f.responsableId === 'NINGUNO') y.push({ propietarioId: null });
  else if (f.responsableId) y.push({ propietarioId: f.responsableId });
  const desde = f.creadoDesde ? localAUtc(`${f.creadoDesde}T00:00`, zona) : null;
  const hasta = f.creadoHasta ? localAUtc(`${f.creadoHasta}T00:00`, zona) : null;
  if (desde) y.push({ creadoEn: { gte: desde } });
  if (hasta) y.push({ creadoEn: { lt: new Date(hasta.getTime() + 86_400_000) } });
  if (f.tiene === 'CORREO') y.push({ email: { not: null } }, { NOT: { email: '' } });
  if (f.tiene === 'TELEFONO') y.push({ telefono: { not: null } }, { NOT: { telefono: '' } });
  if (f.tiene === 'NADA') y.push({ OR: [{ email: null }, { email: '' }] }, { OR: [{ telefono: null }, { telefono: '' }] });
  if (f.oportunidad === 'ABIERTA') y.push({ oportunidades: { some: { estado: 'ABIERTA' } } });
  if (f.oportunidad === 'GANADA') y.push({ oportunidades: { some: { estado: 'GANADA' } } });
  if (f.oportunidad === 'NINGUNA') y.push({ oportunidades: { none: {} } });
  return y.length ? { AND: y } : {};
}

const NOMBRE_TIENE = { CORREO: 'con correo', TELEFONO: 'con teléfono', NADA: 'sin correo ni teléfono' } as const;
const NOMBRE_OPORTUNIDAD = {
  ABIERTA: 'con una oportunidad abierta',
  GANADA: 'que ya compraron (oportunidad ganada)',
  NINGUNA: 'sin oportunidades',
} as const;

/** En palabras, para el encabezado de la lista y las campañas. */
export function describirFiltro(f: FiltroContactos, responsable?: string | null): string {
  const p: string[] = [];
  if (f.q) p.push(`que coinciden con "${f.q}"`);
  if (f.etiquetas.length) p.push(`con ${f.etiquetas.length === 1 ? 'la etiqueta' : 'las etiquetas'} ${f.etiquetas.join(', ')}`);
  if (f.origen) p.push(`que llegaron por ${f.origen}`);
  if (f.responsableId === 'NINGUNO') p.push('sin responsable');
  else if (f.responsableId) p.push(`a cargo de ${responsable ?? 'una persona'}`);
  if (f.creadoDesde && f.creadoHasta) p.push(`creados del ${f.creadoDesde} al ${f.creadoHasta}`);
  else if (f.creadoDesde) p.push(`creados desde el ${f.creadoDesde}`);
  else if (f.creadoHasta) p.push(`creados hasta el ${f.creadoHasta}`);
  if (f.tiene) p.push(NOMBRE_TIENE[f.tiene]);
  if (f.oportunidad) p.push(NOMBRE_OPORTUNIDAD[f.oportunidad]);
  return p.length ? `Contactos ${p.join(', ')}` : 'Todos los contactos';
}
