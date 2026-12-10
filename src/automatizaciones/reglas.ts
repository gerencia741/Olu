// Reglas de las automatizaciones: qué disparadores y pasos existen, cómo se
// validan y cuándo un evento corresponde a una automatización. Sin base de
// datos: se prueba solo (tests/automatizaciones.test.ts).

import { z } from 'zod';

export const DISPARADORES = {
  CONTACTO_CREADO: 'Se crea un contacto',
  MENSAJE_RECIBIDO: 'Llega un mensaje',
  OPORTUNIDAD_EN_ETAPA: 'Una oportunidad entra en una etapa',
  FORMULARIO_ENVIADO: 'Alguien llena un formulario',
  CITA_AGENDADA: 'Se agenda una cita',
  POLIZA_EMITIDA: 'Se registra una póliza emitida',
  POLIZA_CAIDA: 'Una póliza se cae o se anula',
} as const;
export type Disparador = keyof typeof DISPARADORES;

/** Disparadores que solo se ofrecen si la empresa tiene el módulo encendido. */
export const DISPARADOR_DE_MODULO: Partial<Record<Disparador, string>> = {
  POLIZA_EMITIDA: 'SEGUROS',
  POLIZA_CAIDA: 'SEGUROS',
};

export function esDisparador(v: string): v is Disparador {
  return v in DISPARADORES;
}

const id = z.string().min(1, 'Falta elegir una opción').max(40);
const textoCorto = (max: number) => z.string().trim().min(1, 'Falta un texto').max(max);

export const FILTROS = {
  CONTACTO_CREADO: z.object({
    /** Solo si el origen contiene esto (p. ej. "WhatsApp", "Facebook"). */
    origen: z.string().trim().max(80).optional().default(''),
  }),
  MENSAJE_RECIBIDO: z.object({
    canalId: z.string().max(40).optional().default(''),
    /** Palabras separadas por coma; basta una. Vacío = cualquier mensaje. */
    contiene: z.string().trim().max(300).optional().default(''),
    /** Solo el primer mensaje de una conversación nueva. */
    soloPrimero: z.boolean().optional().default(false),
  }),
  OPORTUNIDAD_EN_ETAPA: z.object({ etapaId: id }),
  /** Vacío = cualquier formulario. */
  FORMULARIO_ENVIADO: z.object({ formularioId: z.string().max(40).optional().default('') }),
  /** Vacío = cualquier cita (también las que agenda el equipo). */
  CITA_AGENDADA: z.object({ calendarioId: z.string().max(40).optional().default('') }),
  /** Vacío = cualquier producto. */
  POLIZA_EMITIDA: z.object({ productoId: z.string().max(40).optional().default('') }),
  POLIZA_CAIDA: z.object({ productoId: z.string().max(40).optional().default('') }),
} as const;
export type Filtro<D extends Disparador> = z.infer<(typeof FILTROS)[D]>;

export const UNIDADES = { MINUTOS: 60_000, HORAS: 3_600_000, DIAS: 86_400_000 } as const;

export const PASO = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('ESPERAR'),
    cantidad: z.number().int().min(1).max(365),
    unidad: z.enum(['MINUTOS', 'HORAS', 'DIAS']),
  }),
  z.object({
    tipo: z.literal('ENVIAR_MENSAJE'),
    canalId: id,
    texto: z.string().trim().max(4096).default(''),
    asunto: z.string().trim().max(200).optional().default(''),
    /** WhatsApp fuera de la ventana de 24 h: plantilla aprobada. */
    plantilla: z.string().trim().max(120).regex(/^[a-z0-9_]*$/, 'La plantilla solo lleva minúsculas, números y _').optional().default(''),
    idioma: z.string().trim().max(10).optional().default('es'),
  }),
  z.object({
    tipo: z.literal('CREAR_TAREA'),
    titulo: textoCorto(200),
    venceEnDias: z.number().int().min(0).max(365),
    /** 'RESPONSABLE' = el responsable del contacto; si no, id de una membresía. */
    asignarA: id,
  }),
  z.object({
    tipo: z.literal('ASIGNAR'),
    /** FIJO: la primera persona. REPARTIR: a quien tenga menos contactos. */
    modo: z.enum(['FIJO', 'REPARTIR']),
    personas: z.array(id).min(1, 'Elige al menos una persona').max(50),
    soloSiSinResponsable: z.boolean().default(true),
  }),
  z.object({
    tipo: z.literal('ETIQUETA'),
    accion: z.enum(['AGREGAR', 'QUITAR']),
    etiqueta: textoCorto(60),
  }),
  z.object({ tipo: z.literal('MOVER_OPORTUNIDAD'), etapaId: id }),
  z.object({ tipo: z.literal('CREAR_OPORTUNIDAD'), etapaId: id, titulo: textoCorto(200) }),
  z.object({ tipo: z.literal('NOTA'), texto: textoCorto(2000) }),
  z.object({
    /** Espera hasta un momento relativo a la cita que disparó la automatización (recordatorios). */
    tipo: z.literal('ESPERAR_CITA'),
    cantidad: z.number().int().min(0).max(365),
    unidad: z.enum(['MINUTOS', 'HORAS', 'DIAS']),
    momento: z.enum(['ANTES', 'DESPUES']),
  }),
  z.object({
    tipo: z.literal('CONDICION'),
    /** Si no se cumple, la automatización se detiene para ese contacto. */
    si: z.enum(['TIENE_ETIQUETA', 'NO_TIENE_ETIQUETA', 'NO_RESPONDIO', 'SIN_RESPONSABLE']),
    etiqueta: z.string().trim().max(60).optional().default(''),
  }),
]);
export type Paso = z.infer<typeof PASO>;
export type TipoPaso = Paso['tipo'];

