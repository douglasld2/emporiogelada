import type { Product } from '@shared/schema';
import { Link } from 'wouter';
import { Tag, RotateCcw, Flame, Package } from 'lucide-react';

export type EnrichedProduct = Product & {
  displayPrice?: string | null;
  promotionPrice?: string | null;
  promoLabel?: string | null;
  cashbackPct?: number | null;
};

interface ProductCardProps {
  product: EnrichedProduct;
  /** The first cards are on screen at once, so their photos load right away. */
  priority?: boolean;
}

function computeTotalStock(product: EnrichedProduct): number | null {
  if (product.sizes) {
    try {
      const sizesObj = JSON.parse(product.sizes) as Record<string, number>;
      const keys = Object.keys(sizesObj);
      if (keys.length === 0) return null;
      return keys.reduce((sum, k) => sum + (sizesObj[k] || 0), 0);
    } catch {
      return null;
    }
  }
  return product.stock ?? null;
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const badge = 'flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-none';

export function ProductCard({ product, priority = false }: ProductCardProps) {
  const hasPromo = !!product.promotionPrice && parseFloat(product.promotionPrice) > 0;
  const hasCashback = !!product.cashbackPct && product.cashbackPct > 0;
  const basePrice = parseFloat(String(product.displayPrice ?? product.price));
  const displayPrice = hasPromo ? parseFloat(product.promotionPrice!) : basePrice;

  const totalStock = computeTotalStock(product);
  const isOutOfStock = totalStock === 0;
  const minStock = product.minStock;
  const isLowStock = !isOutOfStock && totalStock !== null && minStock != null && totalStock <= minStock;

  return (
    <Link
      href={`/product/${product.id}`}
      className="group flex h-full flex-col rounded-lg"
      data-testid={`card-product-${product.id}`}
    >
      <div className="relative mb-3 aspect-[3/4] overflow-hidden rounded-lg bg-card md:mb-4">
        {product.image ? (
          <img
            src={product.image}
            alt=""
            width={450}
            height={600}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${isOutOfStock ? 'opacity-50 grayscale' : ''}`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Package className="h-10 w-10 text-gold/40" />
          </div>
        )}

        <div className="absolute left-2 right-2 top-2 flex flex-wrap items-start gap-1.5 md:left-3 md:right-3 md:top-3">
          {isOutOfStock ? (
            <span className={`${badge} bg-black/85 text-white/85`} data-testid={`badge-out-of-stock-${product.id}`}>
              Sem estoque
            </span>
          ) : (
            <>
              {hasPromo && product.promoLabel && (
                <span className={`${badge} bg-wine text-white`}>
                  <Tag className="h-3 w-3" />
                  {product.promoLabel}
                </span>
              )}
              {hasCashback && (
                <span className={`${badge} bg-black/85 text-gold`}>
                  <RotateCcw className="h-3 w-3" />
                  {product.cashbackPct}% cashback
                </span>
              )}
              {isLowStock && (
                <span className={`${badge} bg-black/85 text-amber-300`} data-testid={`badge-low-stock-${product.id}`}>
                  <Flame className="h-3 w-3" />
                  Últimas unidades
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <h3 className="mb-1.5 line-clamp-3 text-center font-serif text-sm leading-snug text-foreground transition-colors group-hover:text-gold sm:text-base md:text-lg">
        {product.name}
      </h3>
      <div className="mt-auto flex flex-wrap items-baseline justify-center gap-x-2 text-center tabular-nums">
        {isOutOfStock ? (
          <p className="text-xs text-muted-foreground">Indisponível</p>
        ) : (
          <>
            {hasPromo && (
              <p className="text-xs text-muted-foreground line-through">
                <span className="sr-only">De </span>
                {currency.format(basePrice)}
              </p>
            )}
            <p className="text-sm font-semibold text-gold md:text-base">
              {hasPromo && <span className="sr-only">por </span>}
              {currency.format(displayPrice)}
            </p>
          </>
        )}
      </div>
    </Link>
  );
}
