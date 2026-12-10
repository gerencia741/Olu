-- AlterTable
ALTER TABLE "Contacto" ADD COLUMN     "importacionId" TEXT;

-- CreateTable
CREATE TABLE "ListaContactos" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "filtro" JSONB NOT NULL DEFAULT '{}',
    "compartida" BOOLEAN NOT NULL DEFAULT true,
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListaContactos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Importacion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "archivo" TEXT NOT NULL,
    "creados" INTEGER NOT NULL DEFAULT 0,
    "actualizados" INTEGER NOT NULL DEFAULT 0,
    "omitidos" INTEGER NOT NULL DEFAULT 0,
    "errores" JSONB NOT NULL DEFAULT '[]',
    "deshechaEn" TIMESTAMP(3),
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Importacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListaContactos_empresaId_nombre_idx" ON "ListaContactos"("empresaId", "nombre");

-- CreateIndex
CREATE INDEX "Importacion_empresaId_creadoEn_idx" ON "Importacion"("empresaId", "creadoEn");

-- CreateIndex
CREATE INDEX "Contacto_importacionId_idx" ON "Contacto"("importacionId");

-- AddForeignKey
ALTER TABLE "Contacto" ADD CONSTRAINT "Contacto_importacionId_fkey" FOREIGN KEY ("importacionId") REFERENCES "Importacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListaContactos" ADD CONSTRAINT "ListaContactos_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListaContactos" ADD CONSTRAINT "ListaContactos_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importacion" ADD CONSTRAINT "Importacion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Importacion" ADD CONSTRAINT "Importacion_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ListaContactos', 'Importacion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;

-- Permisos nuevos: quien configura la empresa puede importar y exportar.
UPDATE "Rol" SET "permisos" = array_append("permisos", 'IMPORTAR')
WHERE 'CONFIGURAR' = ANY("permisos") AND NOT ('IMPORTAR' = ANY("permisos"));
UPDATE "Rol" SET "permisos" = array_append("permisos", 'EXPORTAR')
WHERE 'CONFIGURAR' = ANY("permisos") AND NOT ('EXPORTAR' = ANY("permisos"));
