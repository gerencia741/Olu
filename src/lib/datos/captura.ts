import 'server-only';
import { comoEmpresa, type Tx } from '../db.ts';
import { enEmpresa, puede, type Contexto } from '../contexto.ts';
import { auditar, definiciones, texto } from './comun.ts';
import { emitir } from './automatizaciones.ts';
import { contactoDesdeAfuera, empresaPorSlug, leerPersona, revisarEnvio } from './publico.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import {
  CAMPOS_BASE,
  CAMPOS_FORMULARIO,
  CAMPOS_INICIALES,
  COLOR,
  enlaceSeguro,
  LARGO_CAMPO,
  LARGOS,
  leerBloques,
  leerCampos,
  validarBloques,
  type Bloque,
  type CampoBase,
  type CampoFormulario,
} from '@/captura/reglas.ts';
import { esSlug, slugDesde } from '@/nucleo/agenda.ts';
import { leerValores, type DefCampo, type Valores } from '@/nucleo/campos.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

async function slugEmpresa(tx: Tx, empresaId: string): Promise<string> {
  return (await tx.empresa.findUnique({ where: { id: empresaId }, select: { slug: true } }))?.slug ?? '';
}

function etiquetasDe(v: string): string[] {
  return [...new Set(v.split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 10);
}

// --- Formularios: configuración ------------------------------------------------------

export async function listarFormularios(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [lista, slug] = await Promise.all([
      tx.formulario.findMany({ orderBy: { creadoEn: 'asc' }, include: { _count: { select: { envios: true } } } }),
      slugEmpresa(tx, ctx.empresaId),
    ]);
    return lista.map((f) => ({ id: f.id, nombre: f.nombre, activo: f.activo, envios: f._count.envios, ruta: `/f/${slug}/${f.slug}` }));
  });
}

/** Campos personalizados de contacto que se pueden pedir en un formulario. */
export async function camposDisponibles(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) =>
    (await definiciones(tx, 'CONTACTO')).map((d) => ({ clave: `campo.${d.clave}`, etiqueta: d.etiqueta, sensible: d.sensible })),
  );
}

export async function cargarFormulario(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const f = await tx.formulario.findUnique({ where: { id } });
    if (!f) return null;
    return { ...f, campos: leerCampos(f.campos), ruta: `/f/${await slugEmpresa(tx, ctx.empresaId)}/${f.slug}` };
  });
}

