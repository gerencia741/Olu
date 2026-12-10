import 'server-only';
import { comoEmpresa, type Tx } from '../db.ts';
import { enEmpresa, puede, tieneAutomatizaciones, type Contexto } from '../contexto.ts';
import { auditar, texto } from './comun.ts';
import { descifrar } from '@/canales/cifrado.ts';
import { enviarCorreo, type CredencialesCorreo } from '@/canales/correo.ts';
import { DISENO, INICIALES, leerDiseno, renderizar, revisarDiseno, type Diseno, type Pie } from '@/correo/diseno.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Plantillas de correo con diseño. Las arma quien maneja campañas; las usan
// las campañas de correo y el paso «Enviar mensaje» de las automatizaciones.

export function urlPublica(): string {
  return (process.env.URL_PUBLICA ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '');
}

function sinPermiso(ctx: Contexto): string | null {
  if (!puede(ctx, 'CAMPANAS')) return 'No tienes permiso para manejar plantillas de correo.';
  if (!tieneAutomatizaciones(ctx)) return `Los correos con diseño no vienen en el plan ${ctx.suscripcion.plan.nombre}.`;
  return null;
}

export async function listarPlantillasCorreo(ctx: Contexto) {
  return enEmpresa(ctx, (tx) =>
    tx.plantillaCorreo.findMany({
      select: {
        id: true,
        nombre: true,
        asunto: true,
        actualizadoEn: true,
        autor: { select: { usuario: { select: { nombre: true } } } },
        _count: { select: { campanas: true } },
      },
      orderBy: { nombre: 'asc' },
    }),
  );
}

/** Para los selectores de campañas y automatizaciones. */
export function opcionesPlantillasCorreo(tx: Tx) {
  return tx.plantillaCorreo.findMany({ select: { id: true, nombre: true, asunto: true }, orderBy: { nombre: 'asc' } });
}

export async function cargarPlantillaCorreo(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const p = await tx.plantillaCorreo.findUnique({ where: { id }, select: { id: true, nombre: true, asunto: true, diseno: true } });
    return p && { ...p, diseno: leerDiseno(p.diseno) };
  });
}

/** Diseño para enviar, dentro de una transacción de la empresa. */
export async function disenoDePlantilla(tx: Tx, id: string): Promise<{ asunto: string; diseno: Diseno } | null> {
  const p = await tx.plantillaCorreo.findUnique({ where: { id }, select: { asunto: true, diseno: true } });
  return p && { asunto: p.asunto, diseno: leerDiseno(p.diseno) };
}

function leerFormulario(datos: FormData): { nombre: string; asunto: string; crudo: unknown } {
  let crudo: unknown = null;
  try {
    crudo = JSON.parse(String(datos.get('diseno') ?? 'null'));
  } catch {
    crudo = null;
  }
  return { nombre: texto(datos, 'nombre').slice(0, 120), asunto: texto(datos, 'asunto').slice(0, 200), crudo };
}

export async function guardarPlantillaCorreo(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const f = leerFormulario(datos);
  if (!f.nombre) return { error: 'Ponle un nombre a la plantilla.' };
  const errores = revisarDiseno(f.crudo);
  if (errores.length) return { error: errores.join(' ') };
  const diseno = DISENO.parse(f.crudo) as object;

  return enEmpresa(ctx, async (tx) => {
    if (id) {
      const r = await tx.plantillaCorreo.updateMany({ where: { id }, data: { nombre: f.nombre, asunto: f.asunto, diseno } });
      if (!r.count) return { error: 'La plantilla ya no existe.' };
      return { ok: 'Guardada.', id };
    }
    const nueva = await tx.plantillaCorreo.create({
      data: { empresaId: ctx.empresaId, autorId: ctx.membresiaId, nombre: f.nombre, asunto: f.asunto, diseno },
      select: { id: true },
    });
    await auditar(ctx, tx, 'CREAR', 'PlantillaCorreo', nueva.id, f.nombre);
    return { ok: 'Guardada.', id: nueva.id };
  });
}

