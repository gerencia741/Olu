// Cobros recurrentes: cada cuánto, qué día y qué se le dice al cliente.
// Lógica pura y probada (tests/cobros-recurrentes.test.ts). Las fechas son
// días calendario "aaaa-mm-dd" de la zona de la empresa.

export const FRECUENCIAS = {
  SEMANAL: 'Cada semana',
  MENSUAL: 'Cada mes',
  TRIMESTRAL: 'Cada 3 meses',
  SEMESTRAL: 'Cada 6 meses',
  ANUAL: 'Cada año',
} as const;
export type Frecuencia = keyof typeof FRECUENCIAS;

export function esFrecuencia(v: string): v is Frecuencia {
  return v in FRECUENCIAS;
}

const MESES: Record<Frecuencia, number> = { SEMANAL: 0, MENSUAL: 1, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };

export const ESTADOS_RECURRENTE = {
  ACTIVO: 'Activo',
  PAUSADO: 'En pausa',
  TERMINADO: 'Terminado',
  CANCELADO: 'Cancelado',
} as const;

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esDia(v: string): boolean {
  const m = DIA.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const aTexto = (d: Date) => d.toISOString().slice(0, 10);

/**
 * El día del periodo n (0 = el primero). Los meses respetan el día del
 * primer cobro: si empezó el 31, toca el último día de los meses cortos y
 * vuelve al 31 cuando lo hay (31 ene → 28 feb → 31 mar).
 */
export function diaDelPeriodo(inicio: string, frecuencia: Frecuencia, n: number): string {
  const m = DIA.exec(inicio);
  if (!m) throw new Error(`Día inválido: ${inicio}`);
  const [a, mes, dia] = [+m[1], +m[2] - 1, +m[3]];
  if (frecuencia === 'SEMANAL') return aTexto(new Date(Date.UTC(a, mes, dia + 7 * n)));
  const total = mes + MESES[frecuencia] * n;
  const anio = a + Math.floor(total / 12);
  const mesN = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mesN + 1, 0)).getUTCDate();
  return aTexto(new Date(Date.UTC(anio, mesN, Math.min(dia, ultimo))));
}

/** Suma días a un día calendario. */
export function sumarDias(dia: string, dias: number): string {
  const m = DIA.exec(dia);
  if (!m) throw new Error(`Día inválido: ${dia}`);
  return aTexto(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + dias)));
}

/** ¿Quedan cobros por emitir? */
export function quedan(cuotas: number | null, emitidos: number): boolean {
  return cuotas === null || emitidos < cuotas;
}

/** "El día 15 de cada mes", "Los martes", "Cada año el 3 de marzo". */
export function describir(frecuencia: Frecuencia, inicio: string): string {
  const m = DIA.exec(inicio);
  if (!m) return FRECUENCIAS[frecuencia];
  const fecha = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const dia = +m[3];
  if (frecuencia === 'SEMANAL') {
    return `Cada ${new Intl.DateTimeFormat('es', { weekday: 'long', timeZone: 'UTC' }).format(fecha)}`;
  }
  if (frecuencia === 'ANUAL') {
    return `Cada año, el ${new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(fecha)}`;
  }
  const cada = frecuencia === 'MENSUAL' ? 'de cada mes' : frecuencia === 'TRIMESTRAL' ? 'cada 3 meses' : 'cada 6 meses';
  return dia >= 29 ? `El día ${dia} ${cada} (o el último del mes)` : `El día ${dia} ${cada}`;
}

/** Cuánto es al mes, para sumar el ingreso recurrente (centavos). */
export function alMes(totalCentavos: number, frecuencia: Frecuencia): number {
  if (frecuencia === 'SEMANAL') return Math.round((totalCentavos * 52) / 12);
  return Math.round(totalCentavos / MESES[frecuencia]);
}

// --- Mensaje al cliente ---------------------------------------------------------------

export const MENSAJE_PREDETERMINADO =
  'Hola {nombre}, ya está tu cobro de {empresa} por {monto} ({concepto}). Puedes pagarlo hasta el {vence} aquí: {enlace}';

export const MENSAJE_RECORDATORIO =
  'Hola {nombre}, te recordamos que el cobro de {empresa} por {monto} ({concepto}) venció el {vence}. Puedes pagarlo aquí: {enlace}';

export const VARIABLES = ['nombre', 'empresa', 'monto', 'concepto', 'vence', 'enlace'] as const;
export type Variables = Record<(typeof VARIABLES)[number], string>;

export function llenarMensaje(plantilla: string, v: Variables): string {
  return plantilla.replace(/\{(\w+)\}/g, (todo, k: string) => (k in v ? v[k as keyof Variables] : todo));
}

/** Problemas del texto del mensaje, en palabras. */
export function revisarMensaje(texto: string): string | null {
  if (!texto.trim()) return 'Escribe el mensaje que recibe el cliente.';
  if (!texto.includes('{enlace}')) return 'El mensaje tiene que llevar {enlace}: es lo que el cliente abre para pagar.';
  const raras = [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !(VARIABLES as readonly string[]).includes(k));
  if (raras.length) return `No existe {${raras[0]}}. Puedes usar: ${VARIABLES.map((v) => `{${v}}`).join(', ')}.`;
  return null;
}
