import 'server-only';
import { comoEmpresa, type Tx } from '../db.ts';
import { enEmpresa, puede, type Contexto } from '../contexto.ts';
import { auditar, definiciones, texto } from './comun.ts';
import { emitir } from './automatizaciones.ts';
import { contactoDesdeAfuera, empresaPorSlug, leerPersona, revisarEnvio } from './publico.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import {
  leerPreguntas,
  leerResultados,
  mostrarValor,
  rangoPuntaje,
  resultadoPara,
  resumirRespuestas,
  revisarRespuestas,
  validarEncuesta,
  type Pregunta,
  type Respuestas,
  type Resultado,
} from '@/encuestas/reglas.ts';
import { esSlug, slugDesde } from '@/nucleo/agenda.ts';
import { leerValores, type DefCampo } from '@/nucleo/campos.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

async function slugEmpresa(tx: Tx, empresaId: string): Promise<string> {
  return (await tx.empresa.findUnique({ where: { id: empresaId }, select: { slug: true } }))?.slug ?? '';
}

function etiquetasDe(v: string): string[] {
  return [...new Set(v.split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 10);
}

const comoObjeto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

// --- Configuración ---------------------------------------------------------------------

export async function listarEncuestas(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [lista, slug] = await Promise.all([
      tx.encuesta.findMany({ orderBy: { creadoEn: 'asc' }, include: { _count: { select: { respuestas: true } } } }),
      slugEmpresa(tx, ctx.empresaId),
    ]);
    return lista.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      activo: e.activo,
      preguntas: leerPreguntas(e.preguntas).length,
      respuestas: e._count.respuestas,
      ruta: `/e/${slug}/${e.slug}`,
    }));
  });
}

export async function cargarEncuesta(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const e = await tx.encuesta.findUnique({ where: { id } });
    if (!e) return null;
    return { ...e, preguntas: leerPreguntas(e.preguntas), resultados: leerResultados(e.resultados), ruta: `/e/${await slugEmpresa(tx, ctx.empresaId)}/${e.slug}` };
  });
}

