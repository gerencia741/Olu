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
  ETIQUETA_AGREGADA: 'Se le pone una etiqueta',
  FECHA_CONTACTO: 'Llega una fecha del contacto (cumpleaños, renovación…)',
  SIN_ACTIVIDAD: 'Un contacto pasa días sin actividad',
  OPORTUNIDAD_ESTANCADA: 'Una oportunidad lleva días en la misma etapa',
  WEBHOOK_RECIBIDO: 'Llega un aviso de otra app (webhook)',
  PAGO_RECIBIDO: 'Un cliente paga un cobro',
  COTIZACION_ACEPTADA: 'Un cliente acepta una cotización',
  IA_PASA_A_PERSONA: 'La IA pasa una conversación a una persona',
  COBRO_VENCIDO: 'Un cobro vence sin pagarse',
  CONTRATO_FIRMADO: 'Un cliente firma un contrato',
  RESENA_RECIBIDA: 'Un cliente califica su experiencia (reseña)',
  ENCUESTA_RESPONDIDA: 'Alguien responde una encuesta',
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

/** Disparadores que no llegan por un evento sino que se revisan cada tanto. */
export const DISPARADORES_DE_TIEMPO = ['FECHA_CONTACTO', 'SIN_ACTIVIDAD', 'OPORTUNIDAD_ESTANCADA'] as const;
export type DisparadorDeTiempo = (typeof DISPARADORES_DE_TIEMPO)[number];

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
  ETIQUETA_AGREGADA: z.object({ etiqueta: textoCorto(60) }),
  /** soloCompleto: solo cuando el cobro queda pagado del todo (no con abonos). */
  PAGO_RECIBIDO: z.object({ soloCompleto: z.boolean().optional().default(true) }),
  COTIZACION_ACEPTADA: z.object({}),
  IA_PASA_A_PERSONA: z.object({}),
  COBRO_VENCIDO: z.object({}),
  CONTRATO_FIRMADO: z.object({}),
  /** Encuesta (vacío = cualquiera) y, si se pone, rango de puntaje. */
  ENCUESTA_RESPONDIDA: z
    .object({
      encuestaId: z.string().max(40).optional().default(''),
      desde: z.number().int().nullable().optional().default(null),
      hasta: z.number().int().nullable().optional().default(null),
    })
    .refine((f) => f.desde === null || f.hasta === null || f.desde <= f.hasta, 'El rango de puntaje está al revés'),
  /** Solo calificaciones entre estas estrellas (1 a 5). */
  RESENA_RECIBIDA: z
    .object({ desde: z.number().int().min(1).max(5).default(1), hasta: z.number().int().min(1).max(5).default(5) })
    .refine((f) => f.desde <= f.hasta, 'El rango de estrellas está al revés'),
  FECHA_CONTACTO: z.object({
    /** Clave de un campo personalizado de tipo fecha. */
    campo: id,
    momento: z.enum(['ANTES', 'DIA', 'DESPUES']).default('DIA'),
    dias: z.number().int().min(0).max(365).default(0),
    /** Cada año (cumpleaños, aniversario) o una sola vez (vencimiento). */
    anual: z.boolean().default(true),
    /** Hora local a la que se dispara (0-23). */
    hora: z.number().int().min(0).max(23).default(9),
  }),
  SIN_ACTIVIDAD: z.object({ dias: z.number().int().min(1).max(365) }),
  OPORTUNIDAD_ESTANCADA: z.object({
    dias: z.number().int().min(1).max(365),
    /** Vacío = cualquier etapa abierta. */
    etapaId: z.string().max(40).optional().default(''),
  }),
  /** La dirección secreta la pone el servidor al guardar. */
  WEBHOOK_RECIBIDO: z.object({ token: z.string().max(60).optional().default('') }),
} as const;
export type Filtro<D extends Disparador> = z.infer<(typeof FILTROS)[D]>;

