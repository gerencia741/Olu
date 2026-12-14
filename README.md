# olú — CRM multiempresa

Marca: logo en `src/componentes/Logo.tsx` y `src/app/icon.svg`; colores
morado `#2C1A4B`, rosa `#F5C8DC` y crema `#FAF5F1` (variables `--olu-*` en
`src/app/globals.css`).

CRM configurable para cualquier industria: el mismo sistema sirve a una
asesora de seguros, a una concesionaria de autos o a cualquier negocio que
venda algo. Cada empresa cliente (tenant) tiene sus datos aislados y adapta el
CRM a lo que vende sin tocar código.

Financial Freedom es la primera empresa que lo usa (plantilla *Seguros e
inversión*, con el módulo *Pólizas y comisiones* encendido).

## Qué configura cada empresa

| Pieza | Para qué |
|---|---|
| **Campos personalizados** | Datos propios en contactos, oportunidades, productos y compañías (texto, número, moneda, fecha, sí/no, listas…). Un campo puede ser **confidencial**. |
| **Catálogo de productos** | Lo que vende: autos con VIN y kilometraje, pólizas con aseguradora y plazo, servicios… con o sin inventario. |
| **Embudos y etapas** | Uno o varios procesos de venta, cada etapa con su probabilidad de cierre. |
| **Roles** | Qué ve cada rol (toda la empresa, su equipo o solo lo suyo) y qué puede hacer. |
| **Usuarios y equipos** | Cada persona tiene un supervisor; una misma persona puede estar en varias empresas. |
| **Módulos por industria** | Piezas propias de un negocio que se encienden en *Configuración → Módulos* (hoy: *Pólizas y comisiones*). Al apagarlas no se borra nada. |

Una empresa nueva arranca desde una **plantilla por industria**
(`src/nucleo/plantillas.ts`): *General*, *Seguros e inversión* y
*Concesionaria de vehículos*. Agregar una industria es agregar un objeto ahí.

## Seguridad: las tres reglas que no se rompen

1. **Aislamiento entre empresas en la base de datos.** Todo dato de negocio se
   lee y escribe dentro de `conEmpresa()` (`src/lib/db.ts`), que fija la
   empresa en la transacción y cambia al rol `crm_app`. Postgres aplica Row
   Level Security: aunque una consulta olvide filtrar, la base no devuelve ni
   acepta filas de otra empresa. `comoSistema()` salta esa protección y solo
   se usa para login, cambio de empresa y altas. Lo prueban
   `tests/db/aislamiento.test.ts`.
2. **Lo confidencial no llega al navegador.** Los valores de campos
   confidenciales se recortan al armar el modelo de vista (`recortar()` en
   `src/nucleo/campos.ts`), no al pintar: todo objeto que una página de
   servidor entrega a React viaja al navegador aunque no se muestre. Al guardar,
   `fusionar()` conserva los valores que el usuario no podía ver.
3. **El alcance del rol va en toda consulta** de contactos y oportunidades
   (`filtroResponsable` / `alcanzaA` en `src/lib/contexto.ts`).

> En modo desarrollo React agrega un canal de depuración que serializa valores
> internos del servidor. Desaparece en producción, pero el servidor de
> desarrollo nunca debe quedar expuesto a usuarios reales.

## Estructura

    src/nucleo/        lógica pura y probada: campos, permisos, plantillas, equipos,
                       horarios y espacios libres de la agenda (agenda.ts)
    src/lib/db.ts      única puerta a la base (conEmpresa / comoSistema)
    src/lib/contexto.ts  quién pide, en qué empresa, con qué permisos
    src/lib/datos/     modelos de vista por entidad (aquí se recorta lo confidencial)
    src/app/           pantallas
    src/canales/       WhatsApp Cloud API, correo (SMTP/IMAP) y cifrado de credenciales
    src/app/api/canales/  webhook de WhatsApp y lectura programada del correo
    src/automatizaciones/ reglas (disparadores, pasos, ramas, validación), recetas y webhooks
    src/app/api/webhooks/ webhook de entrada de las automatizaciones
    src/campanas/         reglas de campañas: segmento, destinatarios, bajas y métricas
    src/correo/diseno.ts  correos con diseño: bloques, HTML para correo y texto plano
    src/reportes/         periodos de los reportes (lógica pura)
    src/cobros/reglas.ts  cotizaciones y cobros: líneas, totales en centavos, estados, PayPhone
    src/lib/pasarelas.ts  Stripe y PayPhone con las credenciales de cada empresa
    src/lib/datos/cobros.ts, cobros-publico.ts, proveedores-pago.ts  equipo, cliente y formas de pago
    src/app/d/, src/app/pago/  enlace del cliente (/d/<token>) y vuelta de Stripe y PayPhone
    src/lib/datos/reportes.ts  consultas de los reportes, con el alcance de cada rol
    src/contactos/        filtros de contactos y reglas para importar un CSV
    src/nucleo/csv.ts     leer y escribir CSV (Excel en español, sin fórmulas)
    src/lib/datos/listas.ts, importar.ts  listas, lote, exportar, duplicados e importación
    src/lib/datos/automatizaciones.ts  motor: emitir eventos y correr los pasos
    src/captura/       campos de formulario, bloques de página y antispam
    src/app/f, r, p/   formularios, reservas y páginas públicas (sin sesión)
    src/modulos/registro.ts   módulos por industria disponibles
    src/modulos/seguros/  motor de comisiones, reglas de pólizas y lectura del PDF
    src/lib/datos/polizas.ts  pólizas, depósitos y cartera (aquí se recorta la comisión)
    src/plataforma/planes.ts  reglas de la venta: estado real de la suscripción, topes
    src/lib/datos/suscripcion.ts  Stripe: Checkout, portal, webhook y usuarios facturados
    src/lib/datos/plataforma.ts   consola de la plataforma (/plataforma)
    src/app/registro, precios/    alta de empresas y planes públicos
    src/app/recuperar, verificar/  recuperar contraseña y confirmar correo
    src/nucleo/entorno.ts  revisión de variables al arrancar (src/instrumentation.ts)
    src/lib/correo-sistema.ts  correos de la plataforma (no los de cada empresa)
    prisma/            esquema, migraciones (incluida la de RLS) y semilla
    tests/             pruebas sin base; tests/db/ pruebas contra Postgres

## Poner en marcha (desarrollo)

No hace falta instalar Postgres: `npm run db:servidor` levanta uno embebido en
`.pgdata/`, puerto 5433. Déjalo corriendo en una terminal aparte. La base
`crm` se crea en UTF8: en Windows Postgres usaría WIN1252 y rechazaría
caracteres como → o emojis. Si el script avisa que la base no está en UTF8,
bórrala y vuelve a migrar y sembrar.

```bash
npm install
npm run db:servidor      # terminal 1, se queda corriendo
npx prisma migrate dev   # terminal 2: crea las tablas y la seguridad
npm run db:seed          # dos empresas de demostración
npm run dev              # http://localhost:3000
```

