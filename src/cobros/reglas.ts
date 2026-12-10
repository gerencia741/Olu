import { z } from 'zod';

// Cotizaciones y cobros a los clientes de cada empresa. No son facturas
// tributarias (esas las emite cada empresa en su sistema, p. ej. con el SRI
// en Ecuador). Lógica pura y probada (tests/cobros.test.ts). Todo el dinero
// se calcula en centavos enteros para no perder céntimos al redondear.

export const TIPOS = { COTIZACION: 'Cotización', COBRO: 'Cobro' } as const;
export type TipoDocumento = keyof typeof TIPOS;
export function esTipo(v: string): v is TipoDocumento {
  return v in TIPOS;
}

export const PREFIJO: Record<TipoDocumento, string> = { COTIZACION: 'COT', COBRO: 'CB' };

/** COT-0007 */
export function numeroVisible(tipo: TipoDocumento, n: number): string {
  return `${PREFIJO[tipo]}-${String(n).padStart(4, '0')}`;
}

export const ESTADOS: Record<string, string> = {
  BORRADOR: 'Borrador',
  ENVIADA: 'Enviada',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada',
  PENDIENTE: 'Por cobrar',
  PARCIAL: 'Pagado en parte',
  PAGADO: 'Pagado',
  ANULADO: 'Anulado',
};
export function nombreEstado(e: string): string {
  return ESTADOS[e] ?? e;
}

export const METODOS = {
  TRANSFERENCIA: 'Transferencia',
  EFECTIVO: 'Efectivo',
  TARJETA: 'Tarjeta (en el local)',
  OTRO: 'Otro',
  STRIPE: 'Tarjeta en línea (Stripe)',
  PAYPHONE: 'PayPhone',
} as const;
export type Metodo = keyof typeof METODOS;
/** Los que una persona puede registrar a mano. */
export const METODOS_MANUALES: Metodo[] = ['TRANSFERENCIA', 'EFECTIVO', 'TARJETA', 'OTRO'];

// --- Líneas y totales ------------------------------------------------------------

const DINERO = z.coerce.number().min(0, 'no puede ser negativo').max(99_999_999, 'es demasiado grande');

export const LINEA = z.object({
  descripcion: z.string().trim().min(1, 'falta la descripción').max(300),
  cantidad: z.coerce.number().positive('la cantidad debe ser mayor que cero').max(1_000_000),
  precio: DINERO,
  /** Porcentaje de descuento sobre la línea. */
  descuento: z.coerce.number().min(0).max(100).default(0),
  /** Porcentaje de impuesto (IVA) sobre la línea ya con descuento. */
  impuesto: z.coerce.number().min(0).max(100).default(0),
  productoId: z.string().max(40).optional().nullable(),
});
export type Linea = z.infer<typeof LINEA>;

export const MAXIMO_LINEAS = 100;
export const LINEAS = z.array(LINEA).max(MAXIMO_LINEAS, `Hasta ${MAXIMO_LINEAS} líneas`);

export const centavos = (n: number): number => Math.round(n * 100);
export const aMonto = (c: number): number => c / 100;

export interface Totales {
  /** Todo en centavos. */
  subtotal: number;
  impuestos: number;
  total: number;
  /** Base que paga impuesto y base con 0 %, para pasarelas que lo piden (PayPhone). */
  baseConImpuesto: number;
  baseSinImpuesto: number;
  /** Impuestos agrupados por tasa, para mostrar "IVA 15 %". */
  porTasa: { tasa: number; base: number; impuesto: number }[];
  lineas: { base: number; impuesto: number }[];
}

export function totales(lineas: Linea[]): Totales {
  const porLinea = lineas.map((l) => {
    const base = Math.round(l.cantidad * centavos(l.precio) * (1 - l.descuento / 100));
    return { base, impuesto: Math.round((base * l.impuesto) / 100), tasa: l.impuesto };
  });
  const tasas = new Map<number, { base: number; impuesto: number }>();
  for (const l of porLinea) {
    const t = tasas.get(l.tasa) ?? { base: 0, impuesto: 0 };
    t.base += l.base;
    t.impuesto += l.impuesto;
    tasas.set(l.tasa, t);
  }
  const subtotal = porLinea.reduce((s, l) => s + l.base, 0);
  const impuestos = porLinea.reduce((s, l) => s + l.impuesto, 0);
  return {
    subtotal,
    impuestos,
    total: subtotal + impuestos,
    baseConImpuesto: porLinea.filter((l) => l.tasa > 0).reduce((s, l) => s + l.base, 0),
    baseSinImpuesto: porLinea.filter((l) => l.tasa === 0).reduce((s, l) => s + l.base, 0),
    porTasa: [...tasas.entries()].sort((a, b) => b[0] - a[0]).map(([tasa, v]) => ({ tasa, ...v })),
    lineas: porLinea.map(({ base, impuesto }) => ({ base, impuesto })),
  };
}