export async function guardarFormulario(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso.' };
  const nombre = texto(datos, 'nombre').slice(0, 120);
  if (!nombre) return { error: 'Ponle un nombre (es para ti, no se muestra).' };
  const slug = texto(datos, 'slug') || slugDesde(nombre);
  if (!esSlug(slug)) return { error: 'La dirección solo lleva minúsculas, números y guiones.' };
  const titulo = texto(datos, 'titulo').slice(0, 160) || nombre;
  const redirigirA = texto(datos, 'redirigirA');
  if (redirigirA && !enlaceSeguro(redirigirA)) return { error: 'La dirección a la que se va después debe empezar con https://.' };
  let campos: CampoFormulario[];
  try {
    const r = CAMPOS_FORMULARIO.safeParse(JSON.parse(texto(datos, 'campos')));
    if (!r.success) return { error: r.error.issues[0]?.message ?? 'Revisa los campos.' };
    campos = r.data;
  } catch {
    return { error: 'Revisa los campos.' };
  }

  return enEmpresa(ctx, async (tx) => {
    const defs = await definiciones(tx, 'CONTACTO');
    const falta = campos.find((c) => c.clave.startsWith('campo.') && !defs.some((d) => `campo.${d.clave}` === c.clave));
    if (falta) return { error: `El campo «${falta.etiqueta}» ya no existe en los contactos.` };
    const responsableId = texto(datos, 'responsableId') || null;
    if (responsableId && !(await tx.membresia.count({ where: { id: responsableId, activo: true } }))) {
      return { error: 'La persona elegida no existe o está inactiva.' };
    }
    const repetido = await tx.formulario.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
    if (repetido) return { error: 'Ya hay otro formulario con esa dirección.' };
    const data = {
      nombre,
      slug,
      titulo,
      descripcion: texto(datos, 'descripcion').slice(0, 1000) || null,
      campos,
      boton: texto(datos, 'boton').slice(0, 60) || 'Enviar',
      gracias: texto(datos, 'gracias').slice(0, 1000) || '¡Gracias! Te contactaremos pronto.',
      redirigirA: redirigirA || null,
      responsableId,
      etiquetas: etiquetasDe(texto(datos, 'etiquetas')),
      activo: texto(datos, 'activo') === '1',
    };
    if (id) {
      const r = await tx.formulario.updateMany({ where: { id }, data });
      if (!r.count) return { error: 'No existe.' };
      await auditar(ctx, tx, 'editar', 'Formulario', id, nombre);
      return { ok: 'Guardado.', id };
    }
    const f = await tx.formulario.create({ data: { ...data, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'crear', 'Formulario', f.id, nombre);
    return { ok: 'Creado.', id: f.id };
  });
}

export async function eliminarFormulario(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'CONFIGURAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const f = await tx.formulario.findUnique({ where: { id }, select: { nombre: true } });
    if (!f) return false;
    await tx.formulario.delete({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Formulario', id, f.nombre);
    return true;
  });
}

/** Últimos envíos con sus respuestas. Lo confidencial se recorta según el rol. */
export async function enviosDeFormulario(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const f = await tx.formulario.findUnique({ where: { id }, select: { campos: true } });
    if (!f) return [];
    const defs = await definiciones(tx, 'CONTACTO');
    const ocultas = new Set(puede(ctx, 'VER_SENSIBLES') ? [] : defs.filter((d) => d.sensible).map((d) => `campo.${d.clave}`));
    const campos = leerCampos(f.campos);
    const envios = await tx.envioFormulario.findMany({
      where: { formularioId: id },
      include: { contacto: { select: { id: true, nombres: true, apellidos: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
    return envios.map((e) => {
      const d = (e.datos && typeof e.datos === 'object' && !Array.isArray(e.datos) ? e.datos : {}) as Record<string, unknown>;
      return {
        id: e.id,
        creadoEn: e.creadoEn,
        contacto: e.contacto ? { id: e.contacto.id, nombre: `${e.contacto.nombres} ${e.contacto.apellidos}`.trim() } : null,
        respuestas: campos
          .filter((c) => d[c.clave] !== undefined && d[c.clave] !== null && d[c.clave] !== '')
          .map((c) => ({
            etiqueta: c.etiqueta,
            valor: ocultas.has(c.clave) ? '•••' : Array.isArray(d[c.clave]) ? (d[c.clave] as string[]).join(', ') : String(d[c.clave]),
          })),
      };
    });
  });
}

// --- Formularios: lo público ---------------------------------------------------------

export interface CampoPublico {
  clave: string;
  etiqueta: string;
  obligatorio: boolean;
  /** text | email | tel | textarea | number | date | select | checkbox | multiple | url */
  control: string;
  opciones: string[];
}

export interface FormularioPublico {
  id: string;
  empresaSlug: string;
  slug: string;
  titulo: string;
  descripcion: string | null;
  boton: string;
  campos: CampoPublico[];
}

const CONTROL: Record<string, string> = {
  TEXTO: 'text',
  TEXTO_LARGO: 'textarea',
  NUMERO: 'number',
  MONEDA: 'number',
  FECHA: 'date',
  SI_NO: 'checkbox',
  LISTA: 'select',
  MULTIPLE: 'multiple',
  EMAIL: 'email',
  TELEFONO: 'tel',
  URL: 'url',
};

async function aPublico(tx: Tx, f: { id: string; slug: string; titulo: string; descripcion: string | null; boton: string; campos: unknown }, empresaSlug: string): Promise<FormularioPublico> {
  const defs = await definiciones(tx, 'CONTACTO');
  const campos: CampoPublico[] = [];
  for (const c of leerCampos(f.campos)) {
    if (c.clave.startsWith('campo.')) {
      const d = defs.find((x) => `campo.${x.clave}` === c.clave);
      if (!d) continue;
      campos.push({ clave: c.clave, etiqueta: c.etiqueta, obligatorio: c.obligatorio, control: CONTROL[d.tipo] ?? 'text', opciones: d.opciones });
    } else {
      campos.push({ clave: c.clave, etiqueta: c.etiqueta, obligatorio: c.obligatorio, control: CAMPOS_BASE[c.clave as CampoBase].tipo, opciones: [] });
    }
  }
  return { id: f.id, empresaSlug, slug: f.slug, titulo: f.titulo, descripcion: f.descripcion, boton: f.boton, campos };
}

export async function formularioPublico(empresaSlug: string, slug: string) {
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return null;
  return comoEmpresa(empresa.id, async (tx) => {
    const f = await tx.formulario.findFirst({ where: { slug, activo: true } });
    return f ? { empresa: empresa.nombre, formulario: await aPublico(tx, f, empresaSlug) } : null;
  });
}

export type ResultadoEnvio = Estado & { redirigir?: string };

export async function enviarFormulario(empresaSlug: string, slug: string, paginaId: string | null, datos: FormData): Promise<ResultadoEnvio> {
  const filtro = await revisarEnvio(datos, `f:${empresaSlug}/${slug}`);
  if (filtro && 'error' in filtro) return filtro;
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return { error: 'Este formulario ya no existe.' };

  const eventos: Evento[] = [];
  const r = await comoEmpresa(empresa.id, async (tx): Promise<ResultadoEnvio> => {
    const f = await tx.formulario.findFirst({ where: { slug, activo: true } });
    if (!f) return { error: 'Este formulario ya no recibe respuestas.' };
    if (filtro && 'robot' in filtro) return { ok: f.gracias };
    const campos = leerCampos(f.campos);

    // Obligatorios y largos de los campos fijos.
    for (const c of campos.filter((x) => !x.clave.startsWith('campo.'))) {
      const v = String(datos.get(c.clave) ?? '').trim();
      if (c.obligatorio && !v) return { error: `Falta: ${c.etiqueta}.` };
      if (v.length > LARGOS[c.clave as CampoBase]) return { error: `${c.etiqueta}: es demasiado largo.` };
    }
    const leida = leerPersona(datos);
    if ('error' in leida) return leida;
    // Solo se toma lo que el formulario pide, aunque manden más.
    const pide = (k: string) => campos.some((c) => c.clave === k);
    const persona = {
      nombres: leida.nombres,
      apellidos: pide('apellidos') ? leida.apellidos : '',
      email: pide('email') ? leida.email : null,
      telefono: pide('telefono') ? leida.telefono : null,
    };
    if (!persona.email && !persona.telefono) return { error: 'Déjanos tu correo o tu teléfono para poder contactarte.' };

    // Campos personalizados: se validan con las reglas de cada campo; obligatorio, según el formulario.
    const defs = await definiciones(tx, 'CONTACTO');
    const pedidos: DefCampo[] = campos
      .filter((c) => c.clave.startsWith('campo.'))
      .flatMap((c) => {
        const d = defs.find((x) => `campo.${x.clave}` === c.clave);
        return d ? [{ ...d, etiqueta: c.etiqueta, obligatorio: c.obligatorio }] : [];
      });
    const entrada: Record<string, string | string[]> = {};
    for (const d of pedidos) {
      const todos = datos.getAll(`campo.${d.clave}`).map((v) => String(v).slice(0, LARGO_CAMPO));
      if (todos.length) entrada[d.clave] = todos.length > 1 || d.tipo === 'MULTIPLE' ? todos : todos[0];
    }
    const { valores, errores } = leerValores(pedidos, entrada);
    if (Object.keys(errores).length) return { error: `${Object.values(errores)[0]}.` };

    const mensaje = String(datos.get('mensaje') ?? '').trim().slice(0, LARGOS.mensaje);
    const responsableId =
      f.responsableId && (await tx.membresia.count({ where: { id: f.responsableId, activo: true } })) ? f.responsableId : null;
    const pagina = paginaId ? await tx.pagina.findUnique({ where: { id: paginaId }, select: { id: true, nombre: true } }) : null;

    const contacto = await contactoDesdeAfuera(
      tx,
      empresa.id,
      { ...persona, campos: valores, etiquetas: f.etiquetas },
      {
        responsableId,
        origen: `Formulario: ${f.nombre}`,
        detalle: [pagina ? `Desde la página «${pagina.nombre}».` : '', mensaje].filter(Boolean).join('\n'),
      },
    );
    const guardado: Record<string, unknown> = {
      nombres: persona.nombres,
      apellidos: persona.apellidos,
      email: persona.email,
      telefono: persona.telefono,
      mensaje,
    };
    for (const [k, v] of Object.entries(valores as Valores)) guardado[`campo.${k}`] = v;
    await tx.envioFormulario.create({
      data: {
        empresaId: empresa.id,
        formularioId: f.id,
        contactoId: contacto.id,
        paginaId: pagina?.id ?? null,
        datos: Object.fromEntries(
          Object.entries(guardado).filter(([k, v]) => campos.some((c) => c.clave === k) && v !== null && v !== ''),
        ) as object,
      },
    });
    if (contacto.nuevo) eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: contacto.id, origen: `Formulario: ${f.nombre}` });
    eventos.push({ tipo: 'FORMULARIO_ENVIADO', contactoId: contacto.id, formularioId: f.id });
    return { ok: f.gracias, redirigir: f.redirigirA ?? undefined };
  });
  await emitir(empresa.id, eventos);
  return r;
}

// --- Páginas de captura ----------------------------------------------------------------

export async function listarPaginas(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [lista, slug, envios] = await Promise.all([
      tx.pagina.findMany({ orderBy: { creadoEn: 'asc' } }),
      slugEmpresa(tx, ctx.empresaId),
      tx.envioFormulario.groupBy({ by: ['paginaId'], where: { paginaId: { not: null } }, _count: { _all: true } }),
    ]);
    return lista.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      publicada: p.publicada,
      visitas: p.visitas,
      envios: envios.find((e) => e.paginaId === p.id)?._count._all ?? 0,
      ruta: `/p/${slug}/${p.slug}`,
    }));
  });
}

