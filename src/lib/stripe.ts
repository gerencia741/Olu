import 'server-only';
import Stripe from 'stripe';
import { headers } from 'next/headers';

// Cliente de Stripe. Las claves van en las variables de entorno, nunca en el
// código: STRIPE_SECRET_KEY (sk_test_... o sk_live_...) y STRIPE_WEBHOOK_SECRET
// (whsec_..., la da Stripe al crear el endpoint /api/stripe/webhook).

let cliente: Stripe | null = null;

/** null si el cobro en línea no está configurado. */
export function stripe(): Stripe | null {
  const clave = process.env.STRIPE_SECRET_KEY;
  if (!clave) return null;
  cliente ??= new Stripe(clave, { appInfo: { name: 'olu-crm' } });
  return cliente;
}

export function cobroConfigurado(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

/** Dirección pública de la aplicación, para las URL de vuelta de Stripe. */
export async function urlBase(): Promise<string> {
  if (process.env.URL_PUBLICA) return process.env.URL_PUBLICA.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
