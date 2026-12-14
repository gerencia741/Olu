# Publicar olú en Railway

Pasos para la primera versión en la nube, con la dirección gratuita de
Railway (el dominio propio va después). El detalle de cada variable está en
el README, sección *Poner en la nube*.

Railway ya no lee `railway.json` en servicios nuevos (*Config as Code* está
en desuso), así que las migraciones y el chequeo de salud se configuran a
mano en el paso 2.6. Sin eso la base queda vacía y la app falla.

## 1. GitHub

1. En <https://github.com/new> crea un repositorio **privado** llamado
   `olu`, sin README ni .gitignore (vacío).
2. Pasa la dirección del repositorio para subir el código (rama `master`).

## 2. Proyecto en Railway

1. Entra a <https://railway.com> con tu cuenta de GitHub. Para dejarlo
   encendido hace falta el plan *Hobby* (USD 5 al mes de base más el uso).
2. *New Project* → *Deploy from GitHub repo* → elige `olu`. Dale permiso a
   Railway solo sobre ese repositorio.
3. En el mismo proyecto: *Create* → *Database* → *PostgreSQL*.
4. En el servicio de Postgres → *Backups*: activa los respaldos diarios.
   Los respaldos automáticos solo existen en el plan *Pro*; en *Hobby*,
   saca una copia con `pg_dump` al menos cada semana.
5. En el servicio de la app → *Settings* → *Networking* → *Generate Domain*
   (puerto `8080`). Anota la dirección (algo como
   `olu-production.up.railway.app`).
6. En el servicio de la app → *Settings* → *Deploy*:
   - *Pre-deploy Command*: `npm run db:desplegar` (aplica las migraciones).
   - *Healthcheck Path*: `/api/salud`.
   - *Custom Start Command*: déjalo vacío (usa `npm start`).
7. En *Settings* → *Scale*, la región más cercana a tus usuarios (para
   Ecuador, *US East*), igual en Postgres. En *Source*, la rama `master`.

## 3. Variables del servicio de la app

En el servicio de la app → *Variables*:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (así, literal: Railway la llena) |
| `URL_PUBLICA` | `https://` + la dirección del paso 2.5 |
| `SESSION_SECRET` | genérala (abajo) |
| `CIFRADO_SECRET` | genérala (abajo) y **guárdala también en tu gestor de contraseñas** |
| `PORT` | `8080` |
| `ADMIN_PLATAFORMA` | tu correo |
| `CORREO_SMTP_HOST`, `CORREO_SMTP_PUERTO`, `CORREO_SMTP_USUARIO`, `CORREO_SMTP_CLAVE`, `CORREO_REMITENTE` | del servicio de correo (paso 4) |

Para generar los secretos, en la carpeta del proyecto en tu computadora:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

La primera es `SESSION_SECRET`; la segunda, `CIFRADO_SECRET`. Pégalas
directo en Railway: no las mandes por chat ni correo.

Sin las variables de correo el servidor **no arranca** en producción (lo
dice en el registro): así nunca queda sin poder recuperar contraseñas.

## 4. Correo del sistema

Mientras no haya dominio propio, sirve un servicio transaccional que deje
verificar un solo remitente, por ejemplo Brevo (plan gratis, 300 correos al
día). Verifica el correo remitente en *Remitentes*.

**Railway bloquea las conexiones SMTP salientes fuera del plan Pro** (el
envío termina en `Connection timeout`). En Hobby usa la API de Brevo, que va
por HTTPS: *SMTP y API* → *Claves API* → crea una clave.

- `CORREO_BREVO_API_KEY`: la clave API de Brevo
- `CORREO_REMITENTE`: `olú <el-correo-verificado>`

Con plan Pro (o en otro hosting) también sirve SMTP: `CORREO_SMTP_HOST`
(`smtp-relay.brevo.com`), `CORREO_SMTP_PUERTO` (`587`),
`CORREO_SMTP_USUARIO` y `CORREO_SMTP_CLAVE`. Si están la clave API y SMTP,
se usa la API.

El mismo bloqueo afecta a los correos que cada empresa manda a sus clientes
por su propio buzón SMTP: en Railway Hobby no salen.

Sin dominio propio (y sus registros SPF y DKIM) algunos correos pueden caer
en spam. Cuando haya dominio, se verifica en el servicio y se cambia el
remitente.

## 5. Primera versión

1. Railway compila y despliega solo al conectar el repositorio. Si falla,
   el motivo está en *Deployments* → *View logs* (líneas `[entorno]`).
2. Abre `https://<tu-dirección>/api/salud`: debe decir
   `{"ok":true,"base":true,"rls":true}`.
3. En `/registro` crea Financial Freedom con la plantilla *Seguros e
   inversión* y el correo de `ADMIN_PLATAFORMA`. Confirma el correo.
4. En `/plataforma` pon Financial Freedom en **Cortesía** con el plan
   Empresa.
5. **No** corras `npm run db:seed` en la nube.

Cada vez que se sube algo a `master`, Railway publica una versión nueva:
migra la base, arranca y, si `/api/salud` no responde, sigue la anterior.

## 6. Después, una por una

Conectar y probar con cuentas reales (guía de pruebas en
`docs/guia-de-pruebas.md`):

1. Correo de la empresa (IMAP y SMTP) en *Configuración → Canales*.
2. WhatsApp (Meta): app, número y plantillas aprobadas; el webhook es la
   dirección que muestra olú en la ficha de cada canal.
3. Messenger e Instagram (Meta).
4. Google Calendar y Outlook: apps de OAuth con la dirección de vuelta que
   indica el README (sección *Agenda con Google Calendar y Outlook*).
5. Asistente de IA: `ANTHROPIC_API_KEY`.
6. Cobros a clientes: Stripe y PayPhone de cada empresa.
7. Venta de olú: Stripe de la entidad en EE. UU.
8. Dominio propio: cambiar `URL_PUBLICA`, los webhooks y las direcciones de
   vuelta de OAuth.
