-- CreateTable
CREATE TABLE "Actividad" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "detalle" TEXT,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "autorId" TEXT,
    "asignadoId" TEXT,
    "fecha" TIMESTAMP(3),
    "completadaEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Actividad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Actividad_empresaId_contactoId_creadoEn_idx" ON "Actividad"("empresaId", "contactoId", "creadoEn");

-- CreateIndex
CREATE INDEX "Actividad_empresaId_oportunidadId_idx" ON "Actividad"("empresaId", "oportunidadId");

-- CreateIndex
CREATE INDEX "Actividad_empresaId_asignadoId_completadaEn_idx" ON "Actividad"("empresaId", "asignadoId", "completadaEn");

-- AddForeignKey
ALTER TABLE "Actividad" ADD CONSTRAINT "Actividad_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actividad" ADD CONSTRAINT "Actividad_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actividad" ADD CONSTRAINT "Actividad_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "Oportunidad"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actividad" ADD CONSTRAINT "Actividad_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actividad" ADD CONSTRAINT "Actividad_asignadoId_fkey" FOREIGN KEY ("asignadoId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa, igual que el resto de las tablas de negocio
-- (ver 20261208200928_seguridad_por_empresa).
ALTER TABLE "Actividad" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Actividad" TO crm_app;
CREATE POLICY aislamiento ON "Actividad"
  USING ("empresaId" = app_empresa())
  WITH CHECK ("empresaId" = app_empresa());
