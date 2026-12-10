// Formularios y páginas de captura: qué campos y bloques existen y cómo se
// validan. Sin base de datos (tests/captura.test.ts).

import { z } from 'zod';

// --- Formularios ---------------------------------------------------------------

/** Nombre del campo trampa contra robots. Va oculto; si llega lleno, es un robot. */
export const CAMPO_TRAMPA = 'sitio_web';

/** Campos fijos del contacto que un formulario puede pedir. Los personalizados van como "campo.<clave>". */
export const CAMPOS_BASE = {
  nombres: { etiqueta: 'Nombre', tipo: 'text' },
  apellidos: { etiqueta: 'Apellidos', tipo: 'text' },
  email: { etiqueta: 'Correo', tipo: 'email' },
  telefono: { etiqueta: 'Teléfono', tipo: 'tel' },
  mensaje: { etiqueta: 'Mensaje', tipo: 'textarea' },
} as const;
export type CampoBase = keyof typeof CAMPOS_BASE;

export const CAMPO_FORMULARIO = z.object({
  clave: z.string().regex(/^(nombres|apellidos|email|telefono|mensaje|campo\.[a-z0-9_]{1,60})$/, 'Campo desconocido'),
  etiqueta: z.string().trim().min(1, 'Cada campo necesita una etiqueta').max(120),
  obligatorio: z.boolean(),
});
export type CampoFormulario = z.infer<typeof CAMPO_FORMULARIO>;

export const CAMPOS_FORMULARIO = z
  .array(CAMPO_FORMULARIO)
  .min(1)
  .max(30, 'Máximo 30 campos')
  .superRefine((campos, ctx) => {
    const claves = campos.map((c) => c.clave);
    if (new Set(claves).size !== claves.length) ctx.addIssue({ code: 'custom', message: 'Hay un campo repetido' });
    const nombre = campos.find((c) => c.clave === 'nombres');
    if (!nombre?.obligatorio) ctx.addIssue({ code: 'custom', message: 'El nombre tiene que estar y ser obligatorio' });
    if (!claves.includes('email') && !claves.includes('telefono')) {
      ctx.addIssue({ code: 'custom', message: 'Pide al menos el correo o el teléfono, para poder contactar a la persona' });
    }
  });

export const CAMPOS_INICIALES: CampoFormulario[] = [
  { clave: 'nombres', etiqueta: 'Nombre', obligatorio: true },
  { clave: 'email', etiqueta: 'Correo', obligatorio: true },
  { clave: 'telefono', etiqueta: 'Teléfono', obligatorio: false },
  { clave: 'mensaje', etiqueta: '¿En qué te podemos ayudar?', obligatorio: false },
];

export function leerCampos(v: unknown): CampoFormulario[] {
  const r = CAMPOS_FORMULARIO.safeParse(v);
  return r.success ? r.data : CAMPOS_INICIALES;
}

/** Largo máximo de lo que se acepta en cada campo público. */
export const LARGOS: Record<CampoBase, number> = { nombres: 120, apellidos: 120, email: 200, telefono: 40, mensaje: 3000 };
export const LARGO_CAMPO = 500;

/** Solo enlaces que no ejecutan nada: https, correo o teléfono. Rutas propias empiezan con "/". */
export function enlaceSeguro(v: string): boolean {
  const s = v.trim();
  if (!s) return false;
  if (/^\/(?!\/)/.test(s)) return true;
  try {
    const u = new URL(s);
    return ['https:', 'mailto:', 'tel:'].includes(u.protocol);
  } catch {
    return false;
  }
}

/** Solo imágenes https (nada de http ni data:). */
export function imagenSegura(v: string): boolean {
  try {
    return new URL(v.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

// --- Páginas -------------------------------------------------------------------

const corto = (max: number) => z.string().trim().max(max);
const enlace = z.string().trim().max(500).refine(enlaceSeguro, 'Enlace inválido: usa https://, mailto: o tel:');
const imagen = z.string().trim().max(500).refine((v) => !v || imagenSegura(v), 'La imagen debe ser una dirección https://');

export const BLOQUE = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('ENCABEZADO'), titulo: corto(160).min(1, 'El encabezado necesita un título'), subtitulo: corto(400), imagen }),
  z.object({ tipo: z.literal('TEXTO'), titulo: corto(160), texto: corto(5000).min(1, 'Escribe el texto') }),
  z.object({
    tipo: z.literal('LISTA'),
    titulo: corto(160),
    items: z.array(corto(300).min(1)).min(1, 'Agrega al menos un punto').max(12),
  }),
  z.object({ tipo: z.literal('IMAGEN'), url: imagen.refine((v) => !!v, 'Falta la dirección de la imagen'), alt: corto(200) }),
  z.object({ tipo: z.literal('FORMULARIO'), formularioId: z.string().min(1, 'Elige un formulario').max(40) }),
  z.object({ tipo: z.literal('RESERVA'), calendarioId: z.string().min(1, 'Elige un calendario').max(40), texto: corto(120) }),
  z.object({ tipo: z.literal('BOTON'), texto: corto(80).min(1, 'El botón necesita un texto'), url: enlace }),
]);
export type Bloque = z.infer<typeof BLOQUE>;
export type TipoBloque = Bloque['tipo'];

export const TIPOS_BLOQUE: Record<TipoBloque, string> = {
  ENCABEZADO: 'Encabezado',
  TEXTO: 'Texto',
  LISTA: 'Lista de beneficios',
  IMAGEN: 'Imagen',
  FORMULARIO: 'Formulario',
  RESERVA: 'Reservar cita',
  BOTON: 'Botón',
};

export const BLOQUES = z.array(BLOQUE).min(1, 'Agrega al menos un bloque').max(40, 'Máximo 40 bloques');

export const COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido');

/** Valida los bloques de una página. El error dice en qué bloque está. */
export function validarBloques(v: unknown): { ok: true; bloques: Bloque[] } | { ok: false; error: string } {
  const r = BLOQUES.safeParse(v);
  if (r.success) return { ok: true, bloques: r.data };
  const e = r.error.issues[0];
  const n = typeof e?.path[0] === 'number' ? `Bloque ${e.path[0] + 1}: ` : '';
  return { ok: false, error: `${n}${e?.message ?? 'revisa los bloques'}.` };
}

export function leerBloques(v: unknown): Bloque[] {
  const r = BLOQUES.safeParse(v);
  return r.success ? r.data : [];
}

/** Texto legible sobre un color de fondo: blanco o casi negro. */
export function textoSobre(color: string): string {
  const n = parseInt(color.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const luz = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luz > 0.6 ? '#1d1b22' : '#ffffff';
}
