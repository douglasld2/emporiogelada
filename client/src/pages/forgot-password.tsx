import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { AuthPage, Field, StatusPage } from '@/components/AuthPage';
import { useToast } from '@/hooks/use-toast';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { toast } = useToast();

  const showError = (description: string) =>
    toast({ title: 'Não foi possível enviar o link', description, variant: 'destructive' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (response.ok) setIsSubmitted(true);
      else showError(data.error || 'Tente novamente em instantes.');
    } catch {
      showError('Verifique sua conexão e tente novamente.');
    } finally {
      setIsLoading(false);
    }
  };

  if (isSubmitted) {
    return (
      <StatusPage status="success" title="Verifique seu e-mail">
        <p>
          Se o e-mail <span className="break-words font-medium text-foreground">{email}</span> estiver
          cadastrado, você receberá um link para redefinir sua senha.
        </p>
        <p className="text-sm">O link expira em 30 minutos. Verifique também sua pasta de spam.</p>
        <Button asChild variant="outline" className="h-12 w-full text-foreground">
          <Link href="/login" data-testid="button-back-to-login">
            Voltar para o login
          </Link>
        </Button>
      </StatusPage>
    );
  }

  return (
    <AuthPage
      title="Esqueceu a senha?"
      subtitle="Informe seu e-mail e enviaremos um link para redefinir sua senha."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          id="email"
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="input-email"
        />
        <Button type="submit" disabled={isLoading} className="h-12 w-full font-semibold" data-testid="button-submit">
          {isLoading ? 'Enviando...' : 'Enviar link de recuperação'}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Lembrou a senha?{' '}
          <Link
            href="/login"
            className="inline-block py-2 font-medium text-gold underline-offset-4 hover:underline"
            data-testid="link-login"
          >
            Entrar
          </Link>
        </p>
      </form>
    </AuthPage>
  );
}