export const TIPOS_PASO: Record<TipoPaso, string> = {
  ENVIAR_MENSAJE: 'Enviar mensaje',
  ESPERAR: 'Esperar',
  ESPERAR_CITA: 'Esperar a la cita',
  CONDICION: 'Seguir solo si…',
  CREAR_TAREA: 'Crear tarea',
  ASIGNAR: 'Asignar responsable',
  ETIQUETA: 'Etiqueta',
  CREAR_OPORTUNIDAD: 'Crear oportunidad',
  MOVER_OPORTUNIDAD: 'Mover oportunidad',
  NOTA: 'Dejar nota en el historial',
};

export const CONDICIONES = {
  NO_RESPONDIO: 'no respondió desde que empezó',
  TIENE_ETIQUETA: 'tiene la etiqueta',
  NO_TIENE_ETIQUETA: 'no tiene la etiqueta',
  SIN_RESPONSABLE: 'no tiene responsable',
} as const;

export const MAXIMO_PASOS = 30;
/** Eventos en cadena (una automatización que dispara otra) antes de cortar. */
export const PROFUNDIDAD_MAXIMA = 3;

const PASOS = z
  .array(PASO)
  .min(1, 'Agrega al menos un paso')
  .max(MAXIMO_PASOS, `Máximo ${MAXIMO_PASOS} pasos`)
  .superRefine((pasos, ctx) => {
    pasos.forEach((p, i) => {
      if (p.tipo === 'ENVIAR_MENSAJE' && !p.texto && !p.plantilla) {
        ctx.addIssue({ code: 'custom', path: [i], message: 'Escribe el mensaje o una plantilla' });
      }
      if (p.tipo === 'CONDICION' && (p.si === 'TIENE_ETIQUETA' || p.si === 'NO_TIENE_ETIQUETA') && !p.etiqueta) {
        ctx.addIssue({ code: 'custom', path: [i], message: 'Escribe la etiqueta' });
      }
    });
  });

export interface Definicion {
  nombre: string;
  disparador: Disparador;
  filtro: Record<string, unknown>;
  pasos: Paso[];
  unaVezPorContacto: boolean;
}

/** Valida lo que manda el editor. Devuelve el error en palabras, con el número de paso. */
export function validar(entrada: unknown): { ok: true; valor: Definicion } | { ok: false; error: string } {
  const base = z
    .object({
      nombre: textoCorto(120),
      disparador: z.string(),
      filtro: z.unknown(),
      pasos: z.unknown(),
      unaVezPorContacto: z.boolean(),
    })
    .safeParse(entrada);
  if (!base.success) return { ok: false, error: 'Ponle un nombre a la automatización.' };
  const { nombre, disparador, unaVezPorContacto } = base.data;
  if (!esDisparador(disparador)) return { ok: false, error: 'Elige cuándo empieza.' };

  const filtro = FILTROS[disparador].safeParse(base.data.filtro ?? {});
  if (!filtro.success) return { ok: false, error: `Disparador: ${filtro.error.issues[0]?.message ?? 'incompleto'}.` };

  const pasos = PASOS.safeParse(base.data.pasos);
  if (!pasos.success) {
    const e = pasos.error.issues[0];
    const n = typeof e?.path[0] === 'number' ? `Paso ${e.path[0] + 1}: ` : '';
    return { ok: false, error: `${n}${e?.message ?? 'revisa los pasos'}.` };
  }
  return { ok: true, valor: { nombre, disparador, filtro: filtro.data, pasos: pasos.data, unaVezPorContacto } };
}

