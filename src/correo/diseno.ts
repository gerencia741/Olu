import { z } from 'zod';

// Correos con diseño: una lista de bloques (título, texto, botón, imagen…) y
// un estilo. De aquí sale el HTML que se envía —con tablas y estilos en
// línea, que es lo que los programas de correo respetan— y la versión en
// texto plano que va junto (y que se guarda en la conversación).
//
// Todo lo que escribe el usuario se escapa. Las variables ({{nombre}}…) se
// ponen al final y también escapadas: un contacto llamado "<b>" no altera el
// correo. Los enlaces solo pueden ser https://, http:// o mailto:.
//
// Sin dependencias del servidor: el editor lo usa para la vista previa.

const COLOR = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, 'El color va como #RRGGBB');

export const ESTILO = z.object({
  /** Fondo de todo el correo. */
  fondo: COLOR.default('#f3f1ee'),
  /** Fondo de la hoja donde van los bloques. */
  hoja: COLOR.default('#ffffff'),
  /** Botones, enlaces y separadores. */
  principal: COLOR.default('#2f5d8a'),
  texto: COLOR.default('#222222'),
  fuente: z.enum(['SANS', 'SERIF']).default('SANS'),
});
export type Estilo = z.infer<typeof ESTILO>;

const ALINEACION = z.enum(['IZQUIERDA', 'CENTRO', 'DERECHA']);
export type Alineacion = z.infer<typeof ALINEACION>;

export function enlaceValido(u: string): boolean {
  return /^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+)$/i.test(u);
}

const ENLACE = z.string().trim().max(1000).refine((u) => u === '' || enlaceValido(u), 'El enlace debe empezar con https://, http:// o mailto:');
const IMAGEN_URL = z
  .string()
  .trim()
  .max(1000)
  .refine((u) => u === '' || /^https:\/\/[^\s<>"']+$/i.test(u), 'La imagen debe ser una dirección https://');

export const BLOQUE = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('TITULO'),
    texto: z.string().max(300).default(''),
    tamano: z.enum(['GRANDE', 'MEDIANO']).default('GRANDE'),
    alineacion: ALINEACION.default('IZQUIERDA'),
  }),
  z.object({
    tipo: z.literal('TEXTO'),
    texto: z.string().max(5000).default(''),
    alineacion: ALINEACION.default('IZQUIERDA'),
  }),
  z.object({
    tipo: z.literal('BOTON'),
    texto: z.string().max(80).default(''),
    url: ENLACE.default(''),
    alineacion: ALINEACION.default('CENTRO'),
  }),
  z.object({
    tipo: z.literal('IMAGEN'),
    url: IMAGEN_URL.default(''),
    alt: z.string().max(200).default(''),
    enlace: ENLACE.default(''),
    /** Porcentaje del ancho de la hoja. */
    ancho: z.number().int().min(10).max(100).default(100),
    alineacion: ALINEACION.default('CENTRO'),
  }),
  z.object({ tipo: z.literal('SEPARADOR') }),
  z.object({ tipo: z.literal('ESPACIO'), alto: z.number().int().min(4).max(80).default(24) }),
]);
export type Bloque = z.infer<typeof BLOQUE>;
export type TipoBloque = Bloque['tipo'];

export const MAXIMO_BLOQUES = 40;

export const DISENO = z.object({
  estilo: ESTILO.default({}),
  bloques: z.array(BLOQUE).max(MAXIMO_BLOQUES, `Un correo admite hasta ${MAXIMO_BLOQUES} bloques`).default([]),
});
export type Diseno = z.infer<typeof DISENO>;

export const TIPOS_BLOQUE: Record<TipoBloque, string> = {
  TITULO: 'Título',
  TEXTO: 'Texto',
  BOTON: 'Botón',
  IMAGEN: 'Imagen',
  SEPARADOR: 'Línea',
  ESPACIO: 'Espacio',
};

export function bloqueNuevo(tipo: TipoBloque): Bloque {
  return BLOQUE.parse({ tipo });
}

