import { storeConfig } from "@/config/store";

/** Link that opens a WhatsApp chat with the store, with the message already written. */
export function whatsappLink(message?: string) {
  const base = `https://wa.me/${storeConfig.contact.phoneClean}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
