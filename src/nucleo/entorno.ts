// Revisa las variables de entorno al arrancar. Lógica pura: recibe el entorno.
// En producción, un error detiene el arranque (mejor no subir que subir roto);
// los avisos solo se anotan en el registro.

export interface RevisionEntorno {
  errores: string[];
  avisos: string[];
}

type Entorno = Record<string, string | undefined>;

export function revisarEntorno(env: Entorno, produccion: boolean): RevisionEntorno {
  const errores: string[] = [];
  const avisos: string[] = [];
  const hay = (k: string) => !!env[k]?.trim();

  if (!hay('DATABASE_URL')) errores.push('Falta DATABASE_URL.');
  if ((env.SESSION_SECRET ?? '').length < 32) errores.push('SESSION_SECRET debe tener al menos 32 caracteres.');
  const cifrado = env.CIFRADO_SECRET ? Buffer.from(env.CIFRADO_SECRET, 'base64') : null;
  if (!cifrado || cifrado.length !== 32) errores.push('CIFRADO_SECRET debe ser 32 bytes en base64.');

  if (produccion) {
    if (!hay('URL_PUBLICA')) errores.push('Falta URL_PUBLICA (la dirección https del CRM): la usan los enlaces de los correos y Stripe.');
    else if (!/^https:\/\//.test(env.URL_PUBLICA!)) errores.push('URL_PUBLICA debe empezar con https://.');
    if (env.DATABASE_URL && /localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) avisos.push('DATABASE_URL apunta a localhost.');
  }

  // Stripe: las dos claves o ninguna.
  if (hay('STRIPE_SECRET_KEY') !== hay('STRIPE_WEBHOOK_SECRET')) {
    errores.push('Stripe necesita STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET juntas.');
  } else if (!hay('STRIPE_SECRET_KEY')) {
    avisos.push('Sin Stripe: los planes solo se activan a mano desde /plataforma.');
  } else if (produccion && env.STRIPE_SECRET_KEY!.startsWith('sk_test_')) {
    avisos.push('Stripe está en modo de prueba (sk_test_): no se cobra de verdad.');
  }

  if (!hay('ANTHROPIC_API_KEY')) avisos.push('Sin ANTHROPIC_API_KEY: el asistente de IA de las conversaciones no aparece.');
  if (produccion && env.IA_SIMULADA === '1') avisos.push('IA_SIMULADA no hace nada en producción.');

  // Calendarios externos: el id y el secreto de cada app de OAuth van juntos.
  for (const [p, nombre] of [['GOOGLE', 'Google Calendar'], ['MICROSOFT', 'Outlook']] as const) {
    if (hay(`${p}_CLIENT_ID`) !== hay(`${p}_CLIENT_SECRET`)) errores.push(`${nombre} necesita ${p}_CLIENT_ID y ${p}_CLIENT_SECRET juntas.`);
    else if (!hay(`${p}_CLIENT_ID`) && env.CALENDARIO_SIMULADO !== '1') avisos.push(`Sin ${p}_CLIENT_ID: nadie puede conectar ${nombre} a su agenda.`);
  }
  if (produccion && env.CALENDARIO_SIMULADO === '1') avisos.push('CALENDARIO_SIMULADO no hace nada en producción.');

  if ((!hay('CORREO_SMTP_HOST') && !hay('CORREO_BREVO_API_KEY')) || !hay('CORREO_REMITENTE')) {
    (produccion ? errores : avisos).push(
      'Sin correo del sistema (CORREO_BREVO_API_KEY o CORREO_SMTP_HOST, y CORREO_REMITENTE): no salen los enlaces de recuperar contraseña ni de confirmar correo.',
    );
  }

  // Con los procesos internos apagados (serverless), un cron tiene que hacer su trabajo.
  if (!hay('CRON_SECRET')) {
    if (env.AUTOMATIZACIONES_PROCESO === 'apagado') {
      errores.push('Con AUTOMATIZACIONES_PROCESO=apagado hace falta CRON_SECRET para que un cron corra las automatizaciones.');
    }
    if (env.CORREO_PROCESO === 'apagado') {
      errores.push('Con CORREO_PROCESO=apagado hace falta CRON_SECRET para que un cron lea los buzones de correo.');
    }
  } else if (env.CRON_SECRET!.length < 16) {
    errores.push('CRON_SECRET debe tener al menos 16 caracteres.');
  }

  if (!hay('ADMIN_PLATAFORMA')) avisos.push('Sin ADMIN_PLATAFORMA: nadie puede entrar a la consola /plataforma.');

  return { errores, avisos };
}
