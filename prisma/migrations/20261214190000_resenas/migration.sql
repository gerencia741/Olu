-- CreateTable
CREATE TABLE "ConfigResenas" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "enlaceGoogle" TEXT NOT NULL DEFAULT '',
    "umbral" INTEGER NOT NULL DEFAULT 4,
    "diasEntre" INTEGER NOT NULL DEFAULT 90,
    "mensaje" TEXT NOT NULL DEFAULT '',
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfigResenas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SolicitudResena" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "contactoId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "origen" TEXT NOT NULL DEFAULT 'MANUAL',
    "canal" TEXT,
    "pedidaPorId" TEXT,
    "vistaEn" TIMESTAMP(3),
    "estrellas" INTEGER,
    "comentario" TEXT,
    "respondidaEn" TIMESTAMP(3),
    "googleEn" TIMESTAMP(3),
    "atendidaEn" TIMESTAMP(3),
    "atendidaPorId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SolicitudResena_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConfigResenas_empresaId_key" ON "ConfigResenas"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "SolicitudResena_token_key" ON "SolicitudResena"("token");

-- CreateIndex
CREATE INDEX "SolicitudResena_empresaId_creadoEn_idx" ON "SolicitudResena"("empresaId", "creadoEn");

-- CreateIndex
CREATE INDEX "SolicitudResena_empresaId_contactoId_idx" ON "SolicitudResena"("empresaId", "contactoId");

-- AddForeignKey
ALTER TABLE "ConfigResenas" ADD CONSTRAINT "ConfigResenas_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudResena" ADD CONSTRAINT "SolicitudResena_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudResena" ADD CONSTRAINT "SolicitudResena_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudResena" ADD CONSTRAINT "SolicitudResena_pedidaPorId_fkey" FOREIGN KEY ("pedidaPorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudResena" ADD CONSTRAINT "SolicitudResena_atendidaPorId_fkey" FOREIGN KEY ("atendidaPorId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Aislamiento por empresa
ALTER TABLE "ConfigResenas" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "ConfigResenas" TO crm_app;
CREATE POLICY aislamiento ON "ConfigResenas" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());

ALTER TABLE "SolicitudResena" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "SolicitudResena" TO crm_app;
CREATE POLICY aislamiento ON "SolicitudResena" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());
