import { useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { AuthPage, Field } from '@/components/AuthPage';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/hooks/use-toast';

export default function RegisterPage() {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { register } = useAuth();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await register(email, password, name);
      toast({ title: 'Conta criada', description: 'Boas compras!' });
    } catch (error: any) {
      toast({
        title: 'Não foi possível criar a conta',
        description: error.message || 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPage title="Crie sua conta">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          id="register-name"
          label="Nome completo"
          type="text"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          data-testid="input-name-register"
        />
        <Field
          id="register-email"
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          data-testid="input-email-register"
        />
        <Field
          id="register-password"
          label="Senha"
          hint="No mínimo 6 caracteres."
          type="password"
          autoComplete="new-password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="input-password-register"
        />

        <Button
          type="submit"
          data-testid="button-register"
          disabled={isLoading}
          className="h-12 w-full font-semibold"
        >
          {isLoading ? 'Criando conta...' : 'Criar conta'}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          Já tem uma conta?{' '}
          <Link href="/login" className="inline-block py-2 font-medium text-gold underline-offset-4 hover:underline">
            Entre aqui
          </Link>
        </p>
      </form>
    </AuthPage>
  );
}
