-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL DEFAULT '',
    "precioUsuario" INTEGER NOT NULL,
    "maxUsuarios" INTEGER,
    "automatizaciones" BOOLEAN NOT NULL DEFAULT false,
    "modulos" BOOLEAN NOT NULL DEFAULT false,
    "stripePriceId" TEXT,
    "publico" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Suscripcion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PRUEBA',
    "pruebaHasta" TIMESTAMP(3),
    "periodoHasta" TIMESTAMP(3),
    "cancelaAlFinal" BOOLEAN NOT NULL DEFAULT false,
    "usuariosFacturados" INTEGER NOT NULL DEFAULT 0,
    "stripeClienteId" TEXT,
    "stripeSuscripcionId" TEXT,
    "nota" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadaEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Suscripcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoStripe" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "recibidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoStripe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_codigo_key" ON "Plan"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "Suscripcion_empresaId_key" ON "Suscripcion"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "Suscripcion_stripeClienteId_key" ON "Suscripcion"("stripeClienteId");

-- CreateIndex
CREATE UNIQUE INDEX "Suscripcion_stripeSuscripcionId_key" ON "Suscripcion"("stripeSuscripcionId");

-- AddForeignKey
ALTER TABLE "Suscripcion" ADD CONSTRAINT "Suscripcion_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Suscripcion" ADD CONSTRAINT "Suscripcion_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- Planes iniciales (se editan luego en la consola) ----------
INSERT INTO "Plan" ("id", "codigo", "nombre", "descripcion", "precioUsuario", "maxUsuarios", "automatizaciones", "modulos", "publico", "orden") VALUES
  ('plan_basico', 'BASICO', 'Básico', 'Contactos, oportunidades, agenda, tareas, conversaciones, catálogo y captura.', 1200, 3, false, false, true, 1),
  ('plan_profesional', 'PROFESIONAL', 'Profesional', 'Todo lo del Básico, más automatizaciones y módulos por industria.', 2900, 20, true, true, true, 2),
  ('plan_empresa', 'EMPRESA', 'Empresa', 'Todo lo del Profesional, sin tope de usuarios.', 4900, NULL, true, true, true, 3);

-- Las empresas que ya existían (la propia y las de demostración) quedan de cortesía.
INSERT INTO "Suscripcion" ("id", "empresaId", "planId", "estado", "actualizadaEn")
SELECT 'sus_' || e."id", e."id", 'plan_empresa', 'CORTESIA', CURRENT_TIMESTAMP FROM "Empresa" e;

-- El permiso de facturación va a los roles que ya administran la empresa.
UPDATE "Rol" SET "permisos" = array_append("permisos", 'FACTURACION')
WHERE "permisos" @> ARRAY['CONFIGURAR', 'USUARIOS']::text[] AND NOT ('FACTURACION' = ANY("permisos"));

-- ---------- Seguridad ----------
-- El catálogo de planes es de la plataforma: la aplicación solo lo lee.
GRANT SELECT ON "Plan" TO crm_app;

-- Cada empresa ve SOLO su suscripción y no la puede cambiar: el plan y el
-- estado los escriben el alta, el webhook de Stripe y la consola (sin RLS).
ALTER TABLE "Suscripcion" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON "Suscripcion" TO crm_app;
CREATE POLICY aislamiento ON "Suscripcion" FOR SELECT USING ("empresaId" = app_empresa());

-- Los eventos de Stripe no son de nadie: la aplicación no los ve.
ALTER TABLE "EventoStripe" ENABLE ROW LEVEL SECURITY;
