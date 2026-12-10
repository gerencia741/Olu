// Alta de empresas y usuarios. Corre como sistema (sin RLS) porque crea la
// empresa misma y porque un correo puede existir ya en otra empresa.
// Solo usa rutas relativas para que lo puedan importar la semilla y las pruebas.

import bcrypt from 'bcryptjs';
import { comoSistema, type Tx } from './db.ts';
import { claveDesdeEtiqueta } from '../nucleo/campos.ts';
import type { Plantilla } from '../nucleo/plantillas.ts';
import { permisosDisponibles } from '../nucleo/permisos.ts';
import { modulosValidos } from '../modulos/registro.ts';
import { DIAS_PRUEBA, PLAN_DE_PRUEBA } from '../plataforma/planes.ts';

export interface NuevaEmpresa {
  nombre: string;
  slug: string;
  moneda?: string;
  plantilla: Plantilla;
  admin: { email: string; nombre: string; password: string };
  /** Por omisión: prueba gratis del plan Profesional. */
  suscripcion?: { planCodigo: string; estado: 'PRUEBA' | 'CORTESIA' | 'ACTIVA' };
}

export interface EmpresaCreada {
  empresaId: string;
  /** Rol por nombre, para la semilla. */
  roles: Record<string, string>;
  adminMembresiaId: string;
  adminUsuarioId: string;
}

export async function crearEmpresa(d: NuevaEmpresa): Promise<EmpresaCreada> {
  return comoSistema(async (tx) => {
    const empresa = await tx.empresa.create({
      data: {
        nombre: d.nombre,
        slug: d.slug,
        industria: d.plantilla.industria,
        moneda: d.moneda ?? 'USD',
        modulos: modulosValidos(d.plantilla.modulos ?? []),
      },
    });
    const roles = await aplicarPlantilla(tx, empresa.id, d.plantilla);
    const rolAdmin = d.plantilla.roles.find((r) => r.esAdmin) ?? d.plantilla.roles[0];
    const membresia = await agregarMiembro(tx, empresa.id, roles[rolAdmin.nombre], d.admin);
    const sus = d.suscripcion ?? { planCodigo: PLAN_DE_PRUEBA, estado: 'PRUEBA' };
    const plan = await tx.plan.findUniqueOrThrow({ where: { codigo: sus.planCodigo } });
    await tx.suscripcion.create({
      data: {
        empresaId: empresa.id,
        planId: plan.id,
        estado: sus.estado,
        pruebaHasta: sus.estado === 'PRUEBA' ? new Date(Date.now() + DIAS_PRUEBA * 86_400_000) : null,
        usuariosFacturados: 1,
      },
    });
    return { empresaId: empresa.id, roles, adminMembresiaId: membresia.id, adminUsuarioId: membresia.usuarioId };
  });
}

export async function aplicarPlantilla(tx: Tx, empresaId: string, p: Plantilla): Promise<Record<string, string>> {
  const disponibles = permisosDisponibles(p.modulos ?? []);
  const roles: Record<string, string> = {};
  for (const r of p.roles) {
    const rol = await tx.rol.create({
      // Un permiso de un módulo apagado no se reparte.
      data: { empresaId, nombre: r.nombre, alcance: r.alcance, permisos: r.permisos.filter((x) => disponibles.includes(x)) },
    });
    roles[r.nombre] = rol.id;
  }

  await tx.definicionCampo.createMany({
    data: p.campos.map((c, i) => ({
      empresaId,
      entidad: c.entidad,
      clave: claveDesdeEtiqueta(c.etiqueta),
      etiqueta: c.etiqueta,
      tipo: c.tipo,
      opciones: c.opciones ?? [],
      obligatorio: c.obligatorio ?? false,
      sensible: c.sensible ?? false,
      ayuda: c.ayuda ?? null,
      orden: i,
    })),
  });

  for (const [i, e] of p.embudos.entries()) {
    const embudo = await tx.embudo.create({ data: { empresaId, nombre: e.nombre, orden: i } });
    await tx.etapa.createMany({
      data: e.etapas.map((et, j) => ({
        empresaId,
        embudoId: embudo.id,
        nombre: et.nombre,
        orden: j,
        probabilidad: et.probabilidad,
        tipo: et.tipo ?? 'ABIERTA',
      })),
    });
  }

  for (const prod of p.productos) {
    await tx.producto.create({
      data: {
        empresaId,
        nombre: prod.nombre,
        sku: prod.sku,
        categoria: prod.categoria,
        precio: prod.precio,
        existencias: prod.existencias ?? null,
        campos: (prod.campos ?? {}) as object,
      },
    });
  }

  return roles;
}

/**
 * Agrega a una persona a una empresa. Si el correo ya existe (en esta u otra
 * empresa) se reutiliza el usuario y NO se le cambia la clave.
 */
export async function agregarMiembro(
  tx: Tx,
  empresaId: string,
  rolId: string,
  persona: { email: string; nombre: string; password: string },
  supervisorId?: string | null,
) {
  const email = persona.email.trim().toLowerCase();
  const usuario =
    (await tx.usuario.findUnique({ where: { email } })) ??
    (await tx.usuario.create({
      data: { email, nombre: persona.nombre, passwordHash: await bcrypt.hash(persona.password, 10) },
    }));

  return tx.membresia.create({
    data: { empresaId, usuarioId: usuario.id, rolId, supervisorId: supervisorId ?? null },
  });
}
