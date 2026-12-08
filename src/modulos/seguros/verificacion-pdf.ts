/**
 * Reglas puras para interpretar y contrastar los datos del PDF de emision.
 * Vive en el dominio (sin dependencias de servidor) para poder probarse sola.
 */
import type { Frecuencia } from './tipos.ts';

export interface DatosPdf {
  numeroPoliza?: string;
  nombreCliente?: string;
  productoTexto?: string;
  productoCodigo?: string;
  prima?: number;
  frecuencia?: Frecuencia;
  fechaEmision?: string;
  /** Paginas leidas. 0 significa que el PDF no se pudo abrir. */
  paginasLeidas: number;
}

export interface DatosFormulario {
  numeroPoliza: string;
  nombreCliente: string;
  productoCodigo: string;
  prima: number;
  frecuencia: Frecuencia;
  fechaEmision: string;
}

export interface Discrepancia {
  campo: string;
  enFormulario: string;
  enPdf: string;
}

export const FRECUENCIAS_PDF: Array<[RegExp, Frecuencia]> = [
  [/monthly/i, 'MENSUAL'],
  [/quarterly/i, 'TRIMESTRAL'],
  [/semi-?annual/i, 'SEMESTRAL'],
  [/annual/i, 'ANUAL'],
];

/** Traduce el codigo que imprime Investors al codigo interno del catalogo. */
export function codigoInterno(textoProducto: string): string | undefined {
  const t = textoProducto.trim().toUpperCase();
  if (/^PLATS/.test(t)) return 'PLATS';
  const evo = /^EVO\s*(\d+)/.exec(t);
  if (evo) return `EVO_${Number(evo[1])}`;
  const sp = /^SPX?\s*(\d+)/.exec(t);
  if (sp) return `SP_${Number(sp[1])}`;
  return undefined;
}

/** Investors imprime dia/mes/anio. Devuelve YYYY-MM-DD. */
export function aIso(fecha: string): string | undefined {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha.trim());
  if (!m) return undefined;
  const [, d, mes, a] = m;
  if (Number(mes) < 1 || Number(mes) > 12 || Number(d) < 1 || Number(d) > 31) return undefined;
  return `${a}-${mes}-${d}`;
}

/** Interpreta la linea "Premium:" del PDF. Sin frecuencia impresa = aporte unico. */
export function interpretarPrima(texto: string): { prima?: number; frecuencia: Frecuencia } {
  const monto = /\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(texto);
  const frecuencia = FRECUENCIAS_PDF.find(([re]) => re.test(texto))?.[1] ?? 'ANUAL';
  return {
    prima: monto ? Number(monto[1].replace(/,/g, '')) : undefined,
    frecuencia,
  };
}

/** Compara ignorando mayusculas, tildes y espacios: el asesor teclea a mano. */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Solo reclama sobre campos que el PDF si entrego. Si no se pudo leer un dato,
 * se calla en vez de inventar una discrepancia.
 */
export function compararConPdf(form: DatosFormulario, pdf: DatosPdf): Discrepancia[] {
  const fallas: Discrepancia[] = [];
  const anotar = (campo: string, enFormulario: string, enPdf: string) =>
    fallas.push({ campo, enFormulario, enPdf });

  if (pdf.numeroPoliza && normalizar(pdf.numeroPoliza) !== normalizar(form.numeroPoliza)) {
    anotar('Número de póliza', form.numeroPoliza, pdf.numeroPoliza);
  }
  if (pdf.nombreCliente && normalizar(pdf.nombreCliente) !== normalizar(form.nombreCliente)) {
    anotar('Nombre del cliente', form.nombreCliente, pdf.nombreCliente);
  }
  if (pdf.productoCodigo && pdf.productoCodigo !== form.productoCodigo) {
    anotar('Producto', form.productoCodigo, `${pdf.productoCodigo} (${pdf.productoTexto ?? ''})`);
  }
  if (pdf.prima !== undefined && Math.abs(pdf.prima - form.prima) > 0.009) {
    anotar('Prima', form.prima.toFixed(2), pdf.prima.toFixed(2));
  }
  if (pdf.frecuencia && pdf.frecuencia !== form.frecuencia) {
    anotar('Frecuencia', form.frecuencia, pdf.frecuencia);
  }
  if (pdf.fechaEmision && pdf.fechaEmision !== form.fechaEmision) {
    anotar('Fecha de emisión', form.fechaEmision, pdf.fechaEmision);
  }
  return fallas;
}
