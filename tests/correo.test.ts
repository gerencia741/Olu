import test from 'node:test';
import assert from 'node:assert/strict';
import { DISENO, INICIALES, formatoEnLinea, escapar, leerDiseno, renderizar, revisarDiseno, textoSobre } from '../src/correo/diseno.ts';

const d = DISENO.parse({
  bloques: [
    { tipo: 'TITULO', texto: 'Hola, {{nombre}}' },
    { tipo: 'TEXTO', texto: 'Mira **esto** y *aquello*.\n\nVisita [nuestro sitio](https://ejemplo.com/?a=1&b=2) o [malo](javascript:alert(1)).' },
    { tipo: 'BOTON', texto: 'Comprar', url: 'https://ejemplo.com/comprar' },
    { tipo: 'IMAGEN', url: 'https://ejemplo.com/a.png', alt: 'Foto', ancho: 50 },
    { tipo: 'SEPARADOR' },
  ],
});

test('Correo: escapa lo del usuario y lo de las variables', () => {
  const x = DISENO.parse({ bloques: [{ tipo: 'TEXTO', texto: '<script>x</script> {{nombre}}' }] });
  const { html, texto } = renderizar(x, { asunto: 'A', vars: { nombre: '<b>Ana</b> **x**' } });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('&lt;b&gt;Ana&lt;/b&gt; **x**'), 'la variable no se interpreta como formato');
  assert.ok(texto.includes('<b>Ana</b>'), 'el texto plano va tal cual');
});

test('Correo: formato, enlaces seguros, botón, imagen y pie', () => {
  const { html, texto } = renderizar(d, {
    asunto: 'Para {{nombre}}',
    vars: { nombre: 'Ana' },
    pie: { texto: 'Recibes esto por ser cliente.', enlace: { texto: 'No quiero más', url: 'https://olu.test/baja/abc' } },
  });
  assert.ok(html.includes('Hola, Ana'));
  assert.ok(html.includes('<title>Para Ana</title>'));
  assert.ok(html.includes('<strong>esto</strong>') && html.includes('<em>aquello</em>'));
  assert.ok(html.includes('href="https://ejemplo.com/?a=1&amp;b=2"'));
  assert.ok(!html.includes('javascript:alert(1)"'), 'un enlace javascript: no se vuelve enlace');
  assert.ok(html.includes('href="https://ejemplo.com/comprar"'));
  assert.ok(html.includes('max-width:268px'), 'imagen al 50 %');
  assert.ok(html.includes('https://olu.test/baja/abc'));
  assert.match(texto, /^Hola, Ana\n\nMira esto y aquello\./);
  assert.ok(texto.includes('nuestro sitio (https://ejemplo.com/?a=1&b=2)'));
  assert.ok(texto.includes('Comprar: https://ejemplo.com/comprar'));
  assert.ok(texto.endsWith('No quiero más: https://olu.test/baja/abc'));
});

test('Correo: revisión en palabras', () => {
  assert.deepEqual(revisarDiseno({ bloques: [] }), ['Agrega al menos un bloque.']);
  assert.deepEqual(revisarDiseno({ bloques: [{ tipo: 'BOTON', texto: 'Ir' }] }), ['Bloque 1 (Botón): Falta el enlace del botón.']);
  assert.match(revisarDiseno({ bloques: [{ tipo: 'TEXTO', texto: 'a' }, { tipo: 'BOTON', texto: 'Ir', url: 'ftp://x' }] })[0], /^Bloque 2 \(Botón\): El enlace debe empezar/);
  assert.match(revisarDiseno({ bloques: [{ tipo: 'IMAGEN', url: 'http://x.com/a.png' }] })[0], /https/);
  assert.match(revisarDiseno({ estilo: { principal: 'rojo' }, bloques: [] })[0], /#RRGGBB/);
  assert.deepEqual(revisarDiseno(d), []);
  assert.equal(leerDiseno('basura').bloques.length, 0);
});

test('Correo: contraste del botón y diseños para empezar', () => {
  assert.equal(textoSobre('#2f5d8a'), '#ffffff');
  assert.equal(textoSobre('#f5d547'), '#111111');
  assert.equal(escapar(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;');
  assert.equal(formatoEnLinea('a*b*c', '#000'), 'a*b*c', 'un asterisco dentro de una palabra no es cursiva');
  for (const i of INICIALES) assert.ok(i.diseno.bloques.length > 0, i.clave);
  // El anuncio trae el botón sin enlace a propósito: lo pide al guardar.
  assert.deepEqual(revisarDiseno(INICIALES.find((i) => i.clave === 'ANUNCIO')!.diseno), ['Bloque 3 (Botón): Falta el enlace del botón.']);
});