`.env` necesita:

    DATABASE_URL="postgresql://postgres:postgres@localhost:5433/crm?schema=public"
    SESSION_SECRET="<cadena aleatoria de 32+ caracteres>"
    CIFRADO_SECRET="<32 bytes en base64>"   # cifra tokens y claves de los canales
    # Opcionales:
    CRON_SECRET="<16+ caracteres>"          # habilita /api/canales/correo y /api/automatizaciones
    AUTOMATIZACIONES_PROCESO=apagado        # no correr las esperas dentro del servidor
    AUTOMATIZACIONES_CADA_MS=30000          # cada cuánto revisa las esperas vencidas (y envía lotes de campañas)
    CAMPANAS_LOTE=20                        # mensajes por campaña en cada vuelta (20 cada 30 s = 40 por minuto)
    URL_PUBLICA="https://crm.ejemplo.com"   # URL del webhook de WhatsApp, enlaces de correos y Stripe
    CORREO_SMTP_HOST=... CORREO_REMITENTE=...  # correo del sistema; sin él, en desarrollo se muestra en la consola
    CORREO_PROCESO=apagado                  # no leer los buzones de correo desde el servidor
    ADMIN_PLATAFORMA="tu@correo.com"        # quién entra a /plataforma (separados por coma)
    STRIPE_SECRET_KEY="sk_test_..."         # sin ella, el pago en línea queda apagado
    STRIPE_WEBHOOK_SECRET="whsec_..."       # del endpoint /api/stripe/webhook

Para generar `CIFRADO_SECRET`:
`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
Si se pierde o se cambia, hay que volver a escribir las credenciales de cada canal.

Usuarios de la semilla (clave `Cambiar123*`):

| Correo | Empresa | Rol |
|---|---|---|
| gerencia@titania.com.ec | las dos | Administrador / Gerente |
| coach@financialfreedom.ec | Financial Freedom | Coach |
| asesor1@ / asesor2@financialfreedom.ec | Financial Freedom | Asesor |
| jefe@autosdelvalle.test | Autos del Valle (demo) | Jefe de ventas |
| vendedor1@ / vendedor2@autosdelvalle.test | Autos del Valle (demo) | Vendedor |

Financial Freedom queda de *cortesía* (no paga); Autos del Valle arranca en
prueba de 14 días. Para entrar a la consola, pon tu correo en
`ADMIN_PLATAFORMA`.

```bash
npm test          # campos, fechas, agenda, captura, seguros, PDF, planes, acceso y campañas
npm run test:db   # aislamiento entre empresas (necesita db:servidor)
```

## Poner en la nube

Paso a paso para Railway, la opción elegida: [docs/despliegue-railway.md](docs/despliegue-railway.md).

olú es una aplicación Node normal (`npm run build` y `npm start`) más una base
Postgres. Lo más simple es un hosting que deje **un proceso siempre
encendido** (Railway, Render, Fly.io o un servidor propio): así las
automatizaciones y la lectura de buzones corren dentro del servidor, sin
crons. En un hosting sin proceso permanente (Vercel) también funciona, con
crons (ver el paso 6).

### 1. Base de datos

Postgres administrado, versión 15 o más nueva (Neon, Supabase, RDS, el de
Railway o Render), creada en **UTF8** y en una región cerca del servidor.
Activa los **respaldos automáticos** del proveedor con recuperación a un
momento dado (*point-in-time recovery*) de al menos 7 días.

La migración crea el rol `crm_app` (el que tiene RLS) y le da membresía al
usuario que corre las migraciones. Si la app se conecta con **otro** usuario,
dásela a mano: `GRANT crm_app TO <usuario_de_la_app>;`. El chequeo de salud
avisa si falta (`"rls": false`).

### 2. Servicio de la aplicación

| | |
|---|---|
| Node | 22.18 o más nuevo |
| Instalar y compilar | `npm ci && npm run build` (`postinstall` genera el cliente de Prisma) |
| Antes de cada versión | `npm run db:desplegar` (aplica las migraciones pendientes) |
| Arrancar | `npm start` (escucha en `PORT`) |
| Chequeo de salud | `GET /api/salud` → 200 con `{"ok":true,"base":true,"rls":true}` |
| Instancias | **una**. Los frenos de intentos de login y el proceso de automatizaciones viven en memoria: con varias instancias, apaga los procesos en todas menos una (`AUTOMATIZACIONES_PROCESO=apagado`, `CORREO_PROCESO=apagado`). |

Si el hosting no tiene un paso "antes de cada versión", usa
`npm run produccion` como comando de arranque: migra y arranca.

**No corras `npm run db:seed` en producción**: crea empresas y usuarios de
demostración con una clave conocida.

### 3. Variables de entorno

| Variable | |
|---|---|
| `DATABASE_URL` | la de tu Postgres, con `?sslmode=require` si el proveedor lo pide |
| `SESSION_SECRET` | 32+ caracteres al azar. Cambiarla cierra todas las sesiones. |
| `CIFRADO_SECRET` | 32 bytes en base64. **Guárdala aparte**: si se pierde, hay que volver a escribir las credenciales de todos los canales. |
| `URL_PUBLICA` | `https://crm.tudominio.com` |
| `CORREO_BREVO_API_KEY` o `CORREO_SMTP_HOST`, `CORREO_SMTP_PUERTO`, `CORREO_SMTP_USUARIO`, `CORREO_SMTP_CLAVE`; y `CORREO_REMITENTE` | correo del sistema (paso 4) |
| `ADMIN_PLATAFORMA` | tu correo (y el de quien más administre olú) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | cuando conectes Stripe (*Venta y cobro*) |
| `CRON_SECRET` | solo si apagas los procesos internos (paso 6) |
| `ANTHROPIC_API_KEY` | para el asistente de IA en las conversaciones (*Asistente de IA*). Sin ella, la IA no aparece. |
| `IA_TOPE_MES` | usos de IA por empresa al mes (por defecto 1500) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | para que cada persona conecte su Google Calendar (*Agenda con Google Calendar y Outlook*) |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | ídem para Outlook / Microsoft 365 |

Al arrancar en producción olú revisa estas variables: si falta algo esencial
(`URL_PUBLICA` con https, los secretos, el correo del sistema, Stripe a
medias) **no arranca** y deja el motivo en el registro, así el hosting sigue
sirviendo la versión anterior.

Para generar los secretos:

    node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # SESSION_SECRET
    node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"      # CIFRADO_SECRET

### 4. Dominio y correo del sistema

- Apunta `crm.tudominio.com` al hosting; el certificado HTTPS lo pone el
  proveedor. olú manda HSTS, así que desde ese momento el dominio solo se
  abre con https.
- El correo del sistema (recuperar contraseña, confirmar correo) sale por
  SMTP de un servicio transaccional: Amazon SES, Postmark, Resend, Brevo…
  o por la API de Brevo (`CORREO_BREVO_API_KEY`), que va por HTTPS y sirve
  donde el hosting bloquea SMTP (Railway, fuera del plan Pro).
  Verifica el dominio en ese servicio y agrega sus registros **SPF y DKIM**
  (y una política DMARC) en tu DNS; sin eso, los correos caen en spam.

