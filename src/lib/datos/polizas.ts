import 'server-only';
import { alcanzaA, enEmpresa, filtroResponsable, puede, tieneModulo, type Contexto } from '../contexto.ts';
import type { Tx } from '../db.ts';
import { auditar, numero, responsablesAsignables, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { buscarContacto } from './conversaciones.ts';
import { emitir } from './automatizaciones.ts';
import { diaLocal } from '@/nucleo/fechas.ts';
import { calcularPoliza, redondear } from '@/modulos/seguros/comisiones.ts';
import { calcularCartera } from '@/modulos/seguros/cartera.ts';
import type { Producto } from '@/modulos/seguros/tipos.ts';
import { compararConPdf, type Discrepancia } from '@/modulos/seguros/verificacion-pdf.ts';
import { leerPolizaPdf } from '@/modulos/seguros/pdf-poliza.ts';
import {
  EMISION,
  ESTADOS_POLIZA,
  TABLA,
  aMotor,
  esEstadoPoliza,
  factoresDe,
  isoDia,
  leerFactores,
  textoFactores,
  textoFrecuencia,
  validarBaja,
  type FilaPoliza,
  type Verificacion,
} from '@/modulos/seguros/reglas.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';

// Quién ve qué (decisión de FF, generalizada a permisos):
//   - Las pólizas se ven según el alcance del rol, por su asesor, igual que
//     los contactos por su responsable.
//   - Todo número de comisión (tabla, comisión de la póliza, depósitos,
//     cartera) sale de aquí solo si el rol tiene COMISIONES. No se recorta en
//     pantalla: lo que no se devuelve no viaja al navegador.

export const MAX_PDF = 10 * 1024 * 1024;

function hoy(ctx: Contexto): string {
  return diaLocal(new Date(), ctx.empresa.zonaHoraria);
}

async function filtroPolizas(ctx: Contexto, tx: Tx): Promise<{ asesorId?: string | { in: string[] } }> {
  const f = await filtroResponsable(ctx, tx);
  return 'propietarioId' in f ? { asesorId: f.propietarioId } : {};
}

const conRelaciones = {
  contacto: { select: { id: true, nombres: true, apellidos: true } },
  producto: { select: { id: true, nombre: true } },
  asesor: { select: { usuario: { select: { nombre: true } } } },
} as const;

type PolizaBase = {
  id: string;
  numero: string;
  contactoId: string;
  asesorId: string | null;
  productoId: string;
  prima: unknown;
  frecuencia: string;
  fechaEmision: Date;
  estado: string;
  fechaBaja: Date | null;
  modalidad: string;
  plazoAnios: number | null;
  factores: unknown;
};

function fila(p: PolizaBase): FilaPoliza {
  return {
    id: p.id,
    numero: p.numero,
    contactoId: p.contactoId,
    asesorId: p.asesorId,
    productoId: p.productoId,
    prima: numero(p.prima),
    frecuencia: p.frecuencia,
    fechaEmision: isoDia(p.fechaEmision),
    estado: p.estado,
    fechaBaja: p.fechaBaja ? isoDia(p.fechaBaja) : null,
    modalidad: p.modalidad,
    plazoAnios: p.plazoAnios,
    factores: p.factores,
  };
}

async function cobradoPorPoliza(tx: Tx, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const g = await tx.cobroComision.groupBy({ by: ['polizaId'], where: { polizaId: { in: ids } }, _sum: { monto: true } });
  return new Map(g.map((x) => [x.polizaId, numero(x._sum.monto)]));
}

// --- Listado y ficha -------------------------------------------------------------

export interface FilaListado {
  id: string;
  numero: string;
  cliente: { id: string; nombre: string };
  producto: string;
  asesor: string | null;
  prima: number;
  frecuencia: string;
  fechaEmision: string;
  estado: string;
  verificacion: string;
  /** Solo con COMISIONES. */
  comision?: { esperada: number; cobrada: number; porCobrar: number };
}

export async function listarPolizas(ctx: Contexto, filtros: { q: string; estado: string }) {
  const verComision = puede(ctx, 'COMISIONES');
  return enEmpresa(ctx, async (tx) => {
    const q = filtros.q.trim();
    const filas = await tx.poliza.findMany({
      where: {
        ...(await filtroPolizas(ctx, tx)),
        ...(esEstadoPoliza(filtros.estado) ? { estado: filtros.estado } : {}),
        ...(q
          ? {
              OR: [
                { numero: { contains: q, mode: 'insensitive' } },
                { contacto: { nombres: { contains: q, mode: 'insensitive' } } },
                { contacto: { apellidos: { contains: q, mode: 'insensitive' } } },
                { producto: { nombre: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: conRelaciones,
      orderBy: [{ fechaEmision: 'desc' }, { creadoEn: 'desc' }],
      take: 300,
    });
    const cobros = verComision ? await cobradoPorPoliza(tx, filas.map((p) => p.id)) : new Map<string, number>();
    const corte = hoy(ctx);
    const polizas: FilaListado[] = filas.map((p) => {
      const base: FilaListado = {
        id: p.id,
        numero: p.numero,
        cliente: { id: p.contacto.id, nombre: `${p.contacto.nombres} ${p.contacto.apellidos}`.trim() },
        producto: p.producto.nombre,
        asesor: p.asesor?.usuario.nombre ?? null,
        prima: numero(p.prima),
        frecuencia: textoFrecuencia(p.modalidad, p.frecuencia),
        fechaEmision: isoDia(p.fechaEmision),
        estado: p.estado,
        verificacion: p.verificacion,
      };
      if (verComision) {
        const { poliza, producto } = aMotor(fila(p));
        const esperada = calcularPoliza(poliza, producto, corte).comisionEsperada;
        const cobrada = redondear(cobros.get(p.id) ?? 0);
        base.comision = { esperada, cobrada, porCobrar: redondear(Math.max(0, esperada - cobrada)) };
      }
      return base;
    });
    const total = await tx.poliza.count({ where: await filtroPolizas(ctx, tx) });
    return { polizas, total, verComision };
  });
}

export async function cargarPoliza(ctx: Contexto, id: string) {
  const verComision = puede(ctx, 'COMISIONES');
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({
      where: { id },
      include: {
        ...conRelaciones,
        oportunidad: { select: { id: true, titulo: true } },
        documento: { select: { nombre: true, tamano: true, creadoEn: true } },
      },
    });
    if (!p || !(await alcanzaA(ctx, tx, p.asesorId))) return null;

    let comision = null;
    if (verComision) {
      const { poliza, producto } = aMotor(fila(p));
      const r = calcularPoliza(poliza, producto, hoy(ctx));
      const cobros = await tx.cobroComision.findMany({
        where: { polizaId: id },
        include: { creadoPor: { select: { usuario: { select: { nombre: true } } } } },
        orderBy: { fecha: 'desc' },
      });
      const cobrada = redondear(cobros.reduce((s, c) => s + numero(c.monto), 0));
      comision = {
        factores: textoFactores(factoresDe(p.factores)),
        inversion: r.inversionPeriodoComisionable,
        aporteAnual: r.aporteAnualizado,
        desglose: r.desglose,
        proyectada: r.comisionProyectada,
        devengada: r.comisionDevengada,
        esperada: r.comisionEsperada,
        cobrada,
        porCobrar: redondear(Math.max(0, r.comisionEsperada - cobrada)),
        devengadaPorCobrar: redondear(Math.max(0, r.comisionDevengada - cobrada)),
        cobros: cobros.map((c) => ({
          id: c.id,
          fecha: isoDia(c.fecha),
          monto: numero(c.monto),
          nota: c.nota,
          por: c.creadoPor?.usuario.nombre ?? null,
        })),
      };
    }

    return {
      id: p.id,
      numero: p.numero,
      cliente: { id: p.contacto.id, nombre: `${p.contacto.nombres} ${p.contacto.apellidos}`.trim() },
      producto: p.producto,
      oportunidad: p.oportunidad,
      asesor: p.asesor?.usuario.nombre ?? null,
      prima: numero(p.prima),
      modalidad: p.modalidad,
      plazoAnios: p.plazoAnios,
      frecuencia: textoFrecuencia(p.modalidad, p.frecuencia),
      fechaEmision: isoDia(p.fechaEmision),
      estado: p.estado,
      fechaBaja: p.fechaBaja ? isoDia(p.fechaBaja) : null,
      motivoBaja: p.motivoBaja,
      verificacion: p.verificacion as Verificacion,
      diferencias: (Array.isArray(p.diferencias) ? p.diferencias : []) as unknown as Discrepancia[],
      observaciones: p.observaciones,
      documento: p.documento,
      comision,
      hoy: hoy(ctx),
    };
  });
}

/** Para la ficha del contacto: sin números de comisión. */
export async function polizasDeContacto(ctx: Contexto, tx: Tx, contactoId: string) {
  if (!tieneModulo(ctx, 'SEGUROS')) return null;
  const filas = await tx.poliza.findMany({
    where: { contactoId, ...(await filtroPolizas(ctx, tx)) },
    include: { producto: { select: { nombre: true } } },
    orderBy: { fechaEmision: 'desc' },
  });
  return filas.map((p) => ({
    id: p.id,
    numero: p.numero,
    producto: p.producto.nombre,
    prima: numero(p.prima),
    frecuencia: textoFrecuencia(p.modalidad, p.frecuencia),
    fechaEmision: isoDia(p.fechaEmision),
    estado: p.estado,
  }));
}

export async function pdfDePoliza(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({ where: { id }, select: { asesorId: true, numero: true } });
    if (!p || !(await alcanzaA(ctx, tx, p.asesorId))) return null;
    const d = await tx.documentoPoliza.findUnique({ where: { polizaId: id }, select: { contenido: true } });
    return d ? { numero: p.numero, contenido: d.contenido } : null;
  });
}

// --- Emisión ---------------------------------------------------------------------

const FRECUENCIA_DE_TEXTO: Record<string, string> = {
  mensual: 'MENSUAL',
  trimestral: 'TRIMESTRAL',
  semestral: 'SEMESTRAL',
  anual: 'ANUAL',
  unica: 'ANUAL',
  'única': 'ANUAL',
};

export interface Prellenado {
  contactoId: string;
  oportunidadId: string;
  productoId: string;
  asesorId: string;
  numero: string;
  prima: string;
  frecuencia: string;
}

export async function opcionesEmision(ctx: Contexto, pedido: { contactoId?: string; oportunidadId?: string }) {
  return enEmpresa(ctx, async (tx) => {
    const productos = await tx.producto.findMany({
      where: { activo: true, seguro: { isNot: null } },
      select: { id: true, nombre: true, seguro: { select: { modalidad: true, plazoAnios: true } } },
      orderBy: { nombre: 'asc' },
    });
    const contactos = await tx.contacto.findMany({
      where: await filtroResponsable(ctx, tx),
      select: { id: true, nombres: true, apellidos: true, propietarioId: true },
      orderBy: [{ nombres: 'asc' }, { apellidos: 'asc' }],
      take: 1000,
    });
    const asesores = await responsablesAsignables(ctx, tx);

    const pre: Prellenado = {
      contactoId: '',
      oportunidadId: '',
      productoId: '',
      asesorId: ctx.membresiaId,
      numero: '',
      prima: '',
      frecuencia: 'MENSUAL',
    };
    if (pedido.oportunidadId) {
      const o = await tx.oportunidad.findUnique({
        where: { id: pedido.oportunidadId },
        include: { lineas: { select: { productoId: true } } },
      });
      if (o && (await alcanzaA(ctx, tx, o.propietarioId))) {
        const campos = (o.campos ?? {}) as Record<string, unknown>;
        pre.oportunidadId = o.id;
        pre.contactoId = o.contactoId;
        pre.asesorId = o.propietarioId ?? ctx.membresiaId;
        pre.productoId = o.lineas.map((l) => l.productoId).find((id) => productos.some((p) => p.id === id)) ?? '';
        if (campos.numero_de_poliza) pre.numero = String(campos.numero_de_poliza);
        if (typeof campos.prima === 'number') pre.prima = String(campos.prima);
        const f = FRECUENCIA_DE_TEXTO[String(campos.frecuencia_de_pago ?? '').toLowerCase()];
        if (f) pre.frecuencia = f;
      }
    } else if (pedido.contactoId) {
      const c = contactos.find((x) => x.id === pedido.contactoId);
      if (c) {
        pre.contactoId = c.id;
        pre.asesorId = c.propietarioId ?? ctx.membresiaId;
      }
    }
    if (!asesores.some((a) => a.id === pre.asesorId)) pre.asesorId = ctx.membresiaId;

    return {
      productos: productos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        modalidad: p.seguro!.modalidad,
        plazoAnios: p.seguro!.plazoAnios,
      })),
      contactos: contactos.map((c) => ({
        id: c.id,
        nombre: `${c.nombres} ${c.apellidos}`.trim(),
        asesorId: c.propietarioId && asesores.some((a) => a.id === c.propietarioId) ? c.propietarioId : null,
      })),
      asesores,
      pre,
      hoy: hoy(ctx),
    };
  });
}

