import { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { StorePage } from '@/components/StorePage';
import { Package, User, LifeBuoy, MapPin, LogOut, ChevronDown, Gift, FileText } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';

const NAV_ITEMS = [
  { icon: User, label: 'Visão Geral', href: '/account' },
  { icon: Package, label: 'Pedidos', href: '/account/orders' },
  { icon: MapPin, label: 'Endereços', href: '/account/addresses' },
  { icon: FileText, label: 'Meus Dados', href: '/account/profile' },
  { icon: Gift, label: 'Indicações', href: '/account/referral' },
  { icon: LifeBuoy, label: 'Suporte', href: '/account/support' },
];

const row = 'flex min-h-11 w-full items-center gap-3 rounded-md px-4 text-sm font-medium transition-colors';

export function AccountLayout({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const { logout, user, isLoading } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      navigate('/login');
    }
  }, [isLoading, user, navigate]);

  if (isLoading) {
    return (
      <StorePage>
        <div className="flex min-h-[70vh] items-center justify-center text-muted-foreground" role="status">
          Carregando...
        </div>
      </StorePage>
    );
  }

  if (!user) {
    return null;
  }

  const avatar = (
    <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary font-serif text-lg text-primary-foreground">
      {user.name?.charAt(0).toUpperCase() || 'U'}
    </span>
  );

  const menu = (
    <nav aria-label="Minha conta" className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const active = location === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setIsMenuOpen(false)}
            aria-current={active ? 'page' : undefined}
            className={`${row} ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
      <button
        onClick={logout}
        className={`${row} text-muted-foreground hover:bg-red-500/10 hover:text-red-400`}
      >
        <LogOut className="h-4 w-4" />
        Sair
      </button>
    </nav>
  );

  return (
    <StorePage>
      <div className="container mx-auto flex flex-col gap-6 px-4 pb-20 pt-28 md:px-6 md:pt-36 lg:flex-row lg:gap-12">
        <div className="rounded-lg border border-border bg-card lg:hidden">
          <button
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-expanded={isMenuOpen}
            className="flex w-full items-center gap-3 p-4"
            data-testid="button-toggle-account-menu"
          >
            {avatar}
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-sm font-medium">{user.name || 'Cliente'}</span>
              <span className="block text-sm text-muted-foreground">
                {NAV_ITEMS.find((item) => item.href === location)?.label || 'Minha Conta'}
              </span>
            </span>
            <ChevronDown
              className={`h-5 w-5 text-gold transition-transform ${isMenuOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {isMenuOpen && <div className="border-t border-border p-2">{menu}</div>}
        </div>

        <aside className="hidden w-64 flex-shrink-0 lg:block">
          <div className="sticky top-28 rounded-lg border border-border bg-card p-5">
            <div className="mb-5 flex items-center gap-3">
              {avatar}
              <div className="min-w-0">
                <p className="truncate font-medium">{user.name || 'Cliente'}</p>
                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
              </div>
            </div>
            {menu}
          </div>
        </aside>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </StorePage>
  );
}
