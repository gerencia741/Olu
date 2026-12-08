import { PrismaClient } from '@prisma/client';

// En desarrollo Next recarga los modulos en cada cambio; sin esto se abren
// decenas de conexiones a la base.
const global_ = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = global_.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') global_.prisma = prisma;