export type ResultadoEmision =
  | { error: string }
  | { diferencias: Discrepancia[] }
  | { id: string };

/**
 * El asesor teclea la póliza y adjunta el PDF; el PDF solo sirve para
 * verificar. Si no coincide, se le muestran las diferencias y puede corregir
 * o guardar igual (queda marcada y auditada). Si no se puede leer, se guarda
 * sin verificar.
 */
export async function registrarPoliza(ctx: Contexto, datos: FormData): Promise<ResultadoEmision> {
  const leido = EMISION.safeParse({
    numero: texto(datos, 'numero'),
    productoId: texto(datos, 'productoId'),
    prima: texto(datos, 'prima').replace(',', '.'),
    frecuencia: texto(datos, 'frecuencia') || 'ANUAL',
    fechaEmision: texto(datos, 'fechaEmision'),
    observaciones: texto(datos, 'observaciones'),
  });
  if (!leido.success) return { error: leido.error.issues[0].message };
  const d = leido.data;
  if (d.fechaEmision > hoy(ctx)) return { error: 'La fecha de emisión no puede ser en el futuro' };

  // El PDF se lee antes de abrir la transacción: puede tardar.
  const archivo = datos.get('pdf');
  let pdf: { nombre: string; contenido: Uint8Array<ArrayBuffer> } | null = null;
  if (archivo instanceof File && archivo.size > 0) {
    if (archivo.size > MAX_PDF) return { error: 'El PDF supera los 10 MB' };
    const contenido = new Uint8Array(await archivo.arrayBuffer());
    if (new TextDecoder().decode(contenido.slice(0, 5)) !== '%PDF-') return { error: 'El archivo adjunto no es un PDF' };
    pdf = { nombre: archivo.name.slice(0, 200) || `${d.numero}.pdf`, contenido };
  }
  const delPdf = pdf ? await leerPolizaPdf(pdf.contenido) : null;

  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx): Promise<ResultadoEmision> => {
    const producto = await tx.producto.findUnique({ where: { id: d.productoId }, include: { seguro: true } });
    if (!producto?.activo || !producto.seguro) return { error: 'Ese producto no tiene tabla de comisión: configúrala en Productos' };
    const seguro = producto.seguro;
    const frecuencia = seguro.modalidad === 'APORTE_UNICO' ? 'ANUAL' : d.frecuencia;

    if (await tx.poliza.findFirst({ where: { numero: { equals: d.numero, mode: 'insensitive' } }, select: { id: true } })) {
      return { error: `La póliza ${d.numero} ya está registrada` };
    }

    const asesores = await responsablesAsignables(ctx, tx);
    const pedidoAsesor = texto(datos, 'asesorId');
    const asesorId = asesores.some((a) => a.id === pedidoAsesor) ? pedidoAsesor : ctx.membresiaId;

    // --- Cliente
    let contacto: { id: string; nombres: string; apellidos: string } | null = null;
    let contactoNuevo = false;
    const contactoId = texto(datos, 'contactoId');
    if (contactoId && contactoId !== 'nuevo') {
      const c = await tx.contacto.findUnique({ where: { id: contactoId } });
      if (!c || !(await alcanzaA(ctx, tx, c.propietarioId))) return { error: 'Elige el cliente' };
      contacto = c;
    } else {
      const nombres = texto(datos, 'nombres');
      if (!nombres) return { error: 'Escribe el nombre del cliente' };
      const email = texto(datos, 'email').toLowerCase() || null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Correo inválido' };
      const telefono = texto(datos, 'telefono') || null;
      const existente =
        (email ? await buscarContacto(tx, email) : null) ?? (telefono ? await buscarContacto(tx, telefono) : null);
      if (existente) {
        const c = await tx.contacto.findUnique({ where: { id: existente } });
        if (!c || !(await alcanzaA(ctx, tx, c.propietarioId))) {
          return { error: 'Ese cliente ya está en el CRM a cargo de otra persona. Pide que te lo asignen.' };
        }
        contacto = c;
      } else {
        contacto = await tx.contacto.create({
          data: {
            empresaId: ctx.empresaId,
            nombres,
            apellidos: texto(datos, 'apellidos'),
            email,
            telefono,
            origen: 'Emisión de póliza',
            propietarioId: asesorId,
          },
        });
        contactoNuevo = true;
      }
    }

    // --- Verificación contra el PDF
    let verificacion: Verificacion = 'SIN_PDF';
    let diferencias: Discrepancia[] = [];
    if (delPdf) {
      if (delPdf.paginasLeidas === 0) {
        verificacion = 'ILEGIBLE';
      } else {
        diferencias = compararConPdf(
          {
            numeroPoliza: d.numero,
            nombreCliente: `${contacto.nombres} ${contacto.apellidos}`.trim(),
            // Sin código configurado no hay con qué comparar el producto.
            productoCodigo: seguro.codigo || delPdf.productoCodigo || '',
            prima: d.prima,
            frecuencia,
            fechaEmision: d.fechaEmision,
          },
          delPdf,
        );
        if (diferencias.length && datos.get('forzar') !== 'si') {
          // Nada se guarda: ni el contacto nuevo. La transacción se deshace.
          throw new DiferenciasPdf(diferencias);
        }
        verificacion = diferencias.length ? 'CON_DIFERENCIAS' : 'VERIFICADA';
      }
    }

    const oportunidadPedida = texto(datos, 'oportunidadId');
    const oportunidad = oportunidadPedida
      ? await tx.oportunidad.findFirst({ where: { id: oportunidadPedida, contactoId: contacto.id }, select: { id: true } })
      : null;

    const poliza = await tx.poliza.create({
      data: {
        empresaId: ctx.empresaId,
        numero: d.numero,
        contactoId: contacto.id,
        oportunidadId: oportunidad?.id ?? null,
        productoId: producto.id,
        asesorId,
        prima: d.prima,
        frecuencia,
        fechaEmision: new Date(`${d.fechaEmision}T00:00:00Z`),
        modalidad: seguro.modalidad,
        plazoAnios: seguro.plazoAnios,
        factores: factoresDe(seguro.factores),
        verificacion,
        diferencias: diferencias as unknown as object[],
        observaciones: d.observaciones || null,
      },
    });
    if (pdf) {
      await tx.documentoPoliza.create({
        data: { empresaId: ctx.empresaId, polizaId: poliza.id, nombre: pdf.nombre, tamano: pdf.contenido.length, contenido: pdf.contenido },
      });
    }

    if (contactoNuevo) {
      await registrarEvento(ctx, tx, { contactoId: contacto.id, titulo: 'Contacto creado', detalle: 'Origen: Emisión de póliza' });
      eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: contacto.id, origen: 'Emisión de póliza' });
    }
    await registrarEvento(ctx, tx, {
      contactoId: contacto.id,
      oportunidadId: oportunidad?.id ?? null,
      titulo: `Póliza ${d.numero} emitida`,
      detalle: `${producto.nombre} · ${textoFrecuencia(seguro.modalidad, frecuencia)}`,
    });
    await auditar(
      ctx,
      tx,
      verificacion === 'CON_DIFERENCIAS' ? 'POLIZA_CON_DIFERENCIAS' : 'POLIZA_EMITIDA',
      'Poliza',
      poliza.id,
      verificacion === 'CON_DIFERENCIAS' ? JSON.stringify(diferencias) : d.numero,
    );
    eventos.push({ tipo: 'POLIZA_EMITIDA', contactoId: contacto.id, polizaId: poliza.id, productoId: producto.id });
    return { id: poliza.id };
  }).catch((e) => {
    if (e instanceof DiferenciasPdf) return { diferencias: e.diferencias };
    throw e;
  });
  await emitir(ctx.empresaId, eventos);
  return r;
}

