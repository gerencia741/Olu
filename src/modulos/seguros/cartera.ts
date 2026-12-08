/**
 * Agregados de cartera: cuanto va a pagar Investors a FF en total,
 * cuanto ya deposito y cuanto queda por cobrar.
 *
 * OJO: este modulo NO filtra por rol. Quien llama decide que polizas entrega
 * (el asesor solo las suyas, el coach las de su equipo) y la capa de API
 * decide si los campos de comision salen o no. Ver README.
 */
import { calcularPoliza, redondear } from './comisiones.ts';
import type { CobroComision, Poliza, Producto, ResultadoPoliza } from './tipos.ts';

/**
 * Como se obtiene el producto de cada poliza. Se resuelve por poliza y no por
 * codigo porque cada poliza guarda los factores con los que se vendio: si
 * manana cambia la tabla de Investors, las viejas no se recalculan.
 */
export type ResolverProducto = (poliza: Poliza) => Producto | undefined;

export interface LineaCartera extends ResultadoPoliza {
  comisionCobrada: number;
  /** Lo que falta que Investors deposite por esta poliza. */
  porCobrar: number;
  /** Ya se gano pero todavia no lo depositan: es lo exigible hoy. */
  devengadaPorCobrar: number;
}

export interface Agrupacion {
  clave: string;
  polizas: number;
  inversionPeriodoComisionable: number;
  comisionEsperada: number;
  comisionDevengada: number;
  comisionCobrada: number;
  porCobrar: number;
}

export interface ResumenCartera {
  fechaCorte: string;
  polizasVigentes: number;
  polizasCaidas: number;
  polizasAnuladas: number;
  /** Suma de lo que los clientes vigentes van a invertir en el periodo comisionable. */
  inversionPeriodoComisionable: number;
  comisionEsperada: number;
  comisionDevengada: number;
  comisionCobrada: number;
  /** El numero que pide gerencia: cartera total por cobrar. */
  carteraPorCobrar: number;
  /** Parte de la cartera que ya se gano y esta pendiente de deposito. */
  devengadaPorCobrar: number;
  lineas: LineaCartera[];
  porAsesor: Agrupacion[];
  porProducto: Agrupacion[];
}

function acumular(mapa: Map<string, Agrupacion>, clave: string, l: LineaCartera): void {
  const a = mapa.get(clave) ?? {
    clave,
    polizas: 0,
    inversionPeriodoComisionable: 0,
    comisionEsperada: 0,
    comisionDevengada: 0,
    comisionCobrada: 0,
    porCobrar: 0,
  };
  a.polizas += 1;
  // Una poliza caida ya no aporta inversion futura a la cartera.
  if (l.estado === 'VIGENTE') a.inversionPeriodoComisionable += l.inversionPeriodoComisionable;
  a.comisionEsperada += l.comisionEsperada;
  a.comisionDevengada += l.comisionDevengada;
  a.comisionCobrada += l.comisionCobrada;
  a.porCobrar += l.porCobrar;
  mapa.set(clave, a);
}

function normalizar(mapa: Map<string, Agrupacion>): Agrupacion[] {
  return [...mapa.values()]
    .map((a) => ({
      ...a,
      inversionPeriodoComisionable: redondear(a.inversionPeriodoComisionable),
      comisionEsperada: redondear(a.comisionEsperada),
      comisionDevengada: redondear(a.comisionDevengada),
      comisionCobrada: redondear(a.comisionCobrada),
      porCobrar: redondear(a.porCobrar),
    }))
    .sort((x, y) => y.porCobrar - x.porCobrar);
}

export function calcularCartera(
  polizas: Poliza[],
  resolverProducto: ResolverProducto,
  cobros: CobroComision[],
  fechaCorte: string,
): ResumenCartera {
  const cobradoPorPoliza = new Map<string, number>();
  for (const c of cobros) {
    cobradoPorPoliza.set(c.polizaId, (cobradoPorPoliza.get(c.polizaId) ?? 0) + c.monto);
  }

  const lineas: LineaCartera[] = [];
  for (const p of polizas) {
    const producto = resolverProducto(p);
    if (!producto) throw new Error(`Poliza ${p.numeroPoliza}: producto desconocido ${p.productoCodigo}`);

    const r = calcularPoliza(p, producto, fechaCorte);
    const cobrada = redondear(cobradoPorPoliza.get(p.id) ?? 0);
    lineas.push({
      ...r,
      comisionCobrada: cobrada,
      // Nunca negativo: si Investors deposito de mas, se revisa aparte.
      porCobrar: redondear(Math.max(0, r.comisionEsperada - cobrada)),
      devengadaPorCobrar: redondear(Math.max(0, r.comisionDevengada - cobrada)),
    });
  }

  const porAsesor = new Map<string, Agrupacion>();
  const porProducto = new Map<string, Agrupacion>();
  let inversion = 0;
  let esperada = 0;
  let devengada = 0;
  let cobrada = 0;
  let porCobrar = 0;
  let devengadaPorCobrar = 0;
  let vigentes = 0;
  let caidas = 0;
  let anuladas = 0;

  for (const l of lineas) {
    if (l.estado === 'VIGENTE') {
      vigentes += 1;
      inversion += l.inversionPeriodoComisionable;
    } else if (l.estado === 'CAIDA') {
      caidas += 1;
    } else {
      anuladas += 1;
    }
    esperada += l.comisionEsperada;
    devengada += l.comisionDevengada;
    cobrada += l.comisionCobrada;
    porCobrar += l.porCobrar;
    devengadaPorCobrar += l.devengadaPorCobrar;
    acumular(porAsesor, l.asesorId, l);
    acumular(porProducto, l.productoCodigo, l);
  }

  return {
    fechaCorte,
    polizasVigentes: vigentes,
    polizasCaidas: caidas,
    polizasAnuladas: anuladas,
    inversionPeriodoComisionable: redondear(inversion),
    comisionEsperada: redondear(esperada),
    comisionDevengada: redondear(devengada),
    comisionCobrada: redondear(cobrada),
    carteraPorCobrar: redondear(porCobrar),
    devengadaPorCobrar: redondear(devengadaPorCobrar),
    lineas,
    porAsesor: normalizar(porAsesor),
    porProducto: normalizar(porProducto),
  };
}
