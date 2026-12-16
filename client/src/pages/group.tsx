import { useRoute, Link } from "wouter";
import { useStore } from "@/lib/StoreContext";
import {
  PageHero,
  StoreLoading,
  StoreMessage,
  StorePage,
} from "@/components/StorePage";
import { ArrowRight, Package, Zap, RotateCcw } from "lucide-react";

function promoLabel(promo: any): string {
  if (!promo) return "";
  if (promo.discountType === "percentage")
    return `${Number(promo.discountValue)}% OFF`;
  return `R$ ${Number(promo.discountValue).toFixed(2).replace(".", ",")} OFF`;
}

function getCollectionPromo(
  activePromotions: any[],
  collectionId: string,
  groupId: string,
): any | null {
  return (
    activePromotions.find(
      (p) =>
        p.targetType === "all" ||
        (p.targetType === "collection" && p.targetId === collectionId) ||
        (p.targetType === "group" && p.targetId === groupId),
    ) ?? null
  );
}

const badge =
  "flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold";

export default function GroupPage() {
  const [, params] = useRoute("/grupo/:id");
  const groupId = params?.id;
  const { groups, collections, products, activePromotions, isLoadingGroups } =
    useStore();

  const group = groups.find((g) => g.id === groupId);
  const subgroups = collections
    .filter((c) => c.groupId === groupId)
    .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));

  if (!group) {
    if (isLoadingGroups) return <StoreLoading />;
    return (
      <StoreMessage
        title="Grupo não encontrado"
        text="Ele pode ter mudado de nome. Veja todos os produtos na loja."
      />
    );
  }

  const getProductCount = (collectionId: string) =>
    products.filter(
      (p) => p.collectionId === collectionId && p.isActive !== false,
    ).length;

  return (
    <StorePage>
      <PageHero
        title={group.name}
        description={group.description}
        image={group.image}
        crumbs={[{ label: "Início", href: "/" }]}
      />

      <section className="container mx-auto px-4 py-12 md:px-6 md:py-16">
        {subgroups.length === 0 ? (
          <div className="py-16 text-center">
            <Package className="mx-auto mb-4 h-12 w-12 text-gold/50" />
            <p className="mb-2 font-serif text-lg">
              Nenhuma categoria cadastrada ainda
            </p>
            <p className="text-sm text-muted-foreground">
              As categorias de {group.name} aparecerão aqui em breve.
            </p>
          </div>
        ) : (
          <>
            <h2 className="mb-6 font-serif text-2xl md:mb-8 md:text-4xl">
              Categorias de {group.name}
            </h2>

            <div
              className={`grid gap-4 md:gap-6 ${
                subgroups.length === 1
                  ? "max-w-xl grid-cols-1"
                  : subgroups.length === 2
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {subgroups.map((sub) => {
                const count = getProductCount(sub.id);
                const promo = getCollectionPromo(
                  activePromotions,
                  sub.id,
                  group.id,
                );
                const cashbackPct: number = (sub as any).cashbackPct ?? 0;
                return (
                  <Link
                    key={sub.id}
                    href={`/collection/${sub.id}`}
                    className="group relative flex aspect-[16/10] flex-col justify-end overflow-hidden rounded-xl border border-gold/15 bg-card sm:aspect-[4/3]"
                  >
                    {sub.image ? (
                      <img
                        src={sub.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center pb-20">
                        <Package className="h-14 w-14 text-gold/40" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 via-40% to-transparent" />

                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {promo && (
                        <span className={`${badge} bg-wine text-white`}>
                          <Zap className="h-3 w-3" />
                          {promoLabel(promo)}
                        </span>
                      )}
                      {cashbackPct > 0 && (
                        <span className={`${badge} bg-black/85 text-gold`}>
                          <RotateCcw className="h-3 w-3" />
                          {cashbackPct}% cashback
                        </span>
                      )}
                    </div>

                    <div className="relative p-5 text-white md:p-6">
                      <h3 className="font-serif text-xl leading-tight md:text-2xl">
                        {sub.title}
                      </h3>
                      {sub.description && (
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-white/75">
                          {sub.description}
                        </p>
                      )}
                      <div className="mt-3 flex items-center justify-between text-sm">
                        <span className="tabular-nums text-white/75">
                          {count > 0
                            ? `${count} produto${count !== 1 ? "s" : ""}`
                            : "Ver produtos"}
                        </span>
                        <span className="flex items-center gap-2 text-gold">
                          Explorar
                          <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}

        <div className="mt-12 text-center">
          <Link
            href="/shop"
            className="inline-flex min-h-11 items-center gap-2 text-sm text-gold underline-offset-4 hover:underline"
          >
            Ver todos os produtos
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </StorePage>
  );
}
