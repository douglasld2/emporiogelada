import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AccountLayout } from '@/components/AccountLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Link, useLocation } from 'wouter';
import { MessageSquare, Send, Plus, ArrowLeft, Clock, CheckCircle, AlertCircle, Package } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { storeConfig } from '@/config/store';
import { whatsappLink } from '@/lib/whatsapp';

interface SupportTicket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  orderId?: string;
  createdAt: string;
  updatedAt: string;
}

interface SupportMessage {
  id: string;
  senderType: string;
  senderName: string;
  message: string;
  createdAt: string;
}

const statusConfig: Record<string, { label: string; color: string; icon: React.ComponentType<any> }> = {
  open: { label: 'Aberto', color: 'bg-green-500/15 text-green-400', icon: AlertCircle },
  waiting: { label: 'Aguardando Resposta', color: 'bg-yellow-500/15 text-yellow-400', icon: Clock },
  closed: { label: 'Fechado', color: 'bg-muted text-muted-foreground', icon: CheckCircle },
};

const FAQ = [
  { label: 'Onde está meu pedido?', href: '/account/orders' },
  { label: 'Como faço uma devolução?', href: '/politicas#trocas' },
  { label: 'Prazos de entrega', href: '/politicas#entrega' },
];

export default function AccountSupport() {
  const [, setLocation] = useLocation();
  const searchParams = new URLSearchParams(window.location.search);
  const ticketIdFromUrl = searchParams.get('ticket');
  const orderIdFromUrl = searchParams.get('order');
  
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(ticketIdFromUrl);
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [newTicketSubject, setNewTicketSubject] = useState('');
  const [newTicketMessage, setNewTicketMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: tickets = [], isLoading: ticketsLoading } = useQuery<SupportTicket[]>({
    queryKey: ['/api/support/tickets'],
    queryFn: async () => {
      const res = await fetch('/api/support/tickets', { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch tickets');
      return res.json();
    },
  });

  const { data: ticketData, isLoading: ticketLoading } = useQuery<{ ticket: SupportTicket; messages: SupportMessage[] }>({
    queryKey: ['/api/support/tickets', selectedTicketId],
    queryFn: async () => {
      const res = await fetch(`/api/support/tickets/${selectedTicketId}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch ticket');
      return res.json();
    },
    enabled: !!selectedTicketId,
  });

  const createTicketMutation = useMutation({
    mutationFn: async (data: { subject: string; message: string; orderId?: string }) => {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to create ticket');
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/support/tickets'] });
      setSelectedTicketId(data.ticket.id);
      setShowNewTicket(false);
      setNewTicketSubject('');
      setNewTicketMessage('');
      toast({ title: 'Ticket criado com sucesso!' });
    },
    onError: () => {
      toast({ title: 'Erro ao criar ticket', variant: 'destructive' });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: async (message: string) => {
      const res = await fetch(`/api/support/tickets/${selectedTicketId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ message }),
      });
      if (!res.ok) throw new Error('Failed to send message');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/support/tickets', selectedTicketId] });
      queryClient.invalidateQueries({ queryKey: ['/api/support/tickets'] });
      setNewMessage('');
    },
    onError: () => {
      toast({ title: 'Erro ao enviar mensagem', variant: 'destructive' });
    },
  });

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [ticketData?.messages]);

  useEffect(() => {
    if (orderIdFromUrl && !selectedTicketId) {
      setShowNewTicket(true);
      setNewTicketSubject(`Dúvida sobre o pedido #${orderIdFromUrl}`);
      // Also clear any previous message if needed, or keep it
    }
  }, [orderIdFromUrl, selectedTicketId]);

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTicketSubject.trim() || !newTicketMessage.trim()) return;
    
    // Extract long orderId if available in the URL (it might be short version from link)
    // But our API expects the real ID or we can handle short ID in backend
    // For now, let's just pass what we have
    createTicketMutation.mutate({
      subject: newTicketSubject,
      message: newTicketMessage,
      orderId: orderIdFromUrl || undefined,
    });
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    sendMessageMutation.mutate(newMessage);
  };

  const renderTicketList = () => (
    <div className="space-y-4">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-lg font-medium">Meus Tickets</h2>
        <Button 
          onClick={() => setShowNewTicket(true)}
          className=""
          data-testid="button-new-ticket"
        >
          <Plus className="w-4 h-4 mr-2" />
          Novo Ticket
        </Button>
      </div>

      {ticketsLoading ? (
        <div className="text-center py-8 text-muted-foreground">Carregando...</div>
      ) : tickets.length === 0 ? (
        <div className="text-center py-12">
          <MessageSquare className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground">Você ainda não tem tickets de suporte</p>
          <Button 
            onClick={() => setShowNewTicket(true)}
            className="mt-4 "
            data-testid="button-create-first-ticket"
          >
            Criar Primeiro Ticket
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => {
            const status = statusConfig[ticket.status] || statusConfig.open;
            const StatusIcon = status.icon;
            return (
              <button
                key={ticket.id}
                onClick={() => setSelectedTicketId(ticket.id)}
                className="w-full text-left p-4 bg-card border border-border rounded-lg hover:border-primary transition-colors"
                data-testid={`ticket-item-${ticket.id}`}
              >
                <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
                  <h3 className="font-medium text-sm">{ticket.subject}</h3>
                  <span className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${status.color}`}>
                    <StatusIcon className="w-3 h-3" />
                    {status.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>#{ticket.id.slice(0, 8).toUpperCase()}</span>
                  <span>{format(new Date(ticket.createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</span>
                  {ticket.orderId && (
                    <span className="flex items-center gap-1">
                      <Package className="w-3 h-3" />
                      Pedido vinculado
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderNewTicketForm = () => (
    <div className="space-y-6">
      <div className="flex items-center gap-4 mb-6">
        <Button 
          variant="ghost" 
          size="sm"
          onClick={() => setShowNewTicket(false)}
          data-testid="button-back-from-new-ticket"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar
        </Button>
        <h2 className="text-lg font-medium">Novo Ticket</h2>
      </div>

      <form onSubmit={handleCreateTicket} className="space-y-4">
        <div>
          <label htmlFor="ticket-subject" className="block text-sm font-medium mb-2">Assunto</label>
          <Input
            id="ticket-subject"
            required
            value={newTicketSubject}
            onChange={(e) => setNewTicketSubject(e.target.value)}
            placeholder="Descreva brevemente o assunto..."
            className="border-border"
            data-testid="input-ticket-subject"
          />
        </div>
        <div>
          <label htmlFor="ticket-message" className="block text-sm font-medium mb-2">Mensagem</label>
          <Textarea
            id="ticket-message"
            required
            value={newTicketMessage}
            onChange={(e) => setNewTicketMessage(e.target.value)}
            placeholder="Descreva seu problema ou dúvida em detalhes..."
            rows={6}
            className="border-border"
            data-testid="input-ticket-message"
          />
        </div>
        <Button 
          type="submit" 
          className="w-full "
          disabled={createTicketMutation.isPending}
          data-testid="button-submit-ticket"
        >
          {createTicketMutation.isPending ? 'Enviando...' : 'Criar Ticket'}
        </Button>
      </form>
    </div>
  );

  const renderTicketChat = () => {
    if (!ticketData) return null;
    const { ticket, messages } = ticketData;
    const status = statusConfig[ticket.status] || statusConfig.open;
    const StatusIcon = status.icon;

    return (
      <div className="flex flex-col h-[70dvh] max-h-[40rem]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="sm"
              onClick={() => setSelectedTicketId(null)}
              data-testid="button-back-to-tickets"
              aria-label="Voltar para os atendimentos"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h3 className="font-medium text-sm">{ticket.subject}</h3>
              <span className="text-xs text-muted-foreground">#{ticket.id.slice(0, 8).toUpperCase()}</span>
            </div>
          </div>
          <span className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${status.color}`}>
            <StatusIcon className="w-3 h-3" />
            {status.label}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted">
          {ticketLoading ? (
            <div className="text-center py-8 text-muted-foreground">Carregando...</div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.senderType === 'customer' ? 'flex-row-reverse' : ''}`}
              >
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs flex-shrink-0 ${
                  msg.senderType === 'admin' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}>
                  {msg.senderType === 'admin' ? 'M' : msg.senderName.charAt(0).toUpperCase()}
                </div>
                <div className={`max-w-[75%] p-3 rounded-lg ${
                  msg.senderType === 'customer' 
                    ? 'bg-primary text-primary-foreground rounded-tr-none' 
                    : 'bg-card rounded-tl-none'
                }`}>
                  <p className="text-sm whitespace-pre-wrap">{msg.message}</p>
                  <span className={`text-xs mt-2 block ${
                    msg.senderType === 'customer' ? 'text-black/75' : 'text-muted-foreground'
                  }`}>
                    {format(new Date(msg.createdAt), "dd/MM 'às' HH:mm", { locale: ptBR })}
                  </span>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {ticket.status !== 'closed' ? (
          <form onSubmit={handleSendMessage} className="p-4 border-t border-border bg-card">
            <div className="flex gap-3">
              <Input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Digite sua mensagem..."
                aria-label="Mensagem"
                className="flex-1 border-border"
                data-testid="input-message"
              />
              <Button 
                type="submit" 
                className=""
                disabled={sendMessageMutation.isPending}
                data-testid="button-send-message"
                aria-label="Enviar mensagem"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          </form>
        ) : (
          <div className="p-4 border-t border-border bg-muted text-center text-sm text-muted-foreground">
            Este ticket foi fechado
          </div>
        )}
      </div>
    );
  };

  return (
    <AccountLayout>
      <h1 className="text-2xl font-serif mb-8">Suporte & Atendimento</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-card border border-border rounded-lg">
          {selectedTicketId ? (
            renderTicketChat()
          ) : showNewTicket ? (
            <div className="p-6">{renderNewTicketForm()}</div>
          ) : (
            <div className="p-6">{renderTicketList()}</div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-card p-6 border border-border rounded-lg">
            <h3 className="font-serif mb-4">Perguntas Frequentes</h3>
            <div data-testid="faq-list">
              {FAQ.map(({ label, href }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex min-h-11 items-center border-b border-border text-sm text-muted-foreground transition-colors last:border-0 hover:text-gold"
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          <div className="bg-card p-6 border border-gold/30 rounded-lg">
            <h3 className="font-serif mb-2">Linha Direta</h3>
            <p className="text-sm text-muted-foreground mb-4">Prefere falar com alguém?</p>
            <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="mb-1 inline-block py-1 text-xl tabular-nums text-gold underline-offset-4 hover:underline">{storeConfig.support.phoneDisplay}</a>
            <p className="text-xs text-muted-foreground">{storeConfig.support.hours}</p>
          </div>
        </div>
      </div>
    </AccountLayout>
  );
}