// --- Eventos -----------------------------------------------------------------

export type Evento =
  | { tipo: 'CONTACTO_CREADO'; contactoId: string; origen: string | null }
  | {
      tipo: 'MENSAJE_RECIBIDO';
      contactoId: string;
      canalId: string;
      texto: string;
      /** Primer mensaje de una conversación nueva. */
      primero: boolean;
    }
  | { tipo: 'OPORTUNIDAD_EN_ETAPA'; contactoId: string; oportunidadId: string; etapaId: string }
  | { tipo: 'FORMULARIO_ENVIADO'; contactoId: string; formularioId: string }
  | { tipo: 'CITA_AGENDADA'; contactoId: string; citaId: string; calendarioId: string | null }
  | { tipo: 'POLIZA_EMITIDA' | 'POLIZA_CAIDA'; contactoId: string; polizaId: string; productoId: string };

function sinTildes(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** ¿Este evento dispara esta automatización? */
export function coincide(disparador: string, filtroGuardado: unknown, e: Evento): boolean {
  if (disparador !== e.tipo) return false;
  switch (e.tipo) {
    case 'CONTACTO_CREADO': {
      const f = FILTROS.CONTACTO_CREADO.safeParse(filtroGuardado ?? {});
      if (!f.success) return false;
      return !f.data.origen || sinTildes(e.origen ?? '').includes(sinTildes(f.data.origen));
    }
    case 'MENSAJE_RECIBIDO': {
      const f = FILTROS.MENSAJE_RECIBIDO.safeParse(filtroGuardado ?? {});
      if (!f.success) return false;
      if (f.data.canalId && f.data.canalId !== e.canalId) return false;
      if (f.data.soloPrimero && !e.primero) return false;
      const palabras = f.data.contiene
        .split(',')
        .map((p) => sinTildes(p.trim()))
        .filter(Boolean);
      return palabras.length === 0 || palabras.some((p) => sinTildes(e.texto).includes(p));
    }
    case 'OPORTUNIDAD_EN_ETAPA': {
      const f = FILTROS.OPORTUNIDAD_EN_ETAPA.safeParse(filtroGuardado ?? {});
      return f.success && f.data.etapaId === e.etapaId;
    }
    case 'FORMULARIO_ENVIADO': {
      const f = FILTROS.FORMULARIO_ENVIADO.safeParse(filtroGuardado ?? {});
      return f.success && (!f.data.formularioId || f.data.formularioId === e.formularioId);
    }
    case 'CITA_AGENDADA': {
      const f = FILTROS.CITA_AGENDADA.safeParse(filtroGuardado ?? {});
      return f.success && (!f.data.calendarioId || f.data.calendarioId === e.calendarioId);
    }
    case 'POLIZA_EMITIDA':
    case 'POLIZA_CAIDA': {
      const f = FILTROS[e.tipo].safeParse(filtroGuardado ?? {});
      return f.success && (!f.data.productoId || f.data.productoId === e.productoId);
    }
  }
}

/** Cuándo sigue después de un paso ESPERAR. */
export function despuesDeEsperar(p: Extract<Paso, { tipo: 'ESPERAR' }>, desde: Date): Date {
  return new Date(desde.getTime() + p.cantidad * UNIDADES[p.unidad]);
}

/** Cuándo sigue un paso ESPERAR_CITA para una cita que empieza en "inicio". */
export function momentoDeCita(p: Extract<Paso, { tipo: 'ESPERAR_CITA' }>, inicio: Date): Date {
  const delta = p.cantidad * UNIDADES[p.unidad];
  return new Date(inicio.getTime() + (p.momento === 'ANTES' ? -delta : delta));
}

/**
 * Reemplaza {{nombre}}, {{apellidos}}, {{nombre_completo}}, {{empresa}} y
 * {{responsable}} en un mensaje. Lo desconocido queda como está.
 */
export function rellenar(texto: string, datos: Record<string, string | null | undefined>): string {
  return texto.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (entero, clave: string) => {
    const v = datos[clave.toLowerCase()];
    return v === undefined ? entero : (v ?? '');
  });
}

export const VARIABLES = ['nombre', 'apellidos', 'nombre_completo', 'empresa', 'responsable'] as const;
/** Solo cuando la disparó una cita. */
export const VARIABLES_CITA = ['cita_fecha', 'cita_hora', 'cita_lugar', 'cita_con'] as const;
