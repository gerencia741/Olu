-- AlterTable
ALTER TABLE "DocumentoCobro" ADD COLUMN     "periodo" INTEGER,
ADD COLUMN     "recurrenteId" TEXT,
ADD COLUMN     "vencidoAvisadoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CobroRecurrente" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "titulo" TEXT NOT NULL,
    "lineas" JSONB NOT NULL DEFAULT '[]',
    "notas" TEXT NOT NULL DEFAULT '',
    "moneda" TEXT NOT NULL,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "frecuencia" TEXT NOT NULL,
    "diaInicio" TEXT NOT NULL,
    "proximoEn" TIMESTAMP(3),
    "cuotas" INTEGER,
    "emitidos" INTEGER NOT NULL DEFAULT 0,
    "diasParaPagar" INTEGER NOT NULL DEFAULT 5,
    "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
    "canalId" TEXT,
    "mensaje" TEXT NOT NULL DEFAULT '',
    "plantilla" TEXT NOT NULL DEFAULT '',
    "cobroAutomatico" BOOLEAN NOT NULL DEFAULT false,
    "stripeCliente" TEXT,
    "stripeMetodo" TEXT,
    "tarjeta" TEXT,
    "ultimoError" TEXT,
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CobroRecurrente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CobroRecurrente_estado_proximoEn_idx" ON "CobroRecurrente"("estado", "proximoEn");

-- CreateIndex
CREATE INDEX "CobroRecurrente_empresaId_contactoId_idx" ON "CobroRecurrente"("empresaId", "contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoCobro_recurrenteId_periodo_key" ON "DocumentoCobro"("recurrenteId", "periodo");

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_recurrenteId_fkey" FOREIGN KEY ("recurrenteId") REFERENCES "CobroRecurrente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroRecurrente" ADD CONSTRAINT "CobroRecurrente_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroRecurrente" ADD CONSTRAINT "CobroRecurrente_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroRecurrente" ADD CONSTRAINT "CobroRecurrente_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "Oportunidad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroRecurrente" ADD CONSTRAINT "CobroRecurrente_canalId_fkey" FOREIGN KEY ("canalId") REFERENCES "Canal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroRecurrente" ADD CONSTRAINT "CobroRecurrente_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Aislamiento por empresa.
ALTER TABLE "CobroRecurrente" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "CobroRecurrente" TO crm_app;
CREATE POLICY aislamiento ON "CobroRecurrente"
  USING ("empresaId" = app_empresa())
  WITH CHECK ("empresaId" = app_empresa());
