import 'server-only';
import Stripe from 'stripe';
import type { CredencialesPayphone } from '@/cobros/reglas.ts';

// Pasarelas con las que cada empresa cobra a SUS clientes. Usan las
// credenciales de la empresa (no las de olú). Montos en centavos.

const ESPERA_MS = 15_000;

// --- Stripe (cuenta propia de la empresa) ------------------------------------------

function cliente(claveSecreta: string): Stripe {
  return new Stripe(claveSecreta, { appInfo: { name: 'olu-crm-cobros' }, timeout: ESPERA_MS, maxNetworkRetries: 1 });
}

/** Comprueba que la clave sirve para crear y leer sesiones de pago. */
export async function probarStripe(claveSecreta: string): Promise<string | null> {
  try {
    await cliente(claveSecreta).checkout.sessions.list({ limit: 1 });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Stripe no aceptó la clave.';
  }
}

export async function crearSesionStripe(
  claveSecreta: string,
  d: { monto: number; moneda: string; concepto: string; correo?: string | null; urlExito: string; urlCancelar: string; referencia: string },
): Promise<{ id: string; url: string }> {
  const s = await cliente(claveSecreta).checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: d.moneda.toLowerCase(), unit_amount: d.monto, product_data: { name: d.concepto.slice(0, 250) } } }],
    success_url: d.urlExito,
    cancel_url: d.urlCancelar,
    client_reference_id: d.referencia,
    metadata: { origen: 'olu', referencia: d.referencia },
    ...(d.correo ? { customer_email: d.correo } : {}),
  });
  if (!s.url) throw new Error('Stripe no devolvió la dirección de pago.');
  return { id: s.id, url: s.url };
}

export async function leerSesionStripe(
  claveSecreta: string,
  id: string,
): Promise<{ pagada: boolean; vencida: boolean; monto: number; moneda: string; referencia: string | null; pagoId: string | null }> {
  const s = await cliente(claveSecreta).checkout.sessions.retrieve(id);
  return {
    pagada: s.payment_status === 'paid',
    vencida: s.status === 'expired',
    monto: s.amount_total ?? 0,
    moneda: (s.currency ?? '').toUpperCase(),
    referencia: s.client_reference_id,
    pagoId: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent?.id ?? null),
  };
}

// --- PayPhone (Ecuador) -----------------------------------------------------------
// Botón de pago por redirección: Prepare → el cliente paga en PayPhone →
// vuelve a la URL de respuesta con ?id&clientTransactionId → Confirm. Si no se
// confirma en 5 minutos, PayPhone reversa el pago solo.

const PAYPHONE = 'https://pay.payphonetodoesposible.com/api/button';

async function llamarPayphone<T>(ruta: string, token: string, cuerpo: object): Promise<T> {
  const r = await fetch(`${PAYPHONE}/${ruta}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  const texto = await r.text();
  let json: Record<string, unknown> = {};
  try {
    json = texto ? JSON.parse(texto) : {};
  } catch {
    // PayPhone respondió algo que no es JSON (p. ej. una página de error).
  }
  if (!r.ok) {
    const errores = Array.isArray(json.errors) ? (json.errors as { message?: string; errorDescriptions?: string[] }[]) : [];
    const detalle = errores.map((e) => e.errorDescriptions?.join(' ') ?? e.message).filter(Boolean).join(' ');
    throw new Error(String(json.message ?? `PayPhone respondió ${r.status}`) + (detalle ? `: ${detalle}` : ''));
  }
  return json as T;
}

export async function prepararPayphone(
  c: CredencialesPayphone,
  d: {
    montos: { amount: number; amountWithTax: number; amountWithoutTax: number; tax: number };
    clientTransactionId: string;
    referencia: string;
    urlRespuesta: string;
    urlCancelar: string;
    correo?: string | null;
  },
): Promise<{ paymentId: string; urlTarjeta: string; urlApp: string | null }> {
  const r = await llamarPayphone<{ paymentId?: string; payWithCard?: string; payWithPayPhone?: string }>('Prepare', c.token, {
    ...d.montos,
    currency: 'USD',
    storeId: c.storeId,
    clientTransactionId: d.clientTransactionId,
    reference: d.referencia.slice(0, 100),
    responseUrl: d.urlRespuesta,
    cancellationUrl: d.urlCancelar,
    timeZone: -5,
    lang: 'es',
  });
  if (!r.paymentId || !r.payWithCard) throw new Error('PayPhone no devolvió la dirección de pago.');
  return { paymentId: String(r.paymentId), urlTarjeta: r.payWithCard, urlApp: r.payWithPayPhone ?? null };
}

export async function confirmarPayphone(
  c: CredencialesPayphone,
  id: number,
  clientTxId: string,
): Promise<{ aprobado: boolean; estado: string; monto: number; transaccion: string; autorizacion: string | null; tarjeta: string | null }> {
  const r = await llamarPayphone<{
    statusCode?: number;
    transactionStatus?: string;
    amount?: number;
    transactionId?: number | string;
    authorizationCode?: string;
    cardBrand?: string;
    lastDigits?: string;
    clientTransactionId?: string;
  }>('V2/Confirm', c.token, { id, clientTxId });
  if (r.clientTransactionId && r.clientTransactionId !== clientTxId) throw new Error('PayPhone confirmó otra transacción.');
  return {
    aprobado: r.statusCode === 3 && r.transactionStatus === 'Approved',
    estado: r.transactionStatus ?? String(r.statusCode ?? 'desconocido'),
    monto: Number(r.amount ?? 0),
    transaccion: String(r.transactionId ?? id),
    autorizacion: r.authorizationCode ?? null,
    tarjeta: r.cardBrand ? `${r.cardBrand}${r.lastDigits ? ` …${r.lastDigits}` : ''}` : null,
  };
}