export async function guardarEncuesta(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso.' };
  const nombre = texto(datos, 'nombre').slice(0, 120);
  if (!nombre) return { error: 'Ponle un nombre (es para ti, no se muestra).' };
  const slug = texto(datos, 'slug') || slugDesde(nombre);
  if (!esSlug(slug)) return { error: 'La dirección solo lleva minúsculas, números y guiones.' };
  let v: ReturnType<typeof validarEncuesta>;
  try {
    v = validarEncuesta(JSON.parse(texto(datos, 'preguntas') || '[]'), JSON.parse(texto(datos, 'resultados') || '[]'));
  } catch {
    return { error: 'Revisa las preguntas.' };
  }
  if (!v.ok) return { error: v.error };
  const { preguntas, resultados } = v;
  const pedirDatos = texto(datos, 'pedirDatos') === '1';
  if (!pedirDatos && preguntas.some((p) => p.guardarEn)) {
    return { error: 'Para guardar respuestas en la ficha del contacto, la encuesta tiene que pedir los datos de la persona.' };
  }

  return enEmpresa(ctx, async (tx) => {
    const defs = await definiciones(tx, 'CONTACTO');
    const falta = preguntas.find((p) => p.guardarEn && !defs.some((d) => `campo.${d.clave}` === p.guardarEn));
    if (falta) return { error: `«${falta.titulo}» guarda en un campo que ya no existe en los contactos.` };
    const responsableId = texto(datos, 'responsableId') || null;
    if (responsableId && !(await tx.membresia.count({ where: { id: responsableId, activo: true } }))) {
      return { error: 'La persona elegida no existe o está inactiva.' };
    }
    const repetida = await tx.encuesta.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
    if (repetida) return { error: 'Ya hay otra encuesta con esa dirección.' };
    const data = {
      nombre,
      slug,
      titulo: texto(datos, 'titulo').slice(0, 160) || nombre,
      descripcion: texto(datos, 'descripcion').slice(0, 1000) || null,
      preguntas,
      resultados,
      pedirDatos,
      gracias: texto(datos, 'gracias').slice(0, 1000) || '¡Gracias por responder!',
      responsableId,
      etiquetas: etiquetasDe(texto(datos, 'etiquetas')),
      activo: texto(datos, 'activo') === '1',
    };
    if (id) {
      const r = await tx.encuesta.updateMany({ where: { id }, data });
      if (!r.count) return { error: 'No existe.' };
      await auditar(ctx, tx, 'editar', 'Encuesta', id, nombre);
      return { ok: 'Guardado.', id };
    }
    const e = await tx.encuesta.create({ data: { ...data, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'crear', 'Encuesta', e.id, nombre);
    return { ok: 'Creada.', id: e.id };
  });
}

export async function eliminarEncuesta(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'CONFIGURAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const e = await tx.encuesta.findUnique({ where: { id }, select: { nombre: true } });
    if (!e) return false;
    await tx.encuesta.delete({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Encuesta', id, e.nombre);
    return true;
  });
}

/** Resumen por pregunta y últimas respuestas. Lo que va a campos sensibles se tapa según el rol. */
export async function resultadosEncuesta(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const e = await tx.encuesta.findUnique({ where: { id }, select: { preguntas: true, resultados: true } });
    if (!e) return null;
    const preguntas = leerPreguntas(e.preguntas);
    const defs = await definiciones(tx, 'CONTACTO');
    const ver = puede(ctx, 'VER_SENSIBLES');
    const tapadas = new Set(
      ver ? [] : preguntas.filter((p) => p.guardarEn && defs.some((d) => d.sensible && `campo.${d.clave}` === p.guardarEn)).map((p) => p.id),
    );
    const filas = await tx.respuestaEncuesta.findMany({
      where: { encuestaId: id },
      include: { contacto: { select: { id: true, nombres: true, apellidos: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 500,
    });
    const total = await tx.respuestaEncuesta.count({ where: { encuestaId: id } });
    const respuestas = filas.map((f) => comoObjeto(f.respuestas) as Respuestas);
    const visibles = preguntas.filter((p) => !tapadas.has(p.id));
    const puntajes = filas.map((f) => f.puntaje);
    return {
      total,
      promedioPuntaje: puntajes.length ? Math.round((puntajes.reduce((a, b) => a + b, 0) / puntajes.length) * 10) / 10 : null,
      porResultado: leerResultados(e.resultados).map((r) => ({ titulo: r.titulo, veces: filas.filter((f) => f.resultado === r.titulo).length })),
      resumen: resumirRespuestas(visibles, respuestas),
      ultimas: filas.slice(0, 50).map((f, i) => ({
        id: f.id,
        creadoEn: f.creadoEn,
        puntaje: f.puntaje,
        resultado: f.resultado,
        contacto: f.contacto ? { id: f.contacto.id, nombre: `${f.contacto.nombres} ${f.contacto.apellidos}`.trim() } : null,
        respuestas: preguntas
          .filter((p) => respuestas[i][p.id] !== undefined)
          .map((p) => ({ titulo: p.titulo, valor: tapadas.has(p.id) ? '•••' : mostrarValor(respuestas[i][p.id]) })),
      })),
      hayPuntaje: rangoPuntaje(preguntas).max !== 0 || rangoPuntaje(preguntas).min !== 0,
    };
  });
}

// --- Lo público --------------------------------------------------------------------------

export interface EncuestaPublica {
  empresa: string;
  empresaSlug: string;
  slug: string;
  titulo: string;
  descripcion: string | null;
  preguntas: Pregunta[];
  pedirDatos: boolean;
}

export async function encuestaPublica(empresaSlug: string, slug: string): Promise<EncuestaPublica | null> {
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return null;
  return comoEmpresa(empresa.id, async (tx) => {
    const e = await tx.encuesta.findFirst({ where: { slug, activo: true } });
    if (!e) return null;
    const preguntas = leerPreguntas(e.preguntas);
    if (!preguntas.length) return null;
    // Al público no le hace falta saber dónde se guarda cada respuesta ni cuánto vale.
    return {
      empresa: empresa.nombre,
      empresaSlug,
      slug: e.slug,
      titulo: e.titulo,
      descripcion: e.descripcion,
      preguntas: preguntas.map((p) => ({ ...p, guardarEn: '', opciones: p.opciones.map((o) => ({ ...o, puntos: 0 })) })),
      pedirDatos: e.pedirDatos,
    };
  });
}

export type ResultadoEncuesta = Estado & { resultado?: { titulo: string; texto: string } | null };

export async function enviarEncuesta(empresaSlug: string, slug: string, datos: FormData): Promise<ResultadoEncuesta> {
  const filtro = await revisarEnvio(datos, `e:${empresaSlug}/${slug}`);
  if (filtro && 'error' in filtro) return filtro;
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return { error: 'Esta encuesta ya no existe.' };

  let entrada: Record<string, unknown>;
  try {
    entrada = comoObjeto(JSON.parse(String(datos.get('respuestas') ?? '{}')));
  } catch {
    return { error: 'No se pudieron leer tus respuestas. Recarga la página.' };
  }

  const eventos: Evento[] = [];
  const r = await comoEmpresa(empresa.id, async (tx): Promise<ResultadoEncuesta> => {
    const e = await tx.encuesta.findFirst({ where: { slug, activo: true } });
    if (!e) return { error: 'Esta encuesta ya no recibe respuestas.' };
    const preguntas = leerPreguntas(e.preguntas);
    const revisadas = revisarRespuestas(preguntas, entrada);
    if (!revisadas.ok) return { error: revisadas.error };
    const resultado: Resultado | null = resultadoPara(leerResultados(e.resultados), revisadas.puntaje);
    const final = { ok: e.gracias, resultado: resultado ? { titulo: resultado.titulo, texto: resultado.texto } : null };
    if (filtro && 'robot' in filtro) return final;

    let contactoId: string | null = null;
    if (e.pedirDatos) {
      const persona = leerPersona(datos);
      if ('error' in persona) return persona;
      if (!persona.email && !persona.telefono) return { error: 'Déjanos tu correo o tu teléfono.' };

      // Respuestas que van a la ficha: se validan con las reglas de cada campo; lo que no encaja se omite.
      const defs = await definiciones(tx, 'CONTACTO');
      const pedidos: DefCampo[] = [];
      const valoresCampo: Record<string, string | string[]> = {};
      for (const p of preguntas) {
        const v = revisadas.respuestas[p.id];
        const d = p.guardarEn ? defs.find((x) => `campo.${x.clave}` === p.guardarEn) : undefined;
        if (!d || v === undefined) continue;
        pedidos.push({ ...d, obligatorio: false });
        valoresCampo[d.clave] = Array.isArray(v) ? v : String(v);
      }
      const { valores, errores } = leerValores(pedidos, valoresCampo);
      for (const k of Object.keys(errores)) delete valores[k];

      const responsableId = e.responsableId && (await tx.membresia.count({ where: { id: e.responsableId, activo: true } })) ? e.responsableId : null;
      const etiquetas = [...e.etiquetas, ...(resultado?.etiqueta ? [resultado.etiqueta] : [])];
      const resumen = preguntas
        .filter((p) => revisadas.respuestas[p.id] !== undefined)
        .map((p) => `${p.titulo}: ${mostrarValor(revisadas.respuestas[p.id])}`)
        .join('\n');
      const c = await contactoDesdeAfuera(
        tx,
        empresa.id,
        { ...persona, campos: valores, etiquetas },
        {
          responsableId,
          origen: `Encuesta: ${e.nombre}`,
          detalle: [resultado ? `Resultado: ${resultado.titulo} (${revisadas.puntaje} puntos).` : '', resumen].filter(Boolean).join('\n').slice(0, 4000),
        },
      );
      contactoId = c.id;
      if (c.nuevo) eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: c.id, origen: `Encuesta: ${e.nombre}` });
      eventos.push({ tipo: 'ENCUESTA_RESPONDIDA', contactoId: c.id, encuestaId: e.id, puntaje: revisadas.puntaje });
    }

    await tx.respuestaEncuesta.create({
      data: {
        empresaId: empresa.id,
        encuestaId: e.id,
        contactoId,
        respuestas: revisadas.respuestas,
        puntaje: revisadas.puntaje,
        resultado: resultado?.titulo ?? null,
      },
    });
    return final;
  });
  if (eventos.length) await emitir(empresa.id, eventos);
  return r;
}
