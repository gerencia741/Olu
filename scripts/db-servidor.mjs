// Postgres local para desarrollo, sin instalar nada en el sistema.
// Guarda los datos en .pgdata/ y escucha en el puerto 5433.
// En la nube se usa un Postgres administrado y este script no corre.
//
//   npm run db:servidor     (dejarlo corriendo en una terminal aparte)

import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const carpeta = resolve('.pgdata');
const pg = new EmbeddedPostgres({
  databaseDir: carpeta,
  user: 'postgres',
  password: 'postgres',
  port: 5433,
  persistent: true,
  // Sin esto, en Windows initdb toma la codificación del sistema (WIN1252)
  // y la base rechaza caracteres como → o emojis.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
});

const nueva = !existsSync(carpeta);
if (nueva) await pg.initialise();
await pg.start();

// Se crea desde template0 para fijar UTF8 aunque el clúster sea antiguo.
const cliente = pg.getPgClient();
await cliente.connect();
const { rows } = await cliente.query(
  "SELECT pg_encoding_to_char(encoding) AS codificacion FROM pg_database WHERE datname = 'crm'",
);
if (rows.length === 0) {
  await cliente.query(
    "CREATE DATABASE crm ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0",
  );
} else if (rows[0].codificacion !== 'UTF8') {
  console.warn(
    `La base "crm" está en ${rows[0].codificacion} y no acepta todos los caracteres. ` +
      'Bórrala (DROP DATABASE crm), vuelve a iniciar este script, y luego migra y siembra.',
  );
}
await cliente.end();

console.log('Postgres de desarrollo listo en localhost:5433 (base "crm").');

async function apagar() {
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', apagar);
process.on('SIGTERM', apagar);