/** Lee las líneas guardadas; las que estén dañadas se ignoran. */
export function leerLineas(v: unknown): Linea[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const r = LINEA.safeParse(x);
    return r.success ? [r.data] : [];
  });
}

/** Errores en palabras ("Línea 2: falta la descripción."). */
export function revisarLineas(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) return ['Agrega al menos una línea.'];
  if (v.length > MAXIMO_LINEAS) return [`Hasta ${MAXIMO_LINEAS} líneas.`];
  const e: string[] = [];
  v.forEach((x, i) => {
    const r = LINEA.safeParse(x);
    if (!r.success) {
      const campo = String(r.error.issues[0].path[0] ?? '');
      const nombres: Record<string, string> = { precio: 'el precio', cantidad: 'la cantidad', descuento: 'el descuento', impuesto: 'el impuesto' };
      const m = r.error.issues[0].message;
      e.push(`Línea ${i + 1}: ${nombres[campo] && !m.startsWith('la ') && !m.startsWith('falta') ? `${nombres[campo]} ${m}` : m}.`);
    }
  });
  if (!e.length && totales(v.map((x) => LINEA.parse(x))).total <= 0) e.push('El total tiene que ser mayor que cero.');
  return e.slice(0, 5);
}

// --- Estado del cobro según lo pagado ---------------------------------------------

export function estadoPorPagos(total: number, pagado: number, actual: string): string {
  if (actual === 'ANULADO' || actual === 'BORRADOR') return actual;
  if (pagado >= total && total > 0) return 'PAGADO';
  if (pagado > 0) return 'PARCIAL';
  return 'PENDIENTE';
}

/** Cuánto falta, en centavos (nunca negativo). */
export function saldo(totalCentavos: number, pagadoCentavos: number): number {
  return Math.max(0, totalCentavos - pagadoCentavos);
}

/** Lo que el cliente puede hacer en la página pública. */
export function sePuedePagar(tipo: string, estado: string): boolean {
  return tipo === 'COBRO' && (estado === 'PENDIENTE' || estado === 'PARCIAL');
}
export function sePuedeResponder(tipo: string, estado: string, venceEn: Date | null, ahora: Date): boolean {
  return tipo === 'COTIZACION' && estado === 'ENVIADA' && !(venceEn && venceEn.getTime() < ahora.getTime());
}

// --- PayPhone -----------------------------------------------------------------------

/**
 * PayPhone pide el monto separado (en centavos): base con impuesto, base sin
 * impuesto e impuesto, y que sumen exactamente el total. Si se cobra solo el
 * saldo de un cobro, cada parte se reparte en proporción.
 */
export function montosPayphone(t: Pick<Totales, 'total' | 'impuestos' | 'baseConImpuesto'>, cobrar: number) {
  if (cobrar <= 0 || t.total <= 0) throw new Error('Monto inválido');
  const proporcion = Math.min(1, cobrar / t.total);
  const tax = Math.round(t.impuestos * proporcion);
  const amountWithTax = Math.min(cobrar - tax, Math.round(t.baseConImpuesto * proporcion));
  const amountWithoutTax = cobrar - tax - amountWithTax;
  return { amount: cobrar, amountWithTax, amountWithoutTax, tax };
}

// --- Credenciales de cada empresa ---------------------------------------------------

export interface CredencialesStripe {
  claveSecreta: string;
}
export interface CredencialesPayphone {
  token: string;
  storeId: string;
}

/** Clave secreta o restringida de Stripe (sk_… o rk_…, de prueba o real). */
export function claveStripeValida(c: string): boolean {
  return /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/.test(c);
}
export function modoPruebaStripe(c: string): boolean {
  return /_test_/.test(c);
}

/** "Clave terminada en …abcd" para mostrar sin revelarla. */
export function ocultar(clave: string): string {
  return clave.length > 8 ? `…${clave.slice(-4)}` : '…';
}