export const UNIDADES = { MINUTOS: 60_000, HORAS: 3_600_000, DIAS: 86_400_000 } as const;

// --- Condiciones -------------------------------------------------------------

export const CONDICIONES = {
  NO_RESPONDIO: 'no respondió desde que empezó',
  TIENE_ETIQUETA: 'tiene la etiqueta',
  NO_TIENE_ETIQUETA: 'no tiene la etiqueta',
  SIN_RESPONSABLE: 'no tiene responsable',
  TIENE_CORREO: 'tiene correo',
  TIENE_TELEFONO: 'tiene teléfono',
  ORIGEN_CONTIENE: 'llegó por (origen contiene)',
  OPORTUNIDAD_ABIERTA: 'tiene una oportunidad abierta',
  CAMPO: 'en un campo personalizado…',
} as const;
export type TipoCondicion = keyof typeof CONDICIONES;

export const OPERADORES = {
  IGUAL: 'es igual a',
  DISTINTO: 'es distinto de',
  CONTIENE: 'contiene',
  VACIO: 'está vacío',
  NO_VACIO: 'tiene algo',
  MAYOR: 'es mayor que',
  MENOR: 'es menor que',
} as const;
export type Operador = keyof typeof OPERADORES;

/** Los datos de una condición; los usan "Seguir solo si" y "Si… / si no". */
const CONDICION = {
  si: z.enum(Object.keys(CONDICIONES) as [TipoCondicion, ...TipoCondicion[]]),
  etiqueta: z.string().trim().max(60).optional().default(''),
  /** ORIGEN_CONTIENE y CAMPO: el texto a comparar. */
  valor: z.string().trim().max(200).optional().default(''),
  /** CAMPO: clave del campo personalizado. */
  campo: z.string().max(40).optional().default(''),
  operador: z.enum(Object.keys(OPERADORES) as [Operador, ...Operador[]]).optional().default('IGUAL'),
};
const CONDICION_OBJ = z.object(CONDICION);
export type Condicion = z.infer<typeof CONDICION_OBJ>;

/** Lo que hace falta saber del contacto para evaluar una condición. */
export interface DatosCondicion {
  etiquetas: string[];
  propietarioId: string | null;
  email: string | null;
  telefono: string | null;
  origen: string | null;
  campos: Record<string, unknown>;
  respondio: boolean;
  oportunidadAbierta: boolean;
}

