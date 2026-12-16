import { useState, useEffect, useCallback } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Collection } from '@/lib/data';
import { Link } from 'wouter';
import { ArrowRight, Pause, Play, Zap, RotateCcw } from 'lucide-react';
import { useStore } from '@/lib/StoreContext';

interface HeroCarouselProps {
  collections: Collection[];
}

const HERO_HEIGHT = 'h-[88svh] min-h-[32rem] md:h-svh';

function promoLabel(promo: any): string {
  if (!promo) return '';
  if (promo.discountType === 'percentage') return `${Number(promo.discountValue)}% OFF`;
  return `R$ ${Number(promo.discountValue).toFixed(2).replace('.', ',')} OFF`;
}

function getCollectionPromo(activePromotions: any[], collection: Collection): any | null {
  return activePromotions.find(p =>
    p.targetType === 'all' ||
    (p.targetType === 'collection' && p.targetId === collection.id) ||
    (p.targetType === 'group' && p.targetId === (collection as any).groupId)
  ) ?? null;
}

export function HeroCarousel({ collections }: HeroCarouselProps) {
  const reducedMotion = useReducedMotion();
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true, duration: reducedMotion ? 0 : 60 });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const { activePromotions } = useStore();
  const autoplay = !isPaused && !reducedMotion && collections.length > 1;

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setCurrentIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    emblaApi.on('select', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
    };
  }, [emblaApi, onSelect]);

  // Counts again from the last change, so a slide chosen by hand stays its full time.
  useEffect(() => {
    if (!emblaApi || !autoplay) return;
    const timer = setTimeout(() => emblaApi.scrollNext(), 6000);
    return () => clearTimeout(timer);
  }, [emblaApi, autoplay, currentIndex]);

  if (!collections || collections.length === 0) {
    return <div className={`${HERO_HEIGHT} w-full bg-black`} role="status" aria-label="Carregando" />;
  }

  const current = collections[currentIndex] ?? collections[0];
  const currentPromo = getCollectionPromo(activePromotions, current);
  const currentCashbackPct: number | null = (current as any).cashbackPct ?? null;

  return (
    <section
      className={`relative ${HERO_HEIGHT} w-full overflow-hidden bg-black`}
      aria-roledescription="carrossel"
      aria-label="Coleções em destaque"
    >
      <div className="absolute inset-0" ref={emblaRef}>
        <div className="flex h-full">
          {collections.map((col, idx) => (
            <div className="relative h-full min-w-0 flex-[0_0_100%]" key={col.id}>
              <img
                src={col.image}
                alt=""
                loading={idx === 0 ? 'eager' : 'lazy'}
                className="absolute inset-0 h-full w-full object-cover opacity-80"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Keeps the text readable over any photo */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/45 via-35% to-black/20" />
      <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-black/50 via-transparent to-transparent md:block" />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-6 px-6 pb-20 md:flex-row md:items-end md:justify-between md:px-16 md:pb-24">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-lg"
          >
            {(currentPromo || !!currentCashbackPct) && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {currentPromo && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-wine px-3 py-1.5 text-xs font-semibold text-white">
                    <Zap className="h-3 w-3" />
                    {promoLabel(currentPromo)}
                  </span>
                )}
                {!!currentCashbackPct && currentCashbackPct > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1.5 text-xs font-semibold text-black">
                    <RotateCcw className="h-3 w-3" />
                    {currentCashbackPct}% cashback
                  </span>
                )}
              </div>
            )}

            <h1 className="mb-3 font-serif text-4xl leading-tight tracking-tight text-white md:text-6xl">
              {current.title}
            </h1>
            {current.description && (
              <p className="max-w-md text-sm leading-relaxed text-white/80 md:text-base">
                {current.description}
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        <Link
          href={`/collection/${current.id}`}
          className="group pointer-events-auto inline-flex min-h-11 flex-shrink-0 items-center gap-3 self-start text-sm font-medium uppercase tracking-widest text-gold md:self-auto"
          data-testid="hero-cta-button"
        >
          Ver coleção
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-gold transition-colors duration-300 group-hover:bg-gold group-hover:text-black">
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>
      </div>

      {collections.length > 1 && (
        <div className="absolute inset-x-0 bottom-3 flex items-center px-4 md:bottom-6 md:justify-center">
          {collections.map((col, idx) => (
            <button
              key={col.id}
              onClick={() => emblaApi?.scrollTo(idx)}
              aria-label={`Mostrar ${col.title}`}
              aria-current={currentIndex === idx}
              className="group flex h-11 items-center px-1.5"
              data-testid={`hero-dot-${idx}`}
            >
              <span
                className={`block h-0.5 transition-all duration-500 ${currentIndex === idx ? 'w-10 bg-gold' : 'w-4 bg-white/45 group-hover:bg-white/80'}`}
              />
            </button>
          ))}
          {!reducedMotion && (
            <button
              onClick={() => setIsPaused(paused => !paused)}
              aria-label={isPaused ? 'Retomar a troca automática' : 'Pausar a troca automática'}
              className="flex h-11 w-11 items-center justify-center text-white/65 transition-colors hover:text-gold"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
