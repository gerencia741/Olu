-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "claveCambiadaEn" TIMESTAMP(3),
ADD COLUMN     "correoVerificadoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TokenAcceso" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "venceEn" TIMESTAMP(3) NOT NULL,
    "usadoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenAcceso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TokenAcceso_hash_key" ON "TokenAcceso"("hash");

-- CreateIndex
CREATE INDEX "TokenAcceso_usuarioId_tipo_idx" ON "TokenAcceso"("usuarioId", "tipo");

-- AddForeignKey
ALTER TABLE "TokenAcceso" ADD CONSTRAINT "TokenAcceso_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Quien ya tenía cuenta antes de pedir confirmación se da por confirmado.
UPDATE "Usuario" SET "correoVerificadoEn" = "creadoEn" WHERE "correoVerificadoEn" IS NULL;

-- La aplicación los necesita para validar la sesión y mostrar el aviso de
-- confirmar el correo. Siguen sin poder leer passwordHash.
GRANT SELECT ("correoVerificadoEn", "claveCambiadaEn") ON "Usuario" TO crm_app;

-- Los enlaces de un solo uso solo se tocan como sistema.
ALTER TABLE "TokenAcceso" ENABLE ROW LEVEL SECURITY;

-- En Postgres administrado (Neon, RDS, Supabase...) la app no es superusuario:
-- necesita ser miembro de crm_app para poder hacer SET ROLE. Quien corre las
-- migraciones creó el rol, así que se lo puede conceder a sí mismo.
DO $$
BEGIN
  EXECUTE format('GRANT crm_app TO %I', current_user);
EXCEPTION WHEN others THEN
  RAISE NOTICE 'No se pudo conceder crm_app a %: %. Hazlo a mano: GRANT crm_app TO <usuario_de_la_app>;', current_user, SQLERRM;
END
$$;
