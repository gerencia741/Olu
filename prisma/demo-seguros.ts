/**
 * Datos de demostración del módulo de seguros para Financial Freedom: la
 * tabla de comisión de Investors en cada producto del catálogo y unas pólizas
 * con depósitos, para ver la cartera con números.
 *
 * Lo llama la semilla. No repite nada: si la tabla o la póliza ya existen, las
 * deja como están.
 */
import type { Tx } from '../src/lib/db.ts';
import { CATALOGO } from '../src/modulos/seguros/catalogo-productos.ts';

interface PolizaDemo {
  numero: string;
  /** Contacto por nombre y apellido, como lo crea la semilla. */
  cliente: [string, string];
  sku: string;
  prima: number;
  frecuencia: 'MENSUAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL';
  emision: string;
  baja?: { fecha: string; motivo: string };
  cobros: [string, number][];
}

const POLIZAS: PolizaDemo[] = [
  {
    numero: 'EV-100231', cliente: ['María', 'Paredes'], sku: 'EVO_20', prima: 500, frecuencia: 'MENSUAL', emision: '2026-01-15',
    // 3 aportes × 500 × 65 % por trimestre
    cobros: [['2026-04-10', 975], ['2026-07-10', 975], ['2026-10-10', 975]],
  },
  {
    numero: 'SP-200118', cliente: ['Pedro', 'Villacís'], sku: 'SP_15', prima: 300, frecuencia: 'MENSUAL', emision: '2025-11-01',
    baja: { fecha: '2026-06-30', motivo: 'Dejó de pagar desde julio' },
    cobros: [['2026-05-15', 1170]],
  },
  {
    numero: 'PL-300045', cliente: ['Lucía', 'Andrade'], sku: 'PLATS', prima: 25000, frecuencia: 'ANUAL', emision: '2026-09-01',
    cobros: [],
  },
];

export async function demoSeguros(tx: Tx, empresaId: string): Promise<void> {
  const productos = await tx.producto.findMany({ where: { empresaId }, include: { seguro: true } });
  for (const p of productos) {
    const c = CATALOGO.find((x) => x.codigo === p.sku);
    if (!c || p.seguro) continue;
    await tx.productoSeguro.create({
      data: {
        empresaId,
        productoId: p.id,
        codigo: c.codigo,
        modalidad: c.modalidad,
        plazoAnios: c.plazoAnios,
        factores: c.factoresPorAnio,
      },
    });
  }

  const tablas = await tx.productoSeguro.findMany({ where: { empresaId }, include: { producto: { select: { sku: true } } } });
  for (const d of POLIZAS) {
    if (await tx.poliza.findFirst({ where: { empresaId, numero: d.numero } })) continue;
    const contacto = await tx.contacto.findFirst({ where: { empresaId, nombres: d.cliente[0], apellidos: d.cliente[1] } });
    const tabla = tablas.find((t) => t.producto.sku === d.sku);
    if (!contacto || !tabla) continue;
    const oportunidad = await tx.oportunidad.findFirst({ where: { empresaId, contactoId: contacto.id, estado: 'GANADA' }, select: { id: true } });
    const poliza = await tx.poliza.create({
      data: {
        empresaId,
        numero: d.numero,
        contactoId: contacto.id,
        oportunidadId: oportunidad?.id ?? null,
        productoId: tabla.productoId,
        asesorId: contacto.propietarioId,
        prima: d.prima,
        frecuencia: d.frecuencia,
        fechaEmision: new Date(`${d.emision}T00:00:00Z`),
        estado: d.baja ? 'CAIDA' : 'VIGENTE',
        fechaBaja: d.baja ? new Date(`${d.baja.fecha}T00:00:00Z`) : null,
        motivoBaja: d.baja?.motivo ?? null,
        modalidad: tabla.modalidad,
        plazoAnios: tabla.plazoAnios,
        factores: tabla.factores as number[],
      },
    });
    for (const [fecha, monto] of d.cobros) {
      await tx.cobroComision.create({
        data: { empresaId, polizaId: poliza.id, fecha: new Date(`${fecha}T00:00:00Z`), monto, nota: 'Estado de cuenta Investors' },
      });
    }
    await tx.actividad.create({
      data: { empresaId, tipo: 'SISTEMA', titulo: `Póliza ${d.numero} emitida`, contactoId: contacto.id, oportunidadId: oportunidad?.id ?? null },
    });
  }
}
