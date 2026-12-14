// Plantillas por industria: una empresa nueva elige una y arranca con roles,
// campos, embudos y productos listos. Todo es editable despues desde
// Configuracion. Agregar una industria = agregar un objeto aqui.

import type { Entidad, TipoCampo } from './campos.ts';
import type { Alcance, Permiso } from './permisos.ts';

export interface Plantilla {
  industria: string;
  nombre: string;
  descripcion: string;
  /** Módulos por industria que arrancan encendidos (src/modulos/registro.ts). */
  modulos?: string[];
  roles: { nombre: string; alcance: Alcance; permisos: Permiso[]; esAdmin?: boolean }[];
  campos: {
    entidad: Entidad;
    etiqueta: string;
    tipo: TipoCampo;
    opciones?: string[];
    obligatorio?: boolean;
    sensible?: boolean;
    ayuda?: string;
  }[];
  embudos: { nombre: string; etapas: { nombre: string; probabilidad: number; tipo?: 'GANADA' | 'PERDIDA' }[] }[];
  productos: { nombre: string; sku?: string; categoria?: string; precio: number; existencias?: number; campos?: Record<string, unknown> }[];
}

const TODOS: Permiso[] = ['CONFIGURAR', 'USUARIOS', 'VER_SENSIBLES', 'ELIMINAR', 'CATALOGO', 'COMISIONES', 'FACTURACION', 'CAMPANAS', 'IMPORTAR', 'EXPORTAR', 'COBROS', 'CONTRATOS'];

export const GENERICA: Plantilla = {
  industria: 'GENERICA',
  nombre: 'General',
  descripcion: 'Un embudo de ventas simple para cualquier negocio.',
  roles: [
    { nombre: 'Administrador', alcance: 'TODO', permisos: TODOS, esAdmin: true },
    { nombre: 'Supervisor', alcance: 'EQUIPO', permisos: ['CATALOGO'] },
    { nombre: 'Vendedor', alcance: 'PROPIO', permisos: [] },
  ],
  campos: [],
  embudos: [
    {
      nombre: 'Ventas',
      etapas: [
        { nombre: 'Nuevo', probabilidad: 10 },
        { nombre: 'Contactado', probabilidad: 25 },
        { nombre: 'Propuesta', probabilidad: 50 },
        { nombre: 'Negociación', probabilidad: 75 },
        { nombre: 'Ganado', probabilidad: 100, tipo: 'GANADA' },
        { nombre: 'Perdido', probabilidad: 0, tipo: 'PERDIDA' },
      ],
    },
  ],
  productos: [],
};

export const SEGUROS: Plantilla = {
  industria: 'SEGUROS',
  nombre: 'Seguros e inversión',
  descripcion: 'Asesores que colocan pólizas de vida e inversión, con comisión confidencial.',
  modulos: ['SEGUROS'],
  roles: [
    { nombre: 'Administrador', alcance: 'TODO', permisos: TODOS, esAdmin: true },
    { nombre: 'Coach', alcance: 'EQUIPO', permisos: [] },
    { nombre: 'Asesor', alcance: 'PROPIO', permisos: [] },
  ],
  campos: [
    { entidad: 'CONTACTO', etiqueta: 'Documento de identidad', tipo: 'TEXTO' },
    { entidad: 'CONTACTO', etiqueta: 'Fecha de nacimiento', tipo: 'FECHA' },
    { entidad: 'CONTACTO', etiqueta: 'Ocupación', tipo: 'TEXTO' },
    { entidad: 'CONTACTO', etiqueta: 'Ingreso mensual', tipo: 'MONEDA', sensible: true },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Prima', tipo: 'MONEDA', ayuda: 'Monto de cada aporte del cliente.' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Frecuencia de pago', tipo: 'LISTA', opciones: ['Mensual', 'Trimestral', 'Semestral', 'Anual', 'Única'] },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Número de póliza', tipo: 'TEXTO' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Comisión esperada', tipo: 'MONEDA', sensible: true, ayuda: 'Lo que la aseguradora le paga a la empresa.' },
    { entidad: 'PRODUCTO', etiqueta: 'Aseguradora', tipo: 'TEXTO' },
  ],
  embudos: [
    {
      nombre: 'Colocación de pólizas',
      etapas: [
        { nombre: 'Prospecto', probabilidad: 10 },
        { nombre: 'Cita agendada', probabilidad: 25 },
        { nombre: 'Propuesta presentada', probabilidad: 50 },
        { nombre: 'Solicitud firmada', probabilidad: 80 },
        { nombre: 'Póliza emitida', probabilidad: 100, tipo: 'GANADA' },
        { nombre: 'No concretado', probabilidad: 0, tipo: 'PERDIDA' },
      ],
    },
  ],
  productos: [],
};