class DiferenciasPdf extends Error {
  diferencias: Discrepancia[];
  constructor(diferencias: Discrepancia[]) {
    super('El PDF no coincide');
    this.diferencias = diferencias;
  }
}

// --- Bajas ------------------------------------------------------------------------

export async function darDeBaja(ctx: Contexto, id: string, datos: FormData): Promise<string | null> {
  const estado = texto(datos, 'estado');
  if (estado !== 'CAIDA' && estado !== 'ANULADA') return 'Elige si se cayó o se anuló';
  const fecha = texto(datos, 'fechaBaja');
  const motivo = texto(datos, 'motivo').slice(0, 500);
  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({ where: { id } });
    if (!p || !(await alcanzaA(ctx, tx, p.asesorId))) return 'No encontrada';
    if (p.estado !== 'VIGENTE') return 'La póliza ya estaba dada de baja';
    const error = validarBaja(fecha, isoDia(p.fechaEmision), hoy(ctx));
    if (error) return error;
    await tx.poliza.update({
      where: { id },
      data: { estado, fechaBaja: new Date(`${fecha}T00:00:00Z`), motivoBaja: motivo || null },
    });
    await registrarEvento(ctx, tx, {
      contactoId: p.contactoId,
      titulo: `Póliza ${p.numero} ${estado === 'CAIDA' ? 'caída' : 'anulada'}`,
      detalle: motivo || null,
    });
    await auditar(ctx, tx, `POLIZA_${estado}`, 'Poliza', id, `${fecha} ${motivo}`.trim());
    eventos.push({ tipo: 'POLIZA_CAIDA', contactoId: p.contactoId, polizaId: id, productoId: p.productoId });
    return null;
  });
  await emitir(ctx.empresaId, eventos);
  return r;
}

