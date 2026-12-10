// Módulos por industria: piezas que una empresa enciende cuando su negocio
// las necesita (pólizas y comisiones, inventario de vehículos...). El núcleo
// del CRM no sabe nada de ellos; cada módulo agrega tablas, pantallas,
// permisos y disparadores propios. Lógica pura, sin servidor.
//
// Agregar un módulo = agregar una entrada aquí, su carpeta en src/modulos/ y
// sus pantallas, que se muestran solo si la empresa lo tiene encendido.

export const MODULOS = {
  SEGUROS: {
    nombre: 'Pólizas y comisiones',
    descripcion:
      'Registro de pólizas emitidas con su PDF, tabla de comisión por producto, ' +
      'comisión proyectada y ganada por póliza, depósitos de la aseguradora y cartera por cobrar.',
    industrias: ['SEGUROS'],
  },
} as const;

export type Modulo = keyof typeof MODULOS;

export function esModulo(v: string): v is Modulo {
  return v in MODULOS;
}

export function modulosValidos(lista: readonly string[]): Modulo[] {
  return [...new Set(lista.filter(esModulo))];
}
