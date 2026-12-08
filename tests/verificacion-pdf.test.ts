import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aIso,
  codigoInterno,
  compararConPdf,
  interpretarPrima,
  type DatosFormulario,
  type DatosPdf,
} from '../src/modulos/seguros/verificacion-pdf.ts';

test('mapea los codigos que imprime Investors al catalogo interno', () => {
  // Cadenas tomadas de polizas reales.
  assert.equal(codigoInterno('EVO25 - Evolution 25 Year Plan USD'), 'EVO_25');
  assert.equal(codigoInterno('SPX20-X - S&P 500 20 Year Plan USD - Series III'), 'SP_20');
  assert.equal(codigoInterno('PLATS - Single Premium Platinum Select USD'), 'PLATS');
  assert.equal(codigoInterno('EVO5 - Evolution 5 Year Plan USD'), 'EVO_5');
  // Un producto que no vendemos no se adivina.
  assert.equal(codigoInterno('ACCESS - Access Portfolio USD'), undefined);
});

test('las fechas de Investors son dia/mes/anio', () => {
  assert.equal(aIso('10/02/2026'), '2026-02-10');
  assert.equal(aIso('31/03/2026'), '2026-03-31');
  assert.equal(aIso('2026-02-10'), undefined);
  assert.equal(aIso('10/13/2026'), undefined);
});

test('interpreta la prima y su frecuencia', () => {
  assert.deepEqual(interpretarPrima('$200.00 Monthly, for the Premium Payment Term'), {
    prima: 200,
    frecuencia: 'MENSUAL',
  });
  assert.deepEqual(interpretarPrima('$1,500.00 Quarterly, for the Premium Payment Term'), {
    prima: 1500,
    frecuencia: 'TRIMESTRAL',
  });
  // Aporte unico: el PDF no imprime frecuencia.
  assert.deepEqual(interpretarPrima('$10,000.00'), { prima: 10000, frecuencia: 'ANUAL' });
});

const FORM: DatosFormulario = {
  numeroPoliza: 'T25W055418',
  nombreCliente: 'Joaquín Elías Rodríguez Rosero',
  productoCodigo: 'EVO_25',
  prima: 200,
  frecuencia: 'MENSUAL',
  fechaEmision: '2026-02-10',
};

const PDF: DatosPdf = {
  paginasLeidas: 8,
  numeroPoliza: 'T25W055418',
  nombreCliente: 'Joaquín Elías Rodríguez Rosero',
  productoTexto: 'EVO25 - Evolution 25 Year Plan USD',
  productoCodigo: 'EVO_25',
  prima: 200,
  frecuencia: 'MENSUAL',
  fechaEmision: '2026-02-10',
};

test('sin diferencias no reclama nada', () => {
  assert.deepEqual(compararConPdf(FORM, PDF), []);
});

test('el nombre se compara sin tildes ni mayusculas', () => {
  const sinTildes = { ...FORM, nombreCliente: 'JOAQUIN ELIAS RODRIGUEZ ROSERO' };
  assert.deepEqual(compararConPdf(sinTildes, PDF), []);
});

test('detecta la prima mal tecleada', () => {
  const fallas = compararConPdf({ ...FORM, prima: 2000 }, PDF);
  assert.equal(fallas.length, 1);
  assert.equal(fallas[0].campo, 'Prima');
  assert.equal(fallas[0].enFormulario, '2000.00');
  assert.equal(fallas[0].enPdf, '200.00');
});

test('detecta producto y plazo equivocados', () => {
  const fallas = compararConPdf({ ...FORM, productoCodigo: 'EVO_20' }, PDF);
  assert.equal(fallas.length, 1);
  assert.equal(fallas[0].campo, 'Producto');
});

test('si el PDF no entrego un dato, no inventa discrepancias', () => {
  const parcial: DatosPdf = { paginasLeidas: 8, numeroPoliza: 'T25W055418' };
  assert.deepEqual(compararConPdf({ ...FORM, prima: 999 }, parcial), []);
});

test('un PDF ilegible no bloquea: no hay nada que comparar', () => {
  assert.deepEqual(compararConPdf(FORM, { paginasLeidas: 0 }), []);
});
