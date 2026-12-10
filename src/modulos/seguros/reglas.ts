// Reglas del módulo de seguros que no tocan la base: etiquetas, validación de
// la tabla de comisión y de la emisión, y el paso de una fila de la base al
// motor de comisiones (comisiones.ts / cartera.ts). Se prueba solo.

import { z } from 'zod';
import type { EstadoPoliza, Frecuencia, Modalidad, Poliza, Producto } from './tipos.ts';

export const FRECUENCIAS: Record<Frecuencia, string> = {
  MENSUAL: 'Mensual',
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};

export const MODALIDADES: Record<Modalidad, string> = {
  PRIMA_PERIODICA: 'Prima periódica',
  APORTE_UNICO: 'Aporte único',
};

export const ESTADOS_POLIZA: Record<EstadoPoliza, string> = {
  VIGENTE: 'Vigente',
  CAIDA: 'Caída',
  ANULADA: 'Anulada',
};

export const VERIFICACIONES = {
  SIN_PDF: 'Sin PDF',
  ILEGIBLE: 'PDF sin leer',
  VERIFICADA: 'Verificada con el PDF',
  CON_DIFERENCIAS: 'Guardada con diferencias',
} as const;
export type Verificacion = keyof typeof VERIFICACIONES;

export function esFrecuencia(v: string): v is Frecuencia {
  return v in FRECUENCIAS;
}
export function esModalidad(v: string): v is Modalidad {
  return v in MODALIDADES;
}
export function esEstadoPoliza(v: string): v is EstadoPoliza {
  return v in ESTADOS_POLIZA;
}

/** Cómo se muestra la frecuencia: en aporte único no hay frecuencia que valga. */
export function textoFrecuencia(modalidad: string, frecuencia: string): string {
  if (modalidad === 'APORTE_UNICO') return 'Única';
  return esFrecuencia(frecuencia) ? FRECUENCIAS[frecuencia] : frecuencia;
}

export const MAX_ANIOS_COMISION = 10;

/**
 * Lee los porcentajes que escribe quien configura ("65; 6,75; 6.25") y los
 * devuelve en fracción ([0.65, 0.0675, 0.0625]). Acepta coma decimal y
 * separadores ; | espacios o saltos de línea.
 */
export function leerFactores(texto: string): { factores: number[] } | { error: string } {
  const partes = texto
    .split(/[;|\n\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!partes.length) return { error: 'Escribe al menos el porcentaje del año 1' };
  if (partes.length > MAX_ANIOS_COMISION) return { error: `Como máximo ${MAX_ANIOS_COMISION} años de comisión` };
  const factores: number[] = [];
  for (const [i, p] of partes.entries()) {
    const limpio = p.replace('%', '').replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(limpio)) return { error: `Año ${i + 1}: "${p}" no es un porcentaje` };
    const n = Number(limpio);
    if (n > 200) return { error: `Año ${i + 1}: ${n}% es demasiado` };
    // Redondeo para no arrastrar 0.06750000000000001.
    factores.push(Math.round(n * 10_000) / 1_000_000);
  }
  return { factores };
}

/** Al revés: [0.65, 0.0675] → "65; 6.75". */
export function textoFactores(factores: readonly number[]): string {
  return factores.map((f) => String(Math.round(f * 1_000_000) / 10_000)).join('; ');
}

/** Factores guardados en Json: nunca confiar en la forma. */
export function factoresDe(json: unknown): number[] {
  return Array.isArray(json) ? json.map(Number).filter((n) => Number.isFinite(n) && n >= 0) : [];
}

export const TABLA = z
  .object({
    codigo: z.string().trim().max(40).optional().default(''),
    modalidad: z.enum(['PRIMA_PERIODICA', 'APORTE_UNICO']),
    plazoAnios: z.number().int().min(1, 'El plazo va de 1 a 60 años').max(60, 'El plazo va de 1 a 60 años').nullable(),
    factores: z.array(z.number().min(0).max(2)).min(1).max(MAX_ANIOS_COMISION),
  })
  .refine((t) => t.modalidad === 'APORTE_UNICO' || t.plazoAnios !== null, {
    message: 'Una póliza de prima periódica necesita el plazo en años',
    path: ['plazoAnios'],
  });
export type Tabla = z.infer<typeof TABLA>;

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');

export const EMISION = z.object({
  numero: z.string().trim().min(3, 'Escribe el número de póliza').max(60),
  productoId: z.string().min(1, 'Elige el producto').max(40),
  prima: z.coerce.number({ invalid_type_error: 'Prima inválida' }).positive('La prima debe ser mayor a cero').max(100_000_000),
  frecuencia: z.enum(['MENSUAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL']),
  fechaEmision: fecha,
  observaciones: z.string().trim().max(2000).optional().default(''),
});
export type Emision = z.infer<typeof EMISION>;

/** Fecha de baja: no antes de la emisión ni en el futuro. */
export function validarBaja(fechaBaja: string, fechaEmision: string, hoy: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaBaja)) return 'Fecha de baja inválida';
  if (fechaBaja < fechaEmision) return 'La baja no puede ser anterior a la emisión';
  if (fechaBaja > hoy) return 'La baja no puede ser en el futuro';
  return null;
}

/** Lo que el motor necesita de una póliza guardada. */
export interface FilaPoliza {
  id: string;
  numero: string;
  contactoId: string;
  asesorId: string | null;
  productoId: string;
  prima: number;
  frecuencia: string;
  fechaEmision: string;
  estado: string;
  fechaBaja: string | null;
  modalidad: string;
  plazoAnios: number | null;
  factores: unknown;
}

/** Póliza y producto en el formato del motor, con la tabla congelada al emitir. */
export function aMotor(f: FilaPoliza): { poliza: Poliza; producto: Producto } {
  const modalidad: Modalidad = esModalidad(f.modalidad) ? f.modalidad : 'PRIMA_PERIODICA';
  return {
    poliza: {
      id: f.id,
      numeroPoliza: f.numero,
      clienteId: f.contactoId,
      asesorId: f.asesorId ?? '',
      productoCodigo: f.productoId,
      prima: f.prima,
      frecuencia: esFrecuencia(f.frecuencia) ? f.frecuencia : 'ANUAL',
      fechaEmision: f.fechaEmision,
      estado: esEstadoPoliza(f.estado) ? f.estado : 'VIGENTE',
      fechaBaja: f.fechaBaja,
    },
    producto: {
      codigo: f.productoId,
      nombre: '',
      modalidad,
      plazoAnios: modalidad === 'APORTE_UNICO' ? null : f.plazoAnios,
      factoresPorAnio: factoresDe(f.factores),
    },
  };
}

/** Fecha de la base (columna date) a YYYY-MM-DD. */
export function isoDia(d: Date): string {
  return d.toISOString().slice(0, 10);
}
