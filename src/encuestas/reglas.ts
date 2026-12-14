// Encuestas y cuestionarios de varios pasos: una pregunta por paso, saltos
// según la respuesta, puntaje por opción y resultados por rango de puntaje.
// Sin base de datos (tests/encuestas.test.ts). El navegador usa `siguiente`
// para avanzar; el servidor vuelve a recorrer todo con `revisarRespuestas`.

import { z } from 'zod';

export const TIPOS_PREGUNTA = {
  OPCION: 'Una opción',
  VARIAS: 'Varias opciones',
  SI_NO: 'Sí o no',
  ESCALA: 'Escala de 0 a 10',
  NUMERO: 'Número',
  TEXTO: 'Texto corto',
  TEXTO_LARGO: 'Texto largo',
} as const;
export type TipoPregunta = keyof typeof TIPOS_PREGUNTA;

/** Tipos con opciones (y puntos). */
export const CON_OPCIONES: TipoPregunta[] = ['OPCION', 'VARIAS', 'SI_NO'];
/** Tipos donde cada opción puede saltar a otra pregunta. */
export const CON_SALTOS: TipoPregunta[] = ['OPCION', 'SI_NO'];

export const FIN = 'FIN';
export const LARGOS = { texto: 500, textoLargo: 3000 };

const corto = (max: number) => z.string().trim().max(max);

export const OPCION = z.object({
  texto: corto(200).min(1, 'Hay una opción sin texto'),
  puntos: z.number().int().min(-1000).max(1000).default(0),
  /** '' = la siguiente pregunta; FIN = termina; o el id de una pregunta más adelante. */
  ir: z.string().max(20).default(''),
});
export type Opcion = z.infer<typeof OPCION>;

export const PREGUNTA = z.object({
  id: z.string().regex(/^[a-z0-9]{1,12}$/, 'Identificador de pregunta inválido'),
  tipo: z.enum(Object.keys(TIPOS_PREGUNTA) as [TipoPregunta, ...TipoPregunta[]]),
  titulo: corto(300).min(1, 'Escribe la pregunta'),
  ayuda: corto(500).default(''),
  obligatoria: z.boolean().default(true),
  opciones: z.array(OPCION).max(20, 'Máximo 20 opciones').default([]),
  /** Copia la respuesta a un campo del contacto ("campo.<clave>"); vacío = no. */
  guardarEn: z.string().regex(/^(campo\.[a-z0-9_]{1,60})?$/).default(''),
});
export type Pregunta = z.infer<typeof PREGUNTA>;

export const RESULTADO = z
  .object({
    desde: z.number().int().min(-100000).max(100000),
    hasta: z.number().int().min(-100000).max(100000),
    titulo: corto(160).min(1, 'Cada resultado necesita un título'),
    texto: corto(2000).default(''),
    /** Etiqueta que se le pone al contacto con este resultado. */
    etiqueta: corto(60).default(''),
  })
  .refine((r) => r.desde <= r.hasta, 'Un resultado tiene el rango al revés');
export type Resultado = z.infer<typeof RESULTADO>;

export const RESULTADOS = z.array(RESULTADO).max(10, 'Máximo 10 resultados');

