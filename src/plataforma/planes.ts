// Reglas de la venta de olú: planes, estado de la suscripción y límites.
// Lógica pura, sin servidor ni base: la prueban los tests.

export const DIAS_PRUEBA = 14;
/** Días que se sigue trabajando después de vencido el pago, mientras Stripe reintenta. */
export const DIAS_GRACIA = 3;
const DIA = 86_400_000;

export const ESTADOS_SUSCRIPCION = {
  PRUEBA: 'En prueba',
  ACTIVA: 'Activa',
  PAGO_PENDIENTE: 'Pago pendiente',
  IMPAGA: 'Impaga',
  CANCELADA: 'Cancelada',
  SUSPENDIDA: 'Suspendida',
  CORTESIA: 'Cortesía',
} as const;
export type EstadoSuscripcion = keyof typeof ESTADOS_SUSCRIPCION;

export function esEstado(v: string): v is EstadoSuscripcion {
  return v in ESTADOS_SUSCRIPCION;
}

/** Lo que trae un plan para decidir qué se puede usar. */
export interface ReglasPlan {
  codigo: string;
  nombre: string;
  precioUsuario: number;
  maxUsuarios: number | null;
  automatizaciones: boolean;
  modulos: boolean;
}

/** Planes con que arranca la plataforma; luego se editan en la consola. */
export const PLANES_INICIALES: (ReglasPlan & { descripcion: string; orden: number })[] = [
  {
    codigo: 'BASICO',
    nombre: 'Básico',
    descripcion: 'Contactos, oportunidades, agenda, tareas, conversaciones, catálogo y captura.',
    precioUsuario: 1200,
    maxUsuarios: 3,
    automatizaciones: false,
    modulos: false,
    orden: 1,
  },
  {
    codigo: 'PROFESIONAL',
    nombre: 'Profesional',
    descripcion: 'Todo lo del Básico, más automatizaciones y módulos por industria.',
    precioUsuario: 2900,
    maxUsuarios: 20,
    automatizaciones: true,
    modulos: true,
    orden: 2,
  },
  {
    codigo: 'EMPRESA',
    nombre: 'Empresa',
    descripcion: 'Todo lo del Profesional, sin tope de usuarios.',
    precioUsuario: 4900,
    maxUsuarios: null,
    automatizaciones: true,
    modulos: true,
    orden: 3,
  },
];

export const PLAN_DE_PRUEBA = 'PROFESIONAL';

export interface DatosSuscripcion {
  estado: string;
  pruebaHasta: Date | null;
  periodoHasta: Date | null;
  cancelaAlFinal: boolean;
  /** Tiene suscripción en Stripe (que avisará por webhook cuando cambie). */
  conStripe: boolean;
}

export interface EstadoEfectivo {
  estado: EstadoSuscripcion;
  /** Sin acceso al CRM: solo se puede ir a pagar. */
  bloqueada: boolean;
  /** Días de prueba que quedan (al menos 1 mientras dure), si está en prueba. */
  diasPrueba: number | null;
  /** Aviso para la barra, si hay algo que decir. */
  aviso: string | null;
}

const fecha = (d: Date) =>
  new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);

/**
 * Lo que vale de verdad hoy. No confía solo en el estado guardado: una prueba
 * o un período pagado a mano vencen solos aunque nadie cambie el registro.
 */
