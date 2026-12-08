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
  onLog: () => {},
});

const nueva = !existsSync(carpeta);
if (nueva) await pg.initialise();
await pg.start();

try {
  await pg.createDatabase('crm');
} catch {
  // ya existe
}

console.log('Postgres de desarrollo listo en localhost:5433 (base "crm").');

async function apagar() {
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', apagar);
process.on('SIGTERM', apagar);