### 5. Tu empresa y tu acceso

1. Entra a `/registro` y crea Financial Freedom con la plantilla *Seguros e
   inversión*, con el correo que pusiste en `ADMIN_PLATAFORMA`.
2. Confirma tu correo con el enlace que llega.
3. En `/plataforma` abre Financial Freedom y ponla en **Cortesía** con el plan
   Empresa: no paga y no vence.
4. Invita a tu equipo desde *Configuración → Usuarios*.

### 6. Hosting sin proceso permanente (opcional)

Con `AUTOMATIZACIONES_PROCESO=apagado`, `CORREO_PROCESO=apagado` y
`CRON_SECRET`, programa dos llamadas con la cabecera
`Authorization: Bearer <CRON_SECRET>`:

| Cada | Llamada |
|---|---|
| 1 minuto | `POST /api/automatizaciones` (también envía los lotes de las campañas) |
| 2–5 minutos | `POST /api/canales/correo` |

### 7. Respaldos

- Los automáticos del proveedor son la primera línea. **Prueba una
  restauración** antes de abrir al público (a una base aparte) y luego una
  vez al trimestre.
- Además, una copia propia fuera del proveedor, por ejemplo semanal:

      pg_dump --format=custom --no-owner "$DATABASE_URL" > olu-$(date +%F).dump
      pg_restore --no-owner --dbname "<otra base vacía>" olu-AAAA-MM-DD.dump

  La copia contiene datos de clientes: guárdala cifrada y con acceso
  restringido. Las credenciales de canales van cifradas con
  `CIFRADO_SECRET`, que **no** está en la copia: respáldala por separado.

### 8. Antes de abrir el alta al público

- [ ] `/api/salud` responde `"ok": true`.
- [ ] Recuperar contraseña y confirmar correo llegan a la bandeja (no a spam).
- [ ] Stripe en vivo (*Venta y cobro*): cuenta a nombre de la entidad en EE.
      UU., precios, webhook y portal de clientes.
- [ ] **Términos de uso y política de privacidad** enlazados desde /registro
      y /precios.
- [ ] Un monitor externo (UptimeRobot, Better Stack…) sobre `/api/salud`.
- [ ] Restauración de respaldo probada.

### Lo que ya trae para producción

