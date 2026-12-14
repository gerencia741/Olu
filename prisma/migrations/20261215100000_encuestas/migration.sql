-- CreateTable
CREATE TABLE "Encuesta" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "preguntas" JSONB NOT NULL DEFAULT '[]',
    "resultados" JSONB NOT NULL DEFAULT '[]',
    "pedirDatos" BOOLEAN NOT NULL DEFAULT true,
    "gracias" TEXT NOT NULL DEFAULT '¡Gracias por responder!',
    "responsableId" TEXT,
    "etiquetas" TEXT[],
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Encuesta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RespuestaEncuesta" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "encuestaId" TEXT NOT NULL,
    "contactoId" TEXT,
    "respuestas" JSONB NOT NULL,
    "puntaje" INTEGER NOT NULL DEFAULT 0,
    "resultado" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RespuestaEncuesta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Encuesta_empresaId_slug_key" ON "Encuesta"("empresaId", "slug");

-- CreateIndex
CREATE INDEX "RespuestaEncuesta_empresaId_encuestaId_creadoEn_idx" ON "RespuestaEncuesta"("empresaId", "encuestaId", "creadoEn");

-- CreateIndex
CREATE INDEX "RespuestaEncuesta_empresaId_contactoId_idx" ON "RespuestaEncuesta"("empresaId", "contactoId");

-- AddForeignKey
ALTER TABLE "Encuesta" ADD CONSTRAINT "Encuesta_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encuesta" ADD CONSTRAINT "Encuesta_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RespuestaEncuesta" ADD CONSTRAINT "RespuestaEncuesta_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RespuestaEncuesta" ADD CONSTRAINT "RespuestaEncuesta_encuestaId_fkey" FOREIGN KEY ("encuestaId") REFERENCES "Encuesta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RespuestaEncuesta" ADD CONSTRAINT "RespuestaEncuesta_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Aislamiento por empresa
ALTER TABLE "Encuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RespuestaEncuesta" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Encuesta" TO crm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "RespuestaEncuesta" TO crm_app;
CREATE POLICY aislamiento ON "Encuesta" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());
CREATE POLICY aislamiento ON "RespuestaEncuesta" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());