/** Deshacer una baja registrada por error. */
export async function reactivarPoliza(ctx: Contexto, id: string): Promise<string | null> {
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({ where: { id } });
    if (!p || !(await alcanzaA(ctx, tx, p.asesorId))) return 'No encontrada';
    if (p.estado === 'VIGENTE') return null;
    await tx.poliza.update({ where: { id }, data: { estado: 'VIGENTE', fechaBaja: null, motivoBaja: null } });
    await registrarEvento(ctx, tx, { contactoId: p.contactoId, titulo: `Póliza ${p.numero} vuelve a estar vigente` });
    await auditar(ctx, tx, 'POLIZA_REACTIVADA', 'Poliza', id, ESTADOS_POLIZA[p.estado as 'CAIDA'] ?? p.estado);
    return null;
  });
}

/** Borrado definitivo, solo para quien puede eliminar: lo normal es darla de baja. */
export async function eliminarPoliza(ctx: Contexto, id: string): Promise<string | null> {
  if (!puede(ctx, 'ELIMINAR')) return 'Tu rol no puede eliminar pólizas: dala de baja';
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({ where: { id } });
    if (!p) return 'No encontrada';
    await tx.poliza.delete({ where: { id } });
    await auditar(ctx, tx, 'POLIZA_ELIMINADA', 'Poliza', id, p.numero);
    return null;
  });
}

