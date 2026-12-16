import { Link, useSearch } from 'wouter';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/AuthPage';
import { RefreshCw } from 'lucide-react';

export default function CheckoutFailure() {
  const paymentId = new URLSearchParams(useSearch()).get('payment_id');

  return (
    <StatusPage status="error" title="Pagamento não aprovado">
      <p>Nada foi cobrado e seus itens continuam na sacola.</p>
      <div className="rounded-lg border border-border bg-card p-5 text-left text-sm">
        <h2 className="mb-2 font-sans text-sm font-semibold tracking-normal text-foreground">Possíveis causas</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>Dados do cartão incorretos</li>
          <li>Limite de crédito insuficiente</li>
          <li>Cartão bloqueado ou vencido</li>
          <li>Transação não autorizada pelo banco</li>
        </ul>
      </div>
      {paymentId && <p className="text-sm tabular-nums">ID do pagamento: {paymentId}</p>}
      <div className="space-y-3 pt-2">
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/checkout" data-testid="button-try-again">
            <RefreshCw />
            Tentar novamente
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-12 w-full text-foreground">
          <Link href="/shop" data-testid="button-back-to-shop">
            Voltar para a loja
          </Link>
        </Button>
      </div>
    </StatusPage>
  );
}
