import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { AuthPage, Field, StatusPage } from '@/components/AuthPage';
import { useToast } from '@/hooks/use-toast';

export default function ResetPasswordPage() {
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token'));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const { toast } = useToast();

  const showError = (description: string) =>
    toast({ title: 'A senha não foi alterada', description, variant: 'destructive' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      showError('As senhas não coincidem.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();
      if (response.ok) setIsDone(true);
      else showError(data.error || 'Tente novamente em instantes.');
    } catch {
      showError('Verifique sua conexão e tente novamente.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!token) {
    return (
      <StatusPage status="error" title="Link inválido">
        <p>Este link está incompleto. Peça um novo para redefinir sua senha.</p>
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/esqueci-senha" data-testid="button-request-new">
            Solicitar novo link
          </Link>
        </Button>
      </StatusPage>
    );
  }

  if (isDone) {
    return (
      <StatusPage status="success" title="Senha redefinida!">
        <p>Sua senha foi alterada com sucesso. Você já pode entrar com a nova senha.</p>
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/login" data-testid="button-go-to-login">
            Ir para o login
          </Link>
        </Button>
      </StatusPage>
    );
  }

  return (
    <AuthPage title="Redefinir senha" subtitle="Crie uma nova senha para sua conta.">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          id="password"
          label="Nova senha"
          hint="No mínimo 6 caracteres."
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="input-password"
        />
        <Field
          id="confirmPassword"
          label="Repita a nova senha"
          type="password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          data-testid="input-confirm-password"
        />
        <Button type="submit" disabled={isLoading} className="h-12 w-full font-semibold" data-testid="button-submit">
          {isLoading ? 'Salvando...' : 'Salvar nova senha'}
        </Button>
      </form>
    </AuthPage>
  );
}
