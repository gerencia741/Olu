# CRM multiempresa

CRM configurable para cualquier industria: el mismo sistema sirve a una
asesora de seguros, a una concesionaria de autos o a cualquier negocio que
venda algo. Cada empresa cliente (tenant) tiene sus datos aislados y adapta el
CRM a lo que vende sin tocar código.

Financial Freedom es la primera empresa que lo usa (plantilla *Seguros e
inversión*). La lógica de comisiones de Investors y la lectura de pólizas en
PDF quedaron en `src/modulos/seguros/` y se volverán a conectar como módulo de
esa plantilla.

## Qué configura cada empresa

| Pieza | Para qué |
|---|---|
| **Campos personalizados** | Datos propios en contactos, oportunidades, productos y compañías (texto, número, moneda, fecha, sí/no, listas…). Un campo puede ser **confidencial**. |
| **Catálogo de productos** | Lo que vende: autos con VIN y kilometraje, pólizas con aseguradora y plazo, servicios… con o sin inventario. |
| **Embudos y etapas** | Uno o varios procesos de venta, cada etapa con su probabilidad de cierre. |
| **Roles** | Qué ve cada rol (toda la empresa, su equipo o solo lo suyo) y qué puede hacer. |
| **Usuarios y equipos** | Cada persona tiene un supervisor; una misma persona puede estar en varias empresas. |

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

    src/nucleo/        lógica pura y probada: campos, permisos, plantillas, equipos
    src/lib/db.ts      única puerta a la base (conEmpresa / comoSistema)
    src/lib/contexto.ts  quién pide, en qué empresa, con qué permisos
    src/lib/datos/     modelos de vista por entidad (aquí se recorta lo confidencial)
    src/app/           pantallas
    src/modulos/seguros/  motor de comisiones y lectura de PDF (por conectar)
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

Usuarios de la semilla (clave `Cambiar123*`):

| Correo | Empresa | Rol |
|---|---|---|
| gerencia@titania.com.ec | las dos | Administrador / Gerente |
| coach@financialfreedom.ec | Financial Freedom | Coach |
| asesor1@ / asesor2@financialfreedom.ec | Financial Freedom | Asesor |
| jefe@autosdelvalle.test | Autos del Valle (demo) | Jefe de ventas |
| vendedor1@ / vendedor2@autosdelvalle.test | Autos del Valle (demo) | Vendedor |

```bash
npm test          # campos personalizados, fechas y motor de seguros
npm run test:db   # aislamiento entre empresas (necesita db:servidor)
```

## Pendiente para salir a la nube

1. **Postgres administrado** (Neon, Supabase, RDS…). El usuario con que se
   conecta la aplicación debe poder cambiar al rol de la app:
   `GRANT crm_app TO <usuario_de_la_app>;`
2. **`SESSION_SECRET`** real, fuera del repositorio.
3. **Respaldos** automáticos de la base, creada en **UTF8**.
4. **Alta de empresas desde la web** (hoy se crean con la semilla o con
   `crearEmpresa()` en `src/lib/alta.ts`) y cobro de suscripciones: fase 7.

## Fases

1. **Núcleo multiempresa** ✓
2. **Actividades** ✓: notas, tareas, llamadas y reuniones en la ficha del
   contacto y de la oportunidad; historial automático (alta, cambio de
   responsable, cambio de etapa, ganada/perdida); bandeja de *Tareas* con
   vencidas, de hoy y próximas, propias o del equipo. Fechas y vencimientos en
   la zona horaria de cada empresa (`src/nucleo/fechas.ts`).
3. Conversaciones: WhatsApp Business y correo en una bandeja
4. Automatizaciones configurables
5. Agenda, formularios y páginas de captura
6. Módulos por industria (seguros: comisiones, cartera y PDF)
7. Venta del software: alta de clientes, planes y cobro
