-- CreateTable
CREATE TABLE "Canal" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "identificador" TEXT NOT NULL,
    "credenciales" TEXT,
    "estado" JSONB NOT NULL DEFAULT '{}',
    "responsableId" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Canal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversacion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "canalId" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "ultimoMensajeEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoEntranteEn" TIMESTAMP(3),
    "noLeida" BOOLEAN NOT NULL DEFAULT false,
    "cerrada" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mensaje" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "conversacionId" TEXT NOT NULL,
    "sentido" TEXT NOT NULL,
    "asunto" TEXT,
    "cuerpo" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "error" TEXT,
    "idExterno" TEXT,
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Mensaje_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Canal_empresaId_tipo_identificador_key" ON "Canal"("empresaId", "tipo", "identificador");

-- CreateIndex
CREATE INDEX "Conversacion_empresaId_ultimoMensajeEn_idx" ON "Conversacion"("empresaId", "ultimoMensajeEn");

-- CreateIndex
CREATE INDEX "Conversacion_empresaId_contactoId_idx" ON "Conversacion"("empresaId", "contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversacion_canalId_direccion_key" ON "Conversacion"("canalId", "direccion");

-- CreateIndex
CREATE INDEX "Mensaje_conversacionId_creadoEn_idx" ON "Mensaje"("conversacionId", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "Mensaje_empresaId_idExterno_key" ON "Mensaje"("empresaId", "idExterno");

-- AddForeignKey
ALTER TABLE "Canal" ADD CONSTRAINT "Canal_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Canal" ADD CONSTRAINT "Canal_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_canalId_fkey" FOREIGN KEY ("canalId") REFERENCES "Canal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversacion" ADD CONSTRAINT "Conversacion_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_conversacionId_fkey" FOREIGN KEY ("conversacionId") REFERENCES "Conversacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mensaje" ADD CONSTRAINT "Mensaje_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aislamiento por empresa, igual que el resto de tablas de negocio.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Canal', 'Conversacion', 'Mensaje'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;