/** Lee un diseño guardado; si está dañado, devuelve uno vacío. */
export function leerDiseno(v: unknown): Diseno {
  const r = DISENO.safeParse(v);
  return r.success ? r.data : DISENO.parse({});
}

/** Errores en palabras ("Bloque 2 (Botón): Falta el enlace."). Vacío si está bien. */
export function revisarDiseno(v: unknown): string[] {
  const r = DISENO.safeParse(v);
  if (!r.success) {
    return r.error.issues.slice(0, 5).map((i) => {
      const [zona, n] = i.path;
      if (zona === 'bloques' && typeof n === 'number') {
        const tipo = (v as { bloques?: { tipo?: TipoBloque }[] })?.bloques?.[n]?.tipo;
        return `Bloque ${n + 1}${tipo && TIPOS_BLOQUE[tipo] ? ` (${TIPOS_BLOQUE[tipo]})` : ''}: ${i.message}.`;
      }
      return `${i.message}.`;
    });
  }
  const e: string[] = [];
  if (!r.data.bloques.length) e.push('Agrega al menos un bloque.');
  r.data.bloques.forEach((b, i) => {
    const donde = `Bloque ${i + 1} (${TIPOS_BLOQUE[b.tipo]})`;
    if ((b.tipo === 'TITULO' || b.tipo === 'TEXTO') && !b.texto.trim()) e.push(`${donde}: Escribe el texto.`);
    if (b.tipo === 'BOTON' && !b.texto.trim()) e.push(`${donde}: Escribe qué dice el botón.`);
    if (b.tipo === 'BOTON' && !b.url) e.push(`${donde}: Falta el enlace del botón.`);
    if (b.tipo === 'IMAGEN' && !b.url) e.push(`${donde}: Falta la dirección de la imagen.`);
  });
  return e;
}

// --- HTML ---------------------------------------------------------------------

export function escapar(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const ALINEAR: Record<Alineacion, string> = { IZQUIERDA: 'left', CENTRO: 'center', DERECHA: 'right' };

const FUENTES = {
  SANS: "Arial, 'Helvetica Neue', Helvetica, sans-serif",
  SERIF: "Georgia, 'Times New Roman', serif",
};

/** Texto blanco o casi negro, el que se lea mejor sobre ese color. */
export function textoSobre(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? '#111111' : '#ffffff';
}

/**
 * Formato sencillo dentro de un texto ya escapado: **negrita**, *cursiva* y
 * [texto](https://…). Una línea en blanco separa párrafos.
 */
export function formatoEnLinea(escapado: string, colorEnlace: string): string {
  return escapado
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (entero, t: string, u: string) => {
      const real = u.replace(/&amp;/g, '&');
      return enlaceValido(real) ? `<a href="${u}" style="color:${colorEnlace};text-decoration:underline">${t}</a>` : entero;
    })
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
}

function parrafos(texto: string): string[] {
  return texto
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

type Variables = Record<string, string | null | undefined>;

/** {{variable}} → su valor, escapado para HTML. Las desconocidas quedan tal cual. */
function ponerVariables(html: string, vars: Variables): string {
  return html.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (entero, clave: string) => {
    const v = vars[clave.toLowerCase()];
    return v === undefined ? entero : escapar(v ?? '');
  });
}

