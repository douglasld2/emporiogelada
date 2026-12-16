import { StorePage } from '@/components/StorePage';
import { useKitsWithItems } from '@/lib/api';
import { Gift, MessageCircle, Package, ShoppingBag } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useCart } from '@/lib/CartContext';
import { whatsappLink } from '@/lib/whatsapp';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatPrice = (price: string | number) => currency.format(Number(price));

const button =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors';
const primary = `${button} bg-gold text-black hover:bg-[#d9bd88]`;
const secondary = `${button} border border-gold/40 text-gold hover:bg-gold/10`;

export default function KitsPage() {
  const { data: kitsData = [], isLoading } = useKitsWithItems();
  const { toast } = useToast();
  const { addKitToCart } = useCart();

  const handleAddKit = async (kit: any, anchorProduct: any) => {
    try {
      await addKitToCart(kit, anchorProduct, 1);
      toast({ title: 'Kit adicionado', description: `${kit.name} está na sua sacola.` });
    } catch {
      toast({
        title: 'Não foi possível adicionar o kit',
        description: 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    }
  };

  return (
    <StorePage>
      <section className="px-6 pb-10 pt-28 text-center md:pb-14 md:pt-40">
        <h1 className="mb-4 font-serif text-4xl leading-tight md:text-6xl">Kits & Presentes</h1>
        <p className="mx-auto max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
          Seleções especiais curadas pelo Empório Gelada para cada ocasião: churrasco, conveniência e muito mais.
        </p>
        <div className="gold-ornament mt-6">
          <span />
        </div>
      </section>

      <section className="container mx-auto px-4 pb-20 md:px-6">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2" role="status" aria-label="Carregando kits">
            {[1, 2].map(i => (
              <div key={i} className="h-[30rem] animate-pulse rounded-xl bg-card" />
            ))}
          </div>
        ) : kitsData.length === 0 ? (
          <div className="py-16 text-center">
            <Package className="mx-auto mb-4 h-12 w-12 text-gold/50" />
            <p className="font-serif text-lg">Nenhum kit disponível no momento.</p>
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-6 ${kitsData.length === 1 ? 'mx-auto max-w-xl' : 'md:grid-cols-2'}`}>
            {kitsData.map(({ kit, items }) => {
              // The cart needs a product of the kit. Without one the kit is sold by WhatsApp.
              const anchorProduct = items.find((item: any) => item.product)?.product;
              const price = kit.promotionPrice ?? kit.price;
              return (
                <article key={kit.id} className="flex flex-col overflow-hidden rounded-xl border border-gold/20 bg-card">
                  <div className="relative aspect-[16/10] overflow-hidden bg-black">
                    {kit.image ? (
                      <img src={kit.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Gift className="h-14 w-14 text-gold/40" />
                      </div>
                    )}
                    {kit.promotionPrice && (
                      <span className="absolute left-4 top-4 rounded-full bg-wine px-3 py-1 text-xs font-semibold text-white">
                        Promoção
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-5 md:p-6">
                    <h2 className="font-serif text-2xl leading-tight">{kit.name}</h2>
                    {kit.description && (
                      <p className="mt-2 leading-relaxed text-muted-foreground">{kit.description}</p>
                    )}

                    {items.length > 0 && (
                      <div className="mt-5">
                        <h3 className="mb-3 font-sans text-sm font-semibold tracking-normal text-gold">
                          O que está incluído
                        </h3>
                        <ul className="space-y-2.5">
                          {items.map((item: any) => (
                            <li key={item.id} className="flex items-center gap-3 text-sm">
                              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-black">
                                {item.product?.image ? (
                                  <img src={item.product.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                                ) : (
                                  <Package className="h-4 w-4 text-gold/50" />
                                )}
                              </span>
                              <span className="flex-1">{item.product?.name}</span>
                              {item.quantity > 1 && (
                                <span className="flex-shrink-0 tabular-nums text-gold">{item.quantity} un.</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="mt-auto pt-6">
                      <p className="mb-4 flex flex-wrap items-baseline gap-x-3 tabular-nums">
                        <span className="font-serif text-3xl text-gold">{formatPrice(price)}</span>
                        {kit.promotionPrice && (
                          <span className="text-sm text-muted-foreground line-through">{formatPrice(kit.price)}</span>
                        )}
                      </p>

                      <div className="space-y-2">
                        {anchorProduct && (
                          <button
                            onClick={() => handleAddKit(kit, anchorProduct)}
                            className={primary}
                            data-testid={`btn-add-kit-${kit.id}`}
                          >
                            <ShoppingBag className="h-4 w-4" />
                            Adicionar à Sacola
                          </button>
                        )}
                        <a
                          href={whatsappLink(`Olá! Tenho interesse no ${kit.name} por ${formatPrice(price)}`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={anchorProduct ? secondary : primary}
                          data-testid={`btn-whatsapp-kit-${kit.id}`}
                        >
                          <MessageCircle className="h-4 w-4" />
                          {anchorProduct ? 'Consultar via WhatsApp' : 'Comprar pelo WhatsApp'}
                        </a>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-16 border-t border-gold/15 pt-12 text-center">
          <h2 className="mb-2 font-serif text-2xl">Não encontrou o kit ideal?</h2>
          <p className="mb-6 text-muted-foreground">Montamos kits personalizados para você.</p>
          <a
            href={whatsappLink('Olá! Gostaria de montar um kit personalizado.')}
            target="_blank"
            rel="noopener noreferrer"
            className={`${secondary} mx-auto max-w-xs`}
          >
            <MessageCircle className="h-4 w-4" />
            Falar com um consultor
          </a>
        </div>
      </section>
    </StorePage>
  );
}
