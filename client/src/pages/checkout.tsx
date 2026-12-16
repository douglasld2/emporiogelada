import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Gift,
  Loader2,
  MapPin,
  Package,
  Plus,
  ShieldCheck,
  Tag,
  Truck,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import type { Address } from "@shared/schema";
import { MercadoPagoButton } from "@/components/MercadoPagoButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Field, StatusPage } from "@/components/AuthPage";
import { storeConfig } from "@/config/store";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { useCart } from "@/lib/CartContext";
import { currency, getItemDisplay } from "@/lib/cartItem";
import {
  useMercadoPago,
  usePaymentPreference,
} from "@/lib/usePaymentPreference";
import {
  cartLines,
  onlyDigits,
  useShippingQuotes,
} from "@/lib/useShippingQuotes";
import { whatsappLink } from "@/lib/whatsapp";
import logoImg from "/logo.webp";

type Step = "information" | "shipping" | "payment";
const STEPS: { key: Step; label: string }[] = [
  { key: "information", label: "Informações" },
  { key: "shipping", label: "Envio" },
  { key: "payment", label: "Pagamento" },
];

interface AppliedCoupon {
  code: string;
  discountType: string;
  discountValue: string;
  freeShipping?: boolean;
}

const formatCPF = (v: string) =>
  onlyDigits(v)
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");

const formatCNPJ = (v: string) =>
  onlyDigits(v)
    .slice(0, 14)
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");

const formatZip = (v: string) =>
  onlyDigits(v)
    .slice(0, 8)
    .replace(/(\d{5})(\d)/, "$1-$2");

const getJson = async (url: string, fallback: any) => {
  const res = await fetch(url, { credentials: "include" });
  return res.ok ? res.json() : fallback;
};

const card = "rounded-lg border p-4 transition-colors";
const choice = (active: boolean) =>
  `${card} ${active ? "border-primary bg-primary/10" : "border-input hover:border-primary/60"}`;
const textButton =
  "inline-flex min-h-11 items-center gap-2 text-sm text-gold underline-offset-4 hover:underline";
const mainButton = "h-14 w-full text-base font-semibold";
const stepTitle = "font-serif text-2xl focus:outline-none";
const column = "mx-auto max-w-xl lg:mr-0 xl:mr-16";

