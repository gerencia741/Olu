import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bloques,
  fechaEnLetras,
  huellaContrato,
  numeroContrato,
  rellenarContrato,
  revisarFirma,
  sePuedeFirmar,
  valorDeCampo,
  variablesSinLlenar,
} from '../src/contratos/reglas.ts';

test('las variables conocidas se llenan y las que faltan quedan a la vista', () => {
  const t = rellenarContrato('Entre {{empresa}} y {{ nombre_completo }}, tel. {{telefono}}, cédula {{campo.cedula}}.', {
    empresa: 'Autos del Valle',
    nombre_completo: 'Sofía Paredes',
    telefono: null,
    'campo.cedula': '1712345678',
  });
  assert.equal(t, 'Entre Autos del Valle y Sofía Paredes, tel. {{telefono}}, cédula 1712345678.');
  assert.deepEqual(variablesSinLlenar(`${t} {{telefono}} {{otra}}`), ['{{telefono}}', '{{otra}}']);
  assert.deepEqual(variablesSinLlenar('Sin pendientes'), []);
});

test('fechas y campos personalizados se escriben para leer', () => {
  assert.equal(fechaEnLetras('2026-12-14'), '14 de diciembre de 2026');
  assert.equal(valorDeCampo('1990-02-01', 'FECHA'), '1 de febrero de 1990');
  assert.equal(valorDeCampo(true, 'SI_NO'), 'Sí');
  assert.equal(valorDeCampo(['Contado', 'Crédito'], 'MULTIPLE'), 'Contado, Crédito');
  assert.equal(valorDeCampo('', 'TEXTO'), null);
  assert.equal(numeroContrato(7), 'CT-0007');
});

test('el texto se arma en títulos, párrafos y listas, sin HTML', () => {
  const b = bloques('# Contrato\n\nEntre **las partes**\nacuerdan:\n- uno\n- **dos**\nfin\n\n## 1. Objeto\n<script>x</script>');
  assert.deepEqual(
    b.map((x) => x.tipo),
    ['titulo', 'parrafo', 'lista', 'parrafo', 'seccion', 'parrafo'],
  );
  assert.deepEqual(b[1], { tipo: 'parrafo', trozos: [{ texto: 'Entre ', negrita: false }, { texto: 'las partes', negrita: true }, { texto: '\nacuerdan:', negrita: false }] });
  assert.deepEqual(b[2], { tipo: 'lista', puntos: [[{ texto: 'uno', negrita: false }], [{ texto: 'dos', negrita: true }]] });
  // Lo que parece HTML queda como texto: React lo escapa al mostrarlo.
  assert.deepEqual(b[5], { tipo: 'parrafo', trozos: [{ texto: '<script>x</script>', negrita: false }] });
});

test('la huella cambia si cambia una coma', () => {
  const a = huellaContrato('Contrato', 'Pagará 100, en dos cuotas.');
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, huellaContrato('Contrato', 'Pagará 100, en dos cuotas.'));
  assert.notEqual(a, huellaContrato('Contrato', 'Pagará 100 en dos cuotas.'));
});

test('solo se acepta una firma que sea un PNG de verdad', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
  assert.equal(revisarFirma(`data:image/png;base64,${png.toString('base64')}`).ok, true);
  assert.equal(revisarFirma('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(revisarFirma(`data:image/png;base64,${Buffer.alloc(200, 1).toString('base64')}`).ok, false);
  assert.equal(revisarFirma(`data:image/png;base64,${'A'.repeat(400_000)}`).ok, false);
  assert.equal(revisarFirma('data:image/png;base64,no es base64!').ok, false);
});

test('se firma solo mientras está por firmar y antes del plazo', () => {
  const ahora = new Date('2026-12-14T12:00:00Z');
  assert.equal(sePuedeFirmar('ENVIADO', null, ahora), true);
  assert.equal(sePuedeFirmar('ENVIADO', new Date('2026-12-15T00:00:00Z'), ahora), true);
  assert.equal(sePuedeFirmar('ENVIADO', new Date('2026-12-14T11:59:59Z'), ahora), false);
  for (const e of ['BORRADOR', 'FIRMADO', 'RECHAZADO', 'ANULADO']) assert.equal(sePuedeFirmar(e, null, ahora), false);
});
