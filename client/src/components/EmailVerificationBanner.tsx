import { useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export function EmailVerificationBanner() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [location] = useLocation();
  const queryClient = useQueryClient();
  const [isResending, setIsResending] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  if (!user || user.emailVerified || isDismissed || location.startsWith('/checkout')) {
    return null;
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['currentUser'] });

  const handleResend = async () => {
    setIsResending(true);
    const showError = (description: string) =>
      toast({ title: 'O e-mail não foi enviado', description, variant: 'destructive' });
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        credentials: 'include',
      });
      const data = await response.json();

      if (response.ok) {
        toast({ title: 'E-mail enviado!', description: 'Verifique sua caixa de entrada (e spam).' });
      } else if (data.error === 'Este e-mail já foi verificado') {
        await refresh();
        toast({ title: 'E-mail já verificado!', description: 'Sua conta já está ativa.' });
      } else {
        showError(data.error || 'Tente novamente em instantes.');
      }
    } catch {
      showError('Verifique sua conexão e tente novamente.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <section
      aria-label="E-mail não verificado"
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-4 right-20 z-40 rounded-lg border border-gold/50 bg-[#111] p-4 text-sm text-white shadow-[0_8px_30px_rgb(0_0_0/0.6)] sm:right-auto sm:max-w-sm"
    >
      <p className="pr-8 leading-relaxed">
        Seu e-mail ainda não foi verificado. Abra o link que enviamos para ativar sua conta.
      </p>
      <button
        onClick={() => setIsDismissed(true)}
        className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-white/70 transition-colors hover:text-white"
        aria-label="Fechar aviso"
        data-testid="button-dismiss-verification-banner"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          onClick={handleResend}
          disabled={isResending}
          className="min-h-11 bg-gold px-3 text-black hover:bg-gold/90"
          data-testid="button-resend-verification-banner"
        >
          {isResending ? 'Enviando...' : 'Reenviar e-mail'}
        </Button>
        <Button
          variant="ghost"
          onClick={refresh}
          className="min-h-11 px-3 text-white hover:bg-white/10 hover:text-white"
          data-testid="button-refresh-verification-status"
        >
          Já verifiquei
        </Button>
      </div>
    </section>
  );
}
