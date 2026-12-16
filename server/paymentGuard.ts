/**
 * Decides whether a Mercado Pago payment may settle one of our payment records.
 *
 * The payment id arrives from the browser or from a webhook, so an approved
 * payment only counts when Mercado Pago says it belongs to this very record
 * and covers its full amount.
 */
export interface GatewayPayment {
  external_reference?: string | null;
  transaction_amount?: number | null;
  currency_id?: string | null;
}

export interface PaymentRecord {
  externalReference: string | null;
  amount: string;
}

export type PaymentMismatch = "reference" | "amount" | "currency";

export function findPaymentMismatch(
  gateway: GatewayPayment,
  record: PaymentRecord,
): PaymentMismatch | null {
  if (
    !record.externalReference ||
    gateway.external_reference !== record.externalReference
  ) {
    return "reference";
  }
  if (gateway.currency_id && gateway.currency_id !== "BRL") return "currency";

  const paidCents = Math.round(Number(gateway.transaction_amount) * 100);
  const dueCents = Math.round(Number(record.amount) * 100);
  if (!Number.isFinite(paidCents) || !Number.isFinite(dueCents)) return "amount";
  return paidCents < dueCents ? "amount" : null;
}

const running = new Map<string, Promise<unknown>>();

/**
 * Runs tasks for the same payment one after another, so the webhook and the
 * "success" page cannot both create the order. In-process only: it relies on
 * the service running with max-instances=1 (see cloudbuild.yaml).
 */
export async function withPaymentLock<T>(
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  const previous = running.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  running.set(key, current);
  try {
    return await current;
  } finally {
    if (running.get(key) === current) running.delete(key);
  }
}
