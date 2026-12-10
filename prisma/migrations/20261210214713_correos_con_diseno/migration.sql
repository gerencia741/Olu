-- AlterTable
ALTER TABLE "Campana" ADD COLUMN     "diseno" JSONB,
ADD COLUMN     "plantillaCorreoId" TEXT;

-- CreateTable
CREATE TABLE "PlantillaCorreo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "asunto" TEXT NOT NULL DEFAULT '',
    "diseno" JSONB NOT NULL,
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlantillaCorreo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlantillaCorreo_empresaId_nombre_idx" ON "PlantillaCorreo"("empresaId", "nombre");

-- AddForeignKey
ALTER TABLE "Campana" ADD CONSTRAINT "Campana_plantillaCorreoId_fkey" FOREIGN KEY ("plantillaCorreoId") REFERENCES "PlantillaCorreo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlantillaCorreo" ADD CONSTRAINT "PlantillaCorreo_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlantillaCorreo" ADD CONSTRAINT "PlantillaCorreo_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa.
ALTER TABLE "PlantillaCorreo" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "PlantillaCorreo" TO crm_app;
CREATE POLICY aislamiento ON "PlantillaCorreo" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());
