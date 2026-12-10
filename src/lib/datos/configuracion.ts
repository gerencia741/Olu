import 'server-only';
import bcrypt from 'bcryptjs';
import { comoSistema } from '../db.ts';
import { enEmpresa, puede, type Contexto } from '../contexto.ts';
import { auditar, definiciones, texto } from './comun.ts';
import { claveDesdeEtiqueta, esTipoCampo, type Entidad } from '@/nucleo/campos.ts';
import { esAlcance, esPermiso, permisosDisponibles, PERMISO_DE_MODULO } from '@/nucleo/permisos.ts';
import { MODULOS, modulosValidos } from '@/modulos/registro.ts';
import { ajustarUsuariosFacturados, topeDeUsuarios } from './suscripcion.ts';

export type Resultado = { error?: string; ok?: string };

function exigir(ctx: Contexto, permiso: 'CONFIGURAR' | 'USUARIOS'): Resultado | null {
  return puede(ctx, permiso) ? null : { error: 'Tu rol no puede cambiar esto' };
}

// ---------- Campos personalizados ----------

export async function listarCampos(ctx: Contexto, entidad: Entidad) {
  return enEmpresa(ctx, (tx) => definiciones(tx, entidad));
}

export async function guardarCampo(ctx: Contexto, entidad: Entidad, id: string | null, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  const etiqueta = texto(datos, 'etiqueta');
  const tipo = texto(datos, 'tipo');
  if (!etiqueta) return { error: 'Escribe el nombre del campo' };
  if (!esTipoCampo(tipo)) return { error: 'Tipo inválido' };
  const opciones = texto(datos, 'opciones').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  if ((tipo === 'LISTA' || tipo === 'MULTIPLE') && opciones.length < 2) {
    return { error: 'Una lista necesita al menos dos opciones, separadas por coma' };
  }

  const datosCampo = {
    etiqueta,
    tipo,
    opciones: tipo === 'LISTA' || tipo === 'MULTIPLE' ? opciones : [],
    obligatorio: datos.get('obligatorio') === 'si',
    sensible: datos.get('sensible') === 'si',
    ayuda: texto(datos, 'ayuda') || null,
  };

  return enEmpresa(ctx, async (tx) => {
    if (id) {
      // La clave no cambia al renombrar: es la llave de los datos ya guardados.
      await tx.definicionCampo.update({ where: { id }, data: datosCampo });
      await auditar(ctx, tx, 'CAMPO_EDITADO', 'DefinicionCampo', id, `${entidad}.${etiqueta}`);
      return { ok: 'Campo actualizado' };
    }
    const clave = claveDesdeEtiqueta(etiqueta);
    if (!clave) return { error: 'El nombre debe tener letras o números' };
    const repetido = await tx.definicionCampo.findFirst({ where: { entidad, clave } });
    if (repetido) return { error: `Ya existe un campo "${repetido.etiqueta}"` };
    const ultimo = await tx.definicionCampo.aggregate({ where: { entidad }, _max: { orden: true } });
    const c = await tx.definicionCampo.create({
      data: { ...datosCampo, empresaId: ctx.empresaId, entidad, clave, orden: (ultimo._max.orden ?? -1) + 1 },
    });
    await auditar(ctx, tx, 'CAMPO_CREADO', 'DefinicionCampo', c.id, `${entidad}.${etiqueta}`);
    return { ok: `Campo "${etiqueta}" agregado` };
  });
}

/** Quita el campo del formulario. Los valores guardados quedan en los registros. */
export async function eliminarCampo(ctx: Contexto, id: string): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.definicionCampo.delete({ where: { id } });
    await auditar(ctx, tx, 'CAMPO_ELIMINADO', 'DefinicionCampo', id, `${c.entidad}.${c.etiqueta}`);
    return { ok: 'Campo quitado' };
  });
}

export async function moverCampo(ctx: Contexto, id: string, direccion: -1 | 1): Promise<void> {
  if (!puede(ctx, 'CONFIGURAR')) return;
  await enEmpresa(ctx, async (tx) => {
    const c = await tx.definicionCampo.findUnique({ where: { id } });
    if (!c) return;
    const todos = await tx.definicionCampo.findMany({ where: { entidad: c.entidad }, orderBy: [{ orden: 'asc' }, { etiqueta: 'asc' }] });
    const i = todos.findIndex((t) => t.id === id);
    const j = i + direccion;
    if (j < 0 || j >= todos.length) return;
    [todos[i], todos[j]] = [todos[j], todos[i]];
    for (const [orden, t] of todos.entries()) {
      await tx.definicionCampo.update({ where: { id: t.id }, data: { orden } });
    }
  });
}

// ---------- Embudos y etapas ----------

