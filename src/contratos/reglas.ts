// Reglas de los contratos: estados, variables, formato del texto, huella y la
// firma dibujada. Sin base de datos: se prueba solo (tests/contratos.test.ts).

import { createHash } from 'node:crypto';

export const ESTADOS_CONTRATO = {
  BORRADOR: 'Borrador',
  ENVIADO: 'Por firmar',
  FIRMADO: 'Firmado',
  RECHAZADO: 'Rechazado',
  ANULADO: 'Anulado',
} as const;
export type EstadoContrato = keyof typeof ESTADOS_CONTRATO;

export function nombreEstadoContrato(estado: string): string {
  return ESTADOS_CONTRATO[estado as EstadoContrato] ?? estado;
}

export function numeroContrato(n: number): string {
  return `CT-${String(n).padStart(4, '0')}`;
}

export const LIMITES = { titulo: 200, cuerpo: 60_000, nombre: 120, motivo: 1000 } as const;

// --- Variables -------------------------------------------------------------------------

/** Las que se ofrecen en el editor de plantillas, con lo que significan. */
export const VARIABLES_CONTRATO: Record<string, string> = {
  nombre: 'Nombre del contacto',
  apellidos: 'Apellidos del contacto',
  nombre_completo: 'Nombre y apellidos',
  correo: 'Correo del contacto',
  telefono: 'Teléfono del contacto',
  compania: 'Compañía del contacto',
  empresa: 'Tu empresa',
  responsable: 'Responsable del contacto',
  fecha: 'Fecha de hoy (en letras)',
  oportunidad: 'Título de la oportunidad',
  valor: 'Valor de la oportunidad',
  cotizacion_numero: 'Número de la cotización',
  cotizacion_total: 'Total de la cotización',
  cotizacion_detalle: 'Lo que incluye la cotización (una línea por concepto)',
};

const VARIABLE = /\{\{\s*([a-z0-9_.]+)\s*\}\}/gi;

/**
 * Reemplaza las {{variables}} conocidas. Las desconocidas quedan como están,
 * para que se vean y se llenen a mano antes de mandar.
 */
export function rellenarContrato(texto: string, datos: Record<string, string | null | undefined>): string {
  return texto.replace(VARIABLE, (entero, clave: string) => {
    const v = datos[clave.toLowerCase()];
    return v === undefined || v === null || v === '' ? entero : v;
  });
}

/** Las {{variables}} que siguen en el texto (sin repetir). */
export function variablesSinLlenar(texto: string): string[] {
  return [...new Set([...texto.matchAll(VARIABLE)].map((m) => `{{${m[1]}}}`))];
}

