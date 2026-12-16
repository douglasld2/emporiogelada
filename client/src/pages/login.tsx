import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { AuthPage, Field } from '@/components/AuthPage';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/hooks/use-toast';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await login(email, password);
    } catch (error: any) {
      toast({
        title: 'Não foi possível entrar',
        description: error.message || 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPage title="Entre na sua conta">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          id="login-email"
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="input-email-login"
        />
        <div>
          <Field
            id="login-password"
            label="Senha"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="input-password-login"
          />
          <div className="text-right">
            <Link
              href="/esqueci-senha"
              className="inline-block py-3 text-sm text-muted-foreground transition-colors hover:text-gold"
              data-testid="link-forgot-password"
            >
              Esqueci minha senha
            </Link>
          </div>
        </div>

        <Button
          type="submit"
          data-testid="button-login"
          disabled={isLoading}
          className="h-12 w-full font-semibold"
        >
          {isLoading ? 'Entrando...' : 'Entrar'}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Não tem uma conta?{' '}
          <Link href="/register" className="inline-block py-2 font-medium text-gold underline-offset-4 hover:underline">
            Cadastre-se aqui
          </Link>
        </p>
      </form>
    </AuthPage>
  );
}
