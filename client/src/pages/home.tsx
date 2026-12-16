import { useState, useEffect } from "react";
import { Link } from "wouter";
import { HeroCarousel } from "@/components/HeroCarousel";
import { Navigation } from "@/components/Navigation";
import { SiteFooter } from "@/components/SiteFooter";
import { useStore } from "@/lib/StoreContext";
import { useKitsWithItems } from "@/lib/api";
import {
  Package,
  Gift,
  MapPin,
  Clock,
  Award,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Navigation2,
  Zap,
} from "lucide-react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  animate as animateValue,
} from "framer-motion";

const PHYSICAL_STORES = [
  {
    id: "sao-pedro",
    name: "Empório Gelada São Pedro",
    address: "Av. Pedro Henrique Krambeck, nº 1249",
    neighborhood: "São Pedro, Juiz de Fora/MG",
    openTime: "10:45",
    closeTime: "22:00",
    mapsRoute:
      "https://www.google.com/maps/dir/?api=1&destination=Av.+Pedro+Henrique+Krambeck,+1249,+São+Pedro,+Juiz+de+Fora,+MG",
    mapsView:
      "https://www.google.com/maps/search/Empório+Gelada+São+Pedro+Juiz+de+Fora",
    onlineMenu: "https://app.cardapioweb.com/emporio_gelada",
  },
  {
    id: "cascatinha",
    name: "Empório Gelada Cascatinha",
    address: "Av. Deusdedith Salgado, nº 1232",
    neighborhood: "Cascatinha, Juiz de Fora/MG",
    openTime: "11:00",
    closeTime: "22:00",
    mapsRoute:
      "https://www.google.com/maps/dir/?api=1&destination=Av.+Deusdedith+Salgado,+1232,+Cascatinha,+Juiz+de+Fora,+MG",
    mapsView:
      "https://www.google.com/maps/search/Empório+Gelada+Cascatinha+Juiz+de+Fora",
    onlineMenu: "https://app.cardapioweb.com/emporio_gelada_cascatinha",
  },
];

const DIAGONAL_TEXTURE =
  "repeating-linear-gradient(45deg, transparent, transparent 60px, rgb(201 169 110 / 0.04) 60px, rgb(201 169 110 / 0.04) 61px)";

/** Minutes since midnight in the stores' own time zone, not the visitor's. */
function minutesInJuizDeFora() {
  const [hour, minute] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(":")
    .map(Number);
  return hour * 60 + minute;
}

function getStoreStatus(openTime: string, closeTime: string) {
  const [oh, om] = openTime.split(":").map(Number);
  const [ch, cm] = closeTime.split(":").map(Number);
  const now = minutesInJuizDeFora();
  if (now < oh * 60 + om) return { open: false, label: `Abre às ${openTime}` };
  if (now < ch * 60 + cm)
    return { open: true, label: `Aberto · Fecha às ${closeTime}` };
  return { open: false, label: "Fechado agora" };
}

function SectionTitle({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-10 text-center md:mb-12">
      <h2 className="font-serif text-3xl leading-tight text-white md:text-5xl">
        {title}
      </h2>
      <div className="gold-ornament mt-5">
        <span />
      </div>
      {children}
    </div>
  );
}

const storeButton =
  "inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-gold/35 bg-gold/10 px-4 text-sm font-medium text-gold transition-colors hover:border-gold hover:bg-gold hover:text-black";

function PhysicalStoreCard({ store }: { store: (typeof PHYSICAL_STORES)[0] }) {
  const [status, setStatus] = useState(() =>
    getStoreStatus(store.openTime, store.closeTime),
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setStatus(getStoreStatus(store.openTime, store.closeTime));
    }, 60000);
    return () => clearInterval(interval);
  }, [store.openTime, store.closeTime]);

  const shortName = store.name.replace("Empório Gelada ", "");

  return (
    <div className="flex flex-col gap-5 rounded-xl border border-gold/25 bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="font-serif text-2xl leading-tight text-white">
          {shortName}
        </h3>
        <span
          className={`flex items-center gap-2 text-sm font-medium ${status.open ? "text-green-400" : "text-gold"}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${status.open ? "bg-green-400" : "bg-gold/60"}`}
          />
          {status.label}
        </span>
      </div>

      <div className="space-y-2 text-sm text-white/75">
        <p className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-gold" />
          <span>
            {store.address}
            <br />
            {store.neighborhood}
          </span>
        </p>
        <p className="flex items-center gap-2.5 tabular-nums">
          <Clock className="h-4 w-4 flex-shrink-0 text-gold" />
          {store.openTime} às {store.closeTime}
        </p>
      </div>

      <div className="mt-auto flex flex-wrap gap-3">
        <a
          href={store.onlineMenu}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Cardápio online da loja ${shortName}`}
          className={storeButton}
          data-testid={`button-store-menu-${store.id}`}
        >
          <BookOpen className="h-4 w-4" />
          Cardápio Online
        </a>
        <a
          href={store.mapsRoute}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver rota até a loja ${shortName}`}
          className={storeButton}
          data-testid={`button-store-route-${store.id}`}
        >
          <Navigation2 className="h-4 w-4" />
          Ver rota
        </a>
      </div>
    </div>
  );
}

