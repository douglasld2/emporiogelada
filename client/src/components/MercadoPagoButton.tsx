import { memo, useEffect, useMemo, useState } from "react";
import { Wallet } from "@mercadopago/sdk-react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const WAIT_MS = 8000;

/**
 * Mercado Pago's own button. Its script comes from another site, so on a bad
 * connection or with a blocker it may never appear: then a plain link to the
 * same payment page takes its place.
 */
export const MercadoPagoButton = memo(function MercadoPagoButton({
  preferenceId,
  paymentUrl,
}: {
  preferenceId: string;
  paymentUrl: string | null;
}) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  // The button is rebuilt whenever one of these changes identity
  const initialization = useMemo(() => ({ preferenceId }), [preferenceId]);
  const handlers = useMemo(
    () => ({
      onReady: () => setState("ready"),
      onError: () => setState((now) => (now === "ready" ? now : "failed")),
    }),
    [],
  );

  useEffect(() => {
    const timer = setTimeout(
      () => setState((now) => (now === "loading" ? "failed" : now)),
      WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, []);

  return (
    <div data-testid="mercadopago-wallet">
      {state === "loading" && (
        <p
          role="status"
          className="flex items-center gap-3 py-2 text-sm text-muted-foreground"
        >
          <Loader2 className="h-5 w-5 animate-spin text-gold" />
          Carregando o botão de pagamento...
        </p>
      )}
      {state === "failed" && paymentUrl ? (
        <Button asChild className="h-12 w-full text-base font-semibold">
          <a href={paymentUrl} data-testid="link-pay-mercadopago">
            Pagar com Mercado Pago
          </a>
        </Button>
      ) : (
        <Wallet initialization={initialization} {...handlers} />
      )}
    </div>
  );
});