export async function listarEmbudos(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const embudos = await tx.embudo.findMany({
      orderBy: { orden: 'asc' },
      include: {
        etapas: { orderBy: { orden: 'asc' }, include: { _count: { select: { oportunidades: true } } } },
      },
    });
    return embudos.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      etapas: e.etapas.map((et) => ({
        id: et.id,
        nombre: et.nombre,
        probabilidad: et.probabilidad,
        tipo: et.tipo,
        oportunidades: et._count.oportunidades,
      })),
    }));
  });
}

export async function crearEmbudo(ctx: Contexto, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  const nombre = texto(datos, 'nombre');
  if (!nombre) return { error: 'Escribe el nombre del embudo' };
  return enEmpresa(ctx, async (tx) => {
    const n = await tx.embudo.count();
    const e = await tx.embudo.create({ data: { empresaId: ctx.empresaId, nombre, orden: n } });
    await tx.etapa.createMany({
      data: [
        { nombre: 'Nuevo', probabilidad: 10, tipo: 'ABIERTA' },
        { nombre: 'En proceso', probabilidad: 50, tipo: 'ABIERTA' },
        { nombre: 'Ganado', probabilidad: 100, tipo: 'GANADA' },
        { nombre: 'Perdido', probabilidad: 0, tipo: 'PERDIDA' },
      ].map((et, orden) => ({ ...et, orden, empresaId: ctx.empresaId, embudoId: e.id })),
    });
    await auditar(ctx, tx, 'EMBUDO_CREADO', 'Embudo', e.id, nombre);
    return { ok: `Embudo "${nombre}" creado con cuatro etapas de base` };
  });
}

export async function guardarEtapa(ctx: Contexto, embudoId: string, id: string | null, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  const nombre = texto(datos, 'nombre');
  const probabilidad = Math.min(100, Math.max(0, Math.round(Number(texto(datos, 'probabilidad')) || 0)));
  const tipo = texto(datos, 'tipo');
  if (!nombre) return { error: 'Escribe el nombre de la etapa' };
  if (!['ABIERTA', 'GANADA', 'PERDIDA'].includes(tipo)) return { error: 'Tipo inválido' };

  return enEmpresa(ctx, async (tx) => {
    if (id) {
      await tx.etapa.update({ where: { id }, data: { nombre, probabilidad, tipo } });
      // Las oportunidades en esa etapa heredan el nuevo tipo.
      await tx.oportunidad.updateMany({ where: { etapaId: id }, data: { estado: tipo } });
      return { ok: 'Etapa actualizada' };
    }
    // Las etapas nuevas van antes de las de cierre (ganada/perdida).
    const etapas = await tx.etapa.findMany({ where: { embudoId }, orderBy: { orden: 'asc' } });
    if (!etapas.length) return { error: 'Embudo no encontrado' };
    const posicion = tipo === 'ABIERTA' ? etapas.filter((e) => e.tipo === 'ABIERTA').length : etapas.length;
    for (const e of etapas.filter((e) => e.orden >= posicion)) {
      await tx.etapa.update({ where: { id: e.id }, data: { orden: e.orden + 1 } });
    }
    await tx.etapa.create({ data: { empresaId: ctx.empresaId, embudoId, nombre, probabilidad, tipo, orden: posicion } });
    return { ok: `Etapa "${nombre}" agregada` };
  });
}

export async function eliminarEtapa(ctx: Contexto, id: string): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  return enEmpresa(ctx, async (tx) => {
    const n = await tx.oportunidad.count({ where: { etapaId: id } });
    if (n > 0) return { error: `La etapa tiene ${n} oportunidad(es). Muévelas antes de borrarla.` };
    const e = await tx.etapa.delete({ where: { id } });
    await auditar(ctx, tx, 'ETAPA_ELIMINADA', 'Etapa', id, e.nombre);
    return { ok: 'Etapa eliminada' };
  });
}

export async function moverEtapa(ctx: Contexto, id: string, direccion: -1 | 1): Promise<void> {
  if (!puede(ctx, 'CONFIGURAR')) return;
  await enEmpresa(ctx, async (tx) => {
    const e = await tx.etapa.findUnique({ where: { id } });
    if (!e) return;
    const todas = await tx.etapa.findMany({ where: { embudoId: e.embudoId }, orderBy: { orden: 'asc' } });
    const i = todas.findIndex((t) => t.id === id);
    const j = i + direccion;
    if (j < 0 || j >= todas.length) return;
    [todas[i], todas[j]] = [todas[j], todas[i]];
    for (const [orden, t] of todas.entries()) await tx.etapa.update({ where: { id: t.id }, data: { orden } });
  });
}

// ---------- Roles ----------

export async function listarRoles(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const roles = await tx.rol.findMany({ include: { _count: { select: { membresias: true } } }, orderBy: { nombre: 'asc' } });
    return roles.map((r) => ({ id: r.id, nombre: r.nombre, alcance: r.alcance, permisos: r.permisos, personas: r._count.membresias }));
  });
}

