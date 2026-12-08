# Sistema FF

CRM de Financial Freedom: emisión de pólizas, cálculo de la comisión que Investors
paga a FF y cartera por cobrar.

## Cómo se calcula la comisión

Por cada año de póliza dentro del período comisionable:

    comisión del año = aporte anualizado de ese año × factor del año

El factor sale de la tabla de comisiones, que depende del producto y del plazo.
El período comisionable llega hasta el año 5 en todos los productos de prima
periódica; PLATS, que es de aporte único, solo paga en el año 1.

Ejemplo — EVO 20 con prima de $500 mensuales:

| | |
|---|---|
| Aporte anualizado | $6.000 |
| Inversión en los 5 primeros años | $30.000 |
| Año 1 · 65,00% | $3.900 |
| Año 2 · 6,75% | $405 |
| Año 3 · 6,25% | $375 |
| Año 4 · 2,80% | $168 |
| Año 5 · 1,80% | $108 |
| **Comisión total** | **$4.956** |

La comisión **se devenga conforme el cliente aporta**, no se cobra adelantada.

### Estados de la póliza

| Estado | Comisión esperada |
|---|---|
| `VIGENTE` | proyección completa del período comisionable |
| `CAIDA` | solo lo devengado hasta la fecha de baja |
| `ANULADA` | cero |

Una póliza caída sale de la inversión futura y de la proyección, pero conserva lo
ya devengado (si el cliente pagó 13 cuotas, FF ganó por esas 13) y queda en el
historial para saber qué se perdió y quién lo vendió. El borrado definitivo
existe pero es solo para gerencia y para registros cargados por error.

### Cartera por cobrar

    cartera por cobrar = comisión esperada − comisión ya depositada por Investors

Se reporta además `devengadaPorCobrar`: la parte ya ganada y todavía sin
depositar, que es lo exigible hoy.

### La tabla de comisiones se congela por póliza

Cada póliza guarda una copia de los factores vigentes el día que se emitió
(`factoresAplicados`). Si mañana Investors cambia la tabla, los negocios ya
vendidos conservan la comisión con la que se vendieron.

## Verificación del PDF

El asesor llena el formulario a mano y adjunta el PDF de emisión. El sistema lee
el PDF y compara número de póliza, nombre del cliente, producto, prima,
frecuencia y fecha de emisión. Si algo no coincide, no guarda: muestra las
diferencias. Se puede guardar de todos modos, pero queda en auditoría.

Probado contra pólizas reales de Investors Trust en los tres formatos (Evolution,
S&P 500 Index y Platinum). El mapeo de códigos es `EVO25` → `EVO_25`,
`SPX20-X` → `SP_20`, `PLATS` → `PLATS`. Las fechas del PDF son día/mes/año.

Si el PDF no se puede leer, la póliza se guarda igual y queda anotada como no
verificada: la verificación no debe bloquear la carga de un negocio.

## Roles

- **Asesor**: sus clientes y sus pólizas. Sin ningún dato de comisión.
- **Coach**: lo mismo, ampliado a los asesores a su cargo. Sin comisiones.
- **Admin**: todo, más cartera, tabla de comisiones, usuarios y auditoría.

El recorte de los campos de comisión se hace en `src/lib/consultas.ts`, al armar
el modelo de vista: si el rol no puede ver comisiones, el campo `comision` no se
crea. **No basta con esconder columnas en pantalla**: todo objeto que una página
de servidor entrega al árbol de React viaja al navegador dentro del payload,
aunque no se pinte.

> En modo desarrollo (`npm run dev`) React agrega un canal de depuración que sí
> serializa valores internos del servidor, incluidas las filas crudas de la base.
> Eso desaparece en la compilación de producción, pero por eso **el servidor de
> desarrollo nunca debe quedar expuesto a los asesores**.

## Estructura

    src/dominio/            lógica pura, sin dependencias de servidor
      tipos.ts              tipos del negocio
      comisiones.ts         motor de cálculo por póliza
      cartera.ts            agregados y totales
      verificacion-pdf.ts   reglas para contrastar el PDF
    src/lib/                acceso a datos, sesión y permisos
      consultas.ts          única puerta de entrada a los datos de pólizas
      permisos.ts           alcance por rol
      pdf-poliza.ts         lectura del PDF de Investors
    src/app/                pantallas
    src/datos/              tabla de comisiones de arranque (semilla)
    prisma/                 esquema y carga inicial
    tests/                  casos verificados contra la tabla real

## Poner en marcha

```bash
npm install
npx prisma db push
npm run db:seed
npm run dev
```

Queda en http://localhost:3000. Usuarios de arranque (clave `Cambiar123*`,
cámbiala al entrar desde **Mi cuenta**):

| Correo | Rol |
|---|---|
| gerencia@titania.com.ec | Admin |
| coach@financialfreedom.ec | Coach |
| asesor1@financialfreedom.ec / asesor2@… | Asesor |

La carga inicial trae 4 clientes de demostración con póliza. Bórralos desde el
sistema antes de empezar a usarlo de verdad.

    npm test        # 19 casos sobre el motor de cálculo y la lectura del PDF

## Pendiente para salir a la nube

1. **Base de datos**: hoy corre en SQLite (`prisma/dev.db`). Para la nube hay que
   cambiar el `provider` a `postgresql` en `prisma/schema.prisma` y correr una
   migración.
2. **Los PDF se guardan en disco** (`subidas/`). En la nube el disco es efímero:
   hay que moverlos a almacenamiento de objetos (S3, Vercel Blob o similar).
3. **`SESSION_SECRET`**: el `.env` trae un valor de relleno. En producción tiene
   que ser una cadena larga y aleatoria, distinta y fuera del repositorio.
4. **Respaldos** de la base, que es donde vive la cartera.
