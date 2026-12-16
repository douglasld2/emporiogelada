import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useStore } from '@/lib/StoreContext';
import { ProductCard } from './ProductCard';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ProductGridProps {
  initialCollectionId?: string;
  groupId?: string;
}

const tab =
  'flex min-h-11 flex-shrink-0 items-center whitespace-nowrap border-b-2 text-sm transition-colors';
const arrow =
  'absolute top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gold/30 bg-black text-gold transition-colors hover:bg-gold hover:text-black md:flex';

export function ProductGrid({ initialCollectionId, groupId }: ProductGridProps) {
  const { products, collections, groups, isLoadingProducts } = useStore();
  const activeFilter = initialCollectionId || 'all';
  const navRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Collections to show in nav: if groupId set, only that group's; otherwise all
  const navCollections = groupId
    ? collections.filter(c => c.groupId === groupId).sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))
    : collections;

  const parentGroup = groupId ? groups.find(g => g.id === groupId) : null;

  // Two groups may own a collection with the same title ("Utensílios"), so the
  // full list says which group each repeated one belongs to.
  const tabLabel = (collection: (typeof collections)[number]) => {
    const title = collection.title.trim();
    const repeated = navCollections.filter(c => c.title.trim() === title).length > 1;
    const group = repeated ? groups.find(g => g.id === collection.groupId) : null;
    return group ? `${title} (${group.name})` : title;
  };

  const filteredProducts = activeFilter === 'all'
    ? products
    : products.filter(p => p.collectionId === activeFilter);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const checkScroll = () => {
      setCanScrollLeft(el.scrollLeft > 8);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
    };
    // Brings the chosen tab into view without moving the page itself
    const active = el.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) el.scrollLeft = active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2;
    checkScroll();
    el.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', checkScroll);
    return () => {
      el.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', checkScroll);
    };
  }, [navCollections.length, activeFilter]);

  const scrollNav = (dir: 'left' | 'right') => {
    navRef.current?.scrollBy({ left: dir === 'left' ? -220 : 220, behavior: 'smooth' });
  };

  const tabState = (active: boolean) =>
    active ? 'border-gold text-gold font-medium' : 'border-transparent text-muted-foreground hover:text-foreground';

  return (
    <div className="container mx-auto px-4 pb-20 pt-6 md:px-6 md:pt-10">
      <nav aria-label="Filtrar por categoria" className="relative mb-8 border-b border-border md:mb-12">
        {canScrollLeft && (
          <>
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-background to-transparent md:w-20" />
            <button onClick={() => scrollNav('left')} className={`${arrow} left-0`} aria-label="Categorias anteriores">
              <ChevronLeft className="h-4 w-4" />
            </button>
          </>
        )}
        {canScrollRight && (
          <>
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-background to-transparent md:w-20" />
            <button onClick={() => scrollNav('right')} className={`${arrow} right-0`} aria-label="Próximas categorias">
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        <div ref={navRef} className="scrollbar-hide relative -mb-px flex gap-6 overflow-x-auto md:gap-8">
          <Link
            href="/shop"
            className={`${tab} ${tabState(activeFilter === 'all')}`}
            aria-current={activeFilter === 'all' ? 'page' : undefined}
            data-testid="filter-all"
          >
            {parentGroup ? 'Toda a loja' : 'Todos'}
          </Link>
          {navCollections.map(col => (
            <Link
              key={col.id}
              href={`/collection/${col.id}`}
              className={`${tab} ${tabState(activeFilter === col.id)}`}
              aria-current={activeFilter === col.id ? 'page' : undefined}
              data-testid={`filter-${col.id}`}
            >
              {tabLabel(col)}
            </Link>
          ))}
        </div>
      </nav>

      {isLoadingProducts ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-8 md:gap-y-14 xl:grid-cols-4" role="status" aria-label="Carregando produtos">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse rounded-lg bg-card" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="py-20 text-center">
          <p className="mb-4 font-serif text-xl">Nenhum produto nesta categoria por enquanto.</p>
          <Link href="/shop" className="text-sm text-gold underline underline-offset-4">
            Ver toda a loja
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-8 md:gap-y-14 xl:grid-cols-4">
          {filteredProducts.map((product, i) => (
            <li key={product.id}>
              <ProductCard product={product} priority={i < 4} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