export const AUTOS: Plantilla = {
  industria: 'AUTOS',
  nombre: 'Concesionaria de vehículos',
  descripcion: 'Venta de autos nuevos y usados, con inventario, test drive y crédito.',
  roles: [
    { nombre: 'Gerente', alcance: 'TODO', permisos: TODOS, esAdmin: true },
    { nombre: 'Jefe de ventas', alcance: 'EQUIPO', permisos: ['CATALOGO'] },
    { nombre: 'Vendedor', alcance: 'PROPIO', permisos: [] },
  ],
  campos: [
    { entidad: 'CONTACTO', etiqueta: 'Cédula', tipo: 'TEXTO' },
    { entidad: 'CONTACTO', etiqueta: 'Forma de pago preferida', tipo: 'LISTA', opciones: ['Contado', 'Crédito', 'Leasing'] },
    { entidad: 'CONTACTO', etiqueta: 'Auto que entrega en parte de pago', tipo: 'TEXTO' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Fecha de test drive', tipo: 'FECHA' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Requiere financiamiento', tipo: 'SI_NO' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Entidad financiera', tipo: 'TEXTO' },
    { entidad: 'OPORTUNIDAD', etiqueta: 'Margen', tipo: 'MONEDA', sensible: true },
    { entidad: 'PRODUCTO', etiqueta: 'Marca', tipo: 'TEXTO', obligatorio: true },
    { entidad: 'PRODUCTO', etiqueta: 'Modelo', tipo: 'TEXTO', obligatorio: true },
    { entidad: 'PRODUCTO', etiqueta: 'Año', tipo: 'NUMERO' },
    { entidad: 'PRODUCTO', etiqueta: 'Condición', tipo: 'LISTA', opciones: ['Nuevo', 'Usado'] },
    { entidad: 'PRODUCTO', etiqueta: 'Color', tipo: 'LISTA', opciones: ['Blanco', 'Negro', 'Gris', 'Plata', 'Rojo', 'Azul'] },
    { entidad: 'PRODUCTO', etiqueta: 'Kilometraje', tipo: 'NUMERO' },
    { entidad: 'PRODUCTO', etiqueta: 'VIN / chasis', tipo: 'TEXTO' },
    { entidad: 'PRODUCTO', etiqueta: 'Costo', tipo: 'MONEDA', sensible: true },
  ],
  embudos: [
    {
      nombre: 'Venta de vehículos',
      etapas: [
        { nombre: 'Lead nuevo', probabilidad: 10 },
        { nombre: 'Contactado', probabilidad: 20 },
        { nombre: 'Test drive', probabilidad: 40 },
        { nombre: 'Cotización', probabilidad: 60 },
        { nombre: 'Crédito en trámite', probabilidad: 75 },
        { nombre: 'Entregado', probabilidad: 100, tipo: 'GANADA' },
        { nombre: 'Perdido', probabilidad: 0, tipo: 'PERDIDA' },
      ],
    },
    {
      nombre: 'Taller y postventa',
      etapas: [
        { nombre: 'Cita solicitada', probabilidad: 30 },
        { nombre: 'En taller', probabilidad: 70 },
        { nombre: 'Facturado', probabilidad: 100, tipo: 'GANADA' },
        { nombre: 'Cancelado', probabilidad: 0, tipo: 'PERDIDA' },
      ],
    },
  ],
  productos: [],
};

export const PLANTILLAS: Plantilla[] = [GENERICA, SEGUROS, AUTOS];

export function plantillaDe(industria: string): Plantilla {
  return PLANTILLAS.find((p) => p.industria === industria) ?? GENERICA;
}
