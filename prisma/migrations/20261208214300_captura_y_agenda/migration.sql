-- AlterTable
ALTER TABLE "EjecucionAutomatizacion" ADD COLUMN     "citaId" TEXT;

-- CreateTable
CREATE TABLE "Calendario" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "descripcion" TEXT,
    "duracionMin" INTEGER NOT NULL DEFAULT 30,
    "margenMin" INTEGER NOT NULL DEFAULT 0,
    "avisoHoras" INTEGER NOT NULL DEFAULT 2,
    "diasAdelante" INTEGER NOT NULL DEFAULT 30,
    "lugar" TEXT,
    "personas" TEXT[],
    "horario" JSONB NOT NULL DEFAULT '{}',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Calendario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cita" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "calendarioId" TEXT,
    "contactoId" TEXT NOT NULL,
    "responsableId" TEXT,
    "titulo" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3) NOT NULL,
    "lugar" TEXT,
    "notas" TEXT,
    "estado" TEXT NOT NULL DEFAULT 'PROGRAMADA',
    "origen" TEXT NOT NULL DEFAULT 'EQUIPO',
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cita_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Formulario" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "campos" JSONB NOT NULL DEFAULT '[]',
    "boton" TEXT NOT NULL DEFAULT 'Enviar',
    "gracias" TEXT NOT NULL DEFAULT '¡Gracias! Te contactaremos pronto.',
    "redirigirA" TEXT,
    "responsableId" TEXT,
    "etiquetas" TEXT[],
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Formulario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnvioFormulario" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "formularioId" TEXT NOT NULL,
    "contactoId" TEXT,
    "datos" JSONB NOT NULL,
    "paginaId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvioFormulario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pagina" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "bloques" JSONB NOT NULL DEFAULT '[]',
    "color" TEXT NOT NULL DEFAULT '#4b2c7e',
    "publicada" BOOLEAN NOT NULL DEFAULT false,
    "visitas" INTEGER NOT NULL DEFAULT 0,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pagina_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Calendario_empresaId_slug_key" ON "Calendario"("empresaId", "slug");

-- CreateIndex
CREATE INDEX "Cita_empresaId_responsableId_inicio_idx" ON "Cita"("empresaId", "responsableId", "inicio");

-- CreateIndex
CREATE INDEX "Cita_empresaId_contactoId_idx" ON "Cita"("empresaId", "contactoId");

-- CreateIndex
CREATE UNIQUE INDEX "Formulario_empresaId_slug_key" ON "Formulario"("empresaId", "slug");

-- CreateIndex
CREATE INDEX "EnvioFormulario_empresaId_formularioId_creadoEn_idx" ON "EnvioFormulario"("empresaId", "formularioId", "creadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "Pagina_empresaId_slug_key" ON "Pagina"("empresaId", "slug");

-- AddForeignKey
ALTER TABLE "Calendario" ADD CONSTRAINT "Calendario_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_calendarioId_fkey" FOREIGN KEY ("calendarioId") REFERENCES "Calendario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cita" ADD CONSTRAINT "Cita_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Formulario" ADD CONSTRAINT "Formulario_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Formulario" ADD CONSTRAINT "Formulario_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Membresia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvioFormulario" ADD CONSTRAINT "EnvioFormulario_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvioFormulario" ADD CONSTRAINT "EnvioFormulario_formularioId_fkey" FOREIGN KEY ("formularioId") REFERENCES "Formulario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvioFormulario" ADD CONSTRAINT "EnvioFormulario_contactoId_fkey" FOREIGN KEY ("contactoId") REFERENCES "Contacto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pagina" ADD CONSTRAINT "Pagina_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aislamiento por empresa, igual que el resto de tablas de negocio.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Calendario', 'Cita', 'Formulario', 'EnvioFormulario', 'Pagina'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;
