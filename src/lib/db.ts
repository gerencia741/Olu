// Unica puerta a la base de datos.
//
// - conEmpresa(): todo lo que es de una empresa. Fija la empresa y el usuario
//   en la transaccion y cambia al rol crm_app, al que Postgres le aplica Row
//   Level Security (ver prisma/migrations/*_seguridad_por_empresa). Aunque una
//   consulta olvide filtrar por empresa, la base no devuelve ni acepta filas
//   de otra.
// - comoEmpresa(): con RLS pero sin usuario, para webhooks y lectura de buzones.
// - comoSistema(): sin RLS. Solo para el login, el cambio de empresa y el alta
//   de empresas y usuarios. No usarlo para leer datos de negocio.
//
// El cliente de Prisma no se exporta a proposito: asi nadie puede consultar
// por fuera de estas dos funciones.

import { PrismaClient, type Prisma } from '@prisma/client';

const global_ = globalThis as unknown as { prismaCrm?: PrismaClient };
const prisma = global_.prismaCrm ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') global_.prismaCrm = prisma;

export type Tx = Prisma.TransactionClient;

export interface Alcance {
  empresaId: string;
  usuarioId: string;
}

export async function conEmpresa<T>(alcance: Alcance, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
  if (!alcance.empresaId || !alcance.usuarioId) throw new Error('conEmpresa sin empresa o usuario');
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.empresa_id', ${alcance.empresaId}, true), set_config('app.usuario_id', ${alcance.usuarioId}, true)`;
      await tx.$executeRawUnsafe('SET LOCAL ROLE crm_app');
      return trabajo(tx);
    },
    { timeout: 20_000 },
  );
}

/**
 * Igual que conEmpresa pero sin usuario: para lo que llega de afuera sin
 * sesion (webhooks de WhatsApp, lectura del buzon de correo). La empresa sale
 * del canal, nunca del contenido del mensaje. RLS sigue aplicando.
 */
export async function comoEmpresa<T>(empresaId: string, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
  if (!empresaId) throw new Error('comoEmpresa sin empresa');
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.empresa_id', ${empresaId}, true), set_config('app.usuario_id', '', true)`;
      await tx.$executeRawUnsafe('SET LOCAL ROLE crm_app');
      return trabajo(tx);
    },
    { timeout: 20_000 },
  );
}

export async function comoSistema<T>(trabajo: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(trabajo, { timeout: 20_000 });
}

/** Para scripts y pruebas que deben cerrar la conexion al terminar. */
export async function desconectar(): Promise<void> {
  await prisma.$disconnect();
}

/**
 * Para el chequeo de salud: la base responde y la app puede cambiar al rol
 * con RLS (si no, en Postgres administrado falta GRANT crm_app TO <usuario>).
 */
export async function revisarBase(): Promise<{ base: boolean; rls: boolean }> {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return { base: false, rls: false };
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE crm_app');
      await tx.$queryRaw`SELECT 1`;
    });
    return { base: true, rls: true };
  } catch {
    return { base: true, rls: false };
  }
}