// --- Depósitos de la aseguradora ------------------------------------------------

export async function registrarCobro(ctx: Contexto, polizaId: string, datos: FormData): Promise<string | null> {
  if (!puede(ctx, 'COMISIONES')) return 'Tu rol no ve comisiones';
  const fecha = texto(datos, 'fecha');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Fecha inválida';
  if (fecha > hoy(ctx)) return 'El depósito no puede ser en el futuro';
  const monto = Number(texto(datos, 'monto').replace(',', '.'));
  if (!Number.isFinite(monto) || monto <= 0 || monto > 100_000_000) return 'Monto inválido';
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findUnique({ where: { id: polizaId }, select: { numero: true, asesorId: true } });
    if (!p || !(await alcanzaA(ctx, tx, p.asesorId))) return 'No encontrada';
    const c = await tx.cobroComision.create({
      data: {
        empresaId: ctx.empresaId,
        polizaId,
        fecha: new Date(`${fecha}T00:00:00Z`),
        monto: redondear(monto),
        nota: texto(datos, 'nota').slice(0, 300) || null,
        creadoPorId: ctx.membresiaId,
      },
    });
    await auditar(ctx, tx, 'COBRO_REGISTRADO', 'CobroComision', c.id, `${p.numero}: ${monto.toFixed(2)}`);
    return null;
  });
}