export async function opcionesPagina(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => ({
    formularios: await tx.formulario.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
    calendarios: await tx.calendario.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
  }));
}

export async function cargarPagina(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.pagina.findUnique({ where: { id } });
    if (!p) return null;
    return { ...p, bloques: leerBloques(p.bloques), ruta: `/p/${await slugEmpresa(tx, ctx.empresaId)}/${p.slug}` };
  });
}

export const BLOQUES_INICIALES: Bloque[] = [
  { tipo: 'ENCABEZADO', titulo: 'Un título que diga qué ganas', subtitulo: 'Una frase que explique a quién ayudas y cómo.', imagen: '' },
  { tipo: 'LISTA', titulo: 'Por qué con nosotros', items: ['Primer beneficio', 'Segundo beneficio', 'Tercer beneficio'] },
];

export async function guardarPagina(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  if (!puede(ctx, 'CONFIGURAR')) return { error: 'No tienes permiso.' };
  const nombre = texto(datos, 'nombre').slice(0, 120);
  if (!nombre) return { error: 'Ponle un nombre.' };
  const slug = texto(datos, 'slug') || slugDesde(nombre);
  if (!esSlug(slug)) return { error: 'La dirección solo lleva minúsculas, números y guiones.' };
  const color = texto(datos, 'color');
  if (!COLOR.safeParse(color).success) return { error: 'Elige un color.' };
  let bloques: Bloque[];
  try {
    const r = validarBloques(JSON.parse(texto(datos, 'bloques')));
    if (!r.ok) return { error: r.error };
    bloques = r.bloques;
  } catch {
    return { error: 'Revisa los bloques.' };
  }

  return enEmpresa(ctx, async (tx) => {
    const forms = new Set(bloques.flatMap((b) => (b.tipo === 'FORMULARIO' ? [b.formularioId] : [])));
    const cals = new Set(bloques.flatMap((b) => (b.tipo === 'RESERVA' ? [b.calendarioId] : [])));
    if ((await tx.formulario.count({ where: { id: { in: [...forms] } } })) !== forms.size) return { error: 'Uno de los formularios elegidos no existe.' };
    if ((await tx.calendario.count({ where: { id: { in: [...cals] } } })) !== cals.size) return { error: 'Uno de los calendarios elegidos no existe.' };
    const repetido = await tx.pagina.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
    if (repetido) return { error: 'Ya hay otra página con esa dirección.' };
    const data = { nombre, slug, titulo: texto(datos, 'titulo').slice(0, 160) || nombre, color, bloques: bloques as object };
    if (id) {
      const r = await tx.pagina.updateMany({ where: { id }, data });
      if (!r.count) return { error: 'No existe.' };
      await auditar(ctx, tx, 'editar', 'Pagina', id, nombre);
      return { ok: 'Guardada.', id };
    }
    const p = await tx.pagina.create({ data: { ...data, empresaId: ctx.empresaId }, select: { id: true } });
    await auditar(ctx, tx, 'crear', 'Pagina', p.id, nombre);
    return { ok: 'Creada.', id: p.id };
  });
}

