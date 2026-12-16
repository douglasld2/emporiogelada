import { useEffect, useState } from "react";
import { initMercadoPago } from "@mercadopago/sdk-react";

type Gateway = "loading" | "ready" | "unavailable";

/** Loads the Mercado Pago settings of the store. */
export function useMercadoPago() {
  const [gateway, setGateway] = useState<Gateway>("loading");
  const [isSandbox, setIsSandbox] = useState(false);

  useEffect(() => {
    fetch("/api/payments/config")
      .then((res) => res.json())
      .then((data) => {
        setIsSandbox(!!data.isSandbox);
        if (data.configured && data.publicKey) {
          initMercadoPago(data.publicKey, { locale: "pt-BR" });
          setGateway("ready");
        } else {
          setGateway("unavailable");
        }
      })
      .catch(() => setGateway("unavailable"));
  }, []);

  return { gateway, isSandbox };
}

type Result =
  | { key: string; preferenceId: string; paymentUrl: string | null }
  | { key: string; error: string; code?: string };

/**
 * Keeps a Mercado Pago preference for exactly this purchase. Any change in the
 * purchase (coupon, cashback, address, shipping) makes a new one, so the amount
 * charged is always the amount on the screen.
 */
export function usePaymentPreference(
  payload: object | null,
  onQuoteExpired: () => void,
) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const body = payload ? JSON.stringify(payload) : null;
  const key = `${attempt}|${body}`;

  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    // Waits a moment, so that quick taps on the options make a single request
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/payments/preference", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (res.ok) {
          setResult({
            key,
            preferenceId: data.preferenceId,
            paymentUrl: data.initPoint || null,
          });
          return;
        }
        setResult({
          key,
          error: data.error || "Não foi possível preparar o pagamento.",
          code: data.code,
        });
        if (data.code === "shipping_quote_invalid") onQuoteExpired();
      } catch {
        if (controller.signal.aborted) return;
        setResult({
          key,
          error: "Não foi possível preparar o pagamento. Verifique sua conexão.",
        });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, body]);

  const current = result?.key === key ? result : null;
  return {
    preferenceId: current && "preferenceId" in current ? current.preferenceId : null,
    paymentUrl: current && "paymentUrl" in current ? current.paymentUrl : null,
    error: current && "error" in current ? current.error : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
