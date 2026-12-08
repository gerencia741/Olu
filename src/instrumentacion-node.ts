// Proceso que ejecuta los pasos programados de las automatizaciones (los
// "esperar 2 días"). En un servidor sin proceso permanente (serverless),
// apágalo con AUTOMATIZACIONES_PROCESO=apagado y llama /api/automatizaciones
// con un cron.

import { procesarPendientes } from './lib/datos/automatizaciones.ts';

const marca = globalThis as unknown as { procesoAutomatizaciones?: ReturnType<typeof setInterval> };

if (process.env.AUTOMATIZACIONES_PROCESO !== 'apagado' && !marca.procesoAutomatizaciones) {
  const cadaMs = Number(process.env.AUTOMATIZACIONES_CADA_MS) || 30_000;
  marca.procesoAutomatizaciones = setInterval(() => {
    procesarPendientes().catch((e) => console.error('[automatizaciones]', e));
  }, cadaMs);
}
