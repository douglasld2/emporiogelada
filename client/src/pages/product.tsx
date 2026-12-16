import { useState, useMemo, useCallback, useEffect } from "react";
import { useRoute, Link } from "wouter";
import { useStore } from "@/lib/StoreContext";
import {
  StoreLoading,
  StoreMessage,
  StorePage,
} from "@/components/StorePage";
import { useCart } from "@/lib/CartContext";
import { useToast } from "@/hooks/use-toast";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ArrowLeft,
  Check,
  ShoppingBag,
  Minus,
  Plus,
  MapPin,
  Package,
  Tag,
  Truck,
  RotateCcw,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { storeConfig } from "@/config/store";
import useEmblaCarousel from "embla-carousel-react";

function ShippingInfo() {
  const { data: shippingConfig } = useQuery<{
    freeShippingThreshold: number | null;
    freeShippingEnabled: boolean;
  }>({
    queryKey: ["shipping-config"],
    queryFn: async () => {
      const res = await fetch("/api/store/shipping-config");
      if (!res.ok)
        return { freeShippingThreshold: null, freeShippingEnabled: false };
      return res.json();
    },
    staleTime: 60000,
  });

  const threshold = shippingConfig?.freeShippingThreshold;
  const freeText =
    shippingConfig?.freeShippingEnabled && threshold
      ? `Frete grátis para compras acima de R$ ${threshold.toFixed(2).replace(".", ",")}.`
      : "";

  return (
    <div className="space-y-2 text-sm leading-relaxed text-white/75">
      {freeText && <p>{freeText}</p>}
      <p>
        Entrega para todo o Brasil. Prazo de 3 a 7 dias úteis dependendo da sua
        região.
      </p>
      <p>
        Bebidas alcoólicas somente para maiores de 18 anos. Necessário
        apresentar documento na entrega.
      </p>
    </div>
  );
}

const MAX_QUANTITY = 99;

