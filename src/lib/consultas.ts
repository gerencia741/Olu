import 'server-only';
import { prisma } from './prisma.ts';
import { filtroPolizas, puedeVerComisiones } from './permisos.ts';
import { isoFecha } from './formato.ts';
import { calcularCartera, type LineaCartera } from '../dominio/cartera.ts';
import type { EstadoPoliza, Frecuencia, Modalidad, Poliza, Producto } from '../dominio/tipos.ts';
import type { Sesion } from './sesion.ts';

type FilaPoliza = Awaited<ReturnType<typeof traerFilas>>[number];

async function traerFilas(where: object) {
  return prisma.poliza.findMany({
    where,
    include: {
      cliente: true,
      asesor: { select: { id: true, nombre: true } },
      producto: true,
      cobros: { orderBy: { fecha: 'desc' } },
    },
    orderBy: [{ estado: 'asc' }, { fechaEmision: 'desc' }],
  });
}

function aDominio(f: FilaPoliza): Poliza {
  return {
    id: f.id,
    numeroPoliza: f.numeroPoliza,
    clienteId: f.clienteId,
    asesorId: f.asesorId,
    productoCodigo: f.productoCodigo,
    prima: f.prima,
    frecuencia: f.frecuencia as Frecuencia,
    fechaEmision: isoFecha(f.fechaEmision),
    estado: f.estado as EstadoPoliza,
    fechaBaja: f.fechaBaja ? isoFecha(f.fechaBaja) : null,
  };
}

/**
 * El producto que aplica a una poliza usa los factores GUARDADOS en la poliza,
 * no los vigentes hoy. Asi un cambio de tabla no altera negocios ya vendidos.
 */
function productoDeFila(f: FilaPoliza): Producto {
  return {
    codigo: f.producto.codigo,
    nombre: f.producto.nombre,
    modalidad: f.producto.modalidad as Modalidad,
    plazoAnios: f.producto.plazoAnios,
    factoresPorAnio: JSON.parse(f.factoresAplicados) as number[],
  };
}

export function hoy(): string {
  return isoFecha(new Date());
}

// -----------------------------------------------------------------------------
// Modelo de vista
//
// Las paginas NUNCA reciben la fila de Prisma: recibiran solo estos objetos.
// Todo lo que va aqui viaja al navegador dentro del payload de React, asi que
// un campo de comision presente en el objeto es un campo visible para quien
// abra las herramientas del navegador, aunque no se pinte en pantalla.
// -----------------------------------------------------------------------------

export interface CobroVista {
  id: string;
  fecha: string;
  monto: number;
  referencia: string | null;
}

export interface ComisionVista {
  proyectada: number;
  devengada: number;
  esperada: number;
  cobrada: number;
  porCobrar: number;
  devengadaPorCobrar: number;
  desglose: LineaCartera['desglose'];
  cobros: CobroVista[];
}

export interface PolizaVista {
  id: string;
  numeroPoliza: string;
  clienteNombre: string;
  clienteDocumento: string;
  asesorId: string;
  asesorNombre: string;
  productoCodigo: string;
  productoNombre: string;
  aporteUnico: boolean;
  prima: number;
  frecuencia: string;
  fechaEmision: string;
  estado: EstadoPoliza;
  fechaBaja: string | null;
  motivoBaja: string | null;
  observaciones: string | null;
  tienePdf: boolean;
  aporteAnualizado: number;
  inversionPeriodoComisionable: number;
  /** Presente solo para quien puede ver comisiones. */
  comision?: ComisionVista;
}

export interface TotalesVista {
  fechaCorte: string;
  polizasVigentes: number;
  polizasCaidas: number;
  polizasAnuladas: number;
  inversionPeriodoComisionable: number;
  /** Presente solo para quien puede ver comisiones. */
  comisiones?: {
    esperada: number;
    devengada: number;
    cobrada: number;
    porCobrar: number;
    devengadaPorCobrar: number;
  };
}

export interface AgrupacionVista {
  clave: string;
  etiqueta: string;
  polizas: number;
  inversionPeriodoComisionable: number;
  comisionEsperada: number;
  comisionCobrada: number;
  porCobrar: number;
}

export interface Panel {
  totales: TotalesVista;
  polizas: PolizaVista[];
  /** Solo para admin; vacio para el resto. */
  porAsesor: AgrupacionVista[];
  porProducto: AgrupacionVista[];
}

