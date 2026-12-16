import type { LocalCartItem } from "@/lib/CartContext";

export const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** Name, photo and prices with which a cart line is shown to the customer. */
export function getItemDisplay(item: LocalCartItem) {
  if (item.kit) {
    const promoPrice = item.kit.promotionPrice ? parseFloat(item.kit.promotionPrice) : null;
    const basePrice = parseFloat(item.kit.price);
    return {
      name: item.kit.name,
      image: item.kit.image || item.product.image,
      price: promoPrice && promoPrice > 0 ? promoPrice : basePrice,
      originalPrice: promoPrice && promoPrice > 0 ? basePrice : null,
      promoLabel: promoPrice && promoPrice > 0 ? 'Promoção' : null,
      isKit: true,
    };
  }
  const prod = item.product as any;
  // Base price = variation-specific price (selectedSize or first variation or product.price)
  let basePrice = parseFloat(String(item.product.price));
  if (prod.sizePrices) {
    try {
      const sp = JSON.parse(prod.sizePrices) as Record<string, string>;
      const key = item.selectedSize && sp[item.selectedSize] ? item.selectedSize : Object.keys(sp)[0];
      if (key && sp[key] && sp[key] !== '') basePrice = parseFloat(sp[key]);
    } catch { /* ignore */ }
  } else if (prod.displayPrice) {
    basePrice = parseFloat(prod.displayPrice);
  }
  // Use server effectivePrice, or promotionPrice from product listing (guest), or base price
  const resolvedPrice = item.effectivePrice
    ? parseFloat(item.effectivePrice)
    : (prod.promotionPrice && parseFloat(prod.promotionPrice) > 0 ? parseFloat(prod.promotionPrice) : basePrice);
  const resolvedLabel = item.promoLabel || (prod.promoLabel ?? null);
  const hasDiscount = resolvedPrice < basePrice;
  return {
    name: item.product.name,
    image: item.product.image,
    price: resolvedPrice,
    originalPrice: hasDiscount ? basePrice : null,
    promoLabel: hasDiscount ? (resolvedLabel || 'Promoção') : null,
    isKit: false,
  };
}
