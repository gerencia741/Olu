// Reglas de las reseñas: el enlace de Google, a quién se le puede volver a
// pedir, qué ve el cliente según sus estrellas y los números del resumen.
// Sin base de datos: se prueba solo (tests/resenas.test.ts).
//
// Política de Google: no se puede pedir reseñas solo a los clientes contentos
// ni desviar a los descontentos («review gating»). Por eso a todos se les
// ofrece publicar en Google; a quien califica bajo, además, se le pide que
// cuente qué pasó para que el equipo lo atienda primero.

export const MENSAJE_PREDETERMINADO =
  'Hola {{nombre}}, gracias por elegir {{empresa}}. ¿Nos cuentas cómo te fue? Es solo un minuto: {{enlace_resena}}';

export const VARIABLES_MENSAJE = ['nombre', 'empresa', 'enlace_resena'] as const;

export const ESTRELLAS: Record<number, string> = {
  1: 'Muy mala',
  2: 'Mala',
  3: 'Regular',
  4: 'Buena',
  5: 'Excelente',
};

export const LIMITES = { comentario: 2000, mensaje: 1000, enlace: 500 } as const;

/**
 * El enlace para escribir la reseña: una dirección https o el Place ID del
 * negocio (empieza con «ChIJ»), que se convierte al enlace oficial.
 */
export function normalizarEnlaceGoogle(entrada: string): { ok: true; enlace: string } | { ok: false; error: string } {
  const v = entrada.trim();
  if (!v) return { ok: true, enlace: '' };
  if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(v)) return { ok: true, enlace: `https://search.google.com/local/writereview?placeid=${v}` };
  if (v.length > LIMITES.enlace) return { ok: false, error: 'El enlace es demasiado largo.' };
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return { ok: false, error: 'Pega el enlace completo (empieza con https://) o el Place ID.' };
  }
  if (url.protocol !== 'https:') return { ok: false, error: 'El enlace debe empezar con https://.' };
  return { ok: true, enlace: url.toString() };
}

export function esEstrellas(v: unknown): v is 1 | 2 | 3 | 4 | 5 {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5;
}

/** Desde el umbral, la calificación es buena; por debajo, el equipo la atiende. */
export function esBaja(estrellas: number, umbral: number): boolean {
  return estrellas < umbral;
}

/** Días que faltan para poder volver a pedirle (0 = ya se puede). */
export function diasParaPedir(ultima: Date | null, diasEntre: number, ahora: Date): number {
  if (!ultima || diasEntre <= 0) return 0;
  const falta = ultima.getTime() + diasEntre * 86_400_000 - ahora.getTime();
  return falta > 0 ? Math.ceil(falta / 86_400_000) : 0;
}

export interface Resumen {
  enviadas: number;
  respondidas: number;
  promedio: number | null;
  /** Cuántas de 1, 2, 3, 4 y 5 estrellas (índice 0 = una estrella). */
  distribucion: [number, number, number, number, number];
  aGoogle: number;
}

export function resumir(filas: { estrellas: number | null; googleEn: Date | null }[]): Resumen {
  const distribucion: Resumen['distribucion'] = [0, 0, 0, 0, 0];
  let suma = 0;
  let respondidas = 0;
  let aGoogle = 0;
  for (const f of filas) {
    if (f.googleEn) aGoogle++;
    if (f.estrellas === null || !esEstrellas(f.estrellas)) continue;
    distribucion[f.estrellas - 1]++;
    suma += f.estrellas;
    respondidas++;
  }
  return {
    enviadas: filas.length,
    respondidas,
    promedio: respondidas ? Math.round((suma / respondidas) * 10) / 10 : null,
    distribucion,
    aGoogle,
  };
}

/** WhatsApp fuera de las 24 h: plantilla con {{1}} nombre y {{2}} enlace. */
export function parametrosPlantilla(nombre: string, enlace: string): string[] {
  return [nombre || 'cliente', enlace];
}
