// Permisos que cada empresa reparte entre sus roles. Logica pura, sin servidor.

import type { Modulo } from '../modulos/registro.ts';

export const PERMISOS = {
  CONFIGURAR: 'Configurar la empresa: campos, embudos y roles',
  USUARIOS: 'Invitar y administrar usuarios',
  VER_SENSIBLES: 'Ver y editar campos marcados como sensibles',
  ELIMINAR: 'Eliminar contactos, oportunidades y productos',
  CATALOGO: 'Crear y editar productos del catálogo',
  COMISIONES: 'Ver comisiones: tabla por producto, comisión de cada póliza, depósitos y cartera por cobrar',
  FACTURACION: 'Ver el plan de olú, cambiarlo y pagar la suscripción',
  CAMPANAS: 'Crear y enviar campañas masivas por correo y WhatsApp',
  IMPORTAR: 'Importar contactos desde un archivo (CSV)',
  EXPORTAR: 'Exportar contactos a un archivo (CSV)',
  COBROS: 'Hacer cotizaciones y cobros a clientes y registrar sus pagos',
  CONTRATOS: 'Hacer contratos, mandarlos a firmar y editar sus plantillas',
} as const;

export type Permiso = keyof typeof PERMISOS;

/** Permisos que solo existen si la empresa tiene encendido su módulo. */
export const PERMISO_DE_MODULO: Partial<Record<Permiso, Modulo>> = {
  COMISIONES: 'SEGUROS',
};

/** Los permisos que tiene sentido ofrecer a una empresa con estos módulos. */
export function permisosDisponibles(modulos: readonly string[]): Permiso[] {
  return (Object.keys(PERMISOS) as Permiso[]).filter((p) => {
    const m = PERMISO_DE_MODULO[p];
    return !m || modulos.includes(m);
  });
}

export const ALCANCES = {
  TODO: 'Toda la empresa',
  EQUIPO: 'Lo suyo y lo de su equipo',
  PROPIO: 'Solo lo suyo',
} as const;

export type Alcance = keyof typeof ALCANCES;

export function esPermiso(valor: string): valor is Permiso {
  return valor in PERMISOS;
}

export function esAlcance(valor: string): valor is Alcance {
  return valor in ALCANCES;
}
