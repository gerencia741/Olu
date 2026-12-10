// Webhook de entrada: otra aplicación (Zapier, Make, un formulario externo, un
// sistema propio) avisa de un contacto. Se crea o se completa y arranca la
// automatización dueña de esta dirección secreta.
//
//   POST /api/webhooks/<token>   {"nombre":"Ana","email":"ana@x.com","telefono":"+593...","etiquetas":["feria"]}

import { automatizacionPorToken, emitir } from '@/lib/datos/automatizaciones.ts';
import { comoEmpresa } from '@/lib/db.ts';
import { empresaAlDia } from '@/lib/datos/suscripcion.ts';
import { definiciones } from '@/lib/datos/comun.ts';
import { buscarContacto } from '@/lib/datos/conversaciones.ts';
import { registrarEvento } from '@/lib/datos/actividades.ts';
import { leerAviso } from '@/automatizaciones/webhook.ts';
import { esCorreo } from '@/canales/comun.ts';
import { leerValores } from '@/nucleo/campos.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';

export const dynamic = 'force-dynamic';

const MAXIMO_BYTES = 64 * 1024;
const POR_MINUTO = 120;
const ventanas = new Map<string, { desde: number; n: number }>();

function demasiados(token: string): boolean {
  const ahora = Date.now();
  const v = ventanas.get(token);
  if (!v || ahora - v.desde > 60_000) {
    ventanas.set(token, { desde: ahora, n: 1 });
    if (ventanas.size > 5000) ventanas.clear();
    return false;
  }
  return ++v.n > POR_MINUTO;
}

const respuesta = (estado: number, cuerpo: object) => Response.json(cuerpo, { status: estado, headers: { 'Cache-Control': 'no-store' } });

export async function POST(pedido: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await automatizacionPorToken(token);
  if (!a) return respuesta(404, { ok: false, error: 'Dirección desconocida o automatización pausada.' });
  if (demasiados(token)) return respuesta(429, { ok: false, error: 'Demasiados avisos por minuto.' });

  const largo = Number(pedido.headers.get('content-length') ?? 0);
  if (largo > MAXIMO_BYTES) return respuesta(413, { ok: false, error: 'El aviso es demasiado grande.' });
  const texto = await pedido.text();
  if (texto.length > MAXIMO_BYTES) return respuesta(413, { ok: false, error: 'El aviso es demasiado grande.' });
  let cuerpo: unknown;
  const tipo = pedido.headers.get('content-type') ?? '';
  try {
    cuerpo = tipo.includes('application/x-www-form-urlencoded') ? Object.fromEntries(new URLSearchParams(texto)) : JSON.parse(texto || '{}');
  } catch {
    return respuesta(400, { ok: false, error: 'El cuerpo debe ser JSON.' });
  }

  const r = await comoEmpresa(a.empresaId, async (tx) => {
    if (!(await empresaAlDia(tx)).automatizaciones) return { error: 'La cuenta no tiene automatizaciones activas.' } as const;
    const defs = (await definiciones(tx, 'CONTACTO')).map((d) => ({ ...d, obligatorio: false }));
    const d = leerAviso(cuerpo, defs.map((x) => x.clave));
    if (d.email && !esCorreo(d.email)) return { error: 'El correo no es válido.' } as const;
    if (!d.email && !d.telefono && !d.nombres) return { error: 'Falta el nombre, el correo o el teléfono.' } as const;
    const { valores } = leerValores(defs, d.campos);

    const existente = (d.email && (await buscarContacto(tx, d.email))) || (d.telefono && (await buscarContacto(tx, d.telefono))) || null;
    const eventos: Evento[] = [];
    let contactoId: string;
    if (existente) {
      const c = await tx.contacto.findUnique({ where: { id: existente } });
      if (!c) return { error: 'No se pudo leer el contacto.' } as const;
      // Se completa lo que falta; lo que ya tenía no se pisa.
      const nuevas = d.etiquetas.filter((e) => !c.etiquetas.some((x) => x.toLowerCase() === e.toLowerCase()));
      await tx.contacto.update({
        where: { id: c.id },
        data: {
          apellidos: c.apellidos || d.apellidos,
          email: c.email || d.email || null,
          telefono: c.telefono || d.telefono || null,
          origen: c.origen || d.origen || null,
          etiquetas: [...c.etiquetas, ...nuevas],
          campos: { ...valores, ...((c.campos && typeof c.campos === 'object' ? c.campos : {}) as object) },
        },
      });
      for (const e of nuevas) eventos.push({ tipo: 'ETIQUETA_AGREGADA', contactoId: c.id, etiqueta: e });
      contactoId = c.id;
    } else {
      const c = await tx.contacto.create({
        data: {
          empresaId: a.empresaId,
          nombres: d.nombres || d.email.split('@')[0] || d.telefono,
          apellidos: d.apellidos,
          email: d.email || null,
          telefono: d.telefono || null,
          origen: d.origen || 'Webhook',
          etiquetas: [...new Set(d.etiquetas)],
          campos: valores,
        },
        select: { id: true, origen: true },
      });
      eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: c.id, origen: c.origen });
      contactoId = c.id;
    }
    await registrarEvento({ empresaId: a.empresaId, membresiaId: null }, tx, {
      contactoId,
      titulo: 'Llegó un aviso de otra app',
      detalle: `Webhook de «${a.nombre}»`,
    });
    eventos.push({ tipo: 'WEBHOOK_RECIBIDO', contactoId, token });
    return { contactoId, nuevo: !existente, eventos };
  });
  if ('error' in r) return respuesta(422, { ok: false, error: r.error });
  await emitir(a.empresaId, r.eventos);
  return respuesta(200, { ok: true, contactoId: r.contactoId, nuevo: r.nuevo });
}