function CollectionCard({ collection }: { collection: any }) {
  return (
    <Link
      href={`/collection/${collection.id}`}
      className="group relative block h-64 overflow-hidden rounded-xl bg-card md:h-80"
    >
      {collection.image ? (
        <img
          src={collection.image}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Package className="h-10 w-10 text-gold/40" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

      {collection.isNewArrival && (
        <span className="absolute left-4 top-4 rounded-full bg-wine px-2.5 py-1 text-[11px] font-semibold text-white">
          Novo
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 p-5">
        <h3 className="mb-1 font-serif text-xl leading-tight text-white md:text-2xl">
          {collection.title}
        </h3>
        {collection.description && (
          <p className="mb-3 line-clamp-2 text-sm leading-relaxed text-white/75">
            {collection.description}
          </p>
        )}
        <span className="flex items-center gap-2 text-sm text-gold">
          Explorar
          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}

function KitDeck({ kitsData }: { kitsData: { kit: any; items: any[] }[] }) {
  const [current, setCurrent] = useState(0);
  const reducedMotion = useReducedMotion();
  const n = kitsData.length;
  const x = useMotionValue(0);
  const rotation = useTransform(x, [-220, 220], [-14, 14]);

  const formatPrice = (v: string | number) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(Number(v));

  const flyOff = (dir: 1 | -1, next: number) => {
    if (reducedMotion) {
      x.set(0);
      setCurrent(next);
      return;
    }
    animateValue(x, dir * 550, { duration: 0.32, ease: "easeIn" }).then(() => {
      x.set(0);
      setCurrent(next);
    });
  };

  const handleDragEnd = (_: any, info: any) => {
    if (n > 1 && Math.abs(info.offset.x) > 90) {
      flyOff(info.offset.x > 0 ? 1 : -1, (current + 1) % n);
    } else {
      animateValue(x, 0, {
        type: "spring",
        stiffness: 380,
        damping: 26,
      } as any);
    }
  };

  if (n === 0) return null;

  const { kit, items } = kitsData[current] ?? kitsData[0];
  const nextKit = kitsData[(current + 1) % n].kit;

  return (
    <div className="mx-auto w-full max-w-[330px]">
      <div className="relative h-[400px]">
        {n > 2 && (
          <div className="absolute inset-0 translate-y-2 rotate-6 scale-[0.87] rounded-xl border border-wine/40 bg-wine/25" />
        )}
        {n > 1 && (
          <div className="absolute inset-0 translate-y-1 -rotate-[3.5deg] scale-[0.93] overflow-hidden rounded-xl border border-gold/20 bg-card">
            {nextKit.image && (
              <img
                src={nextKit.image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover opacity-15"
                draggable={false}
              />
            )}
          </div>
        )}

        <motion.div
          key={current}
          drag={n > 1 ? "x" : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.85}
          onDragEnd={handleDragEnd}
          initial={{ scale: 0.93, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          style={{ x, rotate: rotation }}
          className={`absolute inset-0 z-20 flex flex-col overflow-hidden rounded-xl border border-gold/30 bg-[#111] ${n > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
        >
          <div className="relative h-48 flex-shrink-0 overflow-hidden">
            {kit.image ? (
              <img
                src={kit.image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover"
                draggable={false}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gold/5">
                <Gift className="h-10 w-10 text-gold/40" />
              </div>
            )}
          </div>

          <div className="flex flex-1 flex-col gap-2 p-5">
            <h3 className="line-clamp-2 font-serif text-xl leading-tight text-white">
              {kit.name}
            </h3>
            {kit.description && (
              <p className="line-clamp-2 text-sm leading-relaxed text-white/70">
                {kit.description}
              </p>
            )}
            {items.length > 0 && (
              <p className="line-clamp-1 text-sm text-white/70">
                Inclui{" "}
                {items
                  .map((item: any) => item.product?.name ?? item.name)
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}

            <div className="mt-auto flex items-baseline gap-2 border-t border-gold/15 pt-3 tabular-nums">
              <p className="font-serif text-2xl text-gold">
                {formatPrice(kit.promotionPrice ?? kit.price)}
              </p>
              {kit.promotionPrice && (
                <p className="text-sm text-white/60 line-through">
                  {formatPrice(kit.price)}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {n > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <div className="-ml-2 flex items-center">
            {kitsData.map((entry, i) => (
              <button
                key={entry.kit.id ?? i}
                onClick={() => {
                  x.set(0);
                  setCurrent(i);
                }}
                aria-label={`Mostrar ${entry.kit.name}`}
                aria-current={i === current}
                className="group flex h-11 min-w-6 items-center justify-center px-2"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${i === current ? "w-6 bg-gold" : "w-1.5 bg-gold/40 group-hover:bg-gold/70"}`}
                />
              </button>
            ))}
          </div>
          <button
            onClick={() => flyOff(-1, (current + 1) % n)}
            className="flex min-h-11 items-center gap-1 text-sm text-gold transition-colors hover:text-white"
          >
            Próximo <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function promoLabel(promo: any): string {
  if (!promo) return "";
  if (promo.discountType === "percentage")
    return `${Number(promo.discountValue)}% OFF`;
  return `R$ ${Number(promo.discountValue).toFixed(2).replace(".", ",")} OFF`;
}

function getGroupPromo(activePromotions: any[], groupId: string): any | null {
  return (
    activePromotions.find(
      (p) =>
        p.targetType === "all" ||
        (p.targetType === "group" && p.targetId === groupId),
    ) ?? null
  );
}

const VALUES = [
  {
    icon: Award,
    title: "Curadoria Premium",
    desc: "Cada produto selecionado por especialistas apaixonados",
  },
  {
    icon: Package,
    title: "Embalagem Segura",
    desc: "Produtos frágeis enviados com proteção especial",
  },
  {
    icon: Gift,
    title: "Kits & Presentes",
    desc: "Monte combinações únicas para presentear",
  },
];

const byOrder = (
  a: { displayOrder?: number | null },
  b: { displayOrder?: number | null },
) => (a.displayOrder || 0) - (b.displayOrder || 0);

export default function Home() {
  const { collections, groups, activePromotions } = useStore();
  const { data: kitsData = [] } = useKitsWithItems();

  const allCollections = [...collections].sort(byOrder);
  const featured = allCollections.filter((c) => c.featured);
  const newArrivals = allCollections.filter((c) => c.isNewArrival);
  const selection = allCollections.filter((c) => (c as any).isSelection);
  const activeGroups = groups
    .filter((g) => g.isActive !== false)
    .sort(byOrder);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <Navigation />

      <main>
        <HeroCarousel
          collections={featured.length > 0 ? featured : allCollections}
        />

        {activeGroups.length > 0 && (
          <section className="px-4 py-16 md:px-6 md:py-24">
            <div className="container mx-auto">
              <SectionTitle title="O Melhor em Cada Categoria" />
              <div
                className={`grid gap-3 md:gap-5 ${
                  activeGroups.length === 1
                    ? "mx-auto max-w-xs grid-cols-1"
                    : activeGroups.length === 2
                      ? "mx-auto max-w-2xl grid-cols-2"
                      : activeGroups.length === 3
                        ? "grid-cols-2 md:grid-cols-3 max-md:[&>:first-child]:col-span-2 max-md:[&>:first-child]:aspect-[3/2]"
                        : activeGroups.length % 3 === 0
                          ? "grid-cols-2 md:grid-cols-3 md:[&>*]:aspect-square"
                          : "grid-cols-2 lg:grid-cols-4"
                }`}
              >
                {activeGroups.map((group) => {
                  const promo = getGroupPromo(activePromotions, group.id);
                  return (
                    <Link
                      key={group.id}
                      href={`/grupo/${group.id}`}
                      className="group relative block aspect-[3/4] overflow-hidden rounded-xl border border-gold/20 bg-card"
                    >
                      {group.image ? (
                        <img
                          src={group.image}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Package className="h-12 w-12 text-gold/40" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 via-35% to-transparent to-70%" />

                      {promo && (
                        <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-wine px-2.5 py-1 text-[11px] font-semibold text-white">
                          <Zap className="h-3 w-3" />
                          {promoLabel(promo)}
                        </span>
                      )}

                      <div className="absolute inset-x-0 bottom-0 p-4 md:p-6">
                        <h3 className="font-serif text-xl leading-tight text-white md:text-3xl">
                          {group.name}
                        </h3>
                        {group.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/75 md:text-sm">
                            {group.description}
                          </p>
                        )}
                        <span className="mt-3 flex items-center gap-2 text-sm text-gold">
                          Explorar
                          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        <section
          className="relative overflow-hidden border-y border-gold/15"
          style={{ backgroundImage: DIAGONAL_TEXTURE }}
        >
          <div className="container mx-auto px-6 py-16 md:py-24">
            <div className="mx-auto flex max-w-5xl flex-col items-center gap-14 md:flex-row md:gap-16">
              <div className="flex-1 text-center md:text-left">
                <p className="mb-3 font-serif text-lg italic text-gold">
                  Presenteie com Elegância
                </p>
                <h2 className="mb-5 font-serif text-4xl leading-tight text-white md:text-6xl">
                  Kits &<br />
                  Presentes
                </h2>
                <p className="mx-auto mb-8 max-w-md text-base leading-relaxed text-white/75 md:mx-0 md:text-lg">
                  Combinações exclusivas para tornar cada ocasião especial:
                  churrasco, celebrações ou simplesmente uma noite memorável.
                  {kitsData.length > 0 && (
                    <span className="mt-2 block text-sm text-gold">
                      {kitsData.length} kit{kitsData.length > 1 ? "s" : ""}{" "}
                      disponíve{kitsData.length > 1 ? "is" : "l"}
                    </span>
                  )}
                </p>
                <Link
                  href="/kits"
                  className="group inline-flex min-h-12 items-center gap-3 rounded-lg bg-gold px-8 text-sm font-semibold uppercase tracking-widest text-black transition-colors hover:bg-[#d9bd88]"
                  data-testid="button-kits-banner"
                >
                  Ver Kits
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </div>

              {kitsData.length > 0 && (
                <div className="flex w-full flex-1 justify-center">
                  <KitDeck kitsData={kitsData} />
                </div>
              )}
            </div>
          </div>
        </section>

        {newArrivals.length > 0 && (
          <section className="px-4 pt-16 md:px-6 md:pt-24">
            <div className="container mx-auto">
              <SectionTitle title="Novidades" />
              <div
                className={`grid grid-cols-1 gap-4 md:gap-5 ${newArrivals.length > 1 ? "md:grid-cols-2" : ""}`}
              >
                {newArrivals.map((collection) => (
                  <CollectionCard key={collection.id} collection={collection} />
                ))}
              </div>
            </div>
          </section>
        )}

        {selection.length > 0 && (
          <section className="px-4 pt-16 md:px-6 md:pt-24">
            <div className="container mx-auto">
              <SectionTitle title="Nossa Seleção" />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
                {selection.map((collection) => (
                  <CollectionCard key={collection.id} collection={collection} />
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="px-6 py-16 md:py-24" aria-label="Por que comprar aqui">
          <ul className="container mx-auto grid max-w-4xl grid-cols-1 gap-7 md:grid-cols-3 md:gap-8">
            {VALUES.map((item) => (
              <li
                key={item.title}
                className="flex items-start gap-4 md:flex-col md:items-center md:text-center"
              >
                <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold/10">
                  <item.icon className="h-6 w-6 text-gold" />
                </span>
                <div>
                  <h3 className="mb-1 font-serif text-lg text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-white/70">
                    {item.desc}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="border-t border-gold/15 bg-[#0a0a0a] px-4 py-16 md:px-6 md:py-24"
          style={{ backgroundImage: DIAGONAL_TEXTURE }}
        >
          <div className="container mx-auto max-w-4xl">
            <SectionTitle title="Nossas Lojas">
              <p className="mt-4 text-sm text-white/70">
                Duas unidades em Juiz de Fora, sempre gelado, sempre premium
              </p>
            </SectionTitle>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {PHYSICAL_STORES.map((store) => (
                <PhysicalStoreCard key={store.id} store={store} />
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
