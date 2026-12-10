-- AlterTable
ALTER TABLE "EjecucionAutomatizacion" ADD COLUMN     "clave" TEXT;

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "secretoWebhook" TEXT;

-- AlterTable
ALTER TABLE "Oportunidad" ADD COLUMN     "enEtapaDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "EjecucionAutomatizacion_automatizacionId_contactoId_clave_idx" ON "EjecucionAutomatizacion"("automatizacionId", "contactoId", "clave");

-- Las oportunidades que ya existían: desde su última modificación.
UPDATE "Oportunidad" SET "enEtapaDesde" = "actualizadoEn";

-- Cada vez que una oportunidad cambia de etapa, se anota desde cuándo está ahí.
-- Así ninguna pantalla puede olvidarlo (lo usa "oportunidad estancada").
CREATE OR REPLACE FUNCTION oportunidad_en_etapa_desde() RETURNS trigger AS $$
BEGIN
  IF NEW."etapaId" IS DISTINCT FROM OLD."etapaId" THEN
    NEW."enEtapaDesde" := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER oportunidad_en_etapa_desde
  BEFORE UPDATE ON "Oportunidad"
  FOR EACH ROW EXECUTE FUNCTION oportunidad_en_etapa_desde();
