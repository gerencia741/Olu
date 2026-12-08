/**
 * Motor de calculo de la comision que Investors paga a FF.
 *
 * Modelo: por cada anio de poliza dentro del periodo comisionable,
 *   comision del anio = aporte anualizado de ese anio x factor del anio.
 * La comision se devenga conforme el cliente aporta, no adelantada.
 */
import {
  MESES_POR_PERIODO,
  PERIODOS_POR_ANIO,
  type AnioComisionable,
  type Poliza,
  type Producto,
  type ResultadoPoliza,
} from './tipos.ts';

/** Redondeo a centavos, para que los totales cuadren con lo que deposita Investors. */
export function redondear(monto: number): number {
  return Math.round((monto + Number.EPSILON) * 100) / 100;
}

/** Meses completos entre dos fechas YYYY-MM-DD. Negativo si hasta < desde. */
export function mesesEntre(desde: string, hasta: string): number {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  let meses = (a2 - a1) * 12 + (m2 - m1);
  if (d2 < d1) meses -= 1;
  return meses;
}

/** Aportes que hace el cliente en un anio completo. */
export function aporteAnualizado(poliza: Poliza, producto: Producto): number {
  if (producto.modalidad === 'APORTE_UNICO') return redondear(poliza.prima);
  return redondear(poliza.prima * PERIODOS_POR_ANIO[poliza.frecuencia]);
}

/**
 * Anios que efectivamente generan comision: los que tienen factor, pero nunca
 * mas alla del plazo que el cliente contrato.
 */
export function aniosComisionables(producto: Producto): number {
  const conFactor = producto.factoresPorAnio.length;
  if (producto.modalidad === 'APORTE_UNICO') return 1;
  return producto.plazoAnios === null ? conFactor : Math.min(conFactor, producto.plazoAnios);
}

/**
 * Total que el cliente va a invertir durante el periodo comisionable.
 * Este es el "monto de los 5 primeros anios" sobre el que se gana comision.
 */
export function inversionPeriodoComisionable(poliza: Poliza, producto: Producto): number {
  if (producto.modalidad === 'APORTE_UNICO') return redondear(poliza.prima);
  return redondear(aporteAnualizado(poliza, producto) * aniosComisionables(producto));
}

/** Comision anio por anio, asumiendo que el cliente cumple todo el periodo. */
export function desglosePorAnio(poliza: Poliza, producto: Producto): AnioComisionable[] {
  const anual = aporteAnualizado(poliza, producto);
  const total = aniosComisionables(producto);
  const filas: AnioComisionable[] = [];
  for (let i = 0; i < total; i++) {
    const factor = producto.factoresPorAnio[i] ?? 0;
    // En aporte unico el cliente pone la plata una sola vez, en el anio 1.
    const aporteDelAnio = producto.modalidad === 'APORTE_UNICO' && i > 0 ? 0 : anual;
    filas.push({
      anio: i + 1,
      aporteDelAnio,
      factor,
      comision: redondear(aporteDelAnio * factor),
    });
  }
  return filas;
}

/** Numero de aportes que el cliente hizo entre la emision y la fecha de corte. */
export function aportesRealizados(poliza: Poliza, producto: Producto, fechaCorte: string): number {
  const meses = mesesEntre(poliza.fechaEmision, fechaCorte);
  if (meses < 0) return 0;
  if (producto.modalidad === 'APORTE_UNICO') return 1;

  const porAnio = PERIODOS_POR_ANIO[poliza.frecuencia];
  const totalPeriodos = aniosComisionables(producto) * porAnio;
  // El primer aporte se paga al emitir, por eso el +1.
  const hechos = Math.floor(meses / MESES_POR_PERIODO[poliza.frecuencia]) + 1;
  return Math.min(hechos, totalPeriodos);
}

/**
 * Comision ya ganada a la fecha de corte. Si la poliza esta dada de baja,
 * se congela en la fecha de baja: lo que el cliente no aporto, FF no lo gana.
 */
export function comisionDevengada(poliza: Poliza, producto: Producto, fechaCorte: string): number {
  if (poliza.estado === 'ANULADA') return 0;

  const corte =
    poliza.estado === 'CAIDA' && poliza.fechaBaja && poliza.fechaBaja < fechaCorte
      ? poliza.fechaBaja
      : fechaCorte;

  const hechos = aportesRealizados(poliza, producto, corte);
  if (hechos === 0) return 0;

  if (producto.modalidad === 'APORTE_UNICO') {
    return redondear(poliza.prima * (producto.factoresPorAnio[0] ?? 0));
  }

  const porAnio = PERIODOS_POR_ANIO[poliza.frecuencia];
  let acumulado = 0;
  for (let k = 0; k < hechos; k++) {
    const anio = Math.floor(k / porAnio);
    acumulado += poliza.prima * (producto.factoresPorAnio[anio] ?? 0);
  }
  return redondear(acumulado);
}

/** Calculo completo de una poliza a una fecha de corte. */
export function calcularPoliza(
  poliza: Poliza,
  producto: Producto,
  fechaCorte: string,
): ResultadoPoliza {
  const desglose = desglosePorAnio(poliza, producto);
  const proyectada = redondear(desglose.reduce((suma, f) => suma + f.comision, 0));
  const devengada = comisionDevengada(poliza, producto, fechaCorte);

  // Una poliza caida ya no genera comision futura: lo esperado es lo devengado.
  // Una anulada no deja nada.
  let esperada = proyectada;
  if (poliza.estado === 'CAIDA') esperada = devengada;
  if (poliza.estado === 'ANULADA') esperada = 0;

  return {
    polizaId: poliza.id,
    productoCodigo: producto.codigo,
    asesorId: poliza.asesorId,
    estado: poliza.estado,
    aporteAnualizado: aporteAnualizado(poliza, producto),
    inversionPeriodoComisionable: inversionPeriodoComisionable(poliza, producto),
    desglose,
    comisionProyectada: proyectada,
    comisionDevengada: devengada,
    comisionEsperada: esperada,
  };
}
