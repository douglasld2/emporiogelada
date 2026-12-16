import { useState } from 'react';
import { AccountLayout } from '@/components/AccountLayout';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

function formatCPF(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
}

function formatCNPJ(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  return digits
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function formatPhone(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').trim().replace(/-$/, '');
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').trim().replace(/-$/, '');
}

export default function AccountProfile() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: user?.name ?? '',
    phone: user?.phone ? formatPhone(user.phone) : '',
    personType: (user as any)?.personType ?? 'PF',
    cpf: (user as any)?.cpf ? formatCPF((user as any).cpf) : '',
    cnpj: (user as any)?.cnpj ? formatCNPJ((user as any).cnpj) : '',
    razaoSocial: (user as any)?.razaoSocial ?? '',
    inscricaoEstadual: (user as any)?.inscricaoEstadual ?? '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'cpf') { setForm(f => ({ ...f, cpf: formatCPF(value) })); return; }
    if (name === 'cnpj') { setForm(f => ({ ...f, cnpj: formatCNPJ(value) })); return; }
    if (name === 'phone') { setForm(f => ({ ...f, phone: formatPhone(value) })); return; }
    setForm(f => ({ ...f, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          personType: form.personType,
          cpf: form.personType === 'PF' ? form.cpf : '',
          cnpj: form.personType === 'PJ' ? form.cnpj : '',
          razaoSocial: form.personType === 'PJ' ? form.razaoSocial : '',
          inscricaoEstadual: form.personType === 'PJ' ? form.inscricaoEstadual : '',
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao salvar');
      }
      queryClient.invalidateQueries({ queryKey: ['currentUser'] });
      toast({ title: 'Dados salvos', description: 'Suas informações fiscais foram atualizadas.' });
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "h-11 w-full rounded-md border border-input bg-background px-3 text-base focus:outline-none focus:ring-1 focus:ring-ring md:text-sm";
  const labelClass = "block text-sm font-medium mb-2";

  return (
    <AccountLayout>
      <div className="max-w-2xl">
        <div className="mb-8">
          <h1 className="text-2xl font-serif text-foreground">Meus Dados</h1>
          <p className="text-sm text-muted-foreground mt-1">Informações pessoais e fiscais para emissão de nota fiscal.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic info */}
          <div className="bg-card border border-border rounded-lg p-5 md:p-6 space-y-5">
            <h2 className="font-serif text-lg border-b border-border pb-3">
              Informações Básicas
            </h2>

            <div>
              <label htmlFor="profile-name" className={labelClass}>Nome completo</label>
              <input
                data-testid="input-name"
                type="text"
                id="profile-name"
                  name="name"
                value={form.name}
                onChange={handleChange}
                autoComplete="name"
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-email" className={labelClass}>E-mail</label>
                <input
                  id="profile-email"
                  type="email"
                  value={user?.email ?? ''}
                  disabled
                  className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                />
                <p className="text-xs text-muted-foreground mt-1">E-mail não pode ser alterado</p>
              </div>
              <div>
                <label htmlFor="profile-phone" className={labelClass}>Telefone / WhatsApp</label>
                <input
                  data-testid="input-phone"
                  type="tel"
                  id="profile-phone"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="(32) 99999-9999"
                  autoComplete="tel"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Fiscal info */}
          <div className="bg-card border border-border rounded-lg p-5 md:p-6 space-y-5">
            <h2 className="font-serif text-lg border-b border-border pb-3">
              Dados para Nota Fiscal
            </h2>

            {/* Person type selector */}
            <div>
              <span id="person-type" className={labelClass}>Tipo de pessoa</span>
              <div role="group" aria-labelledby="person-type" className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  data-testid="button-person-pf"
                  aria-pressed={form.personType === 'PF'}
                  onClick={() => setForm(f => ({ ...f, personType: 'PF' }))}
                  className={`flex-1 min-h-11 px-3 text-sm font-medium border rounded-md transition-colors ${
                    form.personType === 'PF'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'text-muted-foreground border-input hover:border-primary hover:text-foreground'
                  }`}
                >
                  Pessoa Física (CPF)
                </button>
                <button
                  type="button"
                  data-testid="button-person-pj"
                  aria-pressed={form.personType === 'PJ'}
                  onClick={() => setForm(f => ({ ...f, personType: 'PJ' }))}
                  className={`flex-1 min-h-11 px-3 text-sm font-medium border rounded-md transition-colors ${
                    form.personType === 'PJ'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'text-muted-foreground border-input hover:border-primary hover:text-foreground'
                  }`}
                >
                  Pessoa Jurídica (CNPJ)
                </button>
              </div>
            </div>

            {/* PF fields */}
            {form.personType === 'PF' && (
              <div>
                <label htmlFor="profile-cpf" className={labelClass}>CPF</label>
                <input
                  data-testid="input-cpf"
                  type="text"
                  id="profile-cpf"
                  name="cpf"
                  value={form.cpf}
                  onChange={handleChange}
                  placeholder="000.000.000-00"
                  maxLength={14}
                  className={inputClass}
                />
              </div>
            )}

            {/* PJ fields */}
            {form.personType === 'PJ' && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="profile-cnpj" className={labelClass}>CNPJ</label>
                  <input
                    data-testid="input-cnpj"
                    type="text"
                    id="profile-cnpj"
                  name="cnpj"
                    value={form.cnpj}
                    onChange={handleChange}
                    placeholder="00.000.000/0001-00"
                    maxLength={18}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="profile-razaoSocial" className={labelClass}>Razão Social</label>
                  <input
                    data-testid="input-razao-social"
                    type="text"
                    id="profile-razaoSocial"
                  name="razaoSocial"
                    value={form.razaoSocial}
                    onChange={handleChange}
                    placeholder="Nome da empresa conforme CNPJ"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="profile-inscricaoEstadual" className={labelClass}>Inscrição Estadual <span className="text-muted-foreground font-normal">(opcional)</span></label>
                  <input
                    data-testid="input-inscricao-estadual"
                    type="text"
                    id="profile-inscricaoEstadual"
                  name="inscricaoEstadual"
                    value={form.inscricaoEstadual}
                    onChange={handleChange}
                    placeholder="Ex: ISENTO ou número da IE"
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Esses dados serão utilizados exclusivamente para emissão de nota fiscal das suas compras.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              data-testid="button-save-profile"
              type="submit"
              disabled={saving}
              className="bg-primary text-primary-foreground min-h-12 w-full px-8 text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 rounded-md sm:w-auto"
            >
              {saving ? 'Salvando...' : 'Salvar Dados'}
            </button>
          </div>
        </form>
      </div>
    </AccountLayout>
  );
}