export async function eliminarCobro(ctx: Contexto, cobroId: string): Promise<string | null> {
  if (!puede(ctx, 'COMISIONES')) return 'Tu rol no ve comisiones';
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.cobroComision.findUnique({ where: { id: cobroId }, include: { poliza: { select: { numero: true, asesorId: true } } } });
    if (!c || !(await alcanzaA(ctx, tx, c.poliza.asesorId))) return 'No encontrado';
    await tx.cobroComision.delete({ where: { id: cobroId } });
    await auditar(ctx, tx, 'COBRO_ELIMINADO', 'CobroComision', cobroId, `${c.poliza.numero}: ${numero(c.monto).toFixed(2)}`);
    return null;
  });
}

// --- Cartera ------------------------------------------------------------------------

export async function cartera(ctx: Contexto) {
  if (!puede(ctx, 'COMISIONES')) return null;
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.poliza.findMany({ where: await filtroPolizas(ctx, tx), include: conRelaciones });
    const productos = new Map<string, Producto>();
    const motor = filas.map((p) => {
      const m = aMotor(fila(p));
      productos.set(p.id, m.producto);
      return m.poliza;
    });
    const cobros = await tx.cobroComision.findMany({
      where: { polizaId: { in: filas.map((p) => p.id) } },
      select: { id: true, polizaId: true, fecha: true, monto: true },
    });
    const resumen = calcularCartera(
      motor,
      (p) => productos.get(p.id),
      cobros.map((c) => ({ id: c.id, polizaId: c.polizaId, fecha: isoDia(c.fecha), monto: numero(c.monto) })),
      hoy(ctx),
    );

    const porId = new Map(filas.map((p) => [p.id, p]));
    const nombreAsesor = new Map(filas.map((p) => [p.asesorId ?? '', p.asesor?.usuario.nombre ?? 'Sin asesor']));
    const nombreProducto = new Map(filas.map((p) => [p.productoId, p.producto.nombre]));
    return {
      ...resumen,
      lineas: resumen.lineas
        .filter((l) => l.porCobrar > 0 || l.devengadaPorCobrar > 0)
        .sort((a, b) => b.devengadaPorCobrar - a.devengadaPorCobrar || b.porCobrar - a.porCobrar)
        .slice(0, 100)
        .map((l) => {
          const p = porId.get(l.polizaId)!;
          return {
            id: l.polizaId,
            numero: p.numero,
            cliente: `${p.contacto.nombres} ${p.contacto.apellidos}`.trim(),
            asesor: p.asesor?.usuario.nombre ?? null,
            estado: l.estado,
            esperada: l.comisionEsperada,
            devengada: l.comisionDevengada,
            cobrada: l.comisionCobrada,
            porCobrar: l.porCobrar,
            devengadaPorCobrar: l.devengadaPorCobrar,
          };
        }),
      porAsesor: resumen.porAsesor.map((a) => ({ ...a, nombre: nombreAsesor.get(a.clave) ?? 'Sin asesor' })),
      porProducto: resumen.porProducto.map((a) => ({ ...a, nombre: nombreProducto.get(a.clave) ?? a.clave })),
    };
  });
}

