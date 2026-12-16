import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/AuthPage';
import { useCart } from '@/lib/CartContext';
import { useAuth } from '@/lib/AuthContext';
import { whatsappLink } from '@/lib/whatsapp';

/** Payment states in which Mercado Pago may still approve the purchase. */
const WAITING = ['pending', 'in_process', 'in_mediation', 'authorized'];

type State =
  | { step: 'checking' }
  | { step: 'confirmed'; orderNumber: string | null }
  | { step: 'waiting' }
  | { step: 'refused' }
  | { step: 'failed'; message: string };

const action = 'h-12 w-full';

export default function CheckoutSuccess() {
  const params = new URLSearchParams(useSearch());
  const externalReference = params.get('external_reference');
  const paymentId = params.get('payment_id');

  const { clearCart } = useCart();
  const { user } = useAuth();
  const [state, setState] = useState<State>({ step: 'checking' });
  const started = useRef(false);

  const verify = useCallback(async () => {
    setState({ step: 'checking' });
    try {
      const res = await fetch('/api/payments/verify-and-create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ externalReference, paymentId }),
      });
      const data = await res.json();

      if (res.ok) {
        setState({ step: 'confirmed', orderNumber: data.order?.orderNumber || null });
        localStorage.removeItem('emporio-pending-payment');
        localStorage.removeItem('emporio_gelada_cart');
        localStorage.removeItem('referral_code');
        clearCart().catch(() => {});
      } else if (data.error === 'Payment not approved') {
        setState({ step: WAITING.includes(data.status) ? 'waiting' : 'refused' });
      } else {
        setState({ step: 'failed', message: data.error || 'Não conseguimos confirmar o seu pagamento agora.' });
      }
    } catch {
      setState({ step: 'failed', message: 'Não conseguimos confirmar o seu pagamento agora. Verifique sua conexão.' });
    }
  }, [externalReference, paymentId, clearCart]);

  useEffect(() => {
    if (!externalReference || started.current) return;
    started.current = true;
    verify();
  }, [externalReference, verify]);

  const backToShop = (
    <Button asChild variant="outline" className={`${action} text-foreground`}>
      <Link href="/shop" data-testid="button-continue-shopping">
        Continuar comprando
      </Link>
    </Button>
  );

  if (!externalReference) {
    return (
      <StatusPage status="error" title="Referência não encontrada">
        <p>Não foi possível identificar o pagamento.</p>
        {backToShop}
      </StatusPage>
    );
  }

  if (state.step === 'checking') {
    return (
      <StatusPage status="pending" title="Verificando pagamento...">
        <p role="status">Aguarde enquanto confirmamos seu pagamento.</p>
      </StatusPage>
    );
  }

  if (state.step === 'waiting') {
    return (
      <StatusPage status="pending" title="Pagamento em análise">
        <p>Seu pedido será confirmado assim que o pagamento for aprovado. Não é preciso pagar de novo.</p>
        <Button onClick={verify} className={`${action} font-semibold`}>
          Verificar novamente
        </Button>
        {backToShop}
      </StatusPage>
    );
  }

  if (state.step === 'refused') {
    return (
      <StatusPage status="error" title="Pagamento não aprovado">
        <p>Seus itens continuam na sacola.</p>
        <Button asChild className={`${action} font-semibold`}>
          <Link href="/checkout">Tentar novamente</Link>
        </Button>
        {backToShop}
      </StatusPage>
    );
  }

  if (state.step === 'failed') {
    return (
      <StatusPage status="error" title="Não conseguimos confirmar">
        <p>{state.message}</p>
        <p className="break-words text-sm">Referência do pagamento: {externalReference}</p>
        <Button onClick={verify} className={`${action} font-semibold`}>
          Verificar novamente
        </Button>
        <Button asChild variant="outline" className={`${action} text-foreground`}>
          <a
            href={whatsappLink(`Olá! Preciso de ajuda com o pagamento de referência ${externalReference}.`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Falar com a loja
          </a>
        </Button>
      </StatusPage>
    );
  }

  return (
    <StatusPage status="success" title="Pagamento aprovado!">
      <p>Obrigado pela sua compra! Seu pedido foi confirmado e está sendo processado.</p>
      <div className="space-y-1 rounded-lg border border-border bg-card p-5 text-sm tabular-nums">
        {state.orderNumber && (
          <p className="text-lg font-semibold text-gold">Pedido #{state.orderNumber}</p>
        )}
        {paymentId && <p>ID do pagamento: {paymentId}</p>}
        <p>Você receberá um e-mail com os detalhes do pedido.</p>
      </div>
      <div className="space-y-3 pt-2">
        {user && (
          <Button asChild className={`${action} font-semibold`}>
            <Link href="/account/orders" data-testid="button-view-orders">
              Ver meus pedidos
            </Link>
          </Button>
        )}
        {backToShop}
      </div>
    </StatusPage>
  );
}
