-- AlterTable
ALTER TABLE "Conversacion" ADD COLUMN     "iaMotivo" TEXT,
ADD COLUMN     "iaPausada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "iaRespuestas" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Mensaje" ADD COLUMN     "porIA" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AsistenteIA" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT false,
    "modo" TEXT NOT NULL DEFAULT 'SUGERIR',
    "nombre" TEXT NOT NULL DEFAULT 'Asistente',
    "canales" TEXT[],
    "conocimiento" TEXT NOT NULL DEFAULT '',
    "instrucciones" TEXT NOT NULL DEFAULT '',
    "etiquetas" JSONB NOT NULL DEFAULT '[]',
    "maxRespuestas" INTEGER NOT NULL DEFAULT 6,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AsistenteIA_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsoIA" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "llamadas" INTEGER NOT NULL DEFAULT 0,
    "entrada" INTEGER NOT NULL DEFAULT 0,
    "salida" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UsoIA_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AsistenteIA_empresaId_key" ON "AsistenteIA"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "UsoIA_empresaId_mes_tipo_key" ON "UsoIA"("empresaId", "mes", "tipo");

-- AddForeignKey
ALTER TABLE "AsistenteIA" ADD CONSTRAINT "AsistenteIA_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsoIA" ADD CONSTRAINT "UsoIA_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aislamiento por empresa.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AsistenteIA', 'UsoIA'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;
