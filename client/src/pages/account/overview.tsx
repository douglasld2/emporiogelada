import { AccountLayout } from '@/components/AccountLayout';
import { Package, Truck, CheckCircle, ShoppingBag, Wallet, ArrowUpRight, ArrowDownLeft, Clock, Undo2, History } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useAuth } from '@/lib/AuthContext';
import { useOrders, useOrderStats } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState, type ReactElement } from 'react';

interface CashbackTransaction {
  id: string;
  type: 'earned' | 'spent' | 'adjusted' | 'expired' | 'reversed';
  amount: string;
  description: string | null;
  createdAt: string;
  orderId?: string | null;
}

interface WalletData {
  balance: number;
  transactions: CashbackTransaction[];
}

const TX_ICONS: Record<string, ReactElement> = {
  earned: <ArrowDownLeft className="w-3.5 h-3.5 text-green-400" />,
  spent: <ArrowUpRight className="w-3.5 h-3.5 text-red-400" />,
  reversed: <Undo2 className="w-3.5 h-3.5 text-orange-400" />,
  adjusted: <Clock className="w-3.5 h-3.5 text-blue-400" />,
  expired: <Clock className="w-3.5 h-3.5 text-muted-foreground" />,
};

export default function AccountOverview() {
  const { user, isLoading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const [showCashbackHistory, setShowCashbackHistory] = useState(false);
  const { data: ordersData, isLoading: ordersLoading } = useOrders();
  const orders = ordersData?.orders || [];
  const { data: stats, isLoading: statsLoading } = useOrderStats();

  const { data: wallet } = useQuery<WalletData>({
    queryKey: ['cashback-wallet'],
    queryFn: async () => {
      const res = await fetch('/api/cashback/wallet', { credentials: 'include' });
      if (!res.ok) return { balance: 0, transactions: [] };
      return res.json();
    },
    enabled: !!user,
  });

  if (authLoading) {
    return (
      <AccountLayout>
        <div className="flex items-center justify-center py-12">
          <div className="animate-pulse text-muted-foreground">Carregando...</div>
        </div>
      </AccountLayout>
    );
  }

  if (!user) {
    navigate('/login');
    return null;
  }

  const recentOrder = orders && orders.length > 0 ? orders[0] : null;
  const isLoading = ordersLoading || statsLoading;

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'delivered': return 'bg-green-500/10 text-green-400';
      case 'shipped':
      case 'processing': return 'bg-orange-500/10 text-orange-400';
      case 'pending': return 'bg-blue-500/10 text-blue-400';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const translateStatus = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'delivered': return 'Entregue';
      case 'shipped': return 'Enviado';
      case 'processing': return 'Em preparo';
      case 'pending': return 'Confirmado';
      case 'cancelled': return 'Cancelado';
      default: return status;
    }
  };

  const hasBalance = (wallet?.balance ?? 0) > 0;

  // Sort cashback transactions: group by orderId, spent/reversed before earned within same order,
  // orders sorted by the date of the first transaction in each group (newest order first)
  const sortedTransactions = (() => {
    if (!wallet?.transactions?.length) return [];
    const TYPE_PRIORITY: Record<string, number> = { spent: 0, reversed: 1, adjusted: 2, earned: 3, expired: 4 };
    // Group by orderId (null grouped separately per transaction)
    const groups = new Map<string, CashbackTransaction[]>();
    for (const tx of wallet.transactions) {
      const key = tx.orderId || `__no_order__${tx.id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(tx);
    }
    // Sort within each group: spent first, then earned
    for (const txs of Array.from(groups.values())) {
      txs.sort((a: CashbackTransaction, b: CashbackTransaction) => (TYPE_PRIORITY[a.type] ?? 9) - (TYPE_PRIORITY[b.type] ?? 9));
    }
    // Sort groups by the earliest (oldest) createdAt in the group, most recent group first
    const sortedGroups = Array.from(groups.values()).sort((a, b) => {
      const aTime = Math.max(...a.map(t => new Date(t.createdAt).getTime()));
      const bTime = Math.max(...b.map(t => new Date(t.createdAt).getTime()));
      return bTime - aTime;
    });
    return sortedGroups.flat();
  })();

  return (
    <AccountLayout>
      <h1 className="text-2xl font-serif mb-8" data-testid="text-welcome">Bem-vindo(a), {user.name?.split(' ')[0] || 'Cliente'}</h1>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 md:gap-6 mb-6 md:mb-8">
        <div className="bg-card p-4 md:p-6 border border-border rounded-lg" data-testid="stat-total-orders">
          <div className="flex justify-between items-start mb-4">
            <div className="hidden sm:block text-gold"><Package className="w-5 h-5" /></div>
            <span className="text-2xl font-serif">{isLoading ? '-' : (stats?.total || 0)}</span>
          </div>
          <p className="text-sm text-muted-foreground">Total de Pedidos</p>
        </div>
        <div className="bg-card p-4 md:p-6 border border-border rounded-lg" data-testid="stat-in-transit">
          <div className="flex justify-between items-start mb-4">
            <div className="hidden sm:block text-gold"><Truck className="w-5 h-5" /></div>
            <span className="text-2xl font-serif">{isLoading ? '-' : (stats?.shipped || 0)}</span>
          </div>
          <p className="text-sm text-muted-foreground">Em Andamento</p>
        </div>
        <div className="bg-card p-4 md:p-6 border border-border rounded-lg" data-testid="stat-delivered">
          <div className="flex justify-between items-start mb-4">
            <div className="hidden sm:block text-gold"><CheckCircle className="w-5 h-5" /></div>
            <span className="text-2xl font-serif">{isLoading ? '-' : (stats?.delivered || 0)}</span>
          </div>
          <p className="text-sm text-muted-foreground">Entregues</p>
        </div>
      </div>

      {/* Cashback Wallet */}
      <div className="bg-card border border-gold/30 rounded-xl p-6 mb-8" data-testid="section-cashback-wallet">
        <div className="flex items-start justify-between mb-4">
          <div>
            <p className="text-sm mb-1 text-gold">Carteira de Cashback</p>
            <p className="text-3xl font-serif" data-testid="text-cashback-balance">
              R$ {(wallet?.balance ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {hasBalance ? 'Disponível para uso no próximo pedido' : 'Faça compras para acumular cashback'}
            </p>
          </div>
          <div className="p-3 rounded-full bg-gold/10 text-gold">
            <Wallet className="w-6 h-6" />
          </div>
        </div>

        {sortedTransactions.length > 0 && (
          <div className="border-t border-white/10 pt-4 mt-4 space-y-2">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-muted-foreground">Últimas movimentações</p>
              {sortedTransactions.length > 3 && (
                <button
                  onClick={() => setShowCashbackHistory(true)}
                  className="flex min-h-11 items-center gap-1 text-sm text-gold hover:underline"
                  data-testid="button-cashback-history"
                >
                  <History className="w-3 h-3" />
                  Ver tudo ({sortedTransactions.length})
                </button>
              )}
            </div>
            {sortedTransactions.slice(0, 3).map(tx => (
              <div key={tx.id} className="flex items-center justify-between text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="shrink-0 p-1 rounded-full bg-white/10">{TX_ICONS[tx.type]}</div>
                  <span className="min-w-0 truncate text-muted-foreground text-xs">{tx.description || tx.type}</span>
                </div>
                <span
                  className="text-xs font-medium ml-2 shrink-0"
                  style={{
                    color: tx.type === 'earned'
                      ? '#4ade80'
                      : (tx.type === 'spent' || tx.type === 'reversed')
                        ? '#f87171'
                        : '#c9a96e'
                  }}
                >
                  {(tx.type === 'spent' || tx.type === 'reversed') ? '-' : '+'}R$ {Number(tx.amount).toFixed(2).replace('.', ',')}
                </span>
              </div>
            ))}
            {sortedTransactions.length <= 3 && sortedTransactions.length > 0 && (
              <button
                onClick={() => setShowCashbackHistory(true)}
                className="flex min-h-11 items-center gap-1 text-sm text-gold hover:underline"
                  data-testid="button-cashback-history-all"
              >
                <History className="w-3 h-3" />
                Ver histórico completo
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cashback Full History Dialog */}
      <Dialog open={showCashbackHistory} onOpenChange={setShowCashbackHistory}>
        <DialogContent className="max-w-lg w-full p-0 overflow-hidden" data-testid="dialog-cashback-history">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
            <DialogTitle className="font-serif text-xl flex items-center gap-2">
              <Wallet className="w-5 h-5 text-gold" />
              Histórico de Cashback
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground mt-1">
              Saldo atual: <span className="font-semibold text-foreground">R$ {(wallet?.balance ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto max-h-[60vh] px-6 py-4 space-y-3" data-testid="list-cashback-transactions">
            {sortedTransactions.length > 0 ? (
              sortedTransactions.map(tx => (
                <div key={tx.id} className="flex items-start justify-between py-3 border-b border-border last:border-0">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-1.5 rounded-full bg-muted shrink-0 mt-0.5">
                      {TX_ICONS[tx.type]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-foreground leading-snug">{tx.description || tx.type}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {tx.createdAt ? format(new Date(tx.createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className="text-sm font-semibold ml-4 shrink-0"
                    style={{
                      color: tx.type === 'earned'
                        ? '#4ade80'
                        : (tx.type === 'spent' || tx.type === 'reversed')
                          ? '#f87171'
                          : '#c9a96e'
                    }}
                  >
                    {(tx.type === 'spent' || tx.type === 'reversed') ? '-' : '+'}R$ {Number(tx.amount).toFixed(2).replace('.', ',')}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-center text-muted-foreground py-8">Nenhuma movimentação encontrada.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Recent Order */}
      <div className="bg-card border border-border rounded-lg p-5 md:p-8">
        <div className="flex flex-wrap justify-between items-center gap-x-4 mb-4">
          <h2 className="text-xl font-serif">Pedido Recente</h2>
          <Link href="/account/orders" className="py-2 text-sm text-gold underline-offset-4 hover:underline" data-testid="link-view-all-orders">
            Ver todos os pedidos
          </Link>
        </div>

        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Carregando pedidos...</div>
        ) : recentOrder ? (
          <>
            <div className="border-b border-border pb-6 mb-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <p className="font-medium" data-testid="text-order-id">Pedido #{recentOrder.orderNumber || recentOrder.id.slice(0, 8).toUpperCase()}</p>
                  <p className="text-xs text-muted-foreground">
                    Realizado em {recentOrder.createdAt ? format(new Date(recentOrder.createdAt), 'dd/MM/yyyy', { locale: ptBR }) : 'N/A'}
                  </p>
                </div>
                <span className={`px-3 py-1 text-xs font-medium rounded-full ${getStatusColor(recentOrder.status)}`}>
                  {translateStatus(recentOrder.status)}
                </span>
              </div>
              <div className="flex items-center gap-4">
                <div className="p-3 bg-muted rounded-full"><ShoppingBag className="w-5 h-5 text-muted-foreground" /></div>
                <div>
                  <p className="font-medium text-lg">R$ {parseFloat(recentOrder.totalAmount).toFixed(2).replace('.', ',')}</p>
                  <p className="text-xs text-muted-foreground">Envio para {recentOrder.shippingCity}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button asChild className="flex-1 rounded-lg h-11" data-testid="button-view-order">
                <Link href="/account/orders">
                  Ver Pedido
                </Link>
              </Button>
              <Button asChild variant="outline" className="flex-1 border-border rounded-lg h-11" data-testid="button-get-help">
                <Link href="/account/support">
                  Precisa de Ajuda?
                </Link>
              </Button>
            </div>
          </>
        ) : (
          <div className="py-12 text-center">
            <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
              <ShoppingBag className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground mb-4">Você ainda não fez nenhum pedido</p>
            <Button asChild className="rounded-lg h-11" data-testid="button-start-shopping">
              <Link href="/shop">
                Começar a Comprar
              </Link>
            </Button>
          </div>
        )}
      </div>
    </AccountLayout>
  );
}
