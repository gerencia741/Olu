import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claveDesdeEtiqueta,
  fusionar,
  leerValores,
  recortar,
  visibles,
  type DefCampo,
} from '../src/nucleo/campos.ts';

function campo(p: Partial<DefCampo> & Pick<DefCampo, 'clave' | 'tipo'>): DefCampo {
  return { etiqueta: p.clave, opciones: [], obligatorio: false, sensible: false, ...p };
}

const AUTO: DefCampo[] = [
  campo({ clave: 'anio', tipo: 'NUMERO', obligatorio: true }),
  campo({ clave: 'color', tipo: 'LISTA', opciones: ['Blanco', 'Negro'] }),
  campo({ clave: 'extras', tipo: 'MULTIPLE', opciones: ['GPS', 'Techo', 'Cuero'] }),
  campo({ clave: 'usado', tipo: 'SI_NO' }),
  campo({ clave: 'margen', tipo: 'MONEDA', sensible: true }),
];

test('convierte cada tipo de campo', () => {
  const { valores, errores } = leerValores(AUTO, {
    anio: '2024',
    color: 'Negro',
    extras: ['GPS', 'Cuero'],
    usado: 'no',
    margen: '1500,5',
  });
  assert.deepEqual(errores, {});
  assert.deepEqual(valores, { anio: 2024, color: 'Negro', extras: ['GPS', 'Cuero'], usado: false, margen: 1500.5 });
});

test('rechaza opciones que no existen y faltantes obligatorios', () => {
  const { errores } = leerValores(AUTO, { color: 'Rojo', extras: ['Turbo'] });
  assert.ok(errores.anio);
  assert.ok(errores.color);
  assert.ok(errores.extras);
});

test('un campo vacio no obligatorio simplemente no se guarda', () => {
  const { valores, errores } = leerValores(AUTO, { anio: '2020', color: '' });
  assert.deepEqual(errores, {});
  assert.deepEqual(valores, { anio: 2020 });
});

test('recortar quita los campos sensibles para quien no puede verlos', () => {
  const guardado = { anio: 2024, margen: 1500, viejo: 'x' };
  const vendedor = recortar(guardado, visibles(AUTO, false));
  assert.deepEqual(vendedor, { anio: 2024 });
  const gerente = recortar(guardado, visibles(AUTO, true));
  assert.deepEqual(gerente, { anio: 2024, margen: 1500 });
});

test('fusionar conserva los sensibles que el usuario no veia', () => {
  const anteriores = { anio: 2020, color: 'Blanco', margen: 1500 };
  const editables = visibles(AUTO, false);
  // El vendedor cambia el año y deja el color vacio.
  const r = fusionar(anteriores, { anio: 2021 }, editables);
  assert.deepEqual(r, { anio: 2021, margen: 1500 });
});

test('claves estables a partir de la etiqueta', () => {
  assert.equal(claveDesdeEtiqueta('Año del modelo'), 'anio_del_modelo');
  assert.equal(claveDesdeEtiqueta('  Número de VIN / chasis '), 'numero_de_vin_chasis');
});
