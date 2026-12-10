import test from 'node:test';
import assert from 'node:assert/strict';
import { leerPolizaPdf } from '../src/modulos/seguros/pdf-poliza.ts';

/** Un PDF mínimo con el acomodo de Investors: etiqueta arriba, valor justo debajo. */
function pdfDePrueba(filas: [string, string][]): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => '\\' + c);
  let y = 740;
  let flujo = 'BT /F1 11 Tf\n';
  for (const [etiqueta, valor] of filas) {
    flujo += `1 0 0 1 72 ${y} Tm (${esc(etiqueta)}) Tj\n1 0 0 1 72 ${y - 14} Tm (${esc(valor)}) Tj\n`;
    y -= 44;
  }
  flujo += 'ET\n';
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(flujo)} >>\nstream\n${flujo}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` + offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf));
}

test('lee los datos de la emisión y deja intactos los bytes para guardarlos', async () => {
  const datos = pdfDePrueba([
    ['Plan Number:', 'EV-100500'],
    ["Plan Participants' Name:", 'Jorge Salazar'],
    ['Product:', 'EVO10 - Evolution 10 Year Plan USD'],
    ['Premium:', '$300.00 Monthly, for the Premium Payment Term'],
    ['Issue Date:', '01/12/2026'],
  ]);
  const largo = datos.length;
  const leido = await leerPolizaPdf(datos);
  assert.deepEqual(leido, {
    paginasLeidas: 1,
    numeroPoliza: 'EV-100500',
    nombreCliente: 'Jorge Salazar',
    productoTexto: 'EVO10 - Evolution 10 Year Plan USD',
    productoCodigo: 'EVO_10',
    prima: 300,
    frecuencia: 'MENSUAL',
    fechaEmision: '2026-12-01',
  });
  // pdf.js se queda con el buffer que recibe: si no se le pasa una copia, el
  // PDF ya no se puede guardar después de verificarlo.
  assert.equal(datos.length, largo);
  assert.equal(new TextDecoder().decode(datos.slice(0, 5)), '%PDF-');
});

test('un archivo que no es PDF no revienta: queda sin verificar', async () => {
  assert.deepEqual(await leerPolizaPdf(new Uint8Array(Buffer.from('no soy un pdf'))), { paginasLeidas: 0 });
});
