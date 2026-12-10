export function dinero(monto: number, moneda = 'USD'): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: moneda, maximumFractionDigits: 0 }).format(monto);
}

export function fecha(valor: Date | string): string {
  const d = typeof valor === 'string' ? new Date(valor) : valor;
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeZone: 'UTC' }).format(d);
}

export const ETIQUETA_ESTADO: Record<string, string> = {
  ABIERTA: 'Abierta',
  GANADA: 'Ganada',
  PERDIDA: 'Perdida',
};

/** Con centavos: comisiones y depósitos tienen que cuadrar al centavo. */
export function dineroExacto(monto: number, moneda = 'USD'): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: moneda, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(monto);
}

/** 0.0675 → "6,75 %". */
export function porcentaje(fraccion: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'percent', maximumFractionDigits: 2 }).format(fraccion);
}

/** Fecha en la zona horaria de la empresa (para momentos exactos, no fechas puras). */
export function fechaEn(valor: Date | string, zona: string): string {
  const d = typeof valor === 'string' ? new Date(valor) : valor;
  return new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeZone: zona }).format(d);
}
