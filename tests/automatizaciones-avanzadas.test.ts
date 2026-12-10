import test from 'node:test';
import assert from 'node:assert/strict';
import { coincide, compilar, evaluarCondicion, ocurrenciaDeFecha, PROGRAMA, validar, type DatosCondicion } from '../src/automatizaciones/reglas.ts';
import { firmaValida, firmar, ipPrivada, leerAviso } from '../src/automatizaciones/webhook.ts';

const base = { nombre: 'Prueba', disparador: 'CONTACTO_CREADO', filtro: {}, unaVezPorContacto: true };
const cond = { etiqueta: '', valor: '', campo: '', operador: 'IGUAL' as const };

test('las ramas se aplanan en saltos que siempre van hacia adelante', () => {
  const v = validar({
    ...base,
    pasos: [
      {
        tipo: 'SI', si: 'TIENE_CORREO', ...cond,
        entonces: [{ tipo: 'NOTA', texto: 'sí' }],
        siNo: [{ tipo: 'SI', si: 'TIENE_TELEFONO', ...cond, entonces: [{ tipo: 'NOTA', texto: 'tel' }], siNo: [] }, { tipo: 'TERMINAR' }],
      },
      { tipo: 'NOTA', texto: 'fin' },
    ],
  });
  assert.ok(v.ok);
  const prog = compilar(v.valor.pasos);
  assert.deepEqual(
    prog.map((p) => ('destino' in p ? `${p.tipo}>${p.destino}` : p.tipo)),
    ['_SI>3', 'NOTA', '_SALTAR>6', '_SI>5', 'NOTA', 'TERMINAR', 'NOTA'],
  );
  prog.forEach((p, i) => 'destino' in p && assert.ok(p.destino > i));
  assert.ok(PROGRAMA.safeParse(prog).success);
  // Una rama "sí" sin "si no" salta directo a lo que sigue.
  const simple = compilar([{ tipo: 'SI', si: 'TIENE_CORREO', ...cond, entonces: [{ tipo: 'NOTA', texto: 'a' }], siNo: [] }]);
  assert.deepEqual(simple.map((p) => p.tipo), ['_SI', 'NOTA']);
  assert.equal((simple[0] as { destino: number }).destino, 2);
});

test('los errores dentro de una rama dicen dónde están', () => {
  const r = validar({
    ...base,
    pasos: [{ tipo: 'SI', si: 'TIENE_CORREO', ...cond, entonces: [], siNo: [{ tipo: 'ENVIAR_MENSAJE', canalId: 'c', texto: '' }] }],
  });
  assert.deepEqual(r, { ok: false, error: 'Paso 1 › «si no» › paso 1: Escribe el mensaje o una plantilla.' });
  const campo = validar({ ...base, pasos: [{ tipo: 'CONDICION', si: 'CAMPO', ...cond, campo: 'plan', operador: 'IGUAL' }] });
  assert.deepEqual(campo, { ok: false, error: 'Paso 1: Escribe el valor a comparar.' });
  const webhook = validar({ ...base, pasos: [{ tipo: 'WEBHOOK', url: 'javascript:alert(1)' }] });
  assert.equal(webhook.ok, false);
  // Las automatizaciones guardadas antes (CONDICION sin los campos nuevos) siguen siendo válidas.
  assert.ok(validar({ ...base, pasos: [{ tipo: 'CONDICION', si: 'NO_RESPONDIO', etiqueta: '' }] }).ok);
});

test('condiciones sobre etiquetas, datos, origen y campos', () => {
  const d: DatosCondicion = {
    etiquetas: ['Cliente VIP'], propietarioId: null, email: 'a@b.c', telefono: '', origen: 'Facebook Ads',
    campos: { plan: 'Oro', hijos: '3', renovacion: '2027-05-01', intereses: ['Vida', 'Salud'] },
    respondio: false, oportunidadAbierta: true,
  };
  const c = (x: object) => evaluarCondicion({ ...cond, si: 'CAMPO', ...x } as never, d);
  assert.ok(evaluarCondicion({ ...cond, si: 'TIENE_ETIQUETA', etiqueta: 'cliente vip' }, d));
  assert.ok(evaluarCondicion({ ...cond, si: 'TIENE_CORREO' }, d));
  assert.ok(!evaluarCondicion({ ...cond, si: 'TIENE_TELEFONO' }, d));
  assert.ok(evaluarCondicion({ ...cond, si: 'ORIGEN_CONTIENE', valor: 'facebook' }, d));
  assert.ok(evaluarCondicion({ ...cond, si: 'NO_RESPONDIO' }, d));
  assert.ok(evaluarCondicion({ ...cond, si: 'SIN_RESPONSABLE' }, d));
  assert.ok(evaluarCondicion({ ...cond, si: 'OPORTUNIDAD_ABIERTA' }, d));
  assert.ok(c({ campo: 'plan', operador: 'IGUAL', valor: 'oro' }));
  assert.ok(c({ campo: 'plan', operador: 'DISTINTO', valor: 'Plata' }));
  assert.ok(c({ campo: 'hijos', operador: 'MAYOR', valor: '2' }));
  assert.ok(!c({ campo: 'hijos', operador: 'MAYOR', valor: '10' }));
  assert.ok(c({ campo: 'renovacion', operador: 'MENOR', valor: '2027-12-31' }));
  assert.ok(c({ campo: 'intereses', operador: 'IGUAL', valor: 'salud' }));
  assert.ok(c({ campo: 'nada', operador: 'VACIO' }));
  assert.ok(!c({ campo: 'plan', operador: 'VACIO' }));
});

