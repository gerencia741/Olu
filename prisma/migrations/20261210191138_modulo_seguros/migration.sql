-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "modulos" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "ProductoSeguro" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "codigo" TEXT,
    "modalidad" TEXT NOT NULL DEFAULT 'PRIMA_PERIODICA',
    "plazoAnios" INTEGER,
    "factores" JSONB NOT NULL DEFAULT '[]',
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductoSeguro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Poliza" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "productoId" TEXT NOT NULL,
    "asesorId" TEXT,
    "prima" DECIMAL(14,2) NOT NULL,
    "frecuencia" TEXT NOT NULL,
    "fechaEmision" DATE NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'VIGENTE',
    "fechaBaja" DATE,
    "motivoBaja" TEXT,
    "modalidad" TEXT NOT NULL,
    "plazoAnios" INTEGER,
    "factores" JSONB NOT NULL,
    "verificacion" TEXT NOT NULL DEFAULT 'SIN_PDF',
    "diferencias" JSONB NOT NULL DEFAULT '[]',
    "observaciones" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Poliza_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentoPoliza" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "polizaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tamano" INTEGER NOT NULL,
    "contenido" BYTEA NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoPoliza_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CobroComision" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "polizaId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "nota" TEXT,
    "creadoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CobroComision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductoSeguro_productoId_key" ON "ProductoSeguro"("productoId");

-- CreateIndex
CREATE INDEX "ProductoSeguro_empresaId_idx" ON "ProductoSeguro"("empresaId");

-- CreateIndex
CREATE INDEX "Poliza_empresaId_asesorId_idx" ON "Poliza"("empresaId", "asesorId");

-- CreateIndex
CREATE INDEX "Poliza_contactoId_idx" ON "Poliza"("contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "Poliza_empresaId_numero_key" ON "Poliza"("empresaId", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoPoliza_polizaId_key" ON "DocumentoPoliza"("polizaId");

-- CreateIndex
CREATE INDEX "CobroComision_empresaId_polizaId_idx" ON "CobroComision"("empresaId", "polizaId");

-- AddForeignKey
ALTER TABLE "ProductoSeguro" ADD CONSTRAINT "ProductoSeguro_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductoSeguro" ADD CONSTRAINT "ProductoSeguro_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poliza" ADD CONSTRAINT "Poliza_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poliza" ADD CONSTRAINT "Poliza_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poliza" ADD CONSTRAINT "Poliza_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "Oportunidad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poliza" ADD CONSTRAINT "Poliza_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Poliza" ADD CONSTRAINT "Poliza_asesorId_fkey" FOREIGN KEY ("asesorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoPoliza" ADD CONSTRAINT "DocumentoPoliza_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoPoliza" ADD CONSTRAINT "DocumentoPoliza_polizaId_fkey" FOREIGN KEY ("polizaId") REFERENCES "Poliza"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroComision" ADD CONSTRAINT "CobroComision_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroComision" ADD CONSTRAINT "CobroComision_polizaId_fkey" FOREIGN KEY ("polizaId") REFERENCES "Poliza"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CobroComision" ADD CONSTRAINT "CobroComision_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa, igual que el resto de tablas de negocio.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ProductoSeguro', 'Poliza', 'DocumentoPoliza', 'CobroComision'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;

-- Las empresas que arrancaron con la plantilla de seguros ya traen el módulo,
-- y sus roles con todos los permisos reciben el nuevo de comisiones.
UPDATE "Empresa" SET "modulos" = ARRAY['SEGUROS'] WHERE "industria" = 'SEGUROS';
UPDATE "Rol" r SET "permisos" = array_append(r."permisos", 'COMISIONES')
  FROM "Empresa" e
  WHERE r."empresaId" = e."id" AND e."industria" = 'SEGUROS'
    AND r."permisos" @> ARRAY['CONFIGURAR', 'USUARIOS', 'VER_SENSIBLES', 'ELIMINAR', 'CATALOGO']
    AND NOT ('COMISIONES' = ANY (r."permisos"));