- Revisión de variables al arrancar (arriba).
- Cabeceras de seguridad: HSTS, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy` y prohibido meter el CRM en un iframe; los
  formularios, reservas, encuestas y páginas públicas (`/f`, `/r`, `/e`, `/p`) sí se pueden
  incrustar.
- Freno de intentos de login (8 por correo y 30 por IP cada 15 minutos).
- Recuperar contraseña con enlaces de un solo uso (vencen en una hora, en la
  base solo queda su hash) y la misma respuesta exista o no el correo.
  Cambiar la contraseña cierra las sesiones abiertas en otros equipos.
- Confirmación de correo al darse de alta; hace falta para pagar.

## Fases

1. **Núcleo multiempresa** ✓
2. **Actividades** ✓: notas, tareas, llamadas y reuniones en la ficha del
   contacto y de la oportunidad; historial automático (alta, cambio de
   responsable, cambio de etapa, ganada/perdida); bandeja de *Tareas* con
   vencidas, de hoy y próximas, propias o del equipo. Fechas y vencimientos en
   la zona horaria de cada empresa (`src/nucleo/fechas.ts`).
3. **Conversaciones** ✓: bandeja única de WhatsApp Business (API oficial de
   Meta), correo (SMTP/IMAP de cualquier proveedor) y un canal de prueba. Quien
   escribe y no está en el CRM se crea como contacto a cargo del responsable
   del canal; cada quien ve solo las conversaciones de sus contactos.
4. **Automatizaciones** ✓: *cuando pasa algo, haz esto*. Disparadores: se crea
   un contacto, llega un mensaje (por canal, con palabras clave o solo el
   primero) y una oportunidad entra en una etapa. Pasos: enviar mensaje,
   esperar, seguir solo si (no respondió, etiquetas, sin responsable), crear
   tarea, asignar o repartir responsable, etiquetas, crear o mover
   oportunidad y nota en el historial. Recetas listas para empezar y registro
   de cada contacto que la recorre.
5. **Agenda, formularios y páginas de captura** ✓: citas por contacto y una
   agenda semanal (propia o del equipo); calendarios de reserva en línea con
   horario, aviso mínimo, margen y reparto entre varias personas; formularios
   con campos del CRM (incluidos los propios) que se pueden incrustar en otra
   web; páginas de captura armadas por bloques. Nuevos disparadores *se llenó
   un formulario* y *se agendó una cita*, y el paso *esperar hasta antes o
   después de la cita* (receta *Confirmación y recordatorio de cita*).
6. **Módulos por industria** ✓: cada empresa enciende los que necesita. El
   primero, *Pólizas y comisiones*: registro de pólizas emitidas con su PDF
   (que se lee para verificar lo tecleado), tabla de comisión por producto,
   comisión proyectada y ganada por póliza, bajas sin perder historial,
   depósitos de la aseguradora y cartera por cobrar por asesor y producto.
   Disparadores *se registra una póliza* y *una póliza se cae*.
7. **Venta del software** ✓: /precios y alta de empresas con 14 días de
   prueba, tres planes por usuario (Básico, Profesional, Empresa) con topes de
   usuarios y funciones, cobro recurrente con Stripe, página *Plan y pago*,
   bloqueo de cuentas vencidas y consola de la plataforma.
8. **Lista para la nube** ✓: guía de despliegue, revisión de variables al
   arrancar, chequeo de salud, cabeceras de seguridad, freno de intentos de
   login, recuperar contraseña, confirmar correo y lectura de buzones dentro
   del servidor.
9. **Campañas masivas** ✓: envíos por correo y WhatsApp (plantillas de Meta
   con variables) a segmentos de contactos, programados o al instante, por
   lotes; bajas con un clic o respondiendo BAJA; métricas de envío, entrega,
   lectura, respuestas y bajas.
10. **Base de contactos** ✓: importar desde CSV/Excel con columnas que se
   reconocen solas y sin duplicar (por correo o teléfono), historial y
   *deshacer*; exportar a CSV (con permiso y auditoría); filtros y listas
   guardadas (propias o del equipo) que también sirven como público de una
   campaña; acciones en lote (etiquetar, quitar etiqueta, cambiar responsable,
   eliminar); detectar y fusionar duplicados.
11. **Automatizaciones avanzadas** ✓: ramas *si / si no* (anidables) con
   condiciones sobre etiquetas, correo, teléfono, origen, oportunidades y
   campos propios; paso *Terminar aquí*; disparadores nuevos: *se le pone una
   etiqueta*, *fecha del contacto* (cumpleaños, renovaciones, cada año o una
   vez), *días sin actividad*, *oportunidad estancada* y *webhook de entrada*;
   paso *enviar a otra app* (webhook de salida firmado).
12. **Correos con diseño y reportes** ✓: editor de correos por bloques
   (título, texto, botón, imagen, línea, espacio) con vista previa en
   computadora y celular, en campañas y en el paso *Enviar mensaje*; página de
   *Reportes* con periodos, comparación con el periodo anterior, origen de los
   contactos, embudos, equipo, canales, campañas y automatizaciones, y CSV.
13. **Cotizaciones y cobros a clientes** ✓: cada empresa cotiza y cobra a sus
   clientes con un enlace; el cliente acepta la cotización o paga con
   tarjeta (Stripe, con la cuenta de la empresa), PayPhone (Ecuador) o
   transferencia; pagos parciales y registrados a mano; disparadores *un
   cliente paga un cobro* y *un cliente acepta una cotización*; *Cobrado* en
   Reportes. No emite facturas tributarias.
14. **Asistente de IA en las conversaciones** ✓: cada empresa le cuenta a la
   IA lo que sabe de su negocio; en *solo sugiere* propone respuestas que una
   persona revisa, y en *responde sola* contesta por WhatsApp y correo, pone
   etiquetas según criterios de la empresa y pasa la conversación al equipo
   cuando hace falta (disparador *la IA pasa una conversación a una
   persona*). Resumen de la conversación como nota. Viene con los planes que
   traen automatizaciones.
15. **Facebook Messenger e Instagram** ✓: mensajes directos de una página de
   Facebook y de una cuenta profesional de Instagram en la misma bandeja, con
   la API oficial de Meta; respuestas dentro de las 24 h (7 días con *Human
   Agent*), avisos de entregado y leído, automatizaciones y asistente de IA
   también ahí. Sin campañas, porque Meta no las permite.
16. **Cobros recurrentes** ✓: mensualidades, planes y cuotas que olú emite
   solo cada periodo y manda por WhatsApp o correo; tarjeta guardada con
   Stripe para cobrarlos solos; recordatorio y disparador *un cobro vence sin
   pagarse*; ingreso recurrente al mes.
17. **Agenda con Google Calendar y Outlook** ✓: cada persona conecta su
   calendario; lo ocupado allá no se ofrece en las reservas en línea y sus
   citas de olú se copian allá (y se mueven o se borran con ellas).
18. **Contratos con firma** ✓: plantillas con los datos del contacto y de la
   cotización, enlace para leer y firmar desde el celular (firma dibujada),
   registro de quién firmó, cuándo, desde qué IP y con qué texto (huella
   SHA-256), copia en PDF, aviso al autor y disparador *un cliente firma un
   contrato*.
19. **Reseñas y reputación** ✓: enlace para que el cliente califique de 1 a
   5 estrellas (a mano o con el paso *Pedir reseña* de las automatizaciones),
   invitación a Google para todos, tarea al equipo cuando la calificación es
   baja, promedio y reparto en el panel, y disparador *un cliente califica su
   experiencia*.
20. **Encuestas de varios pasos** ✓: una pregunta por pantalla (opciones,
   varias opciones, sí/no, escala de 0 a 10, número, texto), saltos según la
   respuesta, puntaje por opción con resultados y etiquetas por rango,
   respuestas copiadas a campos del contacto, resumen con NPS y disparador
   *alguien responde una encuesta* (con rango de puntaje).

## Contactos: importar, exportar y listas

- **Importar** (*Contactos → Importar*, permiso *Importar*): sube un CSV
  (desde Excel: *Guardar como → CSV UTF-8*; también se aceptan los CSV con
  punto y coma y los de Windows-1252). Las columnas se reconocen por nombre en
  español o inglés y por los campos propios de la empresa; puedes cambiarlas.
  Antes de importar, *Revisar* dice cuántos entran nuevos, cuántos se
  completan y qué filas tienen problemas (correo inválido, fecha que no
  existe, repetida en el archivo…). Un contacto que ya existe (mismo correo, o
  los mismos 9 últimos dígitos del teléfono) no se duplica: se completa solo
  lo que le falta y se suman las etiquetas; nunca se borra lo que tenía. Si
  está a cargo de alguien fuera de tu alcance, no se toca. Hasta 5.000 filas
  por archivo. *Deshacer* borra los contactos que creó esa importación
  (menos los que ya tienen pólizas). Las automatizaciones de *contacto nuevo*
  solo corren si marcas la casilla.
- **Exportar** (permiso *Exportar*): descarga en CSV los contactos del filtro
  actual que tu rol puede ver; los campos sensibles solo salen si puedes
  verlos. Punto y coma para Excel en español (`?sep=coma` para otros
  programas). Las celdas que empiezan con = + - @ se protegen para que Excel
  no las ejecute como fórmula. Cada exportación queda en la auditoría.
- **Listas**: cualquier filtro (etiquetas, origen, responsable, fechas, si
  tiene correo o teléfono, oportunidades) se guarda como lista, para ti o para
  todo el equipo. En una campaña se elige la lista como público; se usa el
  filtro tal como esté al enviar.
- **Duplicados** (permiso *Eliminar*): agrupa los contactos con el mismo
  correo o teléfono. Al fusionar, oportunidades, historial, conversaciones,
  citas, formularios, pólizas y campañas pasan al principal; se completan sus
  datos vacíos, se suman las etiquetas y se respeta cualquier baja.

## Conectar canales

En *Configuración → Canales*:

- **WhatsApp Business** (API oficial de Meta). Hace falta una app en Meta for
  Developers con el producto WhatsApp, el *Phone number ID*, un token
  permanente de usuario del sistema y el *App Secret*. Al crear el canal, olú
  muestra la URL del webhook y el token de verificación para pegarlos en Meta
  (campo `messages`). Cada aviso se valida con la firma `X-Hub-Signature-256`.
  Regla de Meta: 24 h después del último mensaje del cliente solo se pueden
  enviar **plantillas aprobadas**. Las campañas pueden llenar sus variables
  ({{1}}, {{2}}…) con datos del contacto; los mensajes sueltos y las
  automatizaciones las mandan sin variables.
- **Correo**: servidores SMTP e IMAP y la clave (en Gmail o Microsoft 365, una
  clave de aplicación). El buzón se lee con *Revisar correo* o con un cron que
  llame `POST /api/canales/correo` con `Authorization: Bearer <CRON_SECRET>`.
  La primera lectura solo marca el punto de partida.
- **Facebook Messenger e Instagram** (Messenger Platform de Meta). Hace falta
  una app en Meta for Developers con Messenger (y la API de Instagram para
  Instagram), el id de la página de Facebook o de la cuenta profesional de
  Instagram (conectada a una página), un token de la página de larga duración
  (`pages_messaging` / `instagram_manage_messages`) y el *App Secret*. olú
  prueba el token al guardarlo y muestra la URL del webhook
  (`/api/canales/<id>/meta`) y el token de verificación; la firma se valida
  igual que en WhatsApp. Reglas de Meta: **el cliente escribe primero** (no se
  puede empezar una conversación ni mandar campañas) y se responde dentro de
  24 h; con el permiso *Human Agent* aprobado, una persona del equipo puede
  responder hasta 7 días (las automatizaciones y la IA, solo 24 h). El
  contacto se crea con el nombre que da Meta y sin teléfono: si ya existía,
  se junta con *Duplicados*.
- **Prueba**: no envía nada; permite simular mensajes entrantes.

Las credenciales se guardan cifradas (AES-256-GCM) y nunca llegan al navegador.

## Automatizaciones

En *Automatizaciones* (quien puede configurar). Se guardan pausadas; al
activarlas corren con cada evento nuevo, no con lo que ya pasó.

- Cada contacto que entra queda como una **ejecución** con una copia de los
  pasos: editar la automatización no altera a quien ya va a mitad de camino.
- Los pasos corren al instante; los que vienen después de una **espera** los
  retoma el propio servidor cada 30 s. En la nube (servidores que se apagan)
  hay que llamar `POST /api/automatizaciones` con
  `Authorization: Bearer <CRON_SECRET>` cada minuto y poner
  `AUTOMATIZACIONES_PROCESO=apagado`.
- Una automatización puede disparar otra (p. ej. mover una oportunidad), hasta
  3 niveles, para que no se llamen en círculo.
- Si un paso falla (un canal desactivado, una etapa borrada) la ejecución
  queda *Falló* con el motivo; desde la página se puede sacar a un contacto.
- **Si… / si no**: un paso con dos caminos según una condición (tiene una
  etiqueta, tiene correo o teléfono, el origen, una oportunidad abierta, no
  respondió, o un campo propio: igual, distinto, contiene, vacío, mayor,
  menor). Las ramas se pueden anidar hasta 4 niveles; al terminar una rama
  sigue el paso de después, salvo que la rama diga *Terminar aquí*. Por
  dentro, al empezar una ejecución las ramas se aplanan en una lista con
  saltos hacia adelante (`compilar` en `src/automatizaciones/reglas.ts`), así
  que lo que ya estaba en curso sigue igual.
- **Por tiempo**: *fecha del contacto* (un campo de tipo fecha: días antes,
  el día o días después, a una hora local; cada año o una sola vez), *días sin
  actividad* (sin mensajes, notas, llamadas ni tareas) y *oportunidad
  estancada* (días en la misma etapa; la base anota sola desde cuándo está en
  la etapa). Se revisan cada 10 minutos, dentro del servidor o con el mismo
  cron. Cada ocurrencia (un cumpleaños de un año, una racha sin actividad, una
  estancada en una etapa) dispara una sola vez.
- **Webhook de entrada**: al guardar una automatización con ese disparador
  aparece una dirección secreta `/api/webhooks/<token>`. Otra app (Zapier,
  Make, un formulario propio) hace un POST con JSON (`nombre`, `email`,
  `telefono`, `etiquetas`, `origen` o las claves de los campos propios;
  también en inglés: `first_name`, `phone`, `tags`…). El contacto se crea, o
  se completa si ya existe por correo o teléfono, y arranca la automatización.
  Solo funciona activa; tope de 120 avisos por minuto y 64 KB por aviso.
- **Webhook de salida** (paso *Enviar a otra app*): POST JSON con los datos
  del contacto (sin campos sensibles), firmado en la cabecera `X-Olu-Firma`
  (`sha256=` + HMAC-SHA256 del cuerpo con el secreto de la empresa, visible en
  el paso). Solo `https://`, sin redirecciones, 10 s de espera y nunca hacia
  la red interna ni la de la nube (se revisa la IP a la que resuelve). En
  desarrollo se puede probar contra la propia máquina con
  `WEBHOOKS_RED_LOCAL=si`.