test('fechas del contacto: antes, el día, después, cada año y 29 de febrero', () => {
  const anual = { momento: 'DIA' as const, dias: 0, anual: true };
  assert.equal(ocurrenciaDeFecha('1990-03-07', '2027-03-07', anual), '2027-03-07');
  assert.equal(ocurrenciaDeFecha('1990-03-07', '2027-03-06', anual), null);
  assert.equal(ocurrenciaDeFecha('1990-03-07', '2027-03-04', { ...anual, momento: 'ANTES', dias: 3 }), '2027-03-07');
  assert.equal(ocurrenciaDeFecha('1990-03-07', '2027-03-10', { ...anual, momento: 'DESPUES', dias: 3 }), '2027-03-07');
  assert.equal(ocurrenciaDeFecha('2000-02-29', '2027-02-28', anual), '2027-02-28');
  assert.equal(ocurrenciaDeFecha('2000-02-29', '2028-02-28', anual), null);
  assert.equal(ocurrenciaDeFecha('2000-02-29', '2028-02-29', anual), '2028-02-29');
  // Una sola vez: solo esa fecha exacta.
  assert.equal(ocurrenciaDeFecha('2027-06-30', '2027-06-01', { momento: 'ANTES', dias: 29, anual: false }), '2027-06-30');
  assert.equal(ocurrenciaDeFecha('2026-06-30', '2027-06-30', { momento: 'DIA', dias: 0, anual: false }), null);
  // Una fecha futura no "cumple años" antes de ocurrir.
  assert.equal(ocurrenciaDeFecha('2030-03-07', '2027-03-07', anual), null);
  assert.equal(ocurrenciaDeFecha('basura', '2027-03-07', anual), null);
});

test('disparadores nuevos: etiqueta, webhook y por tiempo', () => {
  assert.ok(coincide('ETIQUETA_AGREGADA', { etiqueta: 'Interesado' }, { tipo: 'ETIQUETA_AGREGADA', contactoId: 'c', etiqueta: 'interesado' }));
  assert.ok(!coincide('ETIQUETA_AGREGADA', { etiqueta: 'vip' }, { tipo: 'ETIQUETA_AGREGADA', contactoId: 'c', etiqueta: 'interesado' }));
  const tok = 'a'.repeat(24);
  assert.ok(coincide('WEBHOOK_RECIBIDO', { token: tok }, { tipo: 'WEBHOOK_RECIBIDO', contactoId: 'c', token: tok }));
  assert.ok(!coincide('WEBHOOK_RECIBIDO', { token: '' }, { tipo: 'WEBHOOK_RECIBIDO', contactoId: 'c', token: '' }));
  const e = { tipo: 'SIN_ACTIVIDAD', contactoId: 'c', automatizacionId: 'a1', clave: 'x' } as const;
  assert.ok(coincide('SIN_ACTIVIDAD', { dias: 30 }, e, 'a1'));
  assert.ok(!coincide('SIN_ACTIVIDAD', { dias: 30 }, e, 'a2'));
  assert.equal(validar({ ...base, disparador: 'FECHA_CONTACTO', filtro: { campo: 'cumple' }, pasos: [{ tipo: 'NOTA', texto: 'x' }] }).ok, true);
  assert.equal(validar({ ...base, disparador: 'SIN_ACTIVIDAD', filtro: { dias: 0 }, pasos: [{ tipo: 'NOTA', texto: 'x' }] }).ok, false);
});

test('webhooks: nunca a la red interna, firma verificable y avisos flexibles', () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.20.1.1', '192.168.1.10', '169.254.169.254', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '100.64.0.1']) {
    assert.ok(ipPrivada(ip), ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) assert.ok(!ipPrivada(ip), ip);
  const f = firmar('secreto', '{"a":1}');
  assert.match(f, /^sha256=[0-9a-f]{64}$/);
  assert.ok(firmaValida('secreto', '{"a":1}', f));
  assert.ok(!firmaValida('otro', '{"a":1}', f));
  const a = leerAviso({ data: { first_name: 'Ana', last_name: 'Pérez', email: 'ANA@X.COM', phone: '+593 99', tags: 'feria, vip', plan: 'Oro' } }, ['plan']);
  assert.deepEqual(a, { nombres: 'Ana', apellidos: 'Pérez', email: 'ana@x.com', telefono: '+593 99', origen: '', etiquetas: ['feria', 'vip'], campos: { plan: 'Oro' } });
  assert.equal(leerAviso({ name: 'Luis Mora Vera' }, []).apellidos, 'Mora Vera');
  assert.deepEqual(leerAviso('basura', []).etiquetas, []);
});
