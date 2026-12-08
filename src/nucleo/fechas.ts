// Fechas en la zona horaria de cada empresa. La base guarda UTC; lo que el
// usuario escribe ("2026-12-10T09:30" en un input datetime-local) es hora
// local de su empresa, no del servidor. Logica pura (tests/fechas.test.ts).

/** Minutos que la zona esta adelantada respecto de UTC en ese instante. */
function desfaseMinutos(instante: Date, zona: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);
  const v = (t: string) => Number(partes.find((p) => p.type === t)?.value);
  const comoUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
  return Math.round((comoUtc - instante.getTime()) / 60000);
}

/**
 * "2026-12-10T09:30" o "2026-12-10" (hora local de la zona) -> instante UTC.
 * Una fecha sin hora se toma a las 23:59, para que "vence el 10" venza al
 * final de ese dia y no a la medianoche anterior.
 */
export function localAUtc(texto: string, zona: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(texto.trim());
  if (!m) return null;
  const [, a, mes, d, h, min] = m;
  const ingenuo = Date.UTC(+a, +mes - 1, +d, h ? +h : 23, min ? +min : 59);
  if (Number.isNaN(ingenuo)) return null;
  // Dos pasadas por si el cambio de horario cae entre medio.
  let utc = ingenuo - desfaseMinutos(new Date(ingenuo), zona) * 60000;
  utc = ingenuo - desfaseMinutos(new Date(utc), zona) * 60000;
  return new Date(utc);
}

/** Instante UTC -> "2026-12-10T09:30" en la zona, para el valor de un input. */
export function utcALocal(fecha: Date, zona: string): string {
  const local = new Date(fecha.getTime() + desfaseMinutos(fecha, zona) * 60000);
  return local.toISOString().slice(0, 16);
}

/** "2026-12-10": el dia calendario en la zona. */
export function diaLocal(fecha: Date, zona: string): string {
  return utcALocal(fecha, zona).slice(0, 10);
}

export type Plazo = 'VENCIDA' | 'HOY' | 'PROXIMA' | 'SIN_FECHA';

/** Para agrupar tareas pendientes. */
export function plazo(vence: Date | null, ahora: Date, zona: string): Plazo {
  if (!vence) return 'SIN_FECHA';
  if (vence.getTime() < ahora.getTime()) return 'VENCIDA';
  return diaLocal(vence, zona) === diaLocal(ahora, zona) ? 'HOY' : 'PROXIMA';
}

/** "10 dic 2026, 09:30" en la zona de la empresa. */
export function mostrarFechaHora(fecha: Date, zona: string, conHora = true): string {
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: zona,
    dateStyle: 'medium',
    ...(conHora ? { timeStyle: 'short' } : {}),
  }).format(fecha);
}

/** "hace 5 min", "ayer", "hace 3 días"... para el historial. */
export function haceCuanto(fecha: Date, ahora: Date, zona: string): string {
  const seg = Math.round((ahora.getTime() - fecha.getTime()) / 1000);
  if (seg < 60) return 'hace un momento';
  if (seg < 3600) return `hace ${Math.floor(seg / 60)} min`;
  const hoy = diaLocal(ahora, zona);
  const dia = diaLocal(fecha, zona);
  if (dia === hoy) return `hoy, ${mostrarHora(fecha, zona)}`;
  const ayer = diaLocal(new Date(ahora.getTime() - 86_400_000), zona);
  if (dia === ayer) return `ayer, ${mostrarHora(fecha, zona)}`;
  return mostrarFechaHora(fecha, zona);
}

function mostrarHora(fecha: Date, zona: string): string {
  return new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeStyle: 'short' }).format(fecha);
}
