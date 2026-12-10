import { localAUtc } from '../nucleo/fechas.ts';

// Periodos de los reportes, en días calendario de la zona de la empresa.
// Lógica pura (tests/reportes.test.ts).

export const PERIODOS = {
  '7D': 'Últimos 7 días',
  '30D': 'Últimos 30 días',
  '90D': 'Últimos 90 días',
  MES: 'Este mes',
  MES_PASADO: 'El mes pasado',
  ANIO: 'Este año',
  RANGO: 'Entre fechas',
} as const;
export type ClavePeriodo = keyof typeof PERIODOS;

/** Agrupación de la serie de tiempo. */
export type Cubeta = 'day' | 'week' | 'month';

export interface Periodo {
  clave: ClavePeriodo;
  /** Días locales, "2026-12-01"; hasta incluido. */
  desdeDia: string;
  hastaDia: string;
  /** Instantes UTC: [desde, hasta). */
  desde: Date;
  hasta: Date;
  dias: number;
  cubeta: Cubeta;
  etiqueta: string;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const MAXIMO_DIAS = 731;

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Medianoche local de ese día, en UTC. */
function inicioDelDia(dia: string, zona: string): Date {
  return localAUtc(`${dia}T00:00`, zona)!;
}

function mostrarDia(dia: string): string {
  return new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${dia}T12:00:00Z`));
}

export function armarPeriodo(clave: ClavePeriodo, desdeDia: string, hastaDia: string, zona: string): Periodo {
  const dias = diasEntre(desdeDia, hastaDia) + 1;
  return {
    clave,
    desdeDia,
    hastaDia,
    desde: inicioDelDia(desdeDia, zona),
    hasta: inicioDelDia(sumarDias(hastaDia, 1), zona),
    dias,
    cubeta: dias <= 31 ? 'day' : dias <= 140 ? 'week' : 'month',
    etiqueta: clave === 'RANGO' ? `${mostrarDia(desdeDia)} – ${mostrarDia(hastaDia)}` : PERIODOS[clave],
  };
}

/**
 * Lee el periodo de la dirección (?p=30D o ?p=RANGO&desde=…&hasta=…).
 * Lo que no se entiende cae en los últimos 30 días.
 */
export function leerPeriodo(q: { p?: string; desde?: string; hasta?: string }, hoy: string, zona: string): Periodo {
  const clave = (q.p && q.p in PERIODOS ? q.p : '30D') as ClavePeriodo;
  switch (clave) {
    case '7D':
      return armarPeriodo(clave, sumarDias(hoy, -6), hoy, zona);
    case '30D':
      return armarPeriodo(clave, sumarDias(hoy, -29), hoy, zona);
    case '90D':
      return armarPeriodo(clave, sumarDias(hoy, -89), hoy, zona);
    case 'MES':
      return armarPeriodo(clave, `${hoy.slice(0, 8)}01`, hoy, zona);
    case 'MES_PASADO': {
      const primero = `${hoy.slice(0, 8)}01`;
      const ultimo = sumarDias(primero, -1);
      return armarPeriodo(clave, `${ultimo.slice(0, 8)}01`, ultimo, zona);
    }
    case 'ANIO':
      return armarPeriodo(clave, `${hoy.slice(0, 4)}-01-01`, hoy, zona);
    case 'RANGO': {
      let a = q.desde && DIA.test(q.desde) ? q.desde : sumarDias(hoy, -29);
      let b = q.hasta && DIA.test(q.hasta) ? q.hasta : hoy;
      if (a > b) [a, b] = [b, a];
      if (diasEntre(a, b) + 1 > MAXIMO_DIAS) a = sumarDias(b, -(MAXIMO_DIAS - 1));
      return armarPeriodo(clave, a, b, zona);
    }
  }
}

/** El periodo de igual largo justo antes, para comparar. */
export function periodoAnterior(p: Periodo, zona: string): Periodo {
  if (p.clave === 'ANIO') {
    // Mismas fechas del año pasado (el 29 de feb cae en el 28).
    const año = String(Number(p.desdeDia.slice(0, 4)) - 1);
    const fin = `${año}${p.hastaDia.slice(4)}`;
    const valido = new Date(`${fin}T12:00:00Z`).toISOString().slice(0, 10) === fin ? fin : `${año}-02-28`;
    return armarPeriodo('RANGO', `${año}-01-01`, valido, zona);
  }
  if (p.clave === 'MES' || p.clave === 'MES_PASADO') {
    // El mes anterior completo hasta el mismo día (o entero si es el pasado).
    const primero = sumarDias(p.desdeDia, -1).slice(0, 8) + '01';
    const finMes = sumarDias(p.desdeDia, -1);
    const hasta = p.clave === 'MES' ? [sumarDias(primero, p.dias - 1), finMes].sort()[0] : finMes;
    return armarPeriodo('RANGO', primero, hasta, zona);
  }
  return armarPeriodo('RANGO', sumarDias(p.desdeDia, -p.dias), sumarDias(p.desdeDia, -1), zona);
}

/** Las cubetas del periodo, en el formato que devuelve la base ("2026-12-07"). */
export function cubetasDe(p: Periodo): { clave: string; etiqueta: string }[] {
  const salida: { clave: string; etiqueta: string }[] = [];
  const fmt = (dia: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', ...o }).format(new Date(`${dia}T12:00:00Z`));
  let dia = p.desdeDia;
  if (p.cubeta === 'week') {
    // Semanas desde el lunes, como date_trunc('week').
    const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
    dia = sumarDias(dia, -((dow + 6) % 7));
  } else if (p.cubeta === 'month') {
    dia = `${dia.slice(0, 8)}01`;
  }
  while (dia <= p.hastaDia && salida.length < 400) {
    if (p.cubeta === 'day') {
      salida.push({ clave: dia, etiqueta: fmt(dia, { day: 'numeric', month: 'short' }) });
      dia = sumarDias(dia, 1);
    } else if (p.cubeta === 'week') {
      salida.push({ clave: dia, etiqueta: `Sem. ${fmt(dia, { day: 'numeric', month: 'short' })}` });
      dia = sumarDias(dia, 7);
    } else {
      salida.push({ clave: dia, etiqueta: fmt(dia, { month: 'short', year: '2-digit' }) });
      const d = new Date(`${dia}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + 1);
      dia = d.toISOString().slice(0, 10);
    }
  }
  return salida;
}

/** Porcentaje entero, o null si no hay base. */
export function porcentaje(parte: number, total: number): number | null {
  return total > 0 ? Math.round((parte / total) * 100) : null;
}

/** Cambio frente al periodo anterior: "+25 %", "−10 %", "nuevo" o null. */
export function variacion(actual: number, anterior: number): { texto: string; sube: boolean } | null {
  if (anterior === 0) return actual > 0 ? { texto: 'nuevo', sube: true } : null;
  const v = Math.round(((actual - anterior) / anterior) * 100);
  if (v === 0) return { texto: 'igual', sube: true };
  return { texto: `${v > 0 ? '+' : '−'}${Math.abs(v)} %`, sube: v > 0 };
}
