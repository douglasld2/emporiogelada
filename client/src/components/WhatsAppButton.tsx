import { useLocation } from "wouter";
import { MessageCircle } from "lucide-react";
import { storeConfig } from "@/config/store";

/** Pages where a floating button would cover the form or is of no use. */
const HIDDEN_ON = ["/admin", "/checkout"];

export function WhatsAppButton() {
  const [location] = useLocation();
  if (HIDDEN_ON.some((path) => location.startsWith(path))) return null;

  const message = encodeURIComponent(storeConfig.contact.whatsappMessage);
  return (
    <a
      href={`https://wa.me/${storeConfig.contact.phoneClean}?text=${message}`}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="button-whatsapp"
      aria-label="Falar com a loja pelo WhatsApp"
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-black shadow-[0_6px_20px_rgb(0_0_0/0.5)] transition-transform hover:scale-105 md:bottom-6 md:right-6 md:h-14 md:w-14"
    >
      <MessageCircle className="h-6 w-6 md:h-7 md:w-7" />
    </a>
  );
}
