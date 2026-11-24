import crypto from 'node:crypto';
import MercadoPagoConfig, {
  Payment,
  PreApproval,
  Invoice,
} from 'mercadopago';
import {
  BillingInterval,
  PlanKey,
  getIntervalMonths,
  getPlanDefinition,
  getPlanPrice,
} from '@/types';

const client = new MercadoPagoConfig({
  accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN!,
});

const paymentClient = new Payment(client);
const preApprovalClient = new PreApproval(client);
const invoiceClient = new Invoice(client);

/** Mensaje genérico para el usuario; el detalle técnico queda en los logs. */
const PAYMENTS_UNAVAILABLE =
  'Los pagos no están disponibles en este momento. Contacta a soporte.';

/**
 * Base URL pública de la app, sin barra final. Mercado Pago necesita URLs
 * absolutas y alcanzables para `back_url` y `notification_url`.
 */
function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL;
  if (!raw) {
    console.error('[mercadopago] NEXT_PUBLIC_APP_URL no está configurada');
    throw new Error(PAYMENTS_UNAVAILABLE);
  }
  const url = raw.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production' && !url.startsWith('https://')) {
    console.error(
      '[mercadopago] NEXT_PUBLIC_APP_URL debe usar https en producción:',
      url
    );
    throw new Error(PAYMENTS_UNAVAILABLE);
  }
  return url;
}

/**
 * En producción rechazamos credenciales de prueba. Un token `TEST-` es de
 * sandbox; además, un usuario de prueba puede tener credenciales `APP_USR-`,
 * así que también verificamos la cuenta con `/users/me` (ver
 * `assertProductionAccount`).
 */
function assertProductionCredentials(): void {
  if (process.env.NODE_ENV !== 'production') return;

  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) {
    console.error('[mercadopago] MERCADOPAGO_ACCESS_TOKEN no está configurada');
    throw new Error(PAYMENTS_UNAVAILABLE);
  }
  if (token.startsWith('TEST-')) {
    console.error(
      '[mercadopago] MERCADOPAGO_ACCESS_TOKEN es de prueba (TEST-) en producción'
    );
    throw new Error(PAYMENTS_UNAVAILABLE);
  }
}

// Resultado de `/users/me` cacheado por proceso.
let cachedTokenAccount: { id: number; testUser: boolean } | null = null;

/**
 * Verificación de producción: además del prefijo del token, comprueba que la
 * cuenta dueña del token no sea un usuario de prueba. La consulta se hace una
 * sola vez por proceso y, si falla por red, no bloquea la operación.
 */