function sinTildes(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function comparar(valor: unknown, op: Operador, esperado: string): boolean {
  const lista = Array.isArray(valor) ? valor.map(String) : valor === undefined || valor === null || valor === '' ? [] : [String(valor)];
  if (op === 'VACIO') return lista.length === 0;
  if (op === 'NO_VACIO') return lista.length > 0;
  const e = sinTildes(esperado);
  if (op === 'IGUAL') return lista.some((v) => sinTildes(v) === e);
  if (op === 'DISTINTO') return !lista.some((v) => sinTildes(v) === e);
  if (op === 'CONTIENE') return lista.some((v) => sinTildes(v).includes(e));
  // MAYOR / MENOR: números, o fechas aaaa-mm-dd (que se comparan como texto).
  const v = lista[0];
  if (v === undefined) return false;
  const [nv, ne] = [Number(v), Number(esperado)];
  const cmp = Number.isFinite(nv) && Number.isFinite(ne) && v.trim() !== '' && esperado.trim() !== '' ? nv - ne : v.localeCompare(esperado);
  return op === 'MAYOR' ? cmp > 0 : cmp < 0;
}

export function evaluarCondicion(c: Condicion, d: DatosCondicion): boolean {
  switch (c.si) {
    case 'NO_RESPONDIO':
      return !d.respondio;
    case 'SIN_RESPONSABLE':
      return !d.propietarioId;
    case 'TIENE_ETIQUETA':
    case 'NO_TIENE_ETIQUETA': {
      const tiene = d.etiquetas.some((t) => sinTildes(t) === sinTildes(c.etiqueta));
      return c.si === 'TIENE_ETIQUETA' ? tiene : !tiene;
    }
    case 'TIENE_CORREO':
      return !!d.email?.trim();
    case 'TIENE_TELEFONO':
      return !!d.telefono?.trim();
    case 'ORIGEN_CONTIENE':
      return !!c.valor && sinTildes(d.origen ?? '').includes(sinTildes(c.valor));
    case 'OPORTUNIDAD_ABIERTA':
      return d.oportunidadAbierta;
    case 'CAMPO':
      return comparar(d.campos[c.campo], c.operador, c.valor);
  }
}

/** La condición en palabras, para el registro. */
export function describirCondicion(c: Condicion, nombreCampo?: string): string {
  if (c.si === 'TIENE_ETIQUETA' || c.si === 'NO_TIENE_ETIQUETA') return `${CONDICIONES[c.si]} «${c.etiqueta}»`;
  if (c.si === 'ORIGEN_CONTIENE') return `llegó por «${c.valor}»`;
  if (c.si === 'CAMPO') {
    const sinValor = c.operador === 'VACIO' || c.operador === 'NO_VACIO';
    return `«${nombreCampo ?? c.campo}» ${OPERADORES[c.operador]}${sinValor ? '' : ` «${c.valor}»`}`;
  }
  return CONDICIONES[c.si];
}

// --- Pasos ---------------------------------------------------------------------

const PASO_SIMPLE = z.discriminatedUnion('tipo', [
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
    /** Correo con diseño (src/correo/diseno.ts); si está, reemplaza al texto en correos. */
    plantillaCorreoId: z.string().trim().max(40).optional().default(''),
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
  /** Crea el enlace de reseña y lo manda; no repite antes de los días de Reseñas → Configuración. */
  z.object({
    tipo: z.literal('PEDIR_RESENA'),
    canalId: id,
    /** Vacío = el mensaje de Reseñas → Configuración. */
    texto: z.string().trim().max(1000).default(''),
    /** WhatsApp fuera de la ventana de 24 h: plantilla con {{1}} nombre y {{2}} enlace. */
    plantilla: z.string().trim().max(120).regex(/^[a-z0-9_]*$/, 'La plantilla solo lleva minúsculas, números y _').optional().default(''),
    idioma: z.string().trim().max(10).optional().default('es'),
  }),
  z.object({
    /** Espera hasta un momento relativo a la cita que disparó la automatización (recordatorios). */
    tipo: z.literal('ESPERAR_CITA'),
    cantidad: z.number().int().min(0).max(365),
    unidad: z.enum(['MINUTOS', 'HORAS', 'DIAS']),
    momento: z.enum(['ANTES', 'DESPUES']),
  }),
  /** Si no se cumple, la automatización se detiene para ese contacto. */
  z.object({ tipo: z.literal('CONDICION'), ...CONDICION }),
  /** Termina la automatización para ese contacto (útil dentro de una rama). */
  z.object({ tipo: z.literal('TERMINAR') }),
  /** Manda los datos del contacto a otra aplicación (Zapier, Make, un sistema propio). */
  z.object({
    tipo: z.literal('WEBHOOK'),
    url: z
      .string()
      .trim()
      .max(500)
      .url('La dirección del webhook no es válida')
      .refine((u) => /^https?:\/\//i.test(u), 'La dirección debe empezar con https://'),
  }),
]);
type PasoSimple = z.infer<typeof PASO_SIMPLE>;

/** "Si… / si no": dos caminos según una condición. Se pueden anidar. */
export type PasoSi = { tipo: 'SI'; entonces: Paso[]; siNo: Paso[] } & Condicion;
export type Paso = PasoSimple | PasoSi;
export type TipoPaso = Paso['tipo'];

const PASO_SI: z.ZodType<PasoSi, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.object({
    tipo: z.literal('SI'),
    ...CONDICION,
    entonces: z.array(PASO).max(MAXIMO_PASOS),
    siNo: z.array(PASO).max(MAXIMO_PASOS),
  }),
);
export const PASO: z.ZodType<Paso, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.union([PASO_SIMPLE, PASO_SI], { errorMap: () => ({ message: 'Un paso está incompleto' }) }),
);

