import test from 'node:test';
import assert from 'node:assert/strict';
import { celda, decodificar, detectarSeparador, escribirCsv, leerCsv } from '../src/nucleo/csv.ts';
import { describirFiltro, filtroAParams, filtroDesdeParams, leerFiltro, whereFiltro } from '../src/contactos/filtros.ts';
import { adivinarDestinos, normalizarValor, prepararFilas, separarNombre, type OpcionesImportacion } from '../src/contactos/importar.ts';
import type { DefCampo } from '../src/nucleo/campos.ts';

test('CSV: comillas, separadores y saltos de línea dentro de un campo', () => {
  const t = 'nombre;nota\r\n"Pérez; Ana";"dijo ""hola""\nlinea 2"\r\n\r\nLuis;x\r\n';
  assert.equal(detectarSeparador(t), ';');
  assert.deepEqual(leerCsv(t), [
    ['nombre', 'nota'],
    ['Pérez; Ana', 'dijo "hola"\nlinea 2'],
    ['Luis', 'x'],
  ]);
  assert.equal(detectarSeparador('a,b,c\n1;2,3'), ',');
  assert.equal(detectarSeparador('a\tb\tc'), '\t');
});

test('CSV: UTF-8 con BOM y Windows-1252 de Excel', () => {
  assert.equal(decodificar(new Uint8Array([0xef, 0xbb, 0xbf, 0x4e, 0xc3, 0xba])), 'Nú');
  assert.equal(decodificar(new Uint8Array([0x4e, 0xfa, 0xf1])), 'Núñ'); // 1252
});

test('CSV: escribir evita fórmulas y escapa comillas', () => {
  assert.equal(celda('=HYPERLINK("x")', ';'), `"'=HYPERLINK(""x"")"`);
  assert.equal(celda('+593 99', ';'), "'+593 99");
  assert.equal(celda('a;b', ';'), '"a;b"');
  assert.equal(celda('a;b', ','), 'a;b');
  const csv = escribirCsv([['a', 'b'], ['1', null]]);
  assert.ok(csv.startsWith('﻿a;b\r\n1;\r\n'));
  assert.deepEqual(leerCsv(decodificar(new TextEncoder().encode(csv))), [['a', 'b'], ['1', '']]);
});

test('Filtros: se limpian y van y vuelven por la URL', () => {
  const f = leerFiltro({ q: ' ana ', etiquetas: ['vip', 'vip', ''], tiene: 'CORREO', oportunidad: 'OTRA', creadoDesde: '2026-13-45', creadoHasta: '2026-12-01' });
  assert.equal(f.q, 'ana');
  assert.deepEqual(f.etiquetas, ['vip']);
  assert.equal(f.oportunidad, null);
  assert.equal(f.creadoDesde, null);
  const p = filtroAParams(f);
  assert.equal(p.toString(), 'q=ana&etiquetas=vip&creadoHasta=2026-12-01&tiene=CORREO');
  assert.deepEqual(filtroDesdeParams(Object.fromEntries(p)), f);
  assert.deepEqual(filtroDesdeParams({ etiquetas: 'una' }).etiquetas, ['una']);
  assert.deepEqual(whereFiltro(leerFiltro({}), 'America/Guayaquil'), {});
  assert.equal(describirFiltro(leerFiltro({})), 'Todos los contactos');
  assert.match(describirFiltro(f), /con la etiqueta vip/);
});

test('Filtros: fechas en la zona de la empresa', () => {
  const w = whereFiltro(leerFiltro({ creadoDesde: '2026-12-01', creadoHasta: '2026-12-01' }), 'America/Guayaquil') as { AND: { creadoEn: Record<string, Date> }[] };
  assert.equal(w.AND[0].creadoEn.gte.toISOString(), '2026-12-01T05:00:00.000Z');
  assert.equal(w.AND[1].creadoEn.lt.toISOString(), '2026-12-02T05:00:00.000Z');
});

const defs: DefCampo[] = [
  { clave: 'cumple', etiqueta: 'Cumpleaños', tipo: 'FECHA', opciones: [], obligatorio: true, sensible: false } as DefCampo,
  { clave: 'fuma', etiqueta: 'Fuma', tipo: 'SI_NO', opciones: [], obligatorio: false, sensible: false } as DefCampo,
  { clave: 'plan', etiqueta: 'Plan', tipo: 'LISTA', opciones: ['Oro', 'Plata'], obligatorio: false, sensible: false } as DefCampo,
];

test('Importar: adivina columnas por sinónimos y por campos', () => {
  assert.deepEqual(adivinarDestinos(['Nombre', 'E-mail', 'Celular', 'Cumpleaños', 'Otra', 'correo'], defs), [
    'nombres', 'email', 'telefono', 'campo:cumple', '', '',
  ]);
  assert.deepEqual(separarNombre('Ana María Pérez Gómez'), { nombres: 'Ana María', apellidos: 'Pérez Gómez' });
  assert.equal(normalizarValor(defs[0], '7/3/1990'), '1990-03-07');
  assert.equal(normalizarValor(defs[1], 'Sí'), 'si');
  assert.equal(normalizarValor(defs[2], 'oro'), 'Oro');
  assert.equal(normalizarValor({ ...defs[0], tipo: 'MONEDA' } as DefCampo, '$1.234,50'), '1234.50');
});

test('Importar: filas válidas, errores y repetidos dentro del archivo', () => {
  const op: OpcionesImportacion = { etiqueta: 'feria', origen: 'Importación', responsableId: 'yo', duplicados: 'ACTUALIZAR', automatizaciones: false };
  const r = prepararFilas(
    [
      ['Ana Pérez', 'ANA@X.COM', '', '1/2/1990', 'Ana Asesora'],
      ['', '', '099 123 4567', '', ''],
      ['Otra Ana', 'ana@x.com', '', '', ''],
      ['Malo', 'no-es-correo', '', '', ''],
      ['', '', '', '', ''],
      ['Fecha', '', '', '31/02/1990', ''],
    ],
    ['nombre_completo', 'email', 'telefono', 'campo:cumple', 'responsable'],
    defs,
    [{ id: 'm1', nombre: 'Ana Asesora', email: 'asesora@x.com' }],
    op,
  );
  assert.equal(r.filas.length, 2);
  assert.deepEqual(
    { ...r.filas[0], campos: undefined },
    { fila: 2, nombres: 'Ana', apellidos: 'Pérez', email: 'ana@x.com', telefono: null, origen: 'Importación', etiquetas: ['feria'], responsableId: 'm1', campos: undefined },
  );
  assert.equal(r.filas[0].campos.cumple, '1990-02-01');
  assert.equal(r.filas[1].nombres, '099 123 4567');
  assert.equal(r.filas[1].responsableId, 'yo');
  assert.deepEqual(r.errores.map((e) => e.fila), [4, 5, 6, 7]);
  assert.match(r.errores[0].motivo, /fila 2/);
});