export default function ProductPage() {
  const [, params] = useRoute("/product/:id");
  const productId = params?.id;
  const { products, collections, isLoadingProducts } = useStore();
  const product = products.find((p) => p.id === productId);
  const { addToCart } = useCart();
  const { toast } = useToast();
  const [quantity, setQuantity] = useState(1);
  const [currentImage, setCurrentImage] = useState(0);
  const [added, setAdded] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);

  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: false,
    dragFree: false,
  });

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCurrentImage(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi, onSelect]);

  const allImages = useMemo(() => {
    if (!product) return [];
    const imgs = [product.image];
    if (product.images && Array.isArray(product.images))
      imgs.push(...product.images);
    return imgs.filter(Boolean);
  }, [product]);

  const parsedSizes: Record<string, number> = useMemo(() => {
    if (!product?.sizes) return {};
    try {
      return JSON.parse(product.sizes);
    } catch {
      return {};
    }
  }, [product?.sizes]);

  const parsedSizePrices: Record<string, string> = useMemo(() => {
    if (!(product as any)?.sizePrices) return {};
    try {
      return JSON.parse((product as any).sizePrices);
    } catch {
      return {};
    }
  }, [(product as any)?.sizePrices]);

  const availableSizes = Object.entries(parsedSizes)
    .filter(([, qty]) => qty > 0)
    .map(([size]) => size);

  // Starts on the first variation in stock; another product starts over
  const firstSize = availableSizes[0] ?? null;
  useEffect(() => {
    setSelectedSize(firstSize);
    setQuantity(1);
  }, [productId, firstSize]);

  if (!product) {
    if (isLoadingProducts) return <StoreLoading />;
    return (
      <StoreMessage
        title="Produto não encontrado"
        text="Ele pode ter saído do catálogo. Veja o que está disponível na loja."
      />
    );
  }

  const collection = collections.find((c) => c.id === product.collectionId);

  // Determine the variation's base price:
  // 1. sizePrices[selectedSize] if available
  // 2. displayPrice from server (first variation) if no size match
  // 3. product.price as last resort
  const prod = product as any;
  const getVariationPrice = (size: string | null): number => {
    if (size && parsedSizePrices[size]) return parseFloat(String(parsedSizePrices[size]));
    if (prod.displayPrice) return parseFloat(prod.displayPrice);
    return parseFloat(product.price as string);
  };

  const baseVariationPrice = getVariationPrice(selectedSize);

  // Apply promo discount (if any) to the current variation's price
  const promoDiscountType: string | null = prod.promoDiscountType ?? null;
  const promoDiscountValue: string | null = prod.promoDiscountValue ?? null;
  const computeVariationPromoPrice = (base: number): number | null => {
    if (!promoDiscountType || !promoDiscountValue) return null;
    const disc = promoDiscountType === 'percentage'
      ? base * (1 - parseFloat(promoDiscountValue) / 100)
      : Math.max(0, base - parseFloat(promoDiscountValue));
    const rounded = Math.round(disc * 100) / 100;
    return rounded < base ? rounded : null;
  };

  const price = baseVariationPrice;
  const promoPriceForVariation = computeVariationPromoPrice(baseVariationPrice);
  const promoPrice = promoPriceForVariation;
  const promoLabel = promoPrice !== null ? (prod.promoLabel ?? null) : null;
  const cashbackPct = (product as any).cashbackPct ?? null;

  const computeTotalStock = () => {
    if (product.sizes) {
      try {
        const sizesObj = JSON.parse(product.sizes) as Record<string, number>;
        const keys = Object.keys(sizesObj);
        if (keys.length === 0) return null;
        return keys.reduce((sum, k) => sum + (sizesObj[k] || 0), 0);
      } catch { return null; }
    }
    const s = (product as any).stock;
    return s ?? null;
  };
  const totalStock = computeTotalStock();
  const isOutOfStock = totalStock !== null && totalStock === 0;
  const maxQuantity = Math.max(
    1,
    Math.min(
      MAX_QUANTITY,
      (selectedSize !== null ? parsedSizes[selectedSize] : totalStock) ??
        MAX_QUANTITY,
    ),
  );

  const formatPrice = (val: number) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(val);

  const handleAddToCart = async () => {
    try {
      await addToCart(product, quantity, selectedSize ?? undefined);
      setAdded(true);
      setTimeout(() => setAdded(false), 2000);
    } catch (error: any) {
      toast({
        title: "Não foi possível adicionar à sacola",
        description: error.message || "Tente novamente em instantes.",
        variant: "destructive",
      });
    }
  };

  const specs = [
    { label: "Marca", value: product.brand },
    { label: "Volume / Quantidade", value: product.volume },
    { label: "Teor Alcoólico", value: product.alcoholContent },
    { label: "Origem", value: product.origin },
    { label: "Peso", value: product.weight ? `${product.weight} kg` : null },
  ].filter((spec) => spec.value);

  const quantityButton =
    "flex h-12 w-12 items-center justify-center text-white transition-colors hover:text-gold disabled:text-white/35";

  return (
    <StorePage>
      <div className="site-content-offset grid flex-1 lg:grid-cols-[58fr_42fr]">
        {/* Photos */}
        <div className="flex flex-col justify-center bg-[#0a0a0a] lg:sticky lg:top-20 lg:h-[calc(100svh-5rem)] lg:self-start">
          {allImages.length === 0 ? (
            <div className="flex h-[40svh] items-center justify-center">
              <Package className="h-16 w-16 text-gold/40" />
            </div>
          ) : (
            <div
              className={`overflow-hidden ${allImages.length > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
              ref={emblaRef}
            >
              <div className="flex">
                {allImages.map((img, i) => (
                  <div
                    key={i}
                    className="flex h-[50svh] min-w-0 flex-[0_0_100%] items-center justify-center px-4 py-4 md:px-8 lg:h-[calc(100svh-8.5rem)] lg:px-10"
                  >
                    <img
                      src={img}
                      alt={
                        allImages.length > 1
                          ? `${product.name}, foto ${i + 1}`
                          : product.name
                      }
                      loading={i === 0 ? "eager" : "lazy"}
                      className="block h-auto max-h-full w-auto max-w-full rounded-lg object-contain"
                      draggable={false}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {allImages.length > 1 && (
            <div className="flex items-center justify-center pb-3">
              {allImages.map((_, i) => (
                <button
                  key={i}
                  onClick={() => emblaApi?.scrollTo(i)}
                  aria-label={`Ver foto ${i + 1}`}
                  aria-current={currentImage === i}
                  className="group flex h-11 min-w-6 items-center justify-center px-1"
                  data-testid={`btn-img-dot-${i}`}
                >
                  <span
                    className={`block h-0.5 transition-all duration-300 ${currentImage === i ? "w-7 bg-gold" : "w-4 bg-white/40 group-hover:bg-white/70"}`}
                  />
                </button>
              ))}
              <span className="ml-3 text-xs tabular-nums text-white/65">
                {currentImage + 1}/{allImages.length}
              </span>
            </div>
          )}
        </div>

        {/* Information and purchase */}
        <div className="px-5 pb-12 pt-6 md:px-10 lg:px-14 lg:pt-10">
          <Link
            href={collection ? `/collection/${collection.id}` : "/shop"}
            className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-gold transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            {collection?.title ?? "Ver a loja"}
          </Link>

          <h1 className="mb-2 font-serif text-3xl leading-tight text-white md:text-4xl">
            {product.name}
          </h1>
          <p className="mb-5 text-sm text-white/70">
            {[
              product.brand,
              product.volume,
              product.alcoholContent,
              product.origin,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <div className="mb-6">
            {promoLabel && (
              <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-wine px-3 py-1.5 text-xs font-semibold text-white">
                <Tag className="h-3 w-3" />
                {promoLabel}
              </span>
            )}
            <div className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
              <span className="font-serif text-4xl font-bold text-gold">
                {formatPrice(promoPrice ?? price)}
              </span>
              {promoPrice && (
                <span className="text-lg text-white/60 line-through">
                  <span className="sr-only">Antes </span>
                  {formatPrice(price)}
                </span>
              )}
            </div>
            {cashbackPct > 0 && (
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold">
                <RotateCcw className="h-3 w-3" />+{cashbackPct}% de cashback
              </span>
            )}
          </div>

          {product.description && (
            <p className="mb-8 max-w-prose whitespace-pre-line leading-relaxed text-white/75">
              {product.description}
            </p>
          )}

          {availableSizes.length > 0 && (
            <fieldset className="mb-6">
              <legend className="mb-3 text-sm font-medium text-white">
                Variação
              </legend>
              <div className="flex flex-wrap gap-2">
                {availableSizes.map((size) => (
                  <button
                    key={size}
                    onClick={() => {
                      setSelectedSize(size);
                      setQuantity((q) => Math.min(q, parsedSizes[size]));
                    }}
                    aria-pressed={selectedSize === size}
                    className={`min-h-11 rounded-lg border px-4 py-2 text-left text-sm font-medium transition-colors ${
                      selectedSize === size
                        ? "border-gold bg-gold text-black"
                        : "border-gold/35 bg-card text-white/85 hover:border-gold"
                    }`}
                    data-testid={`btn-size-${size}`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="mb-8 flex flex-col gap-3 sm:flex-row">
            {!isOutOfStock && (
              <div
                className="flex items-center justify-between rounded-lg border border-gold/35"
                role="group"
                aria-label="Quantidade"
              >
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="Diminuir quantidade"
                  className={quantityButton}
                  data-testid="btn-qty-minus"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  className="w-10 text-center font-medium tabular-nums text-white"
                  aria-live="polite"
                  data-testid="text-quantity"
                >
                  {quantity}
                </span>
                <button
                  onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                  disabled={quantity >= maxQuantity}
                  aria-label="Aumentar quantidade"
                  className={quantityButton}
                  data-testid="btn-qty-plus"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              onClick={handleAddToCart}
              disabled={isOutOfStock}
              className={`flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors ${
                isOutOfStock
                  ? "cursor-not-allowed bg-muted text-muted-foreground"
                  : added
                    ? "bg-green-400 text-black"
                    : "bg-gold text-black hover:bg-[#d9bd88]"
              }`}
              data-testid="btn-add-to-cart"
            >
              {added ? (
                <Check className="h-4 w-4" />
              ) : (
                <ShoppingBag className="h-4 w-4" />
              )}
              {isOutOfStock
                ? "Produto Indisponível"
                : added
                  ? "Adicionado!"
                  : storeConfig.messages.addToCart}
            </button>
          </div>

          {specs.length > 0 && (
            <section className="mb-4">
              <h2 className="mb-2 font-serif text-xl text-white">
                Especificações
              </h2>
              <dl className="divide-y divide-border">
                {specs.map(({ label, value }) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-6 py-3 text-sm"
                  >
                    <dt className="text-white/70">{label}</dt>
                    <dd className="text-right font-medium text-white">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <Accordion type="single" collapsible className="w-full border-t border-border">
            {(product as any).productDetails && (
              <AccordionItem value="details">
                <AccordionTrigger className="py-4 text-sm font-medium text-white hover:text-gold hover:no-underline">
                  <span className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-gold" /> Ficha Técnica /
                    Detalhes
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="whitespace-pre-line text-sm leading-relaxed text-white/75">
                    {(product as any).productDetails}
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}
            <AccordionItem value="delivery">
              <AccordionTrigger className="py-4 text-sm font-medium text-white hover:text-gold hover:no-underline">
                <span className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-gold" /> Envio e Devoluções
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <ShippingInfo />
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          <div className="mt-8 flex items-start gap-3 text-sm text-white/70">
            <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold" />
            <p className="leading-relaxed">
              <span className="font-medium text-white">{storeConfig.name}</span>
              <br />
              {storeConfig.address.street}, {storeConfig.address.city} -{" "}
              {storeConfig.address.state}
              <br />
              {storeConfig.contact.hours}
            </p>
          </div>
        </div>
      </div>
    </StorePage>
  );
}
