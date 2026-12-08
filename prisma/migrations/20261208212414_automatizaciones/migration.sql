-- CreateTable
CREATE TABLE "Automatizacion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT false,
    "disparador" TEXT NOT NULL,
    "filtro" JSONB NOT NULL DEFAULT '{}',
    "pasos" JSONB NOT NULL DEFAULT '[]',
    "unaVezPorContacto" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automatizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EjecucionAutomatizacion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "automatizacionId" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "pasos" JSONB NOT NULL,
    "paso" INTEGER NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'EN_CURSO',
    "proximaEn" TIMESTAMP(3),
    "tomadaHasta" TIMESTAMP(3),
    "profundidad" INTEGER NOT NULL DEFAULT 0,
    "registro" JSONB NOT NULL DEFAULT '[]',
    "error" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EjecucionAutomatizacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EjecucionAutomatizacion_estado_proximaEn_idx" ON "EjecucionAutomatizacion"("estado", "proximaEn");

-- CreateIndex
CREATE INDEX "EjecucionAutomatizacion_empresaId_automatizacionId_contacto_idx" ON "EjecucionAutomatizacion"("empresaId", "automatizacionId", "contactoId");

-- AddForeignKey
ALTER TABLE "Automatizacion" ADD CONSTRAINT "Automatizacion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EjecucionAutomatizacion" ADD CONSTRAINT "EjecucionAutomatizacion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EjecucionAutomatizacion" ADD CONSTRAINT "EjecucionAutomatizacion_automatizacionId_fkey" FOREIGN KEY ("automatizacionId") REFERENCES "Automatizacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EjecucionAutomatizacion" ADD CONSTRAINT "EjecucionAutomatizacion_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aislamiento por empresa, igual que el resto de tablas de negocio.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Automatizacion', 'EjecucionAutomatizacion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;
