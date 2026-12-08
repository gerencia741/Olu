-- La politica "propias" dejaba ver, dentro de la empresa A, las membresias
-- que la misma persona tiene en la empresa B. Eso filtraba ids de otra
-- empresa a consultas que no esperaban verlos (por ejemplo, la lista de
-- responsables asignables). Ahora el aislamiento es estricto: dentro de una
-- empresa solo existe esa empresa. El selector de empresa se arma como
-- sistema (src/lib/datos/configuracion.ts, empresasDelUsuario).

DROP POLICY propias ON "Membresia";

DROP POLICY visibles ON "Empresa";
CREATE POLICY actual ON "Empresa" FOR SELECT
  USING (id = app_empresa());
