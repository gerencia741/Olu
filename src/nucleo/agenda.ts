// Horarios de atención y espacios libres para reservar citas. Lógica pura en la
// zona horaria de la empresa (tests/agenda.test.ts).

import { z } from 'zod';
import { diaLocal, localAUtc } from './fechas.ts';

export const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida');
const TRAMO = z.tuple([HORA, HORA]).refine(([a, b]) => a < b, 'La hora de fin debe ser después de la de inicio');

/** { "1": [["09:00","13:00"],["14:00","18:00"]] }: tramos por día de la semana (0 = domingo). */
export const HORARIO = z
  .record(z.string().regex(/^[0-6]$/), z.array(TRAMO).max(4))
  .superRefine((h, ctx) => {
    for (const [dia, tramos] of Object.entries(h)) {
      const orden = [...tramos].sort((a, b) => a[0].localeCompare(b[0]));
      for (let i = 1; i < orden.length; i++) {
        if (orden[i][0] < orden[i - 1][1]) {
          ctx.addIssue({ code: 'custom', path: [dia], message: `${DIAS_SEMANA[+dia]}: los horarios se cruzan` });
        }
      }
    }
  });
export type Horario = z.infer<typeof HORARIO>;

export const HORARIO_OFICINA: Horario = {
  '1': [['09:00', '13:00'], ['14:00', '18:00']],
  '2': [['09:00', '13:00'], ['14:00', '18:00']],
  '3': [['09:00', '13:00'], ['14:00', '18:00']],
  '4': [['09:00', '13:00'], ['14:00', '18:00']],
  '5': [['09:00', '13:00'], ['14:00', '18:00']],
};

export function leerHorario(v: unknown): Horario {
  const r = HORARIO.safeParse(v ?? {});
  return r.success ? r.data : {};
}

export interface Ocupado {
  personaId: string;
  inicio: Date;
  fin: Date;
}

export interface ReglasReserva {
  horario: Horario;
  zona: string;
  duracionMin: number;
  margenMin: number;
  avisoHoras: number;
  diasAdelante: number;
  personas: string[];
}

export interface Espacio {
  inicio: Date;
  fin: Date;
  /** Quiénes están libres en ese espacio. */
  libres: string[];
}

/** Día de la semana (0-6) de una fecha "2026-12-10". */
export function diaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

export function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function minutos(hora: string): number {
  return +hora.slice(0, 2) * 60 + +hora.slice(3, 5);
}

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

function cruza(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/**
 * Espacios libres de un día (en la zona de la empresa). Un espacio vale si cabe
 * entero en un tramo del horario, respeta la anticipación mínima y el máximo de
 * días hacia adelante, y al menos una persona no tiene nada que se cruce
 * (contando el margen entre citas).
 */
export function espaciosDelDia(dia: string, r: ReglasReserva, ocupado: Ocupado[], ahora: Date): Espacio[] {
  const hoy = diaLocal(ahora, r.zona);
  if (dia < hoy || dia > sumarDias(hoy, r.diasAdelante)) return [];
  const tramos = r.horario[String(diaSemana(dia))] ?? [];
  const desde = ahora.getTime() + r.avisoHoras * 3_600_000;
  const margen = r.margenMin * 60_000;
  const paso = r.duracionMin + r.margenMin;
  const salida: Espacio[] = [];

  for (const [a, b] of tramos) {
    for (let m = minutos(a); m + r.duracionMin <= minutos(b); m += paso) {
      const inicio = localAUtc(`${dia}T${hhmm(m)}`, r.zona);
      if (!inicio || inicio.getTime() < desde) continue;
      const fin = new Date(inicio.getTime() + r.duracionMin * 60_000);
      const libres = r.personas.filter(
        (p) =>
          !ocupado.some(
            (o) => o.personaId === p && cruza(inicio.getTime() - margen, fin.getTime() + margen, o.inicio.getTime(), o.fin.getTime()),
          ),
      );
      if (libres.length) salida.push({ inicio, fin, libres });
    }
  }
  return salida;
}

/** Espacios de varios días seguidos, desde "dia". */
export function espaciosDesde(dia: string, dias: number, r: ReglasReserva, ocupado: Ocupado[], ahora: Date) {
  return Array.from({ length: dias }, (_, i) => {
    const d = sumarDias(dia, i);
    return { dia: d, espacios: espaciosDelDia(d, r, ocupado, ahora) };
  });
}

/**
 * De quienes están libres, a quién le toca: el que menos citas tiene ese día;
 * empate, el primero de la lista del calendario.
 */
export function elegirPersona(libres: string[], orden: string[], citasDelDia: Record<string, number>): string | null {
  if (!libres.length) return null;
  return [...libres].sort((a, b) => (citasDelDia[a] ?? 0) - (citasDelDia[b] ?? 0) || orden.indexOf(a) - orden.indexOf(b))[0];
}

export const ESTADOS_CITA = {
  PROGRAMADA: 'Programada',
  REALIZADA: 'Realizada',
  NO_ASISTIO: 'No asistió',
  CANCELADA: 'Cancelada',
} as const;
export type EstadoCita = keyof typeof ESTADOS_CITA;

export function esEstadoCita(v: string): v is EstadoCita {
  return v in ESTADOS_CITA;
}

/** "mi-asesoria-30": minúsculas, números y guiones. */
export function slugDesde(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function esSlug(v: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 60;
}