## Campañas

En *Campañas* (permiso *Crear y enviar campañas masivas*; vienen con los
planes que incluyen automatizaciones). Las respuestas caen en
*Conversaciones* como cualquier mensaje.

1. **Borrador**: nombre, canal, mensaje y a quiénes (etiquetas, origen,
   responsable). Sin filtros llega a todos los contactos que la persona puede
   ver según su rol. Para correo hay *Enviarme una prueba*.
2. **Confirmar**: muestra a cuántos llega y por qué quedan fuera los demás
   (sin correo o teléfono, dados de baja, dirección repetida). Al confirmar se
   fija la lista de destinatarios; se envía ahora o a la hora programada.
3. **Envío por lotes**: el mismo proceso de las automatizaciones manda
   `CAMPANAS_LOTE` mensajes por campaña cada 30 s, para no saturar al
   proveedor (Gmail y Microsoft 365 limitan los envíos diarios: para volumen,
   usa un SMTP transaccional). *Detener envío* corta lo que falta.
4. **Resultados**: enviados, fallidos (con el motivo), respuestas en los 14
   días siguientes y bajas; en WhatsApp también entregados y leídos.

**WhatsApp** solo deja enviar campañas con una **plantilla aprobada** por Meta
(categoría marketing o utilidad). Se escribe su nombre, el idioma y qué dato va
en cada variable (`nombre, empresa` llena {{1}} y {{2}}). Meta cobra cada
conversación de marketing y puede frenar números con muchas quejas.

**Bajas**: cada correo lleva al final un enlace para dejar de recibir y las
cabeceras `List-Unsubscribe` (Gmail y Outlook muestran *Cancelar
suscripción*). Abrir el enlace no da de baja (los antivirus abren todos los
enlaces): hace falta el botón. Por WhatsApp, quien responde solo *BAJA*,
*STOP* o *SALIR* queda fuera. La baja es por canal, queda en el historial del
contacto y desde su ficha se puede revertir si la persona lo pide. Durante la
prueba gratis una campaña llega como mucho a 100 contactos, y hace falta el
correo confirmado para enviar.

