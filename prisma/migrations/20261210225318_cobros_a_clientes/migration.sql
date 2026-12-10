-- CreateTable
CREATE TABLE "DocumentoCobro" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "contactoId" TEXT NOT NULL,
    "oportunidadId" TEXT,
    "origenId" TEXT,
    "titulo" TEXT NOT NULL DEFAULT '',
    "lineas" JSONB NOT NULL DEFAULT '[]',
    "notas" TEXT NOT NULL DEFAULT '',
    "moneda" TEXT NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "impuestos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pagado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "venceEn" TIMESTAMP(3),
    "token" TEXT NOT NULL,
    "enviadoEn" TIMESTAMP(3),
    "respondidoEn" TIMESTAMP(3),
    "pagadoEn" TIMESTAMP(3),
    "autorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentoCobro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pago" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "metodo" TEXT NOT NULL,
    "referencia" TEXT,
    "idExterno" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registradoPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pago_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntentoPago" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "proveedor" TEXT NOT NULL,
    "idExterno" TEXT NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "detalle" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntentoPago_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProveedorPago" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "credenciales" TEXT,
    "instrucciones" TEXT NOT NULL DEFAULT '',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProveedorPago_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoCobro_token_key" ON "DocumentoCobro"("token");

-- CreateIndex
CREATE INDEX "DocumentoCobro_empresaId_tipo_estado_idx" ON "DocumentoCobro"("empresaId", "tipo", "estado");

-- CreateIndex
CREATE INDEX "DocumentoCobro_empresaId_contactoId_idx" ON "DocumentoCobro"("empresaId", "contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentoCobro_empresaId_tipo_numero_key" ON "DocumentoCobro"("empresaId", "tipo", "numero");

-- CreateIndex
CREATE INDEX "Pago_empresaId_fecha_idx" ON "Pago"("empresaId", "fecha");

-- CreateIndex
CREATE INDEX "Pago_documentoId_idx" ON "Pago"("documentoId");

-- CreateIndex
CREATE UNIQUE INDEX "Pago_empresaId_metodo_idExterno_key" ON "Pago"("empresaId", "metodo", "idExterno");

-- CreateIndex
CREATE INDEX "IntentoPago_estado_creadoEn_idx" ON "IntentoPago"("estado", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "IntentoPago_proveedor_idExterno_key" ON "IntentoPago"("proveedor", "idExterno");

-- CreateIndex
CREATE UNIQUE INDEX "ProveedorPago_empresaId_tipo_key" ON "ProveedorPago"("empresaId", "tipo");

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_oportunidadId_fkey" FOREIGN KEY ("oportunidadId") REFERENCES "Oportunidad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_origenId_fkey" FOREIGN KEY ("origenId") REFERENCES "DocumentoCobro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoCobro" ADD CONSTRAINT "DocumentoCobro_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "DocumentoCobro"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntentoPago" ADD CONSTRAINT "IntentoPago_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntentoPago" ADD CONSTRAINT "IntentoPago_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "DocumentoCobro"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProveedorPago" ADD CONSTRAINT "ProveedorPago_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aislamiento por empresa.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['DocumentoCobro', 'Pago', 'IntentoPago', 'ProveedorPago'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;

-- Permiso nuevo: quien configura la empresa puede cotizar, cobrar y registrar pagos.
UPDATE "Rol" SET "permisos" = array_append("permisos", 'COBROS')
WHERE 'CONFIGURAR' = ANY("permisos") AND NOT ('COBROS' = ANY("permisos"));
