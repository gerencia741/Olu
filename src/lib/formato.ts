export function dinero(monto: number): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(monto);
}

export function porcentaje(fraccion: number): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'percent',
    minimumFractionDigits: 2,
  }).format(fraccion);
}

export function fecha(valor: Date | string): string {
  const d = typeof valor === 'string' ? new Date(valor) : valor;
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeZone: 'UTC' }).format(d);
}

/** YYYY-MM-DD en UTC, que es el formato que espera el motor de calculo. */
export function isoFecha(valor: Date): string {
  return valor.toISOString().slice(0, 10);
}

export const ETIQUETA_ESTADO: Record<string, string> = {
  VIGENTE: 'Vigente',
  CAIDA: 'Caída',
  ANULADA: 'Anulada',
};

export const ETIQUETA_FRECUENCIA: Record<string, string> = {
  MENSUAL: 'Mensual',
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};