/** Un campo personalizado como texto para el contrato. */
export function valorDeCampo(v: unknown, tipo: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) return v.map(String).join(', ') || null;
  if (tipo === 'SI_NO') return v === true || v === 'true' ? 'Sí' : 'No';
  if (tipo === 'FECHA' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fechaEnLetras(v);
  return String(v);
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "2026-12-14" → "14 de diciembre de 2026". */
export function fechaEnLetras(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

// --- Formato del texto -------------------------------------------------------------------

export interface Trozo {
  texto: string;
  negrita: boolean;
}
export type Bloque =
  | { tipo: 'titulo' | 'seccion' | 'parrafo'; trozos: Trozo[] }
  | { tipo: 'lista'; puntos: Trozo[][] };

/** **negrita** dentro de una línea. Lo demás es texto tal cual (nunca HTML). */
export function trozos(linea: string): Trozo[] {
  const salida: Trozo[] = [];
  const partes = linea.split(/(\*\*[^*]+\*\*)/g);
  for (const p of partes) {
    if (!p) continue;
    if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) salida.push({ texto: p.slice(2, -2), negrita: true });
    else salida.push({ texto: p, negrita: false });
  }
  return salida;
}

/**
 * Convierte el texto en bloques: "# " título, "## " sección, "- " o "* " punto
 * de lista; las demás líneas seguidas forman un párrafo (con saltos de línea).
 */
export function bloques(cuerpo: string): Bloque[] {
  const salida: Bloque[] = [];
  let parrafo: string[] = [];
  let lista: Trozo[][] | null = null;
  const cerrar = () => {
    if (parrafo.length) salida.push({ tipo: 'parrafo', trozos: trozos(parrafo.join('\n')) });
    parrafo = [];
    if (lista) salida.push({ tipo: 'lista', puntos: lista });
    lista = null;
  };
  for (const cruda of cuerpo.replace(/\r\n/g, '\n').split('\n')) {
    const linea = cruda.trimEnd();
    if (!linea.trim()) {
      cerrar();
      continue;
    }
    const t = linea.trimStart();
    if (t.startsWith('## ')) {
      cerrar();
      salida.push({ tipo: 'seccion', trozos: trozos(t.slice(3).trim()) });
    } else if (t.startsWith('# ')) {
      cerrar();
      salida.push({ tipo: 'titulo', trozos: trozos(t.slice(2).trim()) });
    } else if (/^[-*] /.test(t)) {
      if (parrafo.length) {
        salida.push({ tipo: 'parrafo', trozos: trozos(parrafo.join('\n')) });
        parrafo = [];
      }
      (lista ??= []).push(trozos(t.slice(2).trim()));
    } else {
      if (lista) {
        salida.push({ tipo: 'lista', puntos: lista });
        lista = null;
      }
      parrafo.push(linea);
    }
  }
  cerrar();
  return salida;
}

// --- Huella y firma ----------------------------------------------------------------------

/** SHA-256 del título y el texto: si cambia una coma, cambia la huella. */
export function huellaContrato(titulo: string, cuerpo: string): string {
  return createHash('sha256').update(`${titulo}\n\n${cuerpo}`, 'utf8').digest('hex');
}

/** Cuatro grupos de la huella, para mostrarla sin ocupar una línea entera. */
export function huellaCorta(huella: string): string {
  return huella.slice(0, 16).replace(/(.{4})(?=.)/g, '$1 ');
}

const FIRMA_MAX = 300_000;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** La firma llega como data URL de un PNG dibujado en el navegador. */
export function revisarFirma(dataUrl: string): { ok: true; imagen: string } | { ok: false; error: string } {
  const prefijo = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefijo)) return { ok: false, error: 'Dibuja tu firma en el recuadro.' };
  if (dataUrl.length > FIRMA_MAX) return { ok: false, error: 'La firma es demasiado grande. Bórrala y vuelve a dibujarla.' };
  const base64 = dataUrl.slice(prefijo.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { ok: false, error: 'La firma no se pudo leer. Vuelve a dibujarla.' };
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length < 100 || !bytes.subarray(0, 8).equals(PNG)) return { ok: false, error: 'La firma no se pudo leer. Vuelve a dibujarla.' };
  return { ok: true, imagen: dataUrl };
}

export function sePuedeFirmar(estado: string, venceEn: Date | null, ahora: Date): boolean {
  return estado === 'ENVIADO' && (!venceEn || venceEn.getTime() > ahora.getTime());
}

/** Navegador desde el que firmó, recortado (no hace falta más para el registro). */
export function agenteCorto(agente: string | null): string | null {
  return agente ? agente.slice(0, 300) : null;
}

// --- Plantilla de ejemplo ----------------------------------------------------------------

export const PLANTILLA_EJEMPLO = {
  nombre: 'Prestación de servicios',
  titulo: 'Contrato de prestación de servicios',
  cuerpo: `# Contrato de prestación de servicios

En la fecha {{fecha}}, **{{empresa}}** (en adelante, «la empresa») y **{{nombre_completo}}** (en adelante, «el cliente») acuerdan lo siguiente.

## 1. Objeto
La empresa prestará al cliente los servicios descritos a continuación:
{{cotizacion_detalle}}

## 2. Precio y forma de pago
El cliente pagará {{cotizacion_total}}, según la cotización {{cotizacion_numero}}.

## 3. Plazo
Escribe aquí desde cuándo y hasta cuándo rige el acuerdo.

## 4. Obligaciones
- La empresa cumplirá los servicios con la calidad acordada.
- El cliente entregará a tiempo la información que se necesite.

## 5. Terminación
Cualquiera de las partes puede terminar el acuerdo avisando por escrito con 15 días de anticipación.

Este texto es un ejemplo para adaptar. Revísalo con tu asesor legal antes de usarlo.`,
};