function aVista(f: FilaPoliza, l: LineaCartera, conComisiones: boolean): PolizaVista {
  const vista: PolizaVista = {
    id: f.id,
    numeroPoliza: f.numeroPoliza,
    clienteNombre: `${f.cliente.nombres} ${f.cliente.apellidos}`,
    clienteDocumento: f.cliente.documento,
    asesorId: f.asesorId,
    asesorNombre: f.asesor.nombre,
    productoCodigo: f.producto.codigo,
    productoNombre: f.producto.nombre,
    aporteUnico: f.producto.modalidad === 'APORTE_UNICO',
    prima: f.prima,
    frecuencia: f.frecuencia,
    fechaEmision: isoFecha(f.fechaEmision),
    estado: f.estado as EstadoPoliza,
    fechaBaja: f.fechaBaja ? isoFecha(f.fechaBaja) : null,
    motivoBaja: f.motivoBaja,
    observaciones: f.observaciones,
    tienePdf: Boolean(f.archivoPdf),
    aporteAnualizado: l.aporteAnualizado,
    inversionPeriodoComisionable: l.inversionPeriodoComisionable,
  };

  // El campo ni siquiera se crea si no corresponde: no hay nada que esconder.
  if (conComisiones) {
    vista.comision = {
      proyectada: l.comisionProyectada,
      devengada: l.comisionDevengada,
      esperada: l.comisionEsperada,
      cobrada: l.comisionCobrada,
      porCobrar: l.porCobrar,
      devengadaPorCobrar: l.devengadaPorCobrar,
      desglose: l.desglose,
      cobros: f.cobros.map((c) => ({
        id: c.id,
        fecha: isoFecha(c.fecha),
        monto: c.monto,
        referencia: c.referencia,
      })),
    };
  }

  return vista;
}

/**
 * Carga el panel ya filtrado por el alcance del rol y ya sanitizado.
 * Es la unica puerta de entrada a los datos de polizas desde las paginas.
 */
export async function cargarPanel(sesion: Sesion, fechaCorte = hoy()): Promise<Panel> {
  const where = await filtroPolizas(sesion);
  const filas = await traerFilas(where);
  const conComisiones = puedeVerComisiones(sesion.rol);

  const productos = new Map(filas.map((f) => [f.id, productoDeFila(f)]));
  const cobros = filas.flatMap((f) =>
    f.cobros.map((c) => ({
      id: c.id,
      polizaId: c.polizaId,
      fecha: isoFecha(c.fecha),
      monto: c.monto,
    })),
  );

  const resumen = calcularCartera(
    filas.map(aDominio),
    (p) => productos.get(p.id),
    cobros,
    fechaCorte,
  );

  const porId = new Map(filas.map((f) => [f.id, f]));
  const polizas = resumen.lineas.map((l) => aVista(porId.get(l.polizaId)!, l, conComisiones));

  const totales: TotalesVista = {
    fechaCorte,
    polizasVigentes: resumen.polizasVigentes,
    polizasCaidas: resumen.polizasCaidas,
    polizasAnuladas: resumen.polizasAnuladas,
    inversionPeriodoComisionable: resumen.inversionPeriodoComisionable,
  };
  if (conComisiones) {
    totales.comisiones = {
      esperada: resumen.comisionEsperada,
      devengada: resumen.comisionDevengada,
      cobrada: resumen.comisionCobrada,
      porCobrar: resumen.carteraPorCobrar,
      devengadaPorCobrar: resumen.devengadaPorCobrar,
    };
  }

  if (!conComisiones) {
    return { totales, polizas, porAsesor: [], porProducto: [] };
  }

  const nombreAsesor = new Map(filas.map((f) => [f.asesorId, f.asesor.nombre]));
  const nombreProducto = new Map(filas.map((f) => [f.productoCodigo, f.producto.nombre]));

  const agrupar = (
    grupos: typeof resumen.porAsesor,
    etiquetas: Map<string, string>,
  ): AgrupacionVista[] =>
    grupos.map((g) => ({
      clave: g.clave,
      etiqueta: etiquetas.get(g.clave) ?? g.clave,
      polizas: g.polizas,
      inversionPeriodoComisionable: g.inversionPeriodoComisionable,
      comisionEsperada: g.comisionEsperada,
      comisionCobrada: g.comisionCobrada,
      porCobrar: g.porCobrar,
    }));

  return {
    totales,
    polizas,
    porAsesor: agrupar(resumen.porAsesor, nombreAsesor),
    porProducto: agrupar(resumen.porProducto, nombreProducto),
  };
}

/** Una sola poliza, ya sanitizada. Devuelve null si no le corresponde verla. */
export async function cargarPoliza(
  sesion: Sesion,
  polizaId: string,
  fechaCorte = hoy(),
): Promise<PolizaVista | null> {
  const panel = await cargarPanel(sesion, fechaCorte);
  return panel.polizas.find((p) => p.id === polizaId) ?? null;
}