export const TIPOS_PASO: Record<TipoPaso, string> = {
  ENVIAR_MENSAJE: 'Enviar mensaje',
  ESPERAR: 'Esperar',
  ESPERAR_CITA: 'Esperar a la cita',
  SI: 'Si… / si no',
  CONDICION: 'Seguir solo si…',
  CREAR_TAREA: 'Crear tarea',
  ASIGNAR: 'Asignar responsable',
  ETIQUETA: 'Etiqueta',
  CREAR_OPORTUNIDAD: 'Crear oportunidad',
  MOVER_OPORTUNIDAD: 'Mover oportunidad',
  NOTA: 'Dejar nota en el historial',
  PEDIR_RESENA: 'Pedir reseña',
  WEBHOOK: 'Enviar a otra app (webhook)',
  TERMINAR: 'Terminar aquí',
};

export const MAXIMO_PASOS = 60;
/** Ramas dentro de ramas. */
export const MAXIMO_ANIDADO = 4;
/** Eventos en cadena (una automatización que dispara otra) antes de cortar. */
export const PROFUNDIDAD_MAXIMA = 3;

/** Todos los pasos, también los de dentro de las ramas. */
export function recorrer(pasos: Paso[], f: (p: Paso, ruta: string, nivel: number) => void, ruta = '', nivel = 0): void {
  pasos.forEach((p, i) => {
    const aqui = ruta ? `${ruta} › paso ${i + 1}` : `Paso ${i + 1}`;
    f(p, aqui, nivel);
    if (p.tipo === 'SI') {
      recorrer(p.entonces, f, `${aqui} › «sí»`, nivel + 1);
      recorrer(p.siNo, f, `${aqui} › «si no»`, nivel + 1);
    }
  });
}

/** Revisa lo que zod no ve: mensajes vacíos, etiquetas que faltan, tope de pasos y de anidado. */
function revisarPasos(pasos: Paso[]): string | null {
  let total = 0;
  let error: string | null = null;
  recorrer(pasos, (p, ruta, nivel) => {
    total++;
    if (error) return;
    if (nivel >= MAXIMO_ANIDADO) error = `${ruta}: Máximo ${MAXIMO_ANIDADO} ramas una dentro de otra`;
    else if (p.tipo === 'ENVIAR_MENSAJE' && !p.texto && !p.plantilla && !p.plantillaCorreoId) error = `${ruta}: Escribe el mensaje o una plantilla`;
    else if (p.tipo === 'CONDICION' || p.tipo === 'SI') {
      if ((p.si === 'TIENE_ETIQUETA' || p.si === 'NO_TIENE_ETIQUETA') && !p.etiqueta) error = `${ruta}: Escribe la etiqueta`;
      else if (p.si === 'ORIGEN_CONTIENE' && !p.valor) error = `${ruta}: Escribe el origen`;
      else if (p.si === 'CAMPO' && !p.campo) error = `${ruta}: Elige el campo`;
      else if (p.si === 'CAMPO' && !['VACIO', 'NO_VACIO'].includes(p.operador) && !p.valor) error = `${ruta}: Escribe el valor a comparar`;
    }
  });
  if (error) return error;
  if (total > MAXIMO_PASOS) return `Máximo ${MAXIMO_PASOS} pasos en total (contando los de las ramas)`;
  return null;
}

export interface Definicion {
  nombre: string;
  disparador: Disparador;
  filtro: Record<string, unknown>;
  pasos: Paso[];
  unaVezPorContacto: boolean;
}

