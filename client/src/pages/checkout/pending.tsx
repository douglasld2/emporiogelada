import { Link, useSearch } from 'wouter';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/AuthPage';
import { useAuth } from '@/lib/AuthContext';

export default function CheckoutPending() {
  const params = new URLSearchParams(useSearch());
  const paymentId = params.get('payment_id');
  const externalReference = params.get('external_reference');
  const { user } = useAuth();

  return (
    <StatusPage status="pending" title="Pagamento pendente">
      <p>Seu pagamento está sendo processado. Assim que for confirmado, você receberá uma notificação.</p>
      <div className="rounded-lg border border-border bg-card p-5 text-left text-sm">
        <h2 className="mb-2 font-sans text-sm font-semibold tracking-normal text-foreground">Escolheu PIX ou boleto?</h2>
        <p>
          Lembre-se de efetuar o pagamento dentro do prazo. Após a confirmação, seu pedido será processado.
        </p>
      </div>
      {(paymentId || externalReference) && (
        <div className="space-y-1 break-words text-sm tabular-nums">
          {paymentId && <p>ID do pagamento: {paymentId}</p>}
          {externalReference && <p>Referência: {externalReference}</p>}
        </div>
      )}
      <div className="space-y-3 pt-2">
        {user && (
          <Button asChild className="h-12 w-full font-semibold">
            <Link href="/account/orders" data-testid="button-view-orders">
              Ver meus pedidos
            </Link>
          </Button>
        )}
        <Button asChild variant={user ? 'outline' : 'default'} className={`h-12 w-full ${user ? 'text-foreground' : 'font-semibold'}`}>
          <Link href="/" data-testid="button-return-home">
            Voltar para a loja
          </Link>
        </Button>
      </div>
    </StatusPage>
  );
}