function bloqueHtml(b: Bloque, e: Estilo): string {
  const celda = (contenido: string, alinear: Alineacion = 'IZQUIERDA', relleno = '0 32px 16px') =>
    `<tr><td align="${ALINEAR[alinear]}" style="padding:${relleno};text-align:${ALINEAR[alinear]}">${contenido}</td></tr>`;
  switch (b.tipo) {
    case 'TITULO': {
      const tam = b.tamano === 'GRANDE' ? 26 : 20;
      return celda(
        `<h${b.tamano === 'GRANDE' ? 1 : 2} style="margin:0;font-family:${FUENTES[e.fuente]};font-size:${tam}px;line-height:1.3;color:${e.texto};font-weight:bold">${escapar(b.texto).replace(/\n/g, '<br>')}</h${b.tamano === 'GRANDE' ? 1 : 2}>`,
        b.alineacion,
        '8px 32px 12px',
      );
    }
    case 'TEXTO':
      return celda(
        parrafos(b.texto)
          .map(
            (p) =>
              `<p style="margin:0 0 12px;font-family:${FUENTES[e.fuente]};font-size:16px;line-height:1.6;color:${e.texto}">${formatoEnLinea(escapar(p), e.principal).replace(/\n/g, '<br>')}</p>`,
          )
          .join(''),
        b.alineacion,
        '0 32px 4px',
      );
    case 'BOTON': {
      const color = textoSobre(e.principal);
      const alinear = b.alineacion === 'CENTRO' ? 'center' : ALINEAR[b.alineacion];
      return celda(
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${alinear}" style="margin:${b.alineacion === 'CENTRO' ? '0 auto' : '0'}"><tr>` +
          `<td style="border-radius:6px;background:${e.principal}"><a href="${escapar(b.url)}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${FUENTES[e.fuente]};font-size:16px;font-weight:bold;color:${color};text-decoration:none;border-radius:6px">${escapar(b.texto)}</a></td>` +
          `</tr></table>`,
        b.alineacion,
        '8px 32px 20px',
      );
    }
    case 'IMAGEN': {
      const px = Math.round((536 * b.ancho) / 100);
      const img = `<img src="${escapar(b.url)}" alt="${escapar(b.alt)}" width="${px}" style="display:inline-block;width:100%;max-width:${px}px;height:auto;border:0;outline:none" />`;
      return celda(b.enlace ? `<a href="${escapar(b.enlace)}" target="_blank">${img}</a>` : img, b.alineacion, '4px 32px 16px');
    }
    case 'SEPARADOR':
      return celda(`<div style="border-top:1px solid ${e.principal};opacity:.35;height:1px;line-height:1px;font-size:1px">&nbsp;</div>`, 'IZQUIERDA', '8px 32px 20px');
    case 'ESPACIO':
      return `<tr><td style="height:${b.alto}px;line-height:${b.alto}px;font-size:1px">&nbsp;</td></tr>`;
  }
}

export interface Pie {
  /** "Recibes este correo porque…" */
  texto: string;
  enlace?: { texto: string; url: string };
}

/** Texto que se ve en la bandeja junto al asunto: el primer texto del correo. */
function preencabezado(d: Diseno): string {
  const t = d.bloques.find((b) => b.tipo === 'TEXTO') as { texto: string } | undefined;
  return (t?.texto ?? '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
}

export function renderizarHtml(d: Diseno, o: { asunto: string; vars: Variables; pie?: Pie }): string {
  const e = d.estilo;
  const cuerpo = d.bloques.map((b) => bloqueHtml(b, e)).join('');
  const pie = o.pie
    ? `<tr><td align="center" style="padding:18px 32px 8px;font-family:${FUENTES[e.fuente]};font-size:12px;line-height:1.5;color:#777777;text-align:center">${escapar(o.pie.texto)}${
        o.pie.enlace
          ? `<br><a href="${escapar(o.pie.enlace.url)}" style="color:#777777;text-decoration:underline">${escapar(o.pie.enlace.texto)}</a>`
          : ''
      }</td></tr>`
    : '';
  const html =
    `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="x-apple-disable-message-reformatting"><title>${escapar(o.asunto)}</title></head>` +
    `<body style="margin:0;padding:0;background:${e.fondo}">` +
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapar(preencabezado(d))}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${e.fondo}"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${e.hoja};border-radius:8px">` +
    `<tr><td style="height:24px;line-height:24px;font-size:1px">&nbsp;</td></tr>${cuerpo}<tr><td style="height:16px;line-height:16px;font-size:1px">&nbsp;</td></tr>` +
    `</table>` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">${pie}</table>` +
    `</td></tr></table></body></html>`;
  return ponerVariables(html, o.vars);
}

// --- Texto plano ------------------------------------------------------------------

function sinFormato(t: string): string {
  return t
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1$2');
}

