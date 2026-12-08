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