**Correos con diseño** (*Campañas → Correos con diseño*): se arman por
bloques —título, texto con **negrita**, *cursiva* y [enlaces](https://…),
botón, imagen (una dirección https ya publicada), línea y espacio— con
colores y letra propios y vista previa en computadora y celular. Se parte de
*En blanco*, *Anuncio con botón* o *Boletín*. En una campaña de correo se
elige en *Cómo se ve*; al confirmar se fija una copia, así editar la
plantilla después no cambia lo que ya salió o está programado. El correo sale
con HTML (tablas y estilos en línea, lo que respetan Gmail y Outlook) y su
versión en texto, que es la que queda en Conversaciones. Todo lo escrito y
las variables se escapan; los enlaces solo pueden ser https, http o mailto.
También sirven en el paso *Enviar mensaje* de una automatización (sin pie de
baja, como los demás correos uno a uno); por eso no se puede borrar una
plantilla que usa una automatización.

## Reportes

En *Reportes*, para todos, con el alcance de su rol (sus contactos, los de su
equipo o los de toda la empresa). Periodos: 7, 30 o 90 días, este mes, el
mes pasado, este año o entre fechas (hasta dos años), en días de la zona
horaria de la empresa. Cada número se compara con el periodo anterior del
mismo largo (el año, con las mismas fechas del año pasado).

- **Resumen**: contactos y oportunidades nuevas, ganado, tasa de cierre
  (ganadas entre cerradas), ciclo de venta (días de creada a ganada) y
  mensajes; dos gráficos por día, semana o mes.
- **De dónde llegan**: contactos nuevos por origen y cuántos ya compraron.
- **Embudos**: nuevas, ganadas, valor, perdidas, tasa y motivos de pérdida.
- **Equipo**: por persona, contactos, ventas, tareas hechas, llamadas y
  reuniones registradas y mensajes escritos (los automáticos no cuentan).
- **Canales**, y para quien las maneja, **campañas** y **automatizaciones**.

*Descargar CSV* baja todo el reporte en un archivo. No hay comisiones aquí:
siguen solo en su sección, con su permiso.

## Cotizaciones y cobros a clientes

En *Cotizaciones y cobros* (permiso *Hacer cotizaciones y cobros*; los roles
que configuran la empresa lo reciben). Son documentos para el cliente, **no
facturas**: la factura legal (p. ej. la electrónica del SRI) la sigue
emitiendo cada empresa en su sistema.

- **Cotización**: borrador → *enviada* → el cliente la acepta o la rechaza en
  su enlace (o alguien del equipo lo marca). Con *Crear cobro* pasa a un
  cobro con las mismas líneas.
- **Cobro**: borrador → *por cobrar* → *pagado en parte* → *pagado*. Sin
  pagos se puede anular. Los pagos a mano (transferencia, efectivo, tarjeta
  en el local) se pueden quitar si fueron un error; los de Stripe y PayPhone
  se devuelven desde su panel.
- Líneas con cantidad, precio, descuento e IVA por línea; los totales se
  calculan en centavos. Se arman desde cero, desde los productos o desde una
  oportunidad (botones *Cotizar* y *Cobrar*).
- El enlace `/d/<token>` no pide sesión; se puede mandar desde la propia
  página por un canal (queda en Conversaciones) o copiarlo. El cliente puede
  imprimirlo o guardarlo como PDF.
- Cada pago queda en el historial del contacto y de la oportunidad, y dispara
  las automatizaciones *un cliente paga un cobro* (solo al quedar pagado del
  todo, o con cada abono) y *un cliente acepta una cotización*.

**Formas de pago** (*Configuración → Cobros*). El dinero va directo a la
cuenta de la empresa; olú no lo toca. Las claves se guardan cifradas.

- **Stripe**: la clave secreta de la cuenta de la empresa (`sk_test_` para
  probar). El cliente paga en Stripe Checkout y al volver olú lee la sesión
  con esa clave. Si cierra la pestaña antes, el servidor revisa los pagos
  abiertos cada 2 minutos (o el cron de `/api/automatizaciones`). Opcional:
  webhook `/api/cobros/stripe/<empresa>` con `checkout.session.completed` (y
  `payment_intent.succeeded` si usas cobros recurrentes con tarjeta);
  olú no confía en el cuerpo, vuelve a leer el evento en Stripe.
- **PayPhone** (solo en dólares): token y Store ID de una aplicación WEB de
  PayPhone Developers, con la URL de respuesta `<URL_PUBLICA>/pago/payphone`.
  olú confirma el pago al volver el cliente; si no vuelve en 5 minutos,
  PayPhone lo reversa solo.
- **Transferencia**: los datos de la cuenta, tal como los verá el cliente.
  Alguien del equipo registra el pago al verlo en el banco.

En producción `URL_PUBLICA` debe ser la dirección real: con ella se arman los
enlaces y las URL de vuelta.

### Cobros recurrentes

Para mensualidades, planes o cuotas (`/cobros/recurrentes`): se arma el cobro
una vez (líneas, cada cuánto, primer día, cuántos cobros, días para pagar) y
olú emite uno nuevo cada periodo a las 8:00 de la zona de la empresa. Los
meses se anclan al día del primero (el 31 cae el 28/29/30 en los meses
cortos). Un mismo periodo no se emite dos veces (único por recurrente y
periodo, con la fila bloqueada). Al pausar y reanudar no se cobran los
periodos que pasaron en pausa.

- **Aviso**: si tiene canal (WhatsApp o correo), manda el enlace con el
  mensaje del recurrente; en WhatsApp, pasada la ventana de 24 h, usa la
  plantilla (`{{1}}` nombre, `{{2}}` monto, `{{3}}` enlace).
- **Tarjeta guardada** (opcional, Stripe): al pagar el primero con tarjeta,
  Checkout guarda la tarjeta (`setup_future_usage: off_session`) con el texto
  de autorización. Los siguientes se cobran solos en la cuenta Stripe de la
  empresa; si la tarjeta falla, se manda el enlace y queda anotado el error.
  El cliente puede quitar la tarjeta desde su enlace. Para los pagos que
  quedan «procesando», agrega `payment_intent.succeeded` al webhook.
- **Vencidos**: al pasar la fecha de vencimiento de cualquier cobro sin pagar,
  se anota en la ficha, corre el disparador *Un cobro vence sin pagarse* y,
  si es recurrente con canal, se manda un recordatorio (una vez por cobro).

El motor corre cada minuto dentro del servidor y también con el cron de
`/api/automatizaciones`.

## Contratos con firma

En **Contratos** (permiso *Hacer contratos*; al actualizar se les dio a los
roles que ya hacían cotizaciones y cobros):

- **Plantillas**: el texto base, con formato simple (`# Título`,
  `## Sección`, `- punto`, `**negrita**`) y variables que se llenan al
  crear el contrato: datos del contacto (`{{nombre_completo}}`,
  `{{correo}}`…), sus campos propios (`{{campo.cedula}}`), la oportunidad
  y la cotización (`{{cotizacion_total}}`, `{{cotizacion_detalle}}`). Los
  campos sensibles solo se llenan si quien arma el contrato puede verlos.
- **Contrato**: sale de una plantilla (o en blanco) desde Contratos, la
  ficha del contacto o una cotización. Es un borrador editable; si quedó una
  variable sin dato, no deja mandarlo hasta escribirla. Al dejarlo listo, el
  texto ya no cambia y se guarda su **huella SHA-256**; el plazo de la
  plantilla corre desde ese momento.
- **Firma**: el cliente abre `/firmar/<token>` sin cuenta, escribe su
  nombre, dibuja la firma (o usa su nombre escrito), marca que leyó y
  acepta, y firma. Se guardan la imagen, la fecha, la IP, el navegador y la
  huella; antes de firmar se comprueba que el texto no cambió. El mismo
  enlace queda como su copia (se imprime o se guarda como PDF, con el
  registro al pie). También puede no firmarlo y decir por qué.
- **Seguimiento**: si lo abrió y cuántas veces (las visitas con sesión del
  equipo no cuentan), firmado, rechazado, vencido o anulado; todo queda en
  la ficha del contacto. A quien lo hizo le llega un correo del sistema al
  firmarse o rechazarse, y corre el disparador *Un cliente firma un
  contrato* (con la oportunidad, si está ligada).

Es una **firma electrónica simple**: deja constancia de la aceptación, pero
no reemplaza una firma electrónica con certificado (en Ecuador, la que
emite una entidad acreditada) cuando la ley la exige. Cada empresa decide
para qué la usa.

## Reseñas

En **Reseñas** se pide a los clientes que califiquen la atención y se sigue
la reputación de la empresa:

- **Configuración** (permiso *Configurar*): el enlace para escribir una
  reseña en el Perfil de Empresa de Google (o el Place ID, que olú convierte
  en enlace), desde cuántas estrellas se invita primero a Google (3, 4 o 5),
  cada cuántos días se le puede volver a pedir a la misma persona y el
  mensaje (con `{{nombre}}`, `{{empresa}}` y `{{enlace_resena}}`).
- **Pedirla**: desde la ficha del contacto (*+ Pedir reseña*), por WhatsApp,
  correo o solo creando el enlace para mandarlo uno mismo; o con el paso
  *Pedir reseña* en una automatización (hay una receta: *Pedir reseña
  después de la cita*). Si se le pidió hace poco, avisa y hay que marcar
  *Pedir igual*; la automatización simplemente no la repite.
- **El cliente** abre `/resena/<token>` sin cuenta y toca de 1 a 5
  estrellas. Con una calificación buena se le agradece y se le invita a
  publicarla en Google; con una baja se le pregunta qué pasó, se crea una
  tarea para hoy al responsable del contacto y también ve el enlace de
  Google, más discreto.
- **Panel**: promedio, cuántos respondieron, cuántos fueron a Google,
  reparto por estrellas y las calificaciones bajas *por atender* hasta que
  alguien las marca como atendidas. Todo queda en la ficha del contacto y
  corre el disparador *Un cliente califica su experiencia* (con rango de
  estrellas).

Google prohíbe pedir reseñas solo a los clientes contentos o desviar a los
descontentos ("review gating"); por eso olú ofrece Google a todos. olú no lee
ni responde las reseñas publicadas en Google: eso exige la API de Business
Profile, que Google aprueba por separado.

## Asistente de IA

Configuración → **IA**. Usa Claude (Anthropic) con la clave de olú
(`ANTHROPIC_API_KEY`); cada empresa no necesita cuenta propia.

- **Lo que sabe**: lo escribe la empresa (horarios, precios, preguntas
  frecuentes). La IA no inventa lo que no esté ahí: lo pasa al equipo.
- **Solo sugiere**: en cada conversación aparece *Sugerir respuesta con IA*.
- **Responde sola**: espera unos segundos por si el cliente sigue
  escribiendo y contesta todo junto. Se pausa en esa conversación cuando
  alguien del equipo escribe, cuando el cliente pide una persona o se queja,
  cuando quiere comprar o pagar, cuando la IA no sabe o tras *N* respuestas
  seguidas. *Que responda la IA* la reanuda.
- **Etiquetas**: «etiqueta: cuándo ponerla», una por línea; disparan las
  automatizaciones de *se le pone una etiqueta*.
- **Uso**: se cuenta por empresa y mes (respuestas, sugerencias, resúmenes,
  pruebas) con tope `IA_TOPE_MES`.

Las llamadas usan `claude-opus-5-5` con esfuerzo bajo, salida JSON y caché
del texto fijo de cada empresa, y piden el respaldo automático de Anthropic
(*server-side fallback*): si el filtro de seguridad del modelo rechaza un
mensaje, la API lo reintenta con el modelo de respaldo. Si aun así no
responde, la conversación pasa al equipo.

Para probar sin clave y sin enviar nada afuera: `IA_SIMULADA=1` (no
funciona en producción) con un canal de tipo *Prueba*; la configuración
`ia-simulada` de `.claude/launch.json` arranca así.

## Agenda y captura

En *Captura* (quien puede configurar) se crean formularios, encuestas,
páginas y calendarios de reserva. Cada uno tiene una dirección pública con el
identificador de la empresa:

| Qué | Dirección |
|---|---|
| Reserva en línea | `/r/<empresa>/<calendario>` |
| Formulario | `/f/<empresa>/<formulario>` (`?incrustado=1` para ponerlo en un `<iframe>`) |
| Encuesta | `/e/<empresa>/<encuesta>` (también con `?incrustado=1`) |
| Página de captura | `/p/<empresa>/<página>` (solo si está publicada) |

- Quien llena un formulario o reserva se busca en el CRM por correo o
  teléfono. Si ya existe, solo se completan los datos vacíos y se agregan
  etiquetas: nunca se sobrescribe lo que el equipo escribió. Si es nuevo, queda
  a cargo del responsable del formulario (o de quien atiende la cita).
- Las reservas se reparten entre las personas del calendario que estén libres,
  a quien tenga menos citas ese día. Dos personas no pueden tomar el mismo
  espacio: la reserva se hace con un candado por empresa en la base.
- Antispam: un sello firmado con `SESSION_SECRET` rechaza envíos hechos en
  menos de 2 s o con la página abierta más de 24 h; un campo oculto atrapa a
  los robots; y cada IP puede enviar 8 veces cada 10 min a un mismo destino.
  Ese límite vive en la memoria de cada servidor: con varios servidores
  conviene repetirlo en el balanceador. La IP se toma de `X-Forwarded-For`,
  así que el proxy de delante debe reemplazar ese encabezado, no añadirle.
- Las páginas solo aceptan enlaces `https:`, `mailto:`, `tel:` o rutas del
  mismo sitio, e imágenes `https:`; el texto se muestra como texto, nunca como
  HTML.
- Los campos confidenciales que pide un formulario se guardan como cualquier
  otro; en las respuestas solo los ve quien puede ver datos sensibles.

### Encuestas

Una encuesta muestra **una pregunta por pantalla**, con barra de avance y
botón para volver. Cada pregunta es de un tipo (una opción, varias, sí/no,
escala de 0 a 10, número, texto corto o largo) y puede ser opcional.

- **Saltos**: en las preguntas de una opción y de sí/no, cada opción puede
  seguir con la próxima, saltar a una pregunta más adelante o terminar. Solo
  hacia adelante, así nunca hay vueltas. Lo que la persona respondió en una
  rama que después abandonó no se guarda: el servidor vuelve a recorrer el
  camino y descarta lo demás.
- **Puntaje y resultados**: cada opción suma (o resta) puntos. El editor
  calcula el puntaje mínimo y máximo posibles siguiendo los saltos. Los
  resultados son rangos de puntaje con un título, el texto que ve la persona
  al terminar y una etiqueta para el contacto (por ejemplo
  *prospecto-caliente*).
- **Contacto**: si la encuesta pide los datos (lo normal), al final se piden
  el nombre y el correo o teléfono, y se crea o completa el contacto como en
  los formularios. Cada respuesta puede copiarse a un campo propio del
  contacto (se valida con las reglas de ese campo y, si no encaja, se omite).
  Sin datos, las respuestas quedan anónimas: no hay contacto ni
  automatizaciones.
- **Resultados**: cuántos respondieron, el puntaje promedio, cuántos cayeron
  en cada resultado, el reparto de cada opción, el promedio y el NPS de las
  escalas, los últimos textos y las últimas respuestas completas.
- **Automatizaciones**: el disparador *Alguien responde una encuesta* se
  filtra por encuesta y por rango de puntaje.
- La página pública no recibe los puntos ni a qué campo va cada respuesta.
  Tiene el mismo antispam que los formularios.

### Agenda con Google Calendar y Outlook

Cada persona, en *Agenda → Mi calendario*, conecta su Google Calendar o su
Outlook (Microsoft 365, Outlook.com, Hotmail). Desde ahí:

- **Ocupados**: en las reservas en línea no se ofrecen las horas que tiene
  ocupadas allá. olú pide solo la disponibilidad (libre/ocupado), no el
  contenido de sus eventos. Se consulta antes del candado de la reserva y se
  guarda un minuto en memoria; si el calendario no responde, la reserva sigue
  sin él y queda anotado el error.
- **Copias**: sus citas (agendadas o reservadas) se crean en su calendario con
  el nombre del cliente y el enlace a la ficha; al moverlas cambian, al
  cancelarlas se borran. Si algo falla se reintenta cada minuto por un día.
- Si se quita el permiso, *Mi calendario* pide volver a conectar. Los tokens
  van cifrados con `CIFRADO_SECRET`.

Las apps de OAuth son de olú (una para todas las empresas):

1. **Google**: en Google Cloud crea un proyecto, habilita *Google Calendar
   API*, configura la pantalla de consentimiento (externa) con los permisos
   `calendar.events` y `calendar.freebusy` y crea un *ID de cliente OAuth*
   de tipo *Aplicación web* con la URI de redirección
   `<URL_PUBLICA>/api/calendarios/google/vuelta`. Para usarlo con cualquier
   cuenta, Google pide verificar la app (son permisos sensibles); mientras
   tanto solo entran los usuarios de prueba que agregues.
2. **Microsoft**: en Microsoft Entra → *Registros de aplicaciones*, una app
   para *cuentas de cualquier organización y cuentas personales*, plataforma
   *Web* con la URI `<URL_PUBLICA>/api/calendarios/microsoft/vuelta`,
   permisos delegados `Calendars.ReadWrite`, `User.Read` y
   `offline_access`, y un secreto de cliente (vence: anota cuándo).
3. Pon `GOOGLE_CLIENT_ID/SECRET` y `MICROSOFT_CLIENT_ID/SECRET`. Sin ellas
   el botón de ese proveedor no aparece.

En desarrollo, `CALENDARIO_SIMULADO=1` hace como si el proveedor respondiera
(sin salir a la red).

## Pólizas y comisiones (módulo de seguros)

Se enciende en *Configuración → Módulos*. Agrega *Pólizas* al menú y, para
quien tiene el permiso **Ver comisiones**, *Comisiones y cartera*.

- **Tabla de comisión**: en la ficha de cada producto (solo con permiso de
  comisiones y de catálogo): modalidad, plazo, código con que la aseguradora lo
  imprime y el porcentaje de cada año (`65; 6.75; 6.25; 2.8; 1.8`). Cada póliza
  guarda una copia al emitirse: cambiar la tabla no altera las ya vendidas.
- **Emisión**: el asesor teclea la póliza y adjunta el PDF. El PDF solo sirve
  para **verificar**: si el número, el cliente, el producto, la prima, la
  frecuencia o la fecha no coinciden, se muestran las diferencias y se corrige
  o se guarda igual (queda marcada y auditada). Un PDF que no se puede leer no
  bloquea. El lector actual entiende el formato de Investors Trust
  (`src/modulos/seguros/pdf-poliza.ts`). El PDF se guarda en la base y se
  descarga por `/api/polizas/<id>/pdf`, con sesión y alcance.
- **Comisión**: se proyecta asumiendo que el cliente cumple sus aportes; se
  gana conforme aporta. Una póliza **caída** conserva lo ganado hasta su baja;
  una **anulada** no deja nada. Nada se borra al dar de baja; borrar del todo
  exige el permiso de eliminar.
- **Cartera**: lo esperado menos lo depositado, y la parte que ya se ganó y
  todavía no llega ("exigible hoy"), por póliza, asesor y producto.
- **Quién ve qué**: las pólizas se ven con el mismo alcance que los contactos
  (por su asesor). Los números de comisión solo salen del servidor para quien
  tiene **Ver comisiones**; el resto ni los recibe.

## Venta y cobro

Cualquiera crea su empresa en **/registro** (enlazado desde /login y
/precios): elige la plantilla de su industria y un plan, y entra con **14 días
de prueba** sin tarjeta. Quien tiene el permiso de facturación (FACTURACION)
ve el plan en *Plan y pago* (`/suscripcion`) y paga con Stripe. Ese permiso
viene en los roles de administrador.

| Estado | ¿Entra al CRM? |
|---|---|
| En prueba, Activa, Cortesía | Sí |
| Pago pendiente (Stripe reintenta) | Sí, con aviso |
| Prueba vencida, pago vencido + 3 días, Impaga, Cancelada, Suspendida | No: solo *Plan y pago*. Sus formularios, reservas y páginas públicas responden 404 y las automatizaciones se posponen. Nada se borra. |

**Lo que limita el plan**: el tope de usuarios activos (al invitar o
reactivar a alguien), las automatizaciones y los módulos por industria. Se
cobra por usuario activo: al sumar o quitar gente se ajusta la cantidad en
Stripe, con prorrateo.

**Quién cambia qué**: cada empresa **lee** su suscripción pero no puede
escribirla (solo GRANT SELECT y RLS); el plan y el estado los escriben el
alta, el webhook de Stripe y la consola. Lo prueban los tests de
`tests/db/aislamiento.test.ts`.

**Consola** (`/plataforma`, solo correos de `ADMIN_PLATAFORMA`; a los demás
les responde 404): empresas con su plan, estado real, usuarios e ingreso
mensual; ajuste a mano de cada suscripción (cobro por transferencia,
extender una prueba, suspender, cortesía), que queda en el historial; y
edición de los planes.

### Conectar Stripe

1. En Stripe (cuenta de la entidad en EE. UU.), crea un producto por plan con
   un **precio recurrente mensual por unidad** (USD 12, 29 y 49 por usuario).
2. Pega cada `price_…` en */plataforma → Planes*. Un plan sin precio no se
   puede pagar en línea (se activa a mano desde la consola).
3. Crea el webhook hacia `https://<tu-dominio>/api/stripe/webhook` con los
   eventos `checkout.session.completed` y `customer.subscription.created`,
   `.updated`, `.deleted`, `.paused`, `.resumed`. Copia su `whsec_…`.
4. Pon `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `URL_PUBLICA` en las
   variables de entorno del servidor.
5. Activa el **portal de clientes** de Stripe (Settings → Billing → Customer
   portal): desde ahí cambian tarjeta, ven facturas y cancelan.

Para probar en local: `stripe listen --forward-to localhost:3000/api/stripe/webhook`
con claves `sk_test_…` y la tarjeta de prueba de Stripe.

Cada evento se verifica con su firma, se procesa una sola vez
(`EventoStripe`) y siempre se vuelve a pedir la suscripción a Stripe, así que
el orden en que lleguen no importa.