export function estadoEfectivo(s: DatosSuscripcion | null, ahora: Date): EstadoEfectivo {
  if (!s || !esEstado(s.estado)) {
    return { estado: 'SUSPENDIDA', bloqueada: true, diasPrueba: null, aviso: 'La cuenta no tiene suscripción.' };
  }
  const t = ahora.getTime();
  const gracia = DIAS_GRACIA * DIA;
  switch (s.estado) {
    case 'CORTESIA':
      return { estado: 'CORTESIA', bloqueada: false, diasPrueba: null, aviso: null };
    case 'PRUEBA': {
      const fin = s.pruebaHasta?.getTime() ?? 0;
      if (fin > t) {
        const dias = Math.max(1, Math.round((fin - t) / DIA));
        const aviso = s.conStripe
          ? `Prueba gratis: ${dias} día${dias === 1 ? '' : 's'}. El cobro empieza el ${fecha(s.pruebaHasta!)}.`
          : `Prueba gratis: te quedan ${dias} día${dias === 1 ? '' : 's'}.`;
        return { estado: 'PRUEBA', bloqueada: false, diasPrueba: dias, aviso };
      }
      // Con Stripe, el cambio a activa llega por webhook: unos días de margen.
      if (s.conStripe && fin + gracia > t) {
        return { estado: 'PRUEBA', bloqueada: false, diasPrueba: 0, aviso: 'Terminó la prueba: estamos confirmando el primer pago.' };
      }
      return { estado: 'PRUEBA', bloqueada: true, diasPrueba: 0, aviso: 'Terminó la prueba gratis. Elige un plan para seguir.' };
    }
    case 'ACTIVA': {
      const fin = s.periodoHasta?.getTime();
      if (fin !== undefined && fin + gracia < t) {
        return { estado: 'ACTIVA', bloqueada: true, diasPrueba: null, aviso: `El período pagado venció el ${fecha(s.periodoHasta!)}.` };
      }
      const aviso = s.cancelaAlFinal && s.periodoHasta ? `La suscripción se cancela el ${fecha(s.periodoHasta)}.` : null;
      return { estado: 'ACTIVA', bloqueada: false, diasPrueba: null, aviso };
    }
    case 'PAGO_PENDIENTE':
      return { estado: 'PAGO_PENDIENTE', bloqueada: false, diasPrueba: null, aviso: 'No se pudo cobrar la suscripción. Revisa la forma de pago.' };
    case 'IMPAGA':
      return { estado: 'IMPAGA', bloqueada: true, diasPrueba: null, aviso: 'La suscripción está impaga.' };
    case 'CANCELADA':
      return { estado: 'CANCELADA', bloqueada: true, diasPrueba: null, aviso: 'La suscripción está cancelada.' };
    case 'SUSPENDIDA':
      return { estado: 'SUSPENDIDA', bloqueada: true, diasPrueba: null, aviso: 'La cuenta está suspendida.' };
  }
}

/**
 * Estado de Stripe → el nuestro. null = no cambiar (un primer pago que todavía
 * no se completa no debe tumbar una prueba en curso).
 */
export function estadoDesdeStripe(status: string): EstadoSuscripcion | null {
  switch (status) {
    case 'trialing':
      return 'PRUEBA';
    case 'active':
      return 'ACTIVA';
    case 'past_due':
      return 'PAGO_PENDIENTE';
    case 'unpaid':
    case 'paused':
      return 'IMPAGA';
    case 'canceled':
      return 'CANCELADA';
    default:
      return null; // incomplete, incomplete_expired y lo que Stripe agregue
  }
}

/** Una suspensión puesta a mano en la consola no la levanta Stripe. */
export function estadoTrasStripe(actual: string, deStripe: EstadoSuscripcion | null): string {
  if (actual === 'SUSPENDIDA' || !deStripe) return actual;
  return deStripe;
}

/** Centavos al mes por tantos usuarios. */
export function precioMensual(plan: Pick<ReglasPlan, 'precioUsuario'>, usuarios: number): number {
  return plan.precioUsuario * Math.max(1, usuarios);
}

/** null si se puede tener un usuario activo más; si no, el motivo. */
export function limiteUsuarios(plan: Pick<ReglasPlan, 'maxUsuarios' | 'nombre'>, activos: number): string | null {
  if (plan.maxUsuarios == null || activos < plan.maxUsuarios) return null;
  return `El plan ${plan.nombre} permite hasta ${plan.maxUsuarios} usuario${plan.maxUsuarios === 1 ? '' : 's'} activo${plan.maxUsuarios === 1 ? '' : 's'}. Cambia de plan para sumar más.`;
}

/** Dirección corta y única para formularios y páginas públicas. */
export function slugDesdeNombre(nombre: string): string {
  return (
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/g, '') || 'empresa'
  );
}

export function dolares(centavos: number): string {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(centavos / 100);
}

/** Correos con acceso a la consola de la plataforma (variable ADMIN_PLATAFORMA). */
export function esAdminPlataforma(email: string, lista: string | undefined): boolean {
  if (!lista) return false;
  const e = email.trim().toLowerCase();
  return lista
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(e);
}
