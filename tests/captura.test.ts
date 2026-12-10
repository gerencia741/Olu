import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPOS_FORMULARIO, enlaceSeguro, imagenSegura, textoSobre, validarBloques } from '../src/captura/reglas.ts';
import { crearFicha, Limitador, revisarFicha } from '../src/captura/antispam.ts';

test('un formulario necesita el nombre obligatorio y un medio de contacto', () => {
  const ok = CAMPOS_FORMULARIO.safeParse([
    { clave: 'nombres', etiqueta: 'Nombre', obligatorio: true },
    { clave: 'telefono', etiqueta: 'WhatsApp', obligatorio: true },
    { clave: 'campo.ingreso_mensual', etiqueta: 'Ingreso', obligatorio: false },
  ]);
  assert.ok(ok.success);
  assert.ok(!CAMPOS_FORMULARIO.safeParse([{ clave: 'nombres', etiqueta: 'Nombre', obligatorio: true }]).success);
  assert.ok(
    !CAMPOS_FORMULARIO.safeParse([
      { clave: 'nombres', etiqueta: 'Nombre', obligatorio: false },
      { clave: 'email', etiqueta: 'Correo', obligatorio: true },
    ]).success,
  );
  assert.ok(!CAMPOS_FORMULARIO.safeParse([{ clave: 'propietarioId', etiqueta: 'x', obligatorio: false }]).success);
});

test('solo acepta enlaces que no ejecutan código', () => {
  assert.ok(enlaceSeguro('https://wa.me/593991234567'));
  assert.ok(enlaceSeguro('mailto:hola@ejemplo.com'));
  assert.ok(enlaceSeguro('/r/financial-freedom/asesoria'));
  assert.ok(!enlaceSeguro('javascript:alert(1)'));
  assert.ok(!enlaceSeguro('//malo.com'));
  assert.ok(!enlaceSeguro('http://sin-cifrar.com'));
  assert.ok(imagenSegura('https://cdn.ejemplo.com/foto.jpg'));
  assert.ok(!imagenSegura('data:image/svg+xml,<svg onload=alert(1)>'));
});

test('valida los bloques y dice cuál está mal', () => {
  const ok = validarBloques([
    { tipo: 'ENCABEZADO', titulo: 'Protege a tu familia', subtitulo: '', imagen: '' },
    { tipo: 'BOTON', texto: 'Escríbenos', url: 'https://wa.me/593' },
  ]);
  assert.ok(ok.ok);
  const malo = validarBloques([
    { tipo: 'TEXTO', titulo: '', texto: 'Hola' },
    { tipo: 'BOTON', texto: 'Clic', url: 'javascript:alert(1)' },
  ]);
  assert.ok(!malo.ok && malo.error.startsWith('Bloque 2:'));
});

test('elige texto claro u oscuro según el fondo', () => {
  assert.equal(textoSobre('#2C1A4B'), '#ffffff');
  assert.equal(textoSobre('#F5C8DC'), '#1d1b22');
});

test('la ficha detecta robots rápidos, fichas viejas y fichas falsas', () => {
  const s = 'secreto-de-prueba-de-32-caracteres!!';
  const t = 1_000_000;
  const f = crearFicha(s, t);
  assert.equal(revisarFicha(f, s, t + 500), 'rapida');
  assert.equal(revisarFicha(f, s, t + 5_000), 'ok');
  assert.equal(revisarFicha(f, s, t + 25 * 3_600_000), 'vencida');
  assert.equal(revisarFicha(f, 'otro-secreto', t + 5_000), 'invalida');
  assert.equal(revisarFicha(`${t - 60_000}.${f.split('.')[1]}`, s, t + 5_000), 'invalida');
  assert.equal(revisarFicha('basura', s, t), 'invalida');
});

test('el limitador corta después del máximo y se recupera', () => {
  const l = new Limitador(2, 1000);
  assert.ok(l.permitir('ip', 0));
  assert.ok(l.permitir('ip', 10));
  assert.ok(!l.permitir('ip', 20));
  assert.ok(l.permitir('otra', 20));
  assert.ok(l.permitir('ip', 1500));
});
