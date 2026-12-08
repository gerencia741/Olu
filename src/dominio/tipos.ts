/**
 * Tipos del dominio de Financial Freedom.
 *
 * Regla central del negocio: Investors le paga comision a FF sobre los aportes
 * de los primeros anios de cada poliza (el "periodo comisionable", normalmente 5).
 * Cada anio de ese periodo tiene su propio factor, definido por producto.
 */

export type Rol = 'ADMIN' | 'COACH' | 'ASESOR';

export type Frecuencia = 'MENSUAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL';

export type Modalidad = 'PRIMA_PERIODICA' | 'APORTE_UNICO';

/** VIGENTE cuenta para la cartera; CAIDA congela lo devengado; ANULADA no deja nada. */
export type EstadoPoliza = 'VIGENTE' | 'CAIDA' | 'ANULADA';

export const PERIODOS_POR_ANIO = {
  MENSUAL: 12,
  TRIMESTRAL: 4,
  SEMESTRAL: 2,
  ANUAL: 1,
} as const;

export const MESES_POR_PERIODO = {
  MENSUAL: 1,
  TRIMESTRAL: 3,
  SEMESTRAL: 6,
  ANUAL: 12,
} as const;

export interface Producto {
  /** Codigo interno estable, ej. 'EVO_20'. */
  codigo: string;
  nombre: string;
  modalidad: Modalidad;
  /** Anios totales que aporta el cliente. null en aporte unico. */
  plazoAnios: number | null;
  /** Factor de comision por anio de poliza, en fraccion. Indice 0 = anio 1. */
  factoresPorAnio: number[];
}

export interface Poliza {
  id: string;
  numeroPoliza: string;
  clienteId: string;
  /** Asesor que la vendio. Define quien la ve. */
  asesorId: string;
  productoCodigo: string;
  /** Monto de cada aporte del cliente (o el aporte unico completo). */
  prima: number;
  frecuencia: Frecuencia;
  /** YYYY-MM-DD */
  fechaEmision: string;
  estado: EstadoPoliza;
  /** YYYY-MM-DD en que se cayo o anulo. Congela el devengado. */
  fechaBaja?: string | null;
}

/** Deposito real recibido de Investors, para conciliar contra lo proyectado. */
export interface CobroComision {
  id: string;
  polizaId: string;
  fecha: string;
  monto: number;
}

export interface AnioComisionable {
  anio: number;
  aporteDelAnio: number;
  factor: number;
  comision: number;
}

export interface ResultadoPoliza {
  polizaId: string;
  productoCodigo: string;
  asesorId: string;
  estado: EstadoPoliza;
  /** Lo que el cliente aporta en un anio completo. */
  aporteAnualizado: number;
  /** Lo que el cliente aporta durante todo el periodo comisionable. */
  inversionPeriodoComisionable: number;
  desglose: AnioComisionable[];
  /** Comision si la poliza corre completo el periodo comisionable. */
  comisionProyectada: number;
  /** Comision ya ganada a la fecha de corte (o a la fecha de baja). */
  comisionDevengada: number;
  /** Lo que FF va a terminar recibiendo dado el estado actual. */
  comisionEsperada: number;
}
