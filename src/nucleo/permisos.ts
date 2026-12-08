// Permisos que cada empresa reparte entre sus roles. Logica pura, sin servidor.

export const PERMISOS = {
  CONFIGURAR: 'Configurar la empresa: campos, embudos y roles',
  USUARIOS: 'Invitar y administrar usuarios',
  VER_SENSIBLES: 'Ver y editar campos marcados como sensibles',
  ELIMINAR: 'Eliminar contactos, oportunidades y productos',
  CATALOGO: 'Crear y editar productos del catálogo',
} as const;

export type Permiso = keyof typeof PERMISOS;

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