function rellenarTexto(t: string, vars: Variables): string {
  return t.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (entero, clave: string) => {
    const v = vars[clave.toLowerCase()];
    return v === undefined ? entero : (v ?? '');
  });
}

export function renderizarTexto(d: Diseno, o: { vars: Variables; pie?: Pie }): string {
  const partes: string[] = [];
  for (const b of d.bloques) {
    if (b.tipo === 'TITULO') partes.push(b.texto.trim());
    else if (b.tipo === 'TEXTO') partes.push(sinFormato(b.texto.trim()));
    else if (b.tipo === 'BOTON') partes.push(`${b.texto.trim()}: ${b.url}`);
    else if (b.tipo === 'IMAGEN' && (b.alt || b.enlace)) partes.push([b.alt.trim(), b.enlace].filter(Boolean).join(': '));
    else if (b.tipo === 'SEPARADOR') partes.push('—');
  }
  let texto = rellenarTexto(partes.filter(Boolean).join('\n\n'), o.vars);
  if (o.pie) texto += `\n\n—\n${o.pie.texto}${o.pie.enlace ? ` ${o.pie.enlace.texto}: ${o.pie.enlace.url}` : ''}`;
  return texto;
}

export function renderizar(d: Diseno, o: { asunto: string; vars: Variables; pie?: Pie }): { html: string; texto: string } {
  return { html: renderizarHtml(d, o), texto: renderizarTexto(d, o) };
}

// --- Para empezar ---------------------------------------------------------------

export const INICIALES: { clave: string; nombre: string; descripcion: string; asunto: string; diseno: Diseno }[] = [
  {
    clave: 'BLANCO',
    nombre: 'En blanco',
    descripcion: 'Un título y un texto para arrancar.',
    asunto: '',
    diseno: DISENO.parse({
      bloques: [
        { tipo: 'TITULO', texto: 'Hola, {{nombre}}' },
        { tipo: 'TEXTO', texto: 'Escribe aquí tu mensaje.' },
      ],
    }),
  },
  {
    clave: 'ANUNCIO',
    nombre: 'Anuncio con botón',
    descripcion: 'Una novedad o una promoción con un botón para actuar.',
    asunto: 'Tenemos algo para ti, {{nombre}}',
    diseno: DISENO.parse({
      bloques: [
        { tipo: 'TITULO', texto: 'Una novedad de {{empresa}}', alineacion: 'CENTRO' },
        {
          tipo: 'TEXTO',
          alineacion: 'CENTRO',
          texto: 'Hola, {{nombre}}:\n\nCuéntale aquí a tu cliente qué hay de nuevo y **por qué le conviene**. Dos o tres líneas bastan.',
        },
        { tipo: 'BOTON', texto: 'Quiero saber más', url: '', alineacion: 'CENTRO' },
        { tipo: 'SEPARADOR' },
        { tipo: 'TEXTO', alineacion: 'CENTRO', texto: '¿Dudas? Responde este correo y te atiende {{responsable}}.' },
      ],
    }),
  },
  {
    clave: 'BOLETIN',
    nombre: 'Boletín',
    descripcion: 'Varias noticias cortas, separadas por líneas.',
    asunto: 'Lo nuevo de {{empresa}} este mes',
    diseno: DISENO.parse({
      estilo: { fuente: 'SERIF' },
      bloques: [
        { tipo: 'TITULO', texto: 'Lo nuevo este mes' },
        { tipo: 'TEXTO', texto: 'Hola, {{nombre}}. Esto es lo que preparamos para ti:' },
        { tipo: 'SEPARADOR' },
        { tipo: 'TITULO', tamano: 'MEDIANO', texto: 'Primera noticia' },
        { tipo: 'TEXTO', texto: 'Un párrafo corto. Puedes poner un [enlace](https://www.ejemplo.com) dentro del texto.' },
        { tipo: 'SEPARADOR' },
        { tipo: 'TITULO', tamano: 'MEDIANO', texto: 'Segunda noticia' },
        { tipo: 'TEXTO', texto: 'Otro párrafo corto.' },
      ],
    }),
  },
];
