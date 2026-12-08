/**
 * Catalogo de productos y tabla de comisiones de Investors hacia FF.
 *
 * Fuente: Comisiones.xlsx entregado por gerencia el 2026-08-26.
 * Los factores estan en fraccion (0.65 = 65%) y aplican sobre la prima
 * ANUALIZADA del anio de poliza correspondiente. El numero en el nombre
 * del producto son los anios totales de inversion del cliente; la comision
 * se gana solo durante los anios que tienen factor.
 *
 * Para cambiar comisiones no edites este archivo a mano en produccion:
 * el admin las administra desde el sistema y quedan versionadas por fecha.
 */
import type { Producto } from '../dominio/tipos.ts';

export const CATALOGO: Producto[] = [
  {
    codigo: 'EVO_5',
    nombre: 'Evolution 5 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 5,
    factoresPorAnio: [0.15, 0.045, 0.018, 0.018, 0.018],
  },
  {
    codigo: 'EVO_10',
    nombre: 'Evolution 10 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 10,
    factoresPorAnio: [0.27, 0.055, 0.0475, 0.02, 0.018],
  },
  {
    codigo: 'EVO_15',
    nombre: 'Evolution 15 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 15,
    factoresPorAnio: [0.45, 0.0575, 0.0525, 0.026, 0.018],
  },
  {
    codigo: 'EVO_20',
    nombre: 'Evolution 20 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 20,
    factoresPorAnio: [0.65, 0.0675, 0.0625, 0.028, 0.018],
  },
  {
    codigo: 'EVO_25',
    nombre: 'Evolution 25 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 25,
    factoresPorAnio: [0.75, 0.1175, 0.1025, 0.054, 0.03],
  },
  {
    codigo: 'SP_10',
    nombre: 'S&P 500 Index 10 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 10,
    factoresPorAnio: [0.27, 0.045, 0.018, 0.018, 0.018],
  },
  {
    codigo: 'SP_15',
    nombre: 'S&P 500 Index 15 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 15,
    factoresPorAnio: [0.65, 0.05, 0.05, 0.026, 0.018],
  },
  {
    codigo: 'SP_20',
    nombre: 'S&P 500 Index 20 anios',
    modalidad: 'PRIMA_PERIODICA',
    plazoAnios: 20,
    factoresPorAnio: [0.7, 0.05, 0.05, 0.026, 0.018],
  },
  {
    // Aporte unico: la tabla solo paga en el anio 1 (6%), los anios 2 a 5 van en 0%.
    codigo: 'PLATS',
    nombre: 'Platinum',
    modalidad: 'APORTE_UNICO',
    plazoAnios: null,
    factoresPorAnio: [0.06],
  },
];

export function buscarProducto(codigo: string): Producto | undefined {
  return CATALOGO.find((p) => p.codigo === codigo);
}