export async function publicarPagina(ctx: Contexto, id: string, publicada: boolean): Promise<boolean> {
  if (!puede(ctx, 'CONFIGURAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.pagina.updateMany({ where: { id }, data: { publicada } });
    if (r.count) await auditar(ctx, tx, publicada ? 'publicar' : 'despublicar', 'Pagina', id);
    return r.count === 1;
  });
}

export async function eliminarPagina(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'CONFIGURAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.pagina.findUnique({ where: { id }, select: { nombre: true } });
    if (!p) return false;
    await tx.pagina.delete({ where: { id } });
    await auditar(ctx, tx, 'eliminar', 'Pagina', id, p.nombre);
    return true;
  });
}

/** Un bloque listo para pintar: los de formulario y reserva traen lo que necesitan. */
export type BloqueListo =
  | Exclude<Bloque, { tipo: 'FORMULARIO' } | { tipo: 'RESERVA' }>
  | { tipo: 'FORMULARIO'; formulario: FormularioPublico | null }
  | { tipo: 'RESERVA'; texto: string; nombre: string; ruta: string | null };

export interface PaginaLista {
  id: string;
  titulo: string;
  color: string;
  empresa: string;
  bloques: BloqueListo[];
}

async function prepararBloques(tx: Tx, bloques: Bloque[], empresaSlug: string): Promise<BloqueListo[]> {
  const salida: BloqueListo[] = [];
  for (const b of bloques) {
    if (b.tipo === 'FORMULARIO') {
      const f = await tx.formulario.findFirst({ where: { id: b.formularioId, activo: true } });
      salida.push({ tipo: 'FORMULARIO', formulario: f ? await aPublico(tx, f, empresaSlug) : null });
    } else if (b.tipo === 'RESERVA') {
      const c = await tx.calendario.findFirst({ where: { id: b.calendarioId }, select: { nombre: true, slug: true, activo: true } });
      salida.push({ tipo: 'RESERVA', texto: b.texto, nombre: c?.nombre ?? '', ruta: c?.activo ? `/r/${empresaSlug}/${c.slug}` : null });
    } else {
      salida.push(b);
    }
  }
  return salida;
}