export async function guardarRol(ctx: Contexto, id: string | null, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  const nombre = texto(datos, 'nombre');
  const alcance = texto(datos, 'alcance');
  const disponibles = permisosDisponibles(ctx.empresa.modulos);
  const pedidos = datos.getAll('permisos').map(String).filter(esPermiso).filter((p) => disponibles.includes(p));
  if (!nombre) return { error: 'Escribe el nombre del rol' };
  if (!esAlcance(alcance)) return { error: 'Alcance inválido' };

  return enEmpresa(ctx, async (tx) => {
    // Los permisos de un módulo apagado no se ofrecen en pantalla: se conservan
    // tal como estaban para cuando se vuelva a encender.
    const previo = id ? await tx.rol.findUnique({ where: { id }, select: { permisos: true } }) : null;
    const permisos = [...pedidos, ...(previo?.permisos ?? []).filter((p) => esPermiso(p) && !disponibles.includes(p))];
    if (id) {
      // Nadie se puede quitar a si mismo la llave de la configuracion.
      const mio = await tx.membresia.findUnique({ where: { id: ctx.membresiaId } });
      if (mio?.rolId === id && !permisos.includes('CONFIGURAR')) {
        return { error: 'No puedes quitarle "Configurar" a tu propio rol' };
      }
      await tx.rol.update({ where: { id }, data: { nombre, alcance, permisos } });
      await auditar(ctx, tx, 'ROL_EDITADO', 'Rol', id, `${nombre}: ${alcance} ${permisos.join(',')}`);
      return { ok: 'Rol actualizado' };
    }
    const r = await tx.rol.create({ data: { empresaId: ctx.empresaId, nombre, alcance, permisos } });
    await auditar(ctx, tx, 'ROL_CREADO', 'Rol', r.id, nombre);
    return { ok: `Rol "${nombre}" creado` };
  });
}

// ---------- Usuarios ----------

export async function listarUsuarios(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [miembros, roles] = await Promise.all([
      tx.membresia.findMany({
        include: {
          usuario: { select: { nombre: true, email: true } },
          rol: { select: { nombre: true } },
          supervisor: { select: { usuario: { select: { nombre: true } } } },
        },
        orderBy: { usuario: { nombre: 'asc' } },
      }),
      tx.rol.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: 'asc' } }),
    ]);
    return {
      roles,
      miembros: miembros.map((m) => ({
        id: m.id,
        nombre: m.usuario.nombre,
        email: m.usuario.email,
        rolId: m.rolId,
        rol: m.rol.nombre,
        supervisorId: m.supervisorId,
        supervisor: m.supervisor?.usuario.nombre ?? null,
        activo: m.activo,
        soyYo: m.id === ctx.membresiaId,
      })),
    };
  });
}

export async function invitarUsuario(ctx: Contexto, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'USUARIOS');
  if (sin) return sin;
  const nombre = texto(datos, 'nombre');
  const email = texto(datos, 'email').toLowerCase();
  const password = String(datos.get('password') ?? '');
  const rolId = texto(datos, 'rolId');
  const supervisorId = texto(datos, 'supervisorId') || null;
  if (nombre.length < 3) return { error: 'Escribe el nombre completo' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Correo inválido' };

  // Validar rol y supervisor DENTRO de la empresa antes de pasar a sistema.
  const valido = await enEmpresa(ctx, async (tx) => {
    const rol = await tx.rol.findUnique({ where: { id: rolId } });
    const sup = supervisorId ? await tx.membresia.findUnique({ where: { id: supervisorId } }) : null;
    return !!rol && (!supervisorId || !!sup);
  });
  if (!valido) return { error: 'Rol o supervisor inválido' };
  const tope = await enEmpresa(ctx, (tx) => topeDeUsuarios(ctx, tx));
  if (tope) return { error: tope };

  const r = await comoSistema(async (tx): Promise<Resultado> => {
    const existente = await tx.usuario.findUnique({ where: { email } });
    if (existente) {
      const ya = await tx.membresia.findUnique({ where: { empresaId_usuarioId: { empresaId: ctx.empresaId, usuarioId: existente.id } } });
      if (ya) return { error: 'Esa persona ya está en la empresa' };
    } else if (password.length < 8) {
      return { error: 'La clave inicial debe tener al menos 8 caracteres' };
    }
    const usuario =
      existente ??
      (await tx.usuario.create({ data: { email, nombre, passwordHash: await bcrypt.hash(password, 10) } }));
    const m = await tx.membresia.create({ data: { empresaId: ctx.empresaId, usuarioId: usuario.id, rolId, supervisorId } });
    await tx.auditoria.create({
      data: { empresaId: ctx.empresaId, membresiaId: ctx.membresiaId, accion: 'USUARIO_AGREGADO', entidad: 'Membresia', entidadId: m.id, detalle: email },
    });
    return {
      ok: existente
        ? `${email} ya tenía cuenta en otra empresa: entra con su clave de siempre.`
        : `${nombre} agregado. Pásale su clave inicial para que entre.`,
    };
  });
  if (r.ok) await ajustarUsuariosFacturados(ctx.empresaId);
  return r;
}