export const PREGUNTAS = z
  .array(PREGUNTA)
  .min(1, 'Agrega al menos una pregunta')
  .max(50, 'Máximo 50 preguntas')
  .superRefine((ps, ctx) => {
    const ids = ps.map((p) => p.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Hay dos preguntas con el mismo identificador' });
    const campos = ps.map((p) => p.guardarEn).filter(Boolean);
    if (new Set(campos).size !== campos.length) ctx.addIssue({ code: 'custom', message: 'Dos preguntas guardan en el mismo campo del contacto' });
    ps.forEach((p, i) => {
      const n = `Pregunta ${i + 1}`;
      if (p.tipo === 'SI_NO' && p.opciones.length !== 2) ctx.addIssue({ code: 'custom', message: `${n}: sí o no lleva exactamente dos opciones` });
      if ((p.tipo === 'OPCION' || p.tipo === 'VARIAS') && p.opciones.length < 2) ctx.addIssue({ code: 'custom', message: `${n}: agrega al menos dos opciones` });
      if (!CON_OPCIONES.includes(p.tipo) && p.opciones.length) ctx.addIssue({ code: 'custom', message: `${n}: este tipo no lleva opciones` });
      const textos = p.opciones.map((o) => o.texto.toLowerCase());
      if (new Set(textos).size !== textos.length) ctx.addIssue({ code: 'custom', message: `${n}: hay opciones repetidas` });
      for (const o of p.opciones) {
        if (!o.ir || o.ir === FIN) continue;
        if (!CON_SALTOS.includes(p.tipo)) ctx.addIssue({ code: 'custom', message: `${n}: este tipo no lleva saltos` });
        const destino = ids.indexOf(o.ir);
        // Solo hacia adelante: así nunca hay vueltas infinitas.
        if (destino <= i) ctx.addIssue({ code: 'custom', message: `${n}: «${o.texto}» salta a una pregunta que no está más adelante` });
      }
    });
  });

export function leerPreguntas(v: unknown): Pregunta[] {
  const r = PREGUNTAS.safeParse(v);
  return r.success ? r.data : [];
}
export function leerResultados(v: unknown): Resultado[] {
  const r = RESULTADOS.safeParse(v);
  return r.success ? r.data : [];
}

/** Valida y explica en qué pregunta está el problema. */
export function validarEncuesta(preguntas: unknown, resultados: unknown): { ok: true; preguntas: Pregunta[]; resultados: Resultado[] } | { ok: false; error: string } {
  const p = PREGUNTAS.safeParse(preguntas);
  if (!p.success) {
    const e = p.error.issues[0];
    const n = e?.path[0] !== undefined && typeof e.path[0] === 'number' && !String(e.message).startsWith('Pregunta') ? `Pregunta ${e.path[0] + 1}: ` : '';
    return { ok: false, error: `${n}${e?.message ?? 'revisa las preguntas'}.` };
  }
  const r = RESULTADOS.safeParse(resultados);
  if (!r.success) {
    const e = r.error.issues[0];
    const n = typeof e?.path[0] === 'number' ? `Resultado ${e.path[0] + 1}: ` : '';
    return { ok: false, error: `${n}${e?.message ?? 'revisa los resultados'}.` };
  }
  return { ok: true, preguntas: p.data, resultados: r.data };
}

export type Valor = string | string[] | number;
export type Respuestas = Record<string, Valor>;

/** Índice de la pregunta que sigue, o -1 si termina. */
export function siguiente(ps: Pregunta[], i: number, valor: Valor | undefined): number {
  const p = ps[i];
  if (!p) return -1;
  if (CON_SALTOS.includes(p.tipo) && typeof valor === 'string') {
    const o = p.opciones.find((x) => x.texto === valor);
    if (o?.ir === FIN) return -1;
    if (o?.ir) {
      const j = ps.findIndex((x) => x.id === o.ir);
      if (j > i) return j;
    }
  }
  return i + 1 < ps.length ? i + 1 : -1;
}

function vacio(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Lee la respuesta de una pregunta. undefined = no respondió; string = error. */
function leerValor(p: Pregunta, v: unknown): { valor?: Valor; error?: string } {
  if (vacio(v)) return {};
  switch (p.tipo) {
    case 'OPCION':
    case 'SI_NO':
      return typeof v === 'string' && p.opciones.some((o) => o.texto === v) ? { valor: v } : { error: 'elige una de las opciones' };
    case 'VARIAS': {
      const lista = Array.isArray(v) ? v : [v];
      if (!lista.every((x) => typeof x === 'string' && p.opciones.some((o) => o.texto === x))) return { error: 'elige entre las opciones' };
      // En el orden de la encuesta y sin repetir.
      return { valor: p.opciones.map((o) => o.texto).filter((t) => lista.includes(t)) };
    }
    case 'ESCALA': {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 10 ? { valor: n } : { error: 'elige un número del 0 al 10' };
    }
    case 'NUMERO': {
      const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
      return Number.isFinite(n) && Math.abs(n) < 1e12 ? { valor: n } : { error: 'escribe un número' };
    }
    case 'TEXTO':
    case 'TEXTO_LARGO': {
      if (typeof v !== 'string') return { error: 'escribe tu respuesta' };
      const t = v.replace(/\r\n/g, '\n').trim().slice(0, p.tipo === 'TEXTO' ? LARGOS.texto : LARGOS.textoLargo);
      return t ? { valor: t } : {};
    }
  }
}

/** Puntos de una respuesta (solo las preguntas con opciones suman). */
export function puntosDe(p: Pregunta, v: Valor | undefined): number {
  if (v === undefined || !CON_OPCIONES.includes(p.tipo)) return 0;
  const elegidas = Array.isArray(v) ? v : [v];
  return p.opciones.filter((o) => elegidas.includes(o.texto)).reduce((s, o) => s + o.puntos, 0);
}

/**
 * Recorre la encuesta como lo hizo la persona: solo cuentan las preguntas del
 * camino que tomó (lo demás se descarta). Revisa obligatorias y tipos, y suma.
 */
export function revisarRespuestas(
  ps: Pregunta[],
  entrada: Record<string, unknown>,
): { ok: true; respuestas: Respuestas; puntaje: number; camino: string[] } | { ok: false; error: string } {
  const respuestas: Respuestas = {};
  const camino: string[] = [];
  let puntaje = 0;
  for (let i = 0; i !== -1 && i < ps.length; ) {
    const p = ps[i];
    camino.push(p.id);
    const { valor, error } = leerValor(p, entrada[p.id]);
    if (error) return { ok: false, error: `«${p.titulo}»: ${error}.` };
    if (valor === undefined && p.obligatoria) return { ok: false, error: `Falta responder «${p.titulo}».` };
    if (valor !== undefined) {
      respuestas[p.id] = valor;
      puntaje += puntosDe(p, valor);
    }
    i = siguiente(ps, i, valor);
  }
  return { ok: true, respuestas, puntaje, camino };
}

/** El primer resultado cuyo rango incluye el puntaje. */
export function resultadoPara(rs: Resultado[], puntaje: number): Resultado | null {
  return rs.find((r) => puntaje >= r.desde && puntaje <= r.hasta) ?? null;
}

/**
 * Puntaje mínimo y máximo posibles siguiendo los saltos, para ayudar a armar
 * los rangos. Como los saltos van solo hacia adelante, se calcula de atrás
 * hacia adelante.
 */
export function rangoPuntaje(ps: Pregunta[]): { min: number; max: number } {
  const desde: { min: number; max: number }[] = new Array(ps.length + 1);
  desde[ps.length] = { min: 0, max: 0 };
  const tras = (j: number) => (j === -1 ? desde[ps.length] : desde[j]);
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    const resto = desde[i + 1];
    let min = Infinity;
    let max = -Infinity;
    const probar = (puntos: number, j: number) => {
      const r = tras(j);
      min = Math.min(min, puntos + r.min);
      max = Math.max(max, puntos + r.max);
    };
    if (p.tipo === 'VARIAS') {
      const pts = p.opciones.map((o) => o.puntos);
      const neg = pts.filter((x) => x < 0).reduce((x, y) => x + y, 0);
      const pos = pts.filter((x) => x > 0).reduce((x, y) => x + y, 0);
      probar(neg, i + 1);
      probar(pos, i + 1);
      // Obligatoria: al menos una opción, así que el extremo puede ser la menos mala o la mejor.
      if (p.obligatoria && !pts.some((x) => x < 0)) probar(Math.min(...pts), i + 1);
      if (p.obligatoria && !pts.some((x) => x > 0)) probar(Math.max(...pts), i + 1);
      if (!p.obligatoria) probar(0, i + 1);
    } else if (CON_OPCIONES.includes(p.tipo) && p.opciones.length) {
      for (const o of p.opciones) probar(o.puntos, siguiente(ps, i, o.texto));
      if (!p.obligatoria) probar(0, i + 1);
    } else {
      probar(0, i + 1);
    }
    desde[i] = min === Infinity ? resto : { min, max };
  }
  return ps.length ? desde[0] : { min: 0, max: 0 };
}

/** Texto legible de una respuesta. */
export function mostrarValor(v: Valor | undefined): string {
  if (v === undefined) return '';
  return Array.isArray(v) ? v.join(', ') : String(v);
}

export interface ResumenPregunta {
  id: string;
  titulo: string;
  tipo: TipoPregunta;
  respondieron: number;
  /** OPCION, VARIAS, SI_NO: cuántos eligieron cada opción. */
  conteo: { texto: string; veces: number }[];
  /** ESCALA, NUMERO. */
  promedio: number | null;
  /** ESCALA: estilo NPS (promotores 9-10 menos detractores 0-6). */
  nps: number | null;
  /** TEXTO: las últimas respuestas. */
  textos: string[];
}

/** Resumen por pregunta. `filas` va de la más nueva a la más vieja. */
export function resumirRespuestas(ps: Pregunta[], filas: Respuestas[]): ResumenPregunta[] {
  return ps.map((p) => {
    const valores = filas.map((f) => f[p.id]).filter((v): v is Valor => !vacio(v));
    const numeros = valores.filter((v): v is number => typeof v === 'number');
    const promedio = numeros.length ? Math.round((numeros.reduce((a, b) => a + b, 0) / numeros.length) * 10) / 10 : null;
    const nps =
      p.tipo === 'ESCALA' && numeros.length
        ? Math.round(((numeros.filter((n) => n >= 9).length - numeros.filter((n) => n <= 6).length) / numeros.length) * 100)
        : null;
    return {
      id: p.id,
      titulo: p.titulo,
      tipo: p.tipo,
      respondieron: valores.length,
      conteo: p.opciones.map((o) => ({ texto: o.texto, veces: valores.filter((v) => (Array.isArray(v) ? v.includes(o.texto) : v === o.texto)).length })),
      promedio: p.tipo === 'ESCALA' || p.tipo === 'NUMERO' ? promedio : null,
      nps,
      textos: p.tipo === 'TEXTO' || p.tipo === 'TEXTO_LARGO' ? valores.slice(0, 20).map(String) : [],
    };
  });
}

/** Un identificador corto nuevo que no choque con los que hay. */
export function idNuevo(ps: { id: string }[]): string {
  let n = ps.length + 1;
  while (ps.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
}

export function preguntaNueva(tipo: TipoPregunta, ps: { id: string }[]): Pregunta {
  const opciones: Opcion[] =
    tipo === 'SI_NO'
      ? [
          { texto: 'Sí', puntos: 0, ir: '' },
          { texto: 'No', puntos: 0, ir: '' },
        ]
      : tipo === 'OPCION' || tipo === 'VARIAS'
        ? [
            { texto: 'Opción 1', puntos: 0, ir: '' },
            { texto: 'Opción 2', puntos: 0, ir: '' },
          ]
        : [];
  return { id: idNuevo(ps), tipo, titulo: '', ayuda: '', obligatoria: true, opciones, guardarEn: '' };
}

/** Ejemplo para empezar: califica a un posible cliente. */
export const EJEMPLO: { preguntas: Pregunta[]; resultados: Resultado[] } = {
  preguntas: [
    {
      id: 'p1',
      tipo: 'OPCION',
      titulo: '¿Para cuándo lo necesitas?',
      ayuda: '',
      obligatoria: true,
      opciones: [
        { texto: 'Este mes', puntos: 30, ir: '' },
        { texto: 'En los próximos tres meses', puntos: 15, ir: '' },
        { texto: 'Solo estoy averiguando', puntos: 0, ir: 'p3' },
      ],
      guardarEn: '',
    },
    {
      id: 'p2',
      tipo: 'OPCION',
      titulo: '¿Cuál es tu presupuesto aproximado?',
      ayuda: '',
      obligatoria: true,
      opciones: [
        { texto: 'Menos de $1.000', puntos: 5, ir: '' },
        { texto: 'Entre $1.000 y $5.000', puntos: 15, ir: '' },
        { texto: 'Más de $5.000', puntos: 30, ir: '' },
      ],
      guardarEn: '',
    },
    { id: 'p3', tipo: 'ESCALA', titulo: '¿Qué tan probable es que nos recomiendes?', ayuda: '0 es nada probable y 10, muy probable.', obligatoria: false, opciones: [], guardarEn: '' },
    { id: 'p4', tipo: 'TEXTO_LARGO', titulo: '¿Algo más que debamos saber?', ayuda: '', obligatoria: false, opciones: [], guardarEn: '' },
  ],
  resultados: [
    { desde: 40, hasta: 60, titulo: '¡Estás listo!', texto: 'Te escribimos hoy mismo para darte una propuesta.', etiqueta: 'prospecto-caliente' },
    { desde: 0, hasta: 39, titulo: 'Gracias por contarnos', texto: 'Te mandaremos información para que decidas con calma.', etiqueta: '' },
  ],
};