// --- Tabla de comisión de un producto -------------------------------------------

export async function tablaDeProducto(ctx: Contexto, tx: Tx, productoId: string) {
  if (!tieneModulo(ctx, 'SEGUROS') || !puede(ctx, 'COMISIONES')) return null;
  const s = await tx.productoSeguro.findUnique({ where: { productoId } });
  return {
    codigo: s?.codigo ?? '',
    modalidad: s?.modalidad ?? 'PRIMA_PERIODICA',
    plazoAnios: s?.plazoAnios ?? null,
    factores: s ? textoFactores(factoresDe(s.factores)) : '',
    existe: !!s,
    polizas: await tx.poliza.count({ where: { productoId } }),
  };
}

export async function guardarTabla(ctx: Contexto, productoId: string, datos: FormData): Promise<string | null> {
  if (!tieneModulo(ctx, 'SEGUROS')) return 'El módulo de pólizas no está encendido';
  if (!puede(ctx, 'CATALOGO') || !puede(ctx, 'COMISIONES')) return 'Tu rol no puede editar comisiones';
  const f = leerFactores(texto(datos, 'factores'));
  if ('error' in f) return f.error;
  const modalidad = texto(datos, 'modalidad');
  const plazo = texto(datos, 'plazoAnios');
  const t = TABLA.safeParse({
    codigo: texto(datos, 'codigo').toUpperCase(),
    modalidad,
    plazoAnios: modalidad === 'APORTE_UNICO' || plazo === '' ? null : Number(plazo),
    factores: f.factores,
  });
  if (!t.success) return t.error.issues[0].message;
  return enEmpresa(ctx, async (tx) => {
    if (!(await tx.producto.findUnique({ where: { id: productoId }, select: { id: true } }))) return 'No encontrado';
    const data = { codigo: t.data.codigo || null, modalidad: t.data.modalidad, plazoAnios: t.data.plazoAnios, factores: t.data.factores };
    await tx.productoSeguro.upsert({
      where: { productoId },
      create: { empresaId: ctx.empresaId, productoId, ...data },
      update: data,
    });
    await auditar(ctx, tx, 'TABLA_COMISION', 'Producto', productoId, `${t.data.modalidad} ${textoFactores(t.data.factores)}`);
    return null;
  });
}

/** Para la ficha de la oportunidad: la póliza que salió de ella, si ya se registró. */
export async function polizaDeOportunidad(ctx: Contexto, oportunidadId: string) {
  if (!tieneModulo(ctx, 'SEGUROS')) return null;
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.poliza.findFirst({ where: { oportunidadId, ...(await filtroPolizas(ctx, tx)) }, select: { id: true, numero: true } });
    return { poliza: p };
  });
}
