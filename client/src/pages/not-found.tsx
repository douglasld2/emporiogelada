import { StoreMessage } from "@/components/StorePage";

export default function NotFound() {
  return (
    <StoreMessage
      title="Página não encontrada"
      text="O endereço pode ter mudado ou o produto saiu do catálogo."
    />
  );
}