export async function actualizarMiembro(ctx: Contexto, id: string, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'USUARIOS');
  if (sin) return sin;
  const rolId = texto(datos, 'rolId');
  const supervisorId = texto(datos, 'supervisorId') || null;
  const activo = datos.get('activo') === 'si';
  if (id === ctx.membresiaId && !activo) return { error: 'No puedes desactivarte a ti mismo' };
  if (supervisorId === id) return { error: 'Una persona no puede supervisarse a sí misma' };

  const r = await enEmpresa(ctx, async (tx): Promise<Resultado> => {
    const rol = await tx.rol.findUnique({ where: { id: rolId } });
    if (!rol) return { error: 'Rol inválido' };
    const antes = await tx.membresia.findUnique({ where: { id }, select: { activo: true } });
    if (!antes) return { error: 'Esa persona no está en la empresa' };
    if (activo && !antes.activo) {
      const tope = await topeDeUsuarios(ctx, tx);
      if (tope) return { error: tope };
    }
    if (id === ctx.membresiaId && !rol.permisos.includes('USUARIOS')) {
      return { error: 'No puedes quitarte a ti mismo el permiso de administrar usuarios' };
    }
    await tx.membresia.update({ where: { id }, data: { rolId, supervisorId, activo } });
    await auditar(ctx, tx, 'USUARIO_EDITADO', 'Membresia', id, `${rol.nombre}${activo ? '' : ' (desactivado)'}`);
    return { ok: 'Guardado' };
  });
  if (r.ok) await ajustarUsuariosFacturados(ctx.empresaId);
  return r;
}

// ---------- Empresa ----------

/**
 * Empresas a las que pertenece la persona, para el selector. Corre como
 * sistema porque dentro de una empresa no se ve ninguna otra; devuelve solo
 * id y nombre, y solo las del usuario de la sesion.
 */
export async function empresasDelUsuario(ctx: Contexto) {
  const ms = await comoSistema((tx) =>
    tx.membresia.findMany({
      where: { usuarioId: ctx.usuarioId, activo: true },
      select: { empresa: { select: { id: true, nombre: true } } },
      orderBy: { empresa: { nombre: 'asc' } },
    }),
  );
  return ms.map((m) => m.empresa);
}

// ---------- Módulos por industria ----------

export function modulosDeEmpresa(ctx: Contexto) {
  return Object.entries(MODULOS).map(([clave, m]) => ({
    clave,
    nombre: m.nombre,
    descripcion: m.descripcion,
    encendido: ctx.empresa.modulos.includes(clave as keyof typeof MODULOS),
    permisos: Object.entries(PERMISO_DE_MODULO).filter(([, mod]) => mod === clave).map(([p]) => p),
  }));
}

export async function guardarModulos(ctx: Contexto, datos: FormData): Promise<Resultado> {
  const sin = exigir(ctx, 'CONFIGURAR');
  if (sin) return sin;
  const modulos = modulosValidos(datos.getAll('modulos').map(String));
  if (modulos.length && !ctx.suscripcion.plan.modulos) return { error: `El plan ${ctx.suscripcion.plan.nombre} no incluye módulos por industria.` };
  const nuevos = modulos.filter((m) => !ctx.empresa.modulos.includes(m));
  return enEmpresa(ctx, async (tx) => {
    await tx.empresa.update({ where: { id: ctx.empresaId }, data: { modulos } });
    // Al encender un módulo, el rol de quien lo enciende recibe sus permisos:
    // si no, nadie podría usarlo hasta editar los roles.
    const permisosNuevos = Object.entries(PERMISO_DE_MODULO)
      .filter(([, m]) => nuevos.includes(m!))
      .map(([p]) => p);
    if (permisosNuevos.length) {
      const mio = await tx.membresia.findUnique({ where: { id: ctx.membresiaId }, select: { rol: { select: { id: true, permisos: true } } } });
      if (mio) {
        await tx.rol.update({
          where: { id: mio.rol.id },
          data: { permisos: [...new Set([...mio.rol.permisos, ...permisosNuevos])] },
        });
      }
    }
    await auditar(ctx, tx, 'MODULOS', 'Empresa', ctx.empresaId, modulos.join(',') || 'ninguno');
    return { ok: 'Módulos guardados' };
  });
}
