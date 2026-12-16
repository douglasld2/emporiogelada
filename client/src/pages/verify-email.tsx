import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/AuthPage';

export default function VerifyEmailPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (!token) {
      setStatus('error');
      setMessage('Este link está incompleto. Abra de novo o link que enviamos por e-mail.');
      return;
    }

    const verifyEmail = async () => {
      try {
        const response = await fetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = await response.json();
        if (response.ok) {
          setStatus('success');
          setMessage(data.message || 'E-mail verificado com sucesso!');
          queryClient.invalidateQueries({ queryKey: ['currentUser'] });
        } else {
          setStatus('error');
          setMessage(data.error || 'Não foi possível verificar o e-mail.');
        }
      } catch {
        setStatus('error');
        setMessage('Verifique sua conexão e abra o link novamente.');
      }
    };

    verifyEmail();
  }, []);

  if (status === 'loading') {
    return (
      <StatusPage status="pending" title="Verificando seu e-mail...">
        <p role="status">Por favor, aguarde.</p>
      </StatusPage>
    );
  }

  if (status === 'error') {
    return (
      <StatusPage status="error" title="E-mail não verificado">
        <p>{message}</p>
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/login" data-testid="button-go-to-login">
            Ir para o login
          </Link>
        </Button>
      </StatusPage>
    );
  }

  return (
    <StatusPage status="success" title="E-mail verificado!">
      <p>{message}</p>
      <p>Sua conta está ativada e você já pode aproveitar todas as funcionalidades.</p>
      <div className="space-y-3 pt-2">
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/account" data-testid="button-go-to-account">
            Ir para minha conta
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-12 w-full text-foreground">
          <Link href="/shop" data-testid="button-continue-shopping">
            Continuar comprando
          </Link>
        </Button>
      </div>
    </StatusPage>
  );
}
