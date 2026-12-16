import { useState, useEffect, type FormEvent } from 'react';
import { AccountLayout } from '@/components/AccountLayout';
import { MapPin, Plus, Trash2, Edit2, Star } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Address } from '@shared/schema';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface AddressFormData {
  label: string;
  firstName: string;
  lastName: string;
  address: string;
  apartment: string;
  city: string;
  postalCode: string;
  country: string;
  phone: string;
}

const emptyForm: AddressFormData = {
  label: 'Casa',
  firstName: '',
  lastName: '',
  address: '',
  apartment: '',
  city: '',
  postalCode: '',
  country: 'Brasil',
  phone: '',
};

export default function AccountAddresses() {
  const { user, isLoading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const onError = () =>
    toast({
      title: 'Não foi possível salvar',
      description: 'Verifique sua conexão e tente novamente.',
      variant: 'destructive',
    });
  
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [formData, setFormData] = useState<AddressFormData>(emptyForm);

  const { data: addresses = [], isLoading } = useQuery<Address[]>({
    queryKey: ['addresses'],
    queryFn: async () => {
      const res = await fetch('/api/addresses', { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch addresses');
      return res.json();
    },
    enabled: !!user,
  });

  const createMutation = useMutation({
    onError,
    mutationFn: async (data: AddressFormData) => {
      const res = await fetch('/api/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to create address');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
      setIsAddDialogOpen(false);
      setFormData(emptyForm);
    },
  });

  const updateMutation = useMutation({
    onError,
    mutationFn: async ({ id, data }: { id: string; data: AddressFormData }) => {
      const res = await fetch(`/api/addresses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update address');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
      setEditingAddress(null);
      setFormData(emptyForm);
    },
  });

  const deleteMutation = useMutation({
    onError,
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/addresses/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete address');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  const setDefaultMutation = useMutation({
    onError,
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/addresses/${id}/default`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to set default address');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['addresses'] });
    },
  });

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/login');
    }
  }, [authLoading, user, navigate]);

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
    return null;
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (editingAddress) {
      updateMutation.mutate({ id: editingAddress.id, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  };

  const openEditDialog = (address: Address) => {
    setFormData({
      label: address.label,
      firstName: address.firstName,
      lastName: address.lastName,
      address: address.address,
      apartment: address.apartment || '',
      city: address.city,
      postalCode: address.postalCode,
      country: address.country,
      phone: address.phone || '',
    });
    setEditingAddress(address);
  };

  const closeDialog = () => {
    setIsAddDialogOpen(false);
    setEditingAddress(null);
    setFormData(emptyForm);
  };

  const openAddDialog = () => {
    setFormData(emptyForm);
    setIsAddDialogOpen(true);
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <AccountLayout>
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <h1 className="text-2xl font-serif" data-testid="text-addresses-title">Endereços de Entrega</h1>
        <Button 
          onClick={openAddDialog}
          className="rounded-lg h-10 px-4"
          data-testid="button-add-address"
        >
          <Plus className="w-4 h-4 mr-2" />
          Adicionar Endereço
        </Button>
      </div>

      <Dialog open={isAddDialogOpen || !!editingAddress} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">{editingAddress ? 'Editar Endereço' : 'Adicionar Novo Endereço'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-4">
            <div>
              <Label htmlFor="add-label" className="text-sm font-medium">Rótulo</Label>
              <Input
                id="add-label"
                placeholder="Ex: Casa, Trabalho, Escritório"
                value={formData.label}
                onChange={(e) => setFormData(prev => ({ ...prev, label: e.target.value }))}
                className="mt-1.5 h-11 md:h-11"
                data-testid="input-address-label"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="add-firstName" className="text-sm font-medium">Nome</Label>
                <Input
                  id="add-firstName"
                  required
                  autoComplete="given-name"
                  value={formData.firstName}
                  onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                  className="mt-1.5 h-11 md:h-11"
                  data-testid="input-address-firstname"
                />
              </div>
              <div>
                <Label htmlFor="add-lastName" className="text-sm font-medium">Sobrenome</Label>
                <Input
                  id="add-lastName"
                  required
                  autoComplete="family-name"
                  value={formData.lastName}
                  onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                  className="mt-1.5 h-11 md:h-11"
                  data-testid="input-address-lastname"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="add-address" className="text-sm font-medium">Endereço</Label>
              <Input
                id="add-address"
                required
                autoComplete="address-line1"
                placeholder="Rua, número e bairro"
                value={formData.address}
                onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                className="mt-1.5 h-11 md:h-11"
                data-testid="input-address-street"
              />
            </div>
            <div>
              <Label htmlFor="add-apartment" className="text-sm font-medium">Complemento (opcional)</Label>
              <Input
                id="add-apartment"
                autoComplete="address-line2"
                value={formData.apartment}
                onChange={(e) => setFormData(prev => ({ ...prev, apartment: e.target.value }))}
                className="mt-1.5 h-11 md:h-11"
                data-testid="input-address-apartment"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="add-city" className="text-sm font-medium">Cidade</Label>
                <Input
                  id="add-city"
                  required
                  autoComplete="address-level2"
                  value={formData.city}
                  onChange={(e) => setFormData(prev => ({ ...prev, city: e.target.value }))}
                  className="mt-1.5 h-11 md:h-11"
                  data-testid="input-address-city"
                />
              </div>
              <div>
                <Label htmlFor="add-postalCode" className="text-sm font-medium">CEP</Label>
                <Input
                  id="add-postalCode"
                  required
                  inputMode="numeric"
                  autoComplete="postal-code"
                  value={formData.postalCode}
                  onChange={(e) => setFormData(prev => ({ ...prev, postalCode: e.target.value }))}
                  className="mt-1.5 h-11 md:h-11"
                  data-testid="input-address-postal"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="add-country" className="text-sm font-medium">País</Label>
              <Input
                id="add-country"
                value={formData.country}
                onChange={(e) => setFormData(prev => ({ ...prev, country: e.target.value }))}
                className="mt-1.5 h-11 md:h-11"
                data-testid="input-address-country"
              />
            </div>
            <div>
              <Label htmlFor="add-phone" className="text-sm font-medium">Telefone (opcional)</Label>
              <Input
                id="add-phone"
                type="tel"
                autoComplete="tel"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                className="mt-1.5 h-11 md:h-11"
                data-testid="input-address-phone"
              />
            </div>
            <div className="flex gap-3 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={closeDialog}
                className="flex-1 rounded-lg h-11"
                data-testid="button-cancel-address"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSaving}
                className="flex-1 rounded-lg h-11"
                data-testid="button-save-address"
              >
                {isSaving ? 'Salvando...' : 'Salvar Endereço'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {isLoading ? (
        <div className="py-12 text-center text-muted-foreground">Carregando endereços...</div>
      ) : addresses.length === 0 ? (
        <div className="bg-card border border-border rounded-lg px-6 py-12 text-center">
          <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
            <MapPin className="w-8 h-8 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-serif mb-2">Nenhum endereço cadastrado</h2>
          <p className="text-muted-foreground mb-6">Adicione um endereço de entrega para agilizar suas compras</p>
          <Button 
            onClick={openAddDialog}
            className="rounded-lg h-10 px-6"
            data-testid="button-add-first-address"
          >
            <Plus className="w-4 h-4 mr-2" />
            Adicionar Primeiro Endereço
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          {addresses.map((address) => (
            <div 
              key={address.id} 
              className={`bg-card border rounded-lg p-6 ${address.isDefault ? 'border-primary' : 'border-border'}`}
              data-testid={`address-card-${address.id}`}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-start">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <h3 className="font-medium">{address.firstName} {address.lastName}</h3>
                    {address.isDefault && (
                      <span className="text-xs bg-primary text-primary-foreground px-2 py-0.5 rounded flex items-center gap-1">
                        <Star className="w-3 h-3" />
                        Padrão
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded">{address.label}</span>
                  </div>
                  <p className="text-muted-foreground text-sm">
                    {address.address}
                    {address.apartment && `, ${address.apartment}`}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {address.city}, {address.postalCode}
                  </p>
                  <p className="text-muted-foreground text-sm">{address.country}</p>
                  {address.phone && (
                    <p className="text-muted-foreground text-sm mt-1">{address.phone}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  {!address.isDefault && (
                    <Button
                      variant="ghost"
                      size="default"
                      onClick={() => setDefaultMutation.mutate(address.id)}
                      disabled={setDefaultMutation.isPending}
                      className="text-xs text-muted-foreground hover:text-foreground"
                      data-testid={`button-set-default-${address.id}`}
                    >
                      <Star className="w-4 h-4 mr-1" />
                      Definir Padrão
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="default"
                    onClick={() => openEditDialog(address)}
                    aria-label={`Editar endereço ${address.label}`}
                    className="text-muted-foreground hover:text-foreground"
                    data-testid={`button-edit-${address.id}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="default"
                    onClick={() => window.confirm(`Excluir o endereço "${address.label}"?`) && deleteMutation.mutate(address.id)}
                    aria-label={`Excluir endereço ${address.label}`}
                    disabled={deleteMutation.isPending}
                    className="text-muted-foreground hover:text-red-400"
                    data-testid={`button-delete-${address.id}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AccountLayout>
  );
}
