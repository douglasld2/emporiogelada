import { StorePage } from "@/components/StorePage";
import { ProductGrid } from "@/components/ProductGrid";

export default function ShopPage() {
  return (
    <StorePage>
      <div className="container mx-auto px-6 pt-28 text-center md:pt-36">
        <h1 className="font-serif text-4xl md:text-5xl">Loja</h1>
        <div className="gold-ornament mt-4">
          <span />
        </div>
      </div>

      <ProductGrid initialCollectionId="all" />
    </StorePage>
  );
}
