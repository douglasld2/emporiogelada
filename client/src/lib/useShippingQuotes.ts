import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalCartItem } from "@/lib/CartContext";

export interface ShippingOption {
  service: string;
  serviceCode: string;
  price: number;
  deliveryTime: number;
  company?: string;
  companyPicture?: string;
  /** Proof, signed by the server, of the price it quoted. Sent back on payment. */
  quoteToken: string;
}

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function cartLines(items: LocalCartItem[]) {
  return items.map((item) => ({
    productId: item.product.id,
    quantity: item.quantity,
    selectedSize: item.selectedSize,
    kitId: item.kitId || undefined,
  }));
}

/**
 * Shipping options for the current cart and ZIP code. While `enabled`, a change
 * in either one asks for a new quote, because the old one no longer pays for it.
 */
export function useShippingQuotes(
  items: LocalCartItem[],
  zip: string,
  enabled: boolean,
) {
  const [options, setOptions] = useState<ShippingOption[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotedFor, setQuotedFor] = useState<string | null>(null);
  const request = useRef(0);

  const cleanZip = onlyDigits(zip);
  const lines = JSON.stringify(cartLines(items));
  const key = `${cleanZip}|${lines}`;

  const calculate = useCallback(async () => {
    const id = ++request.current;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/shipping/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationZip: cleanZip,
          items: JSON.parse(lines),
        }),
      });
      const data = await res.json();
      if (id !== request.current) return;
      if (!res.ok) throw new Error(data.error);
      const received: ShippingOption[] = data.options ?? [];
      setOptions(received);
      setSelectedCode((code) =>
        received.some((option) => option.serviceCode === code)
          ? code
          : (received[0]?.serviceCode ?? null),
      );
    } catch (err: any) {
      if (id !== request.current) return;
      setOptions([]);
      setError(err.message || "Não foi possível calcular o frete agora.");
    } finally {
      if (id === request.current) {
        setQuotedFor(`${cleanZip}|${lines}`);
        setIsLoading(false);
      }
    }
  }, [cleanZip, lines]);

  useEffect(() => {
    if (enabled && quotedFor !== key) calculate();
  }, [enabled, quotedFor, key, calculate]);

  const isCurrent = quotedFor === key;
  return {
    options: isCurrent ? options : [],
    selected: isCurrent
      ? (options.find((option) => option.serviceCode === selectedCode) ?? null)
      : null,
    select: setSelectedCode,
    isLoading: isLoading || (enabled && !isCurrent),
    error: isCurrent ? error : null,
    recalculate: calculate,
  };
}
