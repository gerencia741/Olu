-- Quien configura la empresa puede encender o apagar sus módulos por industria
-- (la política editar_actual ya limita el cambio a la empresa actual).
GRANT UPDATE ("modulos") ON "Empresa" TO crm_app;
