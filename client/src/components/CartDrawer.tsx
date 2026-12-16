import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useCart } from "@/lib/CartContext";
import { currency, getItemDisplay } from "@/lib/cartItem";
import { Minus, Plus, ShoppingBag, Package, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { storeConfig } from "@/config/store";

const stepButton = "flex h-11 w-11 items-center justify-center transition-colors hover:text-gold";

export function CartDrawer() {
  const { items, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, subtotal, itemCount } = useCart();
  const close = () => setIsCartOpen(false);

  return (
    <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
      <SheetContent className="flex h-full w-full flex-col gap-0 p-0 text-foreground sm:max-w-md">
        <SheetHeader className="border-b border-border px-5 py-5 text-left">
          <SheetTitle className="flex items-baseline gap-2 pr-12 font-serif text-2xl font-normal">
            Sacola
            <span className="font-sans text-sm font-normal tabular-nums text-muted-foreground">
              {itemCount} {itemCount === 1 ? "item" : "itens"}
            </span>
          </SheetTitle>
          <SheetDescription className="sr-only">
            Itens na sua sacola de compras
          </SheetDescription>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <ShoppingBag className="mb-4 h-12 w-12 text-gold/60" strokeWidth={1.5} />
            <p className="mb-2 font-serif text-lg">{storeConfig.messages.emptyCart}</p>
            <p className="mb-8 text-sm text-muted-foreground">Explore nossas coleções e encontre algo único.</p>
            <Button asChild className="h-12 px-8 font-semibold">
              <Link href="/shop" onClick={close} data-testid="button-continue-shopping">
                Ver a loja
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-5">
              {items.map((item) => {
                const display = getItemDisplay(item);
                return (
                  <li key={item.id} className="flex gap-4 py-5" data-testid={`cart-item-${item.id}`}>
                    <div className="flex h-28 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-card">
                      {display.image ? (
                        <img src={display.image} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Package className="h-6 w-6 text-gold/50" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <h3 className="font-serif text-base leading-tight">{display.name}</h3>
                        {(display.isKit || item.selectedSize) && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {display.isKit ? "Kit" : item.selectedSize}
                          </p>
                        )}
                        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                          <span className="font-semibold text-gold">{currency.format(display.price)}</span>
                          {display.originalPrice && (
                            <span className="text-muted-foreground line-through">
                              {currency.format(display.originalPrice)}
                            </span>
                          )}
                          {display.promoLabel && (
                            <span className="rounded-full bg-wine px-2 py-0.5 text-[11px] font-semibold text-white">
                              {display.promoLabel}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <div
                          className="flex items-center rounded-md border border-input"
                          role="group"
                          aria-label={`Quantidade de ${display.name}`}
                        >
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className={stepButton}
                            aria-label="Diminuir quantidade"
                            data-testid={`button-decrease-${item.id}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm tabular-nums" data-testid={`text-quantity-${item.id}`}>
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            disabled={item.quantity >= 99}
                            className={`${stepButton} disabled:opacity-40`}
                            aria-label="Aumentar quantidade"
                            data-testid={`button-increase-${item.id}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => removeFromCart(item.id)}
                          className="-mr-2 flex h-11 w-11 items-center justify-center text-muted-foreground transition-colors hover:text-red-400"
                          aria-label={`Remover ${display.name}`}
                          data-testid={`button-remove-${item.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-border bg-card px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-5">
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-sm">Subtotal</span>
                <span className="font-serif text-2xl tabular-nums" data-testid="text-subtotal">
                  {currency.format(subtotal)}
                </span>
              </div>
              <p className="mb-4 text-sm text-muted-foreground">Frete calculado na finalização.</p>
              <Button asChild className="h-12 w-full text-base font-semibold">
                <Link href="/checkout" onClick={close} data-testid="button-checkout">
                  {storeConfig.messages.checkout}
                </Link>
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
