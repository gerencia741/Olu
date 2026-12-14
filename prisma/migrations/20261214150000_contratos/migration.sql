-- CreateTable
CREATE TABLE "PlantillaContrato" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "titulo" TEXT NOT NULL DEFAULT '',
    "cuerpo" TEXT NOT NULL,
    "diasParaFirmar" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlantillaContrato_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contrato" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "cotizacionId" TEXT,
    "plantillaId" TEXT,
    "titulo" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "token" TEXT NOT NULL,
    "venceEn" TIMESTAMP(3),
    "huella" TEXT,
    "enviadoEn" TIMESTAMP(3),
    "vistoEn" TIMESTAMP(3),
    "vistas" INTEGER NOT NULL DEFAULT 0,
    "firmadoEn" TIMESTAMP(3),
    "firmaNombre" TEXT,
    "firmaImagen" TEXT,
    "firmaIp" TEXT,
    "firmaAgente" TEXT,
    "rechazadoEn" TIMESTAMP(3),
    "motivoRechazo" TEXT,
    "anuladoEn" TIMESTAMP(3),
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contrato_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlantillaContrato_empresaId_idx" ON "PlantillaContrato"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "Contrato_token_key" ON "Contrato"("token");

-- CreateIndex
CREATE INDEX "Contrato_empresaId_estado_idx" ON "Contrato"("empresaId", "estado");

-- CreateIndex
CREATE INDEX "Contrato_empresaId_contactoId_idx" ON "Contrato"("empresaId", "contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "Contrato_empresaId_numero_key" ON "Contrato"("empresaId", "numero");

-- AddForeignKey
ALTER TABLE "PlantillaContrato" ADD CONSTRAINT "PlantillaContrato_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "Oportunidad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "DocumentoCobro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_plantillaId_fkey" FOREIGN KEY ("plantillaId") REFERENCES "PlantillaContrato"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contrato" ADD CONSTRAINT "Contrato_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Aislamiento por empresa
ALTER TABLE "PlantillaContrato" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "PlantillaContrato" TO crm_app;
CREATE POLICY aislamiento ON "PlantillaContrato" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());

ALTER TABLE "Contrato" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Contrato" TO crm_app;
CREATE POLICY aislamiento ON "Contrato" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());

-- Permiso nuevo: quien ya hacía cotizaciones y cobros también hace contratos.
UPDATE "Rol" SET "permisos" = array_append("permisos", 'CONTRATOS')
WHERE 'COBROS' = ANY("permisos") AND NOT ('CONTRATOS' = ANY("permisos"));
