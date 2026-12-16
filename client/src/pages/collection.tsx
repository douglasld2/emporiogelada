import { useRoute } from "wouter";
import { useStore } from "@/lib/StoreContext";
import {
  PageHero,
  StoreLoading,
  StoreMessage,
  StorePage,
} from "@/components/StorePage";
import { ProductGrid } from "@/components/ProductGrid";

export default function CollectionPage() {
  const [, params] = useRoute("/collection/:id");
  const { collections, groups, isLoadingCollections } = useStore();
  const collection = collections.find((c) => c.id === params?.id);
  const parentGroup = collection?.groupId
    ? groups.find((g) => g.id === collection.groupId)
    : null;

  if (!collection) {
    if (isLoadingCollections) return <StoreLoading />;
    return (
      <StoreMessage
        title="Categoria não encontrada"
        text="Ela pode ter mudado de nome. Veja todos os produtos na loja."
      />
    );
  }

  return (
    <StorePage>
      <PageHero
        title={collection.title}
        description={collection.description}
        image={collection.image}
        crumbs={[
          { label: "Início", href: "/" },
          ...(parentGroup
            ? [{ label: parentGroup.name, href: `/grupo/${parentGroup.id}` }]
            : []),
        ]}
      />
      <ProductGrid
        initialCollectionId={collection.id}
        groupId={collection.groupId ?? undefined}
      />
    </StorePage>
  );
}
