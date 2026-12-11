-- AlterTable
ALTER TABLE "Cita" ADD COLUMN     "eventoConexionId" TEXT,
ADD COLUMN     "eventoExterno" TEXT,
ADD COLUMN     "porSincronizar" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CalendarioConectado" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "membresiaId" TEXT NOT NULL,
    "proveedor" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "credenciales" TEXT NOT NULL,
    "leerOcupados" BOOLEAN NOT NULL DEFAULT true,
    "escribirCitas" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'CONECTADO',
    "ultimoError" TEXT,
    "usadoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarioConectado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CalendarioConectado_membresiaId_key" ON "CalendarioConectado"("membresiaId");

-- CreateIndex
CREATE INDEX "CalendarioConectado_empresaId_idx" ON "CalendarioConectado"("empresaId");

-- CreateIndex
CREATE INDEX "Cita_porSincronizar_idx" ON "Cita"("porSincronizar");

-- AddForeignKey
ALTER TABLE "CalendarioConectado" ADD CONSTRAINT "CalendarioConectado_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarioConectado" ADD CONSTRAINT "CalendarioConectado_membresiaId_fkey" FOREIGN KEY ("membresiaId") REFERENCES "Membresia"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Aislamiento por empresa
ALTER TABLE "CalendarioConectado" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "CalendarioConectado" TO crm_app;
CREATE POLICY aislamiento ON "CalendarioConectado" USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa());