/** Página publicada, para la dirección pública. Cuenta la visita. */
export async function paginaPublica(empresaSlug: string, slug: string, contar: boolean): Promise<PaginaLista | null> {
  const empresa = await empresaPorSlug(empresaSlug);
  if (!empresa) return null;
  return comoEmpresa(empresa.id, async (tx) => {
    const p = await tx.pagina.findFirst({ where: { slug, publicada: true } });
    if (!p) return null;
    if (contar) await tx.pagina.update({ where: { id: p.id }, data: { visitas: { increment: 1 } } });
    return { id: p.id, titulo: p.titulo, color: p.color, empresa: empresa.nombre, bloques: await prepararBloques(tx, leerBloques(p.bloques), empresaSlug) };
  });
}

/** Vista previa desde el panel, publicada o no. No cuenta visitas. */
export async function vistaPreviaPagina(ctx: Contexto, id: string): Promise<PaginaLista | null> {
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.pagina.findUnique({ where: { id } });
    if (!p) return null;
    const slug = await slugEmpresa(tx, ctx.empresaId);
    return { id: p.id, titulo: p.titulo, color: p.color, empresa: ctx.empresa.nombre, bloques: await prepararBloques(tx, leerBloques(p.bloques), slug) };
  });
}

export { CAMPOS_INICIALES };