/** Una copia para crear otra parecida; o una nueva desde un diseño para empezar. */
export async function duplicarPlantillaCorreo(ctx: Contexto, desde: { id?: string; inicial?: string }): Promise<string | null> {
  if (sinPermiso(ctx)) return null;
  return enEmpresa(ctx, async (tx) => {
    let base: { nombre: string; asunto: string; diseno: object } | null = null;
    if (desde.id) {
      const p = await tx.plantillaCorreo.findUnique({ where: { id: desde.id }, select: { nombre: true, asunto: true, diseno: true } });
      if (p) base = { nombre: `${p.nombre} (copia)`.slice(0, 120), asunto: p.asunto, diseno: leerDiseno(p.diseno) };
    } else {
      const i = INICIALES.find((x) => x.clave === desde.inicial) ?? INICIALES[0];
      base = { nombre: i.clave === 'BLANCO' ? 'Correo nuevo' : i.nombre, asunto: i.asunto, diseno: i.diseno };
    }
    if (!base) return null;
    const nueva = await tx.plantillaCorreo.create({
      data: { empresaId: ctx.empresaId, autorId: ctx.membresiaId, ...base },
      select: { id: true },
    });
    await auditar(ctx, tx, 'CREAR', 'PlantillaCorreo', nueva.id, base.nombre);
    return nueva.id;
  });
}

/**
 * Se puede borrar aunque una campaña la use: las campañas ya enviadas o
 * programadas tienen su copia; a los borradores se les quita.
 * Las automatizaciones que la usan fallarían, así que esas impiden borrarla.
 */
export async function eliminarPlantillaCorreo(ctx: Contexto, id: string): Promise<{ error?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  return enEmpresa(ctx, async (tx) => {
    const usan = await tx.$queryRaw<{ nombre: string }[]>`
      SELECT "nombre" FROM "Automatizacion"
      WHERE jsonb_path_exists("pasos", '$.** ? (@.plantillaCorreoId == $id)', jsonb_build_object('id', ${id}::text))
      LIMIT 3`;
    if (usan.length) {
      return { error: `La usan estas automatizaciones: ${usan.map((u) => u.nombre).join(', ')}. Cámbiales el correo primero.` };
    }
    const r = await tx.plantillaCorreo.deleteMany({ where: { id } });
    if (r.count) await auditar(ctx, tx, 'ELIMINAR', 'PlantillaCorreo', id);
    return {};
  });
}

/** Variables de ejemplo con los datos de quien prueba. */
export function variablesDePrueba(ctx: Contexto) {
  const [nombre, ...resto] = ctx.nombre.split(' ');
  return { nombre, apellidos: resto.join(' '), nombre_completo: ctx.nombre, empresa: ctx.empresa.nombre, responsable: ctx.nombre };
}

export function pieDeCampana(empresa: string, urlBaja: string): Pie {
  return {
    texto: `Recibes este correo porque eres contacto de ${empresa}.`,
    enlace: { texto: 'No quiero recibir más correos como este', url: urlBaja },
  };
}

/** Envía la plantilla al correo de quien la arma, por el primer canal de correo activo. */
export async function probarPlantillaCorreo(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  // Se prueba lo que está en pantalla, aunque no se haya guardado.
  const f = leerFormulario(datos);
  const errores = revisarDiseno(f.crudo);
  if (errores.length) return { error: errores.join(' ') };
  const previo = await comoEmpresa(ctx.empresaId, async (tx) => {
    const canal = await tx.canal.findFirst({
      where: { tipo: 'CORREO', activo: true },
      select: { identificador: true, credenciales: true },
      orderBy: { id: 'asc' },
    });
    const yo = await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { email: true } });
    const existe = await tx.plantillaCorreo.count({ where: { id } });
    return { canal, para: yo?.email, existe };
  });
  if (!previo.existe) return { error: 'La plantilla ya no existe.' };
  if (!previo.canal?.credenciales) return { error: 'Conecta un canal de correo en Configuración → Canales para enviar pruebas.' };
  if (!previo.para) return { error: 'No encontramos tu correo.' };
  const vars = variablesDePrueba(ctx);
  const asunto = (f.asunto || f.nombre || 'Prueba').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (e, k: string) => (vars as Record<string, string>)[k.toLowerCase()] ?? e);
  const r = renderizar(DISENO.parse(f.crudo), { asunto, vars, pie: pieDeCampana(ctx.empresa.nombre, `${urlPublica()}/baja/prueba`) });
  try {
    await enviarCorreo(descifrar<CredencialesCorreo>(previo.canal.credenciales), {
      de: previo.canal.identificador,
      nombreRemitente: ctx.empresa.nombre,
      para: previo.para,
      asunto: `[Prueba] ${asunto}`,
      texto: r.texto,
      html: r.html,
    });
  } catch (e) {
    return { error: `No se envió: ${e instanceof Error ? e.message : 'error del servidor de correo'}` };
  }
  return { ok: `Te enviamos la prueba a ${previo.para}.` };
}
