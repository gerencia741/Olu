-- AlterTable
ALTER TABLE "Contacto" ADD COLUMN     "bajaCorreoEn" TIMESTAMP(3),
ADD COLUMN     "bajaWhatsappEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Campana" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "asunto" TEXT,
    "texto" TEXT NOT NULL DEFAULT '',
    "plantilla" TEXT,
    "idioma" TEXT NOT NULL DEFAULT 'es',
    "parametros" TEXT[],
    "segmento" JSONB NOT NULL DEFAULT '{}',
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "programadaPara" TIMESTAMP(3),
    "iniciadaEn" TIMESTAMP(3),
    "terminadaEn" TIMESTAMP(3),
    "tomadaHasta" TIMESTAMP(3),
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campana_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DestinatarioCampana" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "campanaId" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "motivo" TEXT,
    "enviadoEn" TIMESTAMP(3),
    "mensajeId" TEXT,
    "conversacionId" TEXT,
    "respondioEn" TIMESTAMP(3),
    "bajaEn" TIMESTAMP(3),

    CONSTRAINT "DestinatarioCampana_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campana_empresaId_creadoEn_idx" ON "Campana"("empresaId", "creadoEn");

-- CreateIndex
CREATE INDEX "Campana_estado_programadaPara_idx" ON "Campana"("estado", "programadaPara");

-- CreateIndex
CREATE UNIQUE INDEX "DestinatarioCampana_mensajeId_key" ON "DestinatarioCampana"("mensajeId");

-- CreateIndex
CREATE INDEX "DestinatarioCampana_campanaId_estado_idx" ON "DestinatarioCampana"("campanaId", "estado");

-- CreateIndex
CREATE INDEX "DestinatarioCampana_conversacionId_idx" ON "DestinatarioCampana"("conversacionId");

-- CreateIndex
CREATE UNIQUE INDEX "DestinatarioCampana_campanaId_contactoId_key" ON "DestinatarioCampana"("campanaId", "contactoId");

-- AddForeignKey
ALTER TABLE "Campana" ADD CONSTRAINT "Campana_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campana" ADD CONSTRAINT "Campana_canalId_fkey" FOREIGN KEY ("canalId") REFERENCES "Canal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campana" ADD CONSTRAINT "Campana_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioCampana" ADD CONSTRAINT "DestinatarioCampana_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioCampana" ADD CONSTRAINT "DestinatarioCampana_campanaId_fkey" FOREIGN KEY ("campanaId") REFERENCES "Campana"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioCampana" ADD CONSTRAINT "DestinatarioCampana_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DestinatarioCampana" ADD CONSTRAINT "DestinatarioCampana_mensajeId_fkey" FOREIGN KEY ("mensajeId") REFERENCES "Mensaje"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa, como el resto de tablas de negocio.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Campana', 'DestinatarioCampana'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;

-- Nuevo permiso: quien configura la empresa también puede enviar campañas.
UPDATE "Rol" SET "permisos" = array_append("permisos", 'CAMPANAS')
WHERE 'CONFIGURAR' = ANY("permisos") AND NOT ('CAMPANAS' = ANY("permisos"));
