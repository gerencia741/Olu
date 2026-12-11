// Procesos que corren dentro del servidor mientras esté encendido:
// - los pasos programados de las automatizaciones (los "esperar 2 días");
// - los lotes de las campañas masivas;
// - los pagos en línea de los cobros que quedaron sin confirmar;
// - la lectura de los buzones de correo de las empresas.
// En un hosting sin proceso permanente (serverless) se apagan con
// AUTOMATIZACIONES_PROCESO=apagado y CORREO_PROCESO=apagado, y un cron llama
// /api/automatizaciones y /api/canales/correo con CRON_SECRET.

import { procesarPendientes, revisarDisparadoresDeTiempo } from './lib/datos/automatizaciones.ts';
import { sincronizarCorreo } from './lib/datos/canales.ts';
import { procesarCampanas } from './lib/datos/campanas.ts';
import { revisarIntentosPago } from './lib/datos/cobros-publico.ts';
import { procesarCobrosRecurrentes } from './lib/datos/cobros-recurrentes.ts';
import { sincronizarPendientes } from './lib/datos/calendarios-conectados.ts';

const marca = globalThis as unknown as {
  procesoAutomatizaciones?: ReturnType<typeof setInterval>;
  procesoCorreo?: ReturnType<typeof setInterval>;
};

if (process.env.AUTOMATIZACIONES_PROCESO !== 'apagado' && !marca.procesoAutomatizaciones) {
  const cadaMs = Number(process.env.AUTOMATIZACIONES_CADA_MS) || 30_000;
  marca.procesoAutomatizaciones = setInterval(() => {
    procesarPendientes().catch((e) => console.error('[automatizaciones]', e));
    // Fechas, inactividad y oportunidades estancadas: se revisa cada 10 minutos.
    revisarDisparadoresDeTiempo().catch((e) => console.error('[automatizaciones] tiempo', e));
    procesarCampanas().catch((e) => console.error('[campanas]', e));
    // Pagos en línea que el cliente no terminó de volver a confirmar (cada 2 minutos).
    revisarIntentosPago().catch((e) => console.error('[cobros]', e));
    // Cobros recurrentes que les toca salir y cobros vencidos (cada minuto).
    procesarCobrosRecurrentes().catch((e) => console.error('[recurrentes]', e));
    // Citas que faltan llevar a Google Calendar u Outlook.
    sincronizarPendientes().catch((e) => console.error('[calendarios]', e));
  }, cadaMs);
}

if (process.env.CORREO_PROCESO !== 'apagado' && !marca.procesoCorreo) {
  const cadaMs = Number(process.env.CORREO_CADA_MS) || 120_000;
  let leyendo = false;
  marca.procesoCorreo = setInterval(() => {
    if (leyendo) return; // un buzón lento no debe encimar dos lecturas
    leyendo = true;
    sincronizarCorreo()
      .catch((e) => console.error('[correo]', e))
      .finally(() => {
        leyendo = false;
      });
  }, cadaMs);
}