/** Ruta legible de un error de zod: "Paso 2 › «sí» › paso 1". */
function rutaDeError(path: (string | number)[]): string {
  let r = '';
  for (let k = 0; k < path.length; k++) {
    const x = path[k];
    if (typeof x !== 'number') continue;
    const rama = path[k - 1] === 'entonces' ? ' › «sí»' : path[k - 1] === 'siNo' ? ' › «si no»' : '';
    r = r ? `${r}${rama} › paso ${x + 1}` : `Paso ${x + 1}`;
  }
  return r;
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

  if (!Array.isArray(base.data.pasos) || !base.data.pasos.length) return { ok: false, error: 'Agrega al menos un paso.' };
  const pasos = z.array(PASO).safeParse(base.data.pasos);
  if (!pasos.success) {
    // En una unión zod se queda con un mensaje genérico; el detalle está en unionErrors.
    const issue = pasos.error.issues[0];
    let e = issue;
    const pila = [issue];
    while (pila.length) {
      const x = pila.pop()!;
      if (x.code === 'invalid_union') {
        for (const u of x.unionErrors) pila.push(...u.issues);
      } else if (x.path.length >= e.path.length && x.code !== 'invalid_union_discriminator' && x.code !== 'invalid_literal') e = x;
    }
    const ruta = rutaDeError(e.path);
    return { ok: false, error: `${ruta ? `${ruta}: ` : ''}${e.message === 'Required' ? 'Falta un dato' : e.message}.` };
  }
  const malo = revisarPasos(pasos.data);
  if (malo) return { ok: false, error: `${malo}.` };
  return { ok: true, valor: { nombre, disparador, filtro: filtro.data, pasos: pasos.data, unaVezPorContacto } };
}

// --- Programa: los pasos ya listos para correr -------------------------------------

/**
 * Las ramas se aplanan en una lista con saltos. Así una ejecución guarda un
 * solo número de paso, como antes, y las que ya estaban en curso siguen igual.
 */
export type Instruccion =
  | PasoSimple
  | ({ tipo: '_SI'; destino: number } & Condicion)
  | { tipo: '_SALTAR'; destino: number };

const INSTRUCCION_SALTO = z.union([
  z.object({ tipo: z.literal('_SI'), destino: z.number().int().min(0), ...CONDICION }),
  z.object({ tipo: z.literal('_SALTAR'), destino: z.number().int().min(0) }),
]);
export const PROGRAMA = z.array(z.union([PASO_SIMPLE, INSTRUCCION_SALTO]));