export default function Checkout() {
  const { items, subtotal, isLoading: isLoadingCart } = useCart();
  const { user, isLoading: isLoadingUser } = useAuth();
  const { toast } = useToast();

  const [step, setStep] = useState<Step>("information");
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);

  // ---------- Who and where ----------
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    null,
  );
  const [wantsNewAddress, setWantsNewAddress] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    zip: "",
  });
  const [fiscal, setFiscal] = useState({
    personType: "PF" as "PF" | "PJ",
    cpf: "",
    cnpj: "",
    razaoSocial: "",
    inscricaoEstadual: "",
  });

  const { data: addresses = [] } = useQuery<Address[]>({
    queryKey: ["addresses"],
    queryFn: () => getJson("/api/addresses", []),
    enabled: !!user,
  });

  useEffect(() => {
    if (!user) return;
    const u = user as any;
    const [firstName = "", ...rest] = (user.name ?? "").trim().split(/\s+/);
    setForm((prev) => ({
      ...prev,
      email: user.email,
      phone: prev.phone || u.phone || "",
      firstName: prev.firstName || firstName,
      lastName: prev.lastName || rest.join(" "),
    }));
    setFiscal({
      personType: u.personType ?? "PF",
      cpf: u.cpf ? formatCPF(u.cpf) : "",
      cnpj: u.cnpj ? formatCNPJ(u.cnpj) : "",
      razaoSocial: u.razaoSocial ?? "",
      inscricaoEstadual: u.inscricaoEstadual ?? "",
    });
  }, [user]);

  const savedAddress =
    user && !wantsNewAddress
      ? (addresses.find((a) => a.id === selectedAddressId) ??
        addresses.find((a) => a.isDefault) ??
        addresses[0] ??
        null)
      : null;

  const shippingInfo = savedAddress
    ? {
        shippingName:
          `${savedAddress.firstName} ${savedAddress.lastName}`.trim(),
        shippingEmail: user!.email,
        shippingAddress: [savedAddress.address, savedAddress.apartment]
          .filter(Boolean)
          .join(", "),
        shippingCity: savedAddress.city,
        shippingZip: savedAddress.postalCode,
        shippingCountry: savedAddress.country,
        shippingPhone: savedAddress.phone || "",
      }
    : {
        shippingName: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
        shippingEmail: form.email.trim(),
        shippingAddress: form.address.trim(),
        shippingCity: form.city.trim(),
        shippingZip: form.zip.trim(),
        shippingCountry: storeConfig.locale.country,
        shippingPhone: form.phone.trim(),
      };

  // ---------- Shipping ----------
  const shipping = useShippingQuotes(
    items,
    shippingInfo.shippingZip,
    step !== "information" && items.length > 0,
  );
  const { data: shippingConfig } = useQuery<{
    freeShippingThreshold: number | null;
    freeShippingEnabled: boolean;
  }>({
    queryKey: ["shipping-config"],
    queryFn: () =>
      getJson("/api/store/shipping-config", {
        freeShippingThreshold: null,
        freeShippingEnabled: false,
      }),
    staleTime: 60000,
  });

  // ---------- Discounts ----------
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [useCashback, setUseCashback] = useState(false);
  const [useReferralReward, setUseReferralReward] = useState(false);
  const [referralCode] = useState(() => localStorage.getItem("referral_code"));

  const { data: wallet } = useQuery<{
    balance: number;
    enabled: boolean;
    minPurchase: number;
    maxDiscountPct: number;
  } | null>({
    queryKey: ["checkout-wallet"],
    queryFn: () => getJson("/api/cashback/wallet", null),
    enabled: !!user,
  });
  const { data: referralReward } = useQuery<{
    hasReward: boolean;
    availableCount: number;
    rewardType: string;
    rewardValue: number;
    minReferrerPurchase: number;
  } | null>({
    queryKey: ["referral-preview"],
    queryFn: () => getJson("/api/referral/preview", null),
    enabled: !!user,
  });
  const { data: welcomeDiscount } = useQuery<{
    applicable: boolean;
    rewardType?: string;
    rewardValue?: number;
  } | null>({
    queryKey: ["referral-referred-discount", referralCode],
    queryFn: () =>
      getJson(
        `/api/referral/referred-discount?code=${encodeURIComponent(referralCode!)}`,
        null,
      ),
    enabled: !!user && !!referralCode,
  });

  const validateCoupon = async (code: string) => {
    if (!code.trim()) return;
    setIsValidatingCoupon(true);
    setCouponError(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          cartItems: items.map((item) => ({
            productId: item.product.id,
            price: getItemDisplay(item).price.toFixed(2),
            quantity: item.quantity,
            kitId: item.kitId,
          })),
          subtotal: subtotal.toString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cupom inválido");
      setCoupon(data.coupon);
      setCouponDiscount(parseFloat(data.discountAmount));
      setCouponCode("");
    } catch (error: any) {
      setCoupon(null);
      setCouponDiscount(0);
      setCouponError(error.message || "Não foi possível validar o cupom");
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  // The coupon's discount depends on what is in the cart
  const lines = JSON.stringify(cartLines(items));
  useEffect(() => {
    if (coupon) validateCoupon(coupon.code);
  }, [lines]);

  // ---------- Totals ----------
  const threshold = shippingConfig?.freeShippingEnabled
    ? shippingConfig.freeShippingThreshold
    : null;
  const hasFreeShipping =
    coupon?.freeShipping === true || (!!threshold && subtotal >= threshold);
  const shippingCost = hasFreeShipping ? 0 : (shipping.selected?.price ?? 0);

  // Discounts apply to the products only, in the same order as on the server
  const portion = (base: number, type?: string, value = 0) =>
    Math.min(base, type === "percentage" ? (base * value) / 100 : value);

  const walletBalance = wallet?.enabled === false ? 0 : (wallet?.balance ?? 0);
  const cashbackMinimum = wallet?.minPurchase ?? 0;
  const cashbackMaxPct = wallet?.maxDiscountPct ?? 100;
  const afterCoupon = Math.max(0, subtotal - couponDiscount);
  const canUseCashback = walletBalance > 0 && afterCoupon >= cashbackMinimum;
  const cashbackDiscount =
    useCashback && canUseCashback
      ? Math.min(walletBalance, (afterCoupon * cashbackMaxPct) / 100)
      : 0;

  const afterCashback = afterCoupon - cashbackDiscount;
  const rewardMinimum = referralReward?.minReferrerPurchase ?? 0;
  const canUseReward =
    !!referralReward?.hasReward && afterCashback >= rewardMinimum;
  const rewardDiscount =
    useReferralReward && referralReward && canUseReward
      ? portion(
          afterCashback,
          referralReward.rewardType,
          Number(referralReward.rewardValue),
        )
      : 0;

  const afterReward = afterCashback - rewardDiscount;
  const referredDiscount = welcomeDiscount?.applicable
    ? portion(
        afterReward,
        welcomeDiscount.rewardType,
        Number(welcomeDiscount.rewardValue ?? 0),
      )
    : 0;
  const total = Math.max(0, afterReward - referredDiscount + shippingCost);

  // ---------- Payment ----------
  const { gateway, isSandbox } = useMercadoPago();
  const isPF = fiscal.personType === "PF";
  const payment = usePaymentPreference(
    step === "payment" &&
      gateway === "ready" &&
      shipping.selected &&
      !isValidatingCoupon
      ? {
          productIds: cartLines(items),
          shippingInfo,
          shippingQuote: shipping.selected.quoteToken,
          fiscalData: {
            personType: fiscal.personType,
            cpf: isPF ? onlyDigits(fiscal.cpf) : null,
            cnpj: isPF ? null : onlyDigits(fiscal.cnpj),
            razaoSocial: isPF ? null : fiscal.razaoSocial,
            inscricaoEstadual: isPF ? null : fiscal.inscricaoEstadual,
          },
          couponCode: coupon?.code ?? null,
          cashbackDiscount,
          referralCode,
          useReferralReward: rewardDiscount > 0,
          referredDiscount,
        }
      : null,
    () => {
      toast({
        title: "O frete foi recalculado",
        description: "Confira o valor do envio antes de pagar.",
      });
      shipping.recalculate();
      setStep("shipping");
    },
  );

  // Each step starts at its top, and screen readers hear its title
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    window.scrollTo(0, 0);
    stepTitleRef.current?.focus({ preventScroll: true });
  }, [step]);

  // ---------- Shown instead of the form ----------
  if (isLoadingUser || isLoadingCart) {
    return (
      <div
        className="flex min-h-dvh items-center justify-center bg-background"
        role="status"
      >
        <Loader2 className="h-8 w-8 animate-spin text-gold" />
        <span className="sr-only">Carregando</span>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <StatusPage status="empty" title="Sua sacola está vazia">
        <p>Escolha seus produtos e volte para finalizar a compra.</p>
        <Button asChild className="h-12 w-full font-semibold">
          <Link href="/shop" data-testid="button-start-shopping">
            Ver a loja
          </Link>
        </Button>
      </StatusPage>
    );
  }

  if (user && !user.emailVerified) {
    return <VerifyEmailFirst email={user.email} />;
  }

  // ---------- Form ----------
  const text = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  const goToShipping = (event: FormEvent) => {
    event.preventDefault();
    setStep("shipping");
  };

  const currentStep = STEPS.findIndex((s) => s.key === step);

  const reviewRows: { label: string; value: string; step: Step }[] = [
    {
      label: "Contato",
      value: shippingInfo.shippingEmail,
      step: "information",
    },
    {
      label: "Enviar para",
      value: `${shippingInfo.shippingAddress}, ${shippingInfo.shippingCity}`,
      step: "information",
    },
  ];
  if (step === "payment" && shipping.selected) {
    reviewRows.push({
      label: "Envio",
      value: `${shipping.selected.service} · ${hasFreeShipping ? "Grátis" : currency.format(shipping.selected.price)}`,
      step: "shipping",
    });
  }
  const review = (
    <dl className="divide-y divide-border rounded-lg border border-border px-4 text-sm">
      {reviewRows.map((row) => (
        <div key={row.label} className="flex items-center gap-3 py-1">
          <div className="min-w-0 flex-1 py-2">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="break-words">{row.value}</dd>
          </div>
          <dd>
            <button
              onClick={() => setStep(row.step)}
              className={textButton}
              aria-label={`Alterar: ${row.label}`}
            >
              Alterar
            </button>
          </dd>
        </div>
      ))}
    </dl>
  );

  return (
    <div className="min-h-dvh bg-background text-foreground lg:grid lg:grid-cols-[1fr_minmax(24rem,30rem)] lg:grid-rows-[auto_1fr]">
      <header className="px-5 pt-5 md:px-10 lg:col-start-1 lg:row-start-1 lg:pt-10">
        <div className={`flex items-center justify-between ${column}`}>
          <Link href="/">
            <img
              src={logoImg}
              alt={`${storeConfig.name}, página inicial`}
              width={64}
              height={64}
              className="h-16 w-auto"
            />
          </Link>
          <Link href="/shop" className={textButton}>
            <ArrowLeft className="h-4 w-4" />
            Voltar para a loja
          </Link>
        </div>
        <h1 className="sr-only">Finalizar compra</h1>
      </header>

      {/* Summary: folded at the top on the phone, fixed at the side on the computer */}
      <aside className="mt-5 border-y border-border bg-card lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:border-y-0 lg:border-l">
        <button
          onClick={() => setIsSummaryOpen((open) => !open)}
          aria-expanded={isSummaryOpen}
          aria-controls="order-summary"
          className="flex min-h-14 w-full items-center justify-between px-5 text-sm md:px-10 lg:hidden"
          data-testid="button-toggle-summary"
        >
          <span className="flex items-center gap-2">
            Resumo e cupom
            <ChevronDown
              className={`h-4 w-4 text-gold transition-transform ${isSummaryOpen ? "rotate-180" : ""}`}
            />
          </span>
          <span className="font-serif text-xl tabular-nums">
            {currency.format(total)}
          </span>
        </button>

        <div
          id="order-summary"
          className={`${isSummaryOpen ? "block" : "hidden"} px-5 pb-6 pt-2 md:px-10 lg:sticky lg:top-0 lg:block lg:max-h-dvh lg:overflow-y-auto lg:p-10`}
        >
          <h2 className="mb-5 hidden font-serif text-2xl lg:block">
            Resumo do pedido
          </h2>
          <ul className="space-y-4">
            {items.map((item) => {
              const display = getItemDisplay(item);
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-4"
                  data-testid={`checkout-item-${item.kitId || item.product.id}`}
                >
                  <span className="flex h-20 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-black">
                    {display.image ? (
                      <img
                        src={display.image}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-5 w-5 text-gold/50" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-sans text-sm font-medium leading-snug tracking-normal">
                      {display.name}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {[
                        display.isKit ? "Kit" : item.selectedSize,
                        `Qtd. ${item.quantity}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p className="font-medium">
                      {currency.format(display.price * item.quantity)}
                    </p>
                    {display.originalPrice && (
                      <p className="text-muted-foreground line-through">
                        {currency.format(display.originalPrice * item.quantity)}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="my-6 space-y-5 border-y border-border py-6">
            <div>
              <label
                htmlFor="checkout-coupon"
                className="mb-2 flex items-center gap-2 text-sm font-medium"
              >
                <Tag className="h-4 w-4 text-gold" />
                Cupom de desconto
              </label>
              {coupon ? (
                <div className="flex items-center justify-between rounded-lg border border-green-500/40 bg-green-500/10 pl-3">
                  <span className="flex flex-wrap items-center gap-x-2 text-sm text-green-400">
                    <Check className="h-4 w-4" />
                    <span className="font-semibold">{coupon.code}</span>
                    {parseFloat(coupon.discountValue) > 0 &&
                      (coupon.discountType === "percentage"
                        ? `${parseFloat(coupon.discountValue)}% de desconto`
                        : `${currency.format(parseFloat(coupon.discountValue))} de desconto`)}
                  </span>
                  <button
                    onClick={() => {
                      setCoupon(null);
                      setCouponDiscount(0);
                    }}
                    aria-label="Remover cupom"
                    className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
                    data-testid="button-remove-coupon"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    validateCoupon(couponCode);
                  }}
                >
                  <Input
                    id="checkout-coupon"
                    value={couponCode}
                    onChange={(e) => {
                      setCouponCode(e.target.value.toUpperCase());
                      setCouponError(null);
                    }}
                    autoComplete="off"
                    aria-invalid={!!couponError}
                    aria-describedby={couponError ? "coupon-error" : undefined}
                    className="h-11 flex-1 bg-background md:h-11"
                    data-testid="input-coupon-code"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={isValidatingCoupon || !couponCode.trim()}
                    className="h-11"
                    data-testid="button-apply-coupon"
                  >
                    {isValidatingCoupon ? "Validando..." : "Aplicar"}
                  </Button>
                </form>
              )}
              {couponError && (
                <p
                  id="coupon-error"
                  role="alert"
                  className="mt-2 text-sm text-red-400"
                >
                  {couponError}
                </p>
              )}
            </div>

            {walletBalance > 0 && (
              <DiscountToggle
                icon={WalletIcon}
                title="Usar saldo de cashback"
                checked={cashbackDiscount > 0}
                disabled={!canUseCashback}
                onToggle={() => setUseCashback((value) => !value)}
                testId="toggle-cashback"
              >
                Saldo disponível: {currency.format(walletBalance)}
                {!canUseCashback
                  ? ` · compra mínima de ${currency.format(cashbackMinimum)}`
                  : cashbackMaxPct < 100 && ` · máx. ${cashbackMaxPct}% do valor`}
              </DiscountToggle>
            )}

            {referralReward?.hasReward && (
              <DiscountToggle
                icon={Gift}
                title="Usar 1 crédito de indicação nesta compra"
                checked={rewardDiscount > 0}
                disabled={!canUseReward}
                onToggle={() => setUseReferralReward((value) => !value)}
                testId="toggle-referral-reward"
              >
                {referralReward.rewardType === "percentage"
                  ? `${referralReward.rewardValue}% de desconto`
                  : `${currency.format(Number(referralReward.rewardValue))} de desconto`}
                {rewardMinimum > 0 &&
                  ` · compra mínima de ${currency.format(rewardMinimum)}`}
                {referralReward.availableCount > 1 &&
                  ` · ${referralReward.availableCount} créditos disponíveis`}
              </DiscountToggle>
            )}

            {referredDiscount > 0 && (
              <p className="flex items-start gap-2 text-sm text-green-400">
                <Gift className="mt-0.5 h-4 w-4 flex-shrink-0" />
                Desconto de boas-vindas aplicado na sua primeira compra via
                indicação
              </p>
            )}
          </div>

          <dl className="space-y-2 text-sm tabular-nums">
            <Amount label="Subtotal" value={currency.format(subtotal)} />
            {couponDiscount > 0 && (
              <Amount
                discount
                label={`Cupom ${coupon?.code}`}
                value={`-${currency.format(couponDiscount)}`}
              />
            )}
            {cashbackDiscount > 0 && (
              <Amount
                discount
                label="Cashback usado"
                value={`-${currency.format(cashbackDiscount)}`}
              />
            )}
            {rewardDiscount > 0 && (
              <Amount
                discount
                label="Desconto de indicação"
                value={`-${currency.format(rewardDiscount)}`}
              />
            )}
            {referredDiscount > 0 && (
              <Amount
                discount
                label="Desconto de boas-vindas"
                value={`-${currency.format(referredDiscount)}`}
              />
            )}
            <Amount
              label="Frete"
              discount={hasFreeShipping}
              value={
                hasFreeShipping
                  ? "Grátis"
                  : shipping.selected
                    ? currency.format(shippingCost)
                    : step === "information"
                      ? "No próximo passo"
                      : "A calcular"
              }
            />
            <div className="flex items-baseline justify-between border-t border-border pt-4">
              <dt className="font-serif text-lg">Total</dt>
              <dd className="font-serif text-3xl text-gold" data-testid="text-total">
                {currency.format(total)}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      <main className="px-5 pb-20 pt-6 md:px-10 lg:col-start-1 lg:row-start-2">
        <div className={column}>
          <ol
            className="mb-8 flex items-center gap-2 text-sm"
            aria-label="Etapas da compra"
          >
            {STEPS.map((s, i) => (
              <li
                key={s.key}
                aria-current={s.key === step ? "step" : undefined}
                className="flex flex-1 flex-col gap-2"
              >
                <span
                  className={`h-0.5 ${i <= currentStep ? "bg-gold" : "bg-border"}`}
                />
                <span
                  className={
                    s.key === step
                      ? "font-medium text-gold"
                      : "text-muted-foreground"
                  }
                >
                  {s.label}
                </span>
              </li>
            ))}
          </ol>

          {step === "information" && (
            <form onSubmit={goToShipping} className="space-y-10">
              {!user && (
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <h2 ref={stepTitleRef} tabIndex={-1} className={stepTitle}>
                      Contato
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      Já tem conta?{" "}
                      <Link
                        href="/login?voltar=checkout"
                        className={textButton}
                      >
                        Entrar
                      </Link>
                    </p>
                  </div>
                  <Field
                    id="checkout-email"
                    label="E-mail"
                    hint="Você recebe aqui os dados do pedido."
                    type="email"
                    autoComplete="email"
                    required
                    {...text("email")}
                    data-testid="input-email-checkout"
                  />
                </section>
              )}

              <section className="space-y-4">
                <h2
                  ref={user ? stepTitleRef : undefined}
                  tabIndex={-1}
                  className={stepTitle}
                >
                  Endereço de entrega
                </h2>
                {user && (
                  <p className="break-words text-sm text-muted-foreground">
                    Comprando como {user.email}
                  </p>
                )}

                {savedAddress ? (
                  <>
                    <RadioGroup
                      value={savedAddress.id}
                      onValueChange={setSelectedAddressId}
                      aria-label="Endereços salvos"
                      className="gap-3"
                    >
                      {addresses.map((address) => (
                        <label
                          key={address.id}
                          className={`flex cursor-pointer items-start gap-3 ${choice(savedAddress.id === address.id)}`}
                        >
                          <RadioGroupItem
                            value={address.id}
                            className="mt-0.5"
                          />
                          <span className="min-w-0 flex-1 text-sm">
                            <span className="block font-medium">
                              {address.firstName} {address.lastName}
                              <span className="ml-2 font-normal text-muted-foreground">
                                {address.label}
                                {address.isDefault && " · Padrão"}
                              </span>
                            </span>
                            <span className="mt-1 block text-muted-foreground">
                              {[address.address, address.apartment]
                                .filter(Boolean)
                                .join(", ")}
                              <br />
                              {address.city}, {address.postalCode}
                            </span>
                          </span>
                        </label>
                      ))}
                    </RadioGroup>
                    <button
                      type="button"
                      onClick={() => setWantsNewAddress(true)}
                      className={textButton}
                      data-testid="button-use-new-address"
                    >
                      <Plus className="h-4 w-4" />
                      Usar outro endereço
                    </button>
                  </>
                ) : (
                  <>
                    {addresses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setWantsNewAddress(false)}
                        className={textButton}
                        data-testid="button-use-saved-address"
                      >
                        <MapPin className="h-4 w-4" />
                        Usar endereço salvo
                      </button>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        id="checkout-first-name"
                        label="Nome"
                        autoComplete="given-name"
                        required
                        {...text("firstName")}
                        data-testid="input-firstname"
                      />
                      <Field
                        id="checkout-last-name"
                        label="Sobrenome"
                        autoComplete="family-name"
                        required
                        {...text("lastName")}
                        data-testid="input-lastname"
                      />
                    </div>
                    <Field
                      id="checkout-zip"
                      label="CEP"
                      autoComplete="postal-code"
                      inputMode="numeric"
                      placeholder="00000-000"
                      pattern="\d{5}-?\d{3}"
                      title="CEP com 8 números"
                      required
                      value={form.zip}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          zip: formatZip(e.target.value),
                        }))
                      }
                      data-testid="input-postal"
                    />
                    <Field
                      id="checkout-address"
                      label="Endereço"
                      hint="Rua, número, complemento e bairro."
                      autoComplete="street-address"
                      required
                      {...text("address")}
                      data-testid="input-address"
                    />
                    <Field
                      id="checkout-city"
                      label="Cidade"
                      autoComplete="address-level2"
                      required
                      {...text("city")}
                      data-testid="input-city"
                    />
                    <Field
                      id="checkout-phone"
                      label="Telefone (opcional)"
                      type="tel"
                      autoComplete="tel"
                      {...text("phone")}
                      data-testid="input-phone"
                    />
                  </>
                )}
              </section>

              <section className="space-y-4">
                <h2 className="font-serif text-2xl">Dados para nota fiscal</h2>
                <div
                  className="grid gap-3 sm:grid-cols-2"
                  role="group"
                  aria-label="Tipo de pessoa"
                >
                  {(
                    [
                      ["PF", "Pessoa Física (CPF)", "button-fiscal-pf"],
                      ["PJ", "Pessoa Jurídica (CNPJ)", "button-fiscal-pj"],
                    ] as const
                  ).map(([type, label, testId]) => (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={fiscal.personType === type}
                      onClick={() =>
                        setFiscal((f) => ({ ...f, personType: type }))
                      }
                      className={`min-h-12 rounded-lg border px-4 text-sm font-medium transition-colors ${
                        fiscal.personType === type
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input hover:border-primary/60"
                      }`}
                      data-testid={testId}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {isPF ? (
                  <Field
                    id="checkout-cpf"
                    label="CPF (opcional)"
                    inputMode="numeric"
                    placeholder="000.000.000-00"
                    value={fiscal.cpf}
                    onChange={(e) =>
                      setFiscal((f) => ({
                        ...f,
                        cpf: formatCPF(e.target.value),
                      }))
                    }
                    data-testid="input-fiscal-cpf"
                  />
                ) : (
                  <>
                    <Field
                      id="checkout-cnpj"
                      label="CNPJ"
                      inputMode="numeric"
                      placeholder="00.000.000/0000-00"
                      value={fiscal.cnpj}
                      onChange={(e) =>
                        setFiscal((f) => ({
                          ...f,
                          cnpj: formatCNPJ(e.target.value),
                        }))
                      }
                      data-testid="input-fiscal-cnpj"
                    />
                    <Field
                      id="checkout-company"
                      label="Razão Social"
                      autoComplete="organization"
                      value={fiscal.razaoSocial}
                      onChange={(e) =>
                        setFiscal((f) => ({ ...f, razaoSocial: e.target.value }))
                      }
                      data-testid="input-fiscal-razao-social"
                    />
                    <Field
                      id="checkout-state-id"
                      label="Inscrição Estadual (opcional)"
                      value={fiscal.inscricaoEstadual}
                      onChange={(e) =>
                        setFiscal((f) => ({
                          ...f,
                          inscricaoEstadual: e.target.value,
                        }))
                      }
                      data-testid="input-fiscal-inscricao-estadual"
                    />
                  </>
                )}
              </section>

              <Button
                type="submit"
                className={mainButton}
                data-testid="button-continue-shipping"
              >
                Continuar para o envio
              </Button>
            </form>
          )}

          {step === "shipping" && (
            <div className="space-y-6">
              {review}
              <h2 ref={stepTitleRef} tabIndex={-1} className={stepTitle}>
                Método de envio
              </h2>

              {shipping.isLoading ? (
                <Waiting text="Calculando frete..." />
              ) : shipping.error ? (
                <Problem
                  text={shipping.error}
                  action="Tentar novamente"
                  onAction={shipping.recalculate}
                />
              ) : shipping.options.length === 0 ? (
                <Problem
                  text="Nenhuma opção de frete disponível para este CEP."
                  action="Alterar endereço"
                  onAction={() => setStep("information")}
                />
              ) : (
                <RadioGroup
                  value={shipping.selected?.serviceCode ?? ""}
                  onValueChange={shipping.select}
                  aria-label="Opções de envio"
                  className="gap-3"
                >
                  {shipping.options.map((option) => (
                    <label
                      key={option.serviceCode}
                      className={`flex cursor-pointer items-center gap-3 ${choice(shipping.selected?.serviceCode === option.serviceCode)}`}
                    >
                      <RadioGroupItem value={option.serviceCode} />
                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-white">
                        {option.companyPicture ? (
                          <img
                            src={option.companyPicture}
                            alt=""
                            className="h-full w-full object-contain p-1"
                          />
                        ) : (
                          <Truck className="h-5 w-5 text-black" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-medium">
                          {[option.company, option.service]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <span className="block text-muted-foreground">
                          Entrega em {option.deliveryTime}{" "}
                          {option.deliveryTime === 1 ? "dia útil" : "dias úteis"}
                        </span>
                      </span>
                      <span className="text-sm font-medium tabular-nums">
                        {hasFreeShipping
                          ? "Grátis"
                          : currency.format(option.price)}
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              )}

              <div className="space-y-2 pt-2">
                <Button
                  onClick={() => setStep("payment")}
                  disabled={!shipping.selected || shipping.isLoading}
                  className={mainButton}
                  data-testid="button-continue-payment"
                >
                  Continuar para o pagamento
                </Button>
                <button
                  onClick={() => setStep("information")}
                  className={textButton}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Voltar para informações
                </button>
              </div>
            </div>
          )}

          {step === "payment" && (
            <div className="space-y-6">
              {review}
              <h2 ref={stepTitleRef} tabIndex={-1} className={stepTitle}>
                Pagamento
              </h2>

              {gateway === "unavailable" ? (
                <div className={`${card} border-input text-sm`}>
                  <p className="mb-3">
                    O pagamento pelo site está indisponível agora. Fale com a
                    loja para concluir a compra.
                  </p>
                  <Button asChild variant="outline" className="h-11">
                    <a
                      href={whatsappLink(
                        "Olá! Não consegui pagar meu pedido pelo site.",
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Falar no WhatsApp
                    </a>
                  </Button>
                </div>
              ) : payment.error ? (
                <Problem
                  text={payment.error}
                  action="Tentar novamente"
                  onAction={payment.retry}
                />
              ) : payment.preferenceId ? (
                <div className={`${card} space-y-4 border-input`}>
                  <p className="text-sm text-muted-foreground">
                    Você será levado ao Mercado Pago para pagar com PIX, cartão
                    ou outra forma de sua preferência.
                  </p>
                  <MercadoPagoButton
                    key={payment.preferenceId}
                    preferenceId={payment.preferenceId}
                    paymentUrl={payment.paymentUrl}
                  />
                  <p className="flex items-center gap-2 text-sm text-green-400">
                    <ShieldCheck className="h-5 w-5 flex-shrink-0" />
                    Pagamento seguro via Mercado Pago
                  </p>
                </div>
              ) : (
                <Waiting text="Preparando pagamento..." />
              )}

              {isSandbox && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
                  <p className="font-semibold">Modo de teste</p>
                  <p>
                    Mastercard 5031 4332 1540 6351, CVV 123, vencimento 11/30,
                    nome APRO, CPF 123.456.789-09
                  </p>
                </div>
              )}

              <button onClick={() => setStep("shipping")} className={textButton}>
                <ArrowLeft className="h-4 w-4" />
                Voltar para o envio
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/** Signed-in customers can only buy after confirming their e-mail. */
function VerifyEmailFirst({ email }: { email: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isSending, setIsSending] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["currentUser"] });

  const resend = async () => {
    setIsSending(true);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok) {
        toast({
          title: "E-mail reenviado",
          description: "Verifique sua caixa de entrada e a pasta de spam.",
        });
      } else if (data.error === "Este e-mail já foi verificado") {
        await refresh();
      } else {
        throw new Error(data.error);
      }
    } catch (error: any) {
      toast({
        title: "O e-mail não foi enviado",
        description: error.message || "Tente novamente em instantes.",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <StatusPage status="pending" title="Verifique seu e-mail">
      <p>
        Para finalizar sua compra, abra o link que enviamos para{" "}
        <span className="break-words font-medium text-foreground">{email}</span>.
        Ele pode estar na pasta de spam.
      </p>
      <div className="space-y-3 pt-2">
        <Button
          onClick={refresh}
          className="h-12 w-full font-semibold"
          data-testid="button-refresh-checkout"
        >
          Já verifiquei, continuar
        </Button>
        <Button
          onClick={resend}
          disabled={isSending}
          variant="outline"
          className="h-12 w-full text-foreground"
          data-testid="button-resend-verification-checkout"
        >
          {isSending ? "Enviando..." : "Reenviar e-mail"}
        </Button>
        <Link
          href="/shop"
          className={textButton}
          data-testid="button-continue-shopping"
        >
          Continuar comprando
        </Link>
      </div>
    </StatusPage>
  );
}

function Amount({
  label,
  value,
  discount = false,
}: {
  label: string;
  value: string;
  discount?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-4 ${discount ? "text-green-400" : ""}`}
    >
      <dt className={discount ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <p
      role="status"
      className="flex items-center gap-3 py-8 text-muted-foreground"
    >
      <Loader2 className="h-5 w-5 animate-spin text-gold" />
      {text}
    </p>
  );
}

function Problem({
  text,
  action,
  onAction,
}: {
  text: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-500/40 bg-red-500/10 p-4"
    >
      <p className="mb-3 text-sm text-red-300">{text}</p>
      <Button variant="outline" onClick={onAction} className="h-11">
        {action}
      </Button>
    </div>
  );
}

function DiscountToggle({
  icon: Icon,
  title,
  checked,
  disabled,
  onToggle,
  testId,
  children,
}: {
  icon: typeof Gift;
  title: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={`flex w-full items-center gap-3 text-left disabled:cursor-not-allowed ${choice(checked)}`}
      data-testid={testId}
    >
      <Icon className="h-4 w-4 flex-shrink-0 text-gold" />
      <span className="min-w-0 flex-1 text-sm">
        <span
          className={`block font-medium ${disabled ? "text-muted-foreground" : ""}`}
        >
          {title}
        </span>
        <span className="block text-muted-foreground">{children}</span>
      </span>
      <span
        className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border-2 ${
          checked ? "border-gold bg-gold text-black" : "border-input"
        }`}
      >
        {checked && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
    </button>
  );
}