async function assertProductionAccount(): Promise<void> {
  assertProductionCredentials();
  if (process.env.NODE_ENV !== 'production') return;

  if (cachedTokenAccount) {
    if (cachedTokenAccount.testUser) {
      console.error(
        '[mercadopago] el token pertenece a un usuario de prueba (nickname/email TESTUSER)'
      );
      throw new Error(PAYMENTS_UNAVAILABLE);
    }
    return;
  }

  let user: any;
  try {
    const res = await fetch('https://api.mercadopago.com/users/me', {
      headers: {
        Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return;
    user = await res.json();
  } catch (error) {
    console.error('No se pudo verificar la cuenta de Mercado Pago:', error);
    return;
  }

  const testUser =
    /^test_user_/i.test(String(user?.email ?? '')) ||
    /^TESTUSER/i.test(String(user?.nickname ?? ''));

  cachedTokenAccount = { id: user?.id, testUser };

  if (testUser) {
    console.error(
      '[mercadopago] el token pertenece a un usuario de prueba:',
      user?.email
    );
    throw new Error(PAYMENTS_UNAVAILABLE);
  }

  if (user?.site_id && user.site_id !== 'MCO') {
    console.warn(
      `[mercadopago] la cuenta pertenece al sitio ${user.site_id}; los cobros en COP son para MCO (Colombia)`
    );
  }
}

export interface CreatePreapprovalParams {
  organizationId: string;
  email: string;
  plan: PlanKey;
  interval: BillingInterval;
}

/**
 * Create a recurring subscription (pre-approval) with Mercado Pago.
 * Returns a `pending` subscription with an `init_point` the buyer must visit
 * to authorize the recurring charge.
 */
export async function createPreapproval({
  organizationId,
  email,
  plan,
  interval,
}: CreatePreapprovalParams) {
  try {
    await assertProductionAccount();

    const planDef = getPlanDefinition(plan);
    const amount = getPlanPrice(planDef, interval);
    const frequency = getIntervalMonths(interval);
    const intervalLabel = interval === 'YEARLY' ? 'Anual' : 'Mensual';
    const appUrl = getAppUrl();

    const body = {
      reason: `Plan ${planDef.name} (${intervalLabel}) - EntraFactura`,
      external_reference: organizationId,
      payer_email: email,
      back_url: `${appUrl}/dashboard/settings/billing?checkout=return`,
      status: 'pending',
      auto_recurring: {
        frequency,
        frequency_type: 'months',
        transaction_amount: amount,
        currency_id: 'COP',
      },
      // Accepted by the API but not part of the SDK type surface.
      notification_url: `${appUrl}/api/subscriptions/webhook`,
    };

    const preapproval = await preApprovalClient.create({
      body: body as any,
    });

    return preapproval;
  } catch (error: any) {
    console.error('Mercado Pago preapproval error:', error);
    throw new Error(`Error al crear la suscripción: ${error.message}`);
  }
}

/**
 * Update the amount and frequency of an existing pre-approval for the next
 * recurring charge. Used for plan changes that take effect at renewal.
 */
export async function updatePreapproval({
  id,
  plan,
  interval,
}: {
  id: string;
  plan: PlanKey;
  interval: BillingInterval;
}) {
  try {
    await assertProductionAccount();
    const planDef = getPlanDefinition(plan);
    const amount = getPlanPrice(planDef, interval);
    const frequency = getIntervalMonths(interval);

    return await preApprovalClient.update({
      id,
      body: {
        auto_recurring: {
          transaction_amount: amount,
          currency_id: 'COP',
          frequency,
          frequency_type: 'months',
        },
      } as any,
    });
  } catch (error: any) {
    console.error('Mercado Pago update preapproval error:', error);
    throw new Error(`Error al actualizar la suscripción: ${error.message}`);
  }
}

/**
 * Retrieve a subscription (pre-approval) by id.
 */
export async function getPreapproval(id: string) {
  try {
    return await preApprovalClient.get({ id });
  } catch (error: any) {
    console.error('Mercado Pago get preapproval error:', error);
    throw new Error(`Error al obtener la suscripción: ${error.message}`);
  }
}

/**
 * Cancel a subscription (pre-approval) so it stops charging.
 */
export async function cancelPreapproval(id: string) {
  try {
    await assertProductionAccount();
    return await preApprovalClient.update({
      id,
      body: { status: 'cancelled' },
    });
  } catch (error: any) {
    console.error('Mercado Pago cancel preapproval error:', error);
    throw new Error(`Error al cancelar la suscripción: ${error.message}`);
  }
}

/**
 * Retrieve a subscription invoice (authorized payment) by id.
 */
export async function getSubscriptionInvoice(id: string) {
  try {
    return await invoiceClient.get({ id });
  } catch (error: any) {
    console.error('Mercado Pago get invoice error:', error);
    throw new Error(`Error al obtener la factura de suscripción: ${error.message}`);
  }
}

/**
 * Get payment details (fallback for one-time payments).
 */
export async function getPayment(paymentId: string) {
  try {
    const payment = await paymentClient.get({ id: paymentId });
    return payment;
  } catch (error: any) {
    console.error('Mercado Pago get payment error:', error);
    throw new Error(`Error al obtener pago: ${error.message}`);
  }
}

/**
 * Validate a Mercado Pago webhook signature.
 * When no secret is configured it trusts the request (local/dev).
 *
 * Implementado a mano porque la versión del SDK compara `Date.now()` (ms) con
 * el `ts` de la firma (segundos) y rechaza todas las notificaciones válidas.
 */
export function verifyWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
}): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) {
    // En producción la firma es obligatoria: sin secret no hay forma de
    // distinguir una notificación real de Mercado Pago de una falsificada.
    if (process.env.NODE_ENV === 'production') {
      console.error(
        'MERCADOPAGO_WEBHOOK_SECRET no está configurado en producción; se rechaza el webhook'
      );
      return false;
    }
    return true;
  }

  const { xSignature, xRequestId, dataId } = params;
  if (!xSignature) return false;

  let ts: string | undefined;
  let received: string | undefined;

  for (const part of xSignature.split(',')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const value = part.slice(eq + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'v1') received = value;
  }

  if (!ts || !received || !/^\d+$/.test(ts)) return false;

  const manifestParts: string[] = [];
  if (dataId) manifestParts.push(`id:${dataId.toLowerCase()}`);
  if (xRequestId) manifestParts.push(`request-id:${xRequestId}`);
  manifestParts.push(`ts:${ts}`);
  const manifest = `${manifestParts.join(';')};`;

  const computed = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');

  const expected = Buffer.from(computed);
  const actual = Buffer.from(received);
  if (
    expected.length !== actual.length ||
    !crypto.timingSafeEqual(expected, actual)
  ) {
    return false;
  }

  // `ts` viene en segundos; tolerancia de 5 minutos.
  const driftSeconds = Math.abs(Date.now() / 1000 - Number(ts));
  return Number.isFinite(driftSeconds) && driftSeconds <= 300;
}