export function compilar(pasos: Paso[]): Instruccion[] {
  const out: Instruccion[] = [];
  const emitir = (lista: Paso[]) => {
    for (const p of lista) {
      if (p.tipo !== 'SI') {
        out.push(p);
        continue;
      }
      const { entonces, siNo, tipo: _t, ...cond } = p;
      const si = out.push({ tipo: '_SI', destino: -1, ...cond }) - 1;
      emitir(entonces);
      if (siNo.length) {
        const salto = out.push({ tipo: '_SALTAR', destino: -1 }) - 1;
        (out[si] as { destino: number }).destino = out.length;
        emitir(siNo);
        (out[salto] as { destino: number }).destino = out.length;
      } else {
        (out[si] as { destino: number }).destino = out.length;
      }
    }
  };
  emitir(pasos);
  return out;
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
  | { tipo: 'POLIZA_EMITIDA' | 'POLIZA_CAIDA'; contactoId: string; polizaId: string; productoId: string }
  | { tipo: 'ETIQUETA_AGREGADA'; contactoId: string; etiqueta: string }
  | { tipo: 'WEBHOOK_RECIBIDO'; contactoId: string; token: string }
  | { tipo: 'PAGO_RECIBIDO'; contactoId: string; documentoId: string; completo: boolean; oportunidadId?: string }
  | { tipo: 'COTIZACION_ACEPTADA'; contactoId: string; documentoId: string; oportunidadId?: string }
  | { tipo: 'IA_PASA_A_PERSONA'; contactoId: string; conversacionId: string; motivo: string }
  | { tipo: 'COBRO_VENCIDO'; contactoId: string; documentoId: string; oportunidadId?: string }
  | { tipo: 'CONTRATO_FIRMADO'; contactoId: string; contratoId: string; oportunidadId?: string }
  | { tipo: 'RESENA_RECIBIDA'; contactoId: string; solicitudId: string; estrellas: number }
  | { tipo: 'ENCUESTA_RESPONDIDA'; contactoId: string; encuestaId: string; puntaje: number }
  /** Por tiempo: ya vienen calculados para una automatización y una ocurrencia (clave). */
  | { tipo: DisparadorDeTiempo; contactoId: string; automatizacionId: string; clave: string; oportunidadId?: string };

/** ¿Este evento dispara esta automatización? */
export function coincide(disparador: string, filtroGuardado: unknown, e: Evento, automatizacionId?: string): boolean {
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
    case 'ETIQUETA_AGREGADA': {
      const f = FILTROS.ETIQUETA_AGREGADA.safeParse(filtroGuardado ?? {});
      return f.success && sinTildes(f.data.etiqueta) === sinTildes(e.etiqueta);
    }
    case 'WEBHOOK_RECIBIDO': {
      const f = FILTROS.WEBHOOK_RECIBIDO.safeParse(filtroGuardado ?? {});
      return f.success && !!f.data.token && f.data.token === e.token;
    }
    case 'PAGO_RECIBIDO': {
      const f = FILTROS.PAGO_RECIBIDO.safeParse(filtroGuardado ?? {});
      return f.success && (!f.data.soloCompleto || e.completo);
    }
    case 'ENCUESTA_RESPONDIDA': {
      const f = FILTROS.ENCUESTA_RESPONDIDA.safeParse(filtroGuardado ?? {});
      if (!f.success) return false;
      const { encuestaId, desde, hasta } = f.data;
      return (!encuestaId || encuestaId === e.encuestaId) && (desde === null || e.puntaje >= desde) && (hasta === null || e.puntaje <= hasta);
    }
    case 'RESENA_RECIBIDA': {
      const f = FILTROS.RESENA_RECIBIDA.safeParse(filtroGuardado ?? {});
      return f.success && e.estrellas >= f.data.desde && e.estrellas <= f.data.hasta;
    }
    case 'COTIZACION_ACEPTADA':
    case 'IA_PASA_A_PERSONA':
    case 'COBRO_VENCIDO':
    case 'CONTRATO_FIRMADO':
      return true;
    case 'FECHA_CONTACTO':
    case 'SIN_ACTIVIDAD':
    case 'OPORTUNIDAD_ESTANCADA':
      return !!automatizacionId && e.automatizacionId === automatizacionId;
  }
}

// --- Disparadores por tiempo (lógica pura) --------------------------------------

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const bisiesto = (anio: number) => (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;

/**
 * Si hoy toca disparar para una fecha del contacto, devuelve la ocurrencia
 * (aaaa-mm-dd del evento, sirve de clave); si no, null. Ejemplo: cumpleaños
 * 1990-03-07, 2 días ANTES, anual: el 2027-03-05 devuelve "2027-03-07".
 */
export function ocurrenciaDeFecha(
  valor: unknown,
  hoy: string,
  f: { momento: 'ANTES' | 'DIA' | 'DESPUES'; dias: number; anual: boolean },
): string | null {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const evento = sumarDias(hoy, f.momento === 'ANTES' ? f.dias : f.momento === 'DESPUES' ? -f.dias : 0);
  if (!f.anual) return valor === evento ? evento : null;
  const md = valor.slice(5);
  const anio = Number(evento.slice(0, 4));
  // Quien nació un 29 de febrero lo celebra el 28 en los años no bisiestos.
  const objetivo = md === '02-29' && !bisiesto(anio) ? '02-28' : md;
  return evento.slice(5) === objetivo && valor <= evento ? evento : null;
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
