/**
 * Lectura del PDF de emision de Investors Trust.
 *
 * No llena el formulario por si solo: sirve para VERIFICAR que lo que tecleo
 * el asesor coincide con el documento. Si el PDF no se puede leer, la poliza
 * se guarda igual y queda marcada como "sin verificar".
 *
 * El layout de Investors es regular: la etiqueta va en una linea y el valor en
 * la linea inmediatamente inferior, en la misma columna. Por eso ubicamos los
 * valores por coordenada y no por orden de dibujo, que viene desordenado.
 */
// Sin 'server-only': este modulo se prueba en node contra PDFs reales.
// Solo se invoca desde acciones de servidor y pdfjs-dist va como paquete externo.
import { aIso, codigoInterno, interpretarPrima, type DatosPdf } from './verificacion-pdf.ts';

interface Celda {
  x: number;
  texto: string;
}
interface Linea {
  y: number;
  celdas: Celda[];
}

/** Todo lo que interesa esta en las primeras paginas; el resto son terminos. */
const PAGINAS_UTILES = 8;

async function leerLineas(datos: Uint8Array): Promise<{ lineas: Linea[]; paginas: number }> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // pdf.js se queda con el buffer que recibe (lo deja vacío para quien llama):
  // se le pasa una copia para que el original se pueda guardar después.
  const tarea = getDocument({ data: datos.slice(), useSystemFonts: true });
  const doc = await tarea.promise;

  const lineas: Linea[] = [];
  const total = Math.min(PAGINAS_UTILES, doc.numPages);

  for (let p = 1; p <= total; p++) {
    const pagina = await doc.getPage(p);
    const contenido = await pagina.getTextContent();
    const porY: Linea[] = [];

    for (const item of contenido.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const y = Math.round(item.transform[5]);
      const x = Math.round(item.transform[4]);
      // Los renglones no siempre caen en el mismo pixel exacto.
      const linea = porY.find((l) => Math.abs(l.y - y) <= 3);
      if (linea) linea.celdas.push({ x, texto: item.str });
      else porY.push({ y, celdas: [{ x, texto: item.str }] });
    }

    for (const l of porY) l.celdas.sort((a, b) => a.x - b.x);
    porY.sort((a, b) => b.y - a.y);
    lineas.push(...porY);
  }

  await tarea.destroy();
  return { lineas, paginas: total };
}

/** Valor que esta justo debajo de una etiqueta, en la misma columna. */
function valorBajoEtiqueta(lineas: Linea[], etiqueta: string): string | undefined {
  const buscada = etiqueta.toLowerCase();
  for (let i = 0; i < lineas.length; i++) {
    const celda = lineas[i].celdas.find((c) => c.texto.trim().toLowerCase().startsWith(buscada));
    if (!celda) continue;

    for (let j = i + 1; j < lineas.length && lineas[i].y - lineas[j].y <= 24; j++) {
      const abajo = lineas[j].celdas.find((c) => Math.abs(c.x - celda.x) <= 8);
      if (abajo?.texto.trim()) return abajo.texto.trim();
    }
  }
  return undefined;
}

export async function leerPolizaPdf(datos: Uint8Array): Promise<DatosPdf> {
  let lineas: Linea[] = [];
  let paginas = 0;
  try {
    ({ lineas, paginas } = await leerLineas(datos));
  } catch (e) {
    if (process.env.DEBUG_PDF) console.error(e);
    return { paginasLeidas: 0 };
  }

  const resultado: DatosPdf = { paginasLeidas: paginas };

  resultado.numeroPoliza =
    valorBajoEtiqueta(lineas, 'Plan Number:') ?? valorBajoEtiqueta(lineas, 'Policy Number:');
  resultado.nombreCliente =
    valorBajoEtiqueta(lineas, 'Plan Participants\u2019 Name:') ??
    valorBajoEtiqueta(lineas, "Plan Participants' Name:") ??
    valorBajoEtiqueta(lineas, 'Full Name:');

  const producto = valorBajoEtiqueta(lineas, 'Product:');
  if (producto) {
    resultado.productoTexto = producto;
    resultado.productoCodigo = codigoInterno(producto);
  }

  const prima = valorBajoEtiqueta(lineas, 'Premium:');
  if (prima) {
    const { prima: monto, frecuencia } = interpretarPrima(prima);
    resultado.prima = monto;
    resultado.frecuencia = frecuencia;
  }

  const emision = valorBajoEtiqueta(lineas, 'Issue Date:') ?? valorBajoEtiqueta(lineas, 'Effective');
  if (emision) resultado.fechaEmision = aIso(emision);

  return resultado;
}

export type { DatosPdf };
