-- Aislamiento entre empresas con Row Level Security.
--
-- La aplicacion hace todo el trabajo de una empresa dentro de una transaccion
-- que (1) fija app.empresa_id y app.usuario_id y (2) cambia al rol crm_app.
-- crm_app no es dueño de las tablas, asi que Postgres le aplica estas
-- politicas siempre: aunque una consulta olvide filtrar por empresa, la base
-- no devuelve ni acepta filas de otra.
--
-- El usuario dueño de las tablas (el que corre migraciones) no queda sujeto a
-- RLS. La aplicacion solo lo usa para el login y para dar de alta empresas
-- y usuarios (src/lib/db.ts, comoSistema).
--
-- En la nube: el usuario de conexion debe poder hacer SET ROLE crm_app
--   GRANT crm_app TO <usuario_de_la_app>;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_app') THEN
    CREATE ROLE crm_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO crm_app;

CREATE FUNCTION app_empresa() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.empresa_id', true), '') $$;

CREATE FUNCTION app_usuario() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.usuario_id', true), '') $$;

-- Tablas de negocio: cada fila pertenece a una empresa.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Membresia', 'Rol', 'DefinicionCampo', 'Compania', 'Contacto', 'Producto',
    'Embudo', 'Etapa', 'Oportunidad', 'OportunidadProducto', 'Auditoria'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING ("empresaId" = app_empresa()) WITH CHECK ("empresaId" = app_empresa())',
      t
    );
  END LOOP;
END
$$;

-- Una persona puede ver sus propias membresias en otras empresas
-- (para el selector de empresa), pero nada mas de esas empresas.
CREATE POLICY propias ON "Membresia" FOR SELECT
  USING ("usuarioId" = app_usuario());

-- Empresa: la actual y aquellas a las que la persona pertenece.
ALTER TABLE "Empresa" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON "Empresa" TO crm_app;
GRANT UPDATE ("nombre", "moneda") ON "Empresa" TO crm_app;
CREATE POLICY visibles ON "Empresa" FOR SELECT
  USING (
    id = app_empresa()
    OR EXISTS (
      SELECT 1 FROM "Membresia" m
      WHERE m."empresaId" = "Empresa".id AND m."usuarioId" = app_usuario()
    )
  );
CREATE POLICY editar_actual ON "Empresa" FOR UPDATE
  USING (id = app_empresa()) WITH CHECK (id = app_empresa());

-- Usuario es global. crm_app nunca puede leer passwordHash (permiso por
-- columna) y solo ve a las personas de la empresa actual.
ALTER TABLE "Usuario" ENABLE ROW LEVEL SECURITY;
GRANT SELECT ("id", "email", "nombre", "activo", "creadoEn") ON "Usuario" TO crm_app;
CREATE POLICY companeros ON "Usuario" FOR SELECT
  USING (
    id = app_usuario()
    OR EXISTS (
      SELECT 1 FROM "Membresia" m
      WHERE m."usuarioId" = "Usuario".id AND m."empresaId" = app_empresa()
    )
  );
