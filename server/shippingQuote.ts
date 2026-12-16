import crypto from "crypto";

/**
 * Signed shipping quotes.
 *
 * The browser only ever hands back an opaque token issued by
 * /api/shipping/calculate, so the price charged is always one this server
 * quoted, for that ZIP code and those items.
 */

export interface QuoteItem {
  productId?: string | null;
  kitId?: string | null;
  quantity?: number | string | null;
}

export interface ShippingQuote {
  price: number;
  service: string;
  serviceCode: string;
}

interface QuotePayload extends ShippingQuote {
  zip: string;
  items: string;
  exp: number;
}

export const QUOTE_TTL_MS = 2 * 60 * 60 * 1000;

const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

/** Same clamping used when pricing the order, so both sides agree. */
export function normalizeQuantity(value: unknown): number {
  const parsed = parseInt(String(value ?? ""), 10);
  return Math.min(Math.max(1, Number.isFinite(parsed) ? parsed : 1), 99);
}

function fingerprintItems(items: QuoteItem[]): string {
  const totals = new Map<string, number>();
  for (const item of items) {
    const key = item.kitId ? `kit:${item.kitId}` : `product:${item.productId}`;
    totals.set(key, (totals.get(key) ?? 0) + normalizeQuantity(item.quantity));
  }
  const canonical = Array.from(totals.entries())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, quantity]) => `${key}x${quantity}`)
    .join("|");
  return crypto.createHash("sha256").update(canonical).digest("base64url");
}

function sign(body: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`shipping-quote:${body}`)
    .digest("base64url");
}

export function signShippingQuote(
  quote: ShippingQuote,
  zip: string,
  items: QuoteItem[],
  secret: string,
  now = Date.now(),
): string {
  const payload: QuotePayload = {
    price: quote.price,
    service: quote.service,
    serviceCode: quote.serviceCode,
    zip: digits(zip),
    items: fingerprintItems(items),
    exp: now + QUOTE_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** Returns the quote, or null when it is forged, expired or for another cart/ZIP. */
export function verifyShippingQuote(
  token: unknown,
  zip: string,
  items: QuoteItem[],
  secret: string,
  now = Date.now(),
): ShippingQuote | null {
  if (typeof token !== "string") return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(body, secret));
  const received = Buffer.from(signature);
  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as QuotePayload;
    if (payload.exp < now) return null;
    if (payload.zip !== digits(zip)) return null;
    if (payload.items !== fingerprintItems(items)) return null;
    if (!Number.isFinite(payload.price) || payload.price < 0) return null;
    return {
      price: payload.price,
      service: payload.service,
      serviceCode: payload.serviceCode,
    };
  } catch {
    return null;
  }
}

/** Label stored on the order. The admin reads the `[me:ID]` suffix back. */
export function describeShippingMethod(quote: ShippingQuote): string {
  if (quote.serviceCode.startsWith("loggi")) {
    return `Loggi - ${quote.service || "Express"}`;
  }
  if (quote.serviceCode.startsWith("melhorenvio_")) {
    return `Melhor Envio - ${quote.service} [me:${quote.serviceCode.replace("melhorenvio_", "")}]`;
  }
  return quote.service || "PAC";
}
