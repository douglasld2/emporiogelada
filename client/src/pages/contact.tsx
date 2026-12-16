import { useState, type FormEvent } from "react";
import { StorePage } from "@/components/StorePage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { storeConfig } from "@/config/store";
import { whatsappLink } from "@/lib/whatsapp";

const SUBJECTS = [
  "Dúvida Geral",
  "Status do Pedido",
  "Trocas e Devoluções",
  "Imprensa e Mídia",
];

const label = "mb-2 block text-sm font-medium text-foreground";
const field =
  "w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const iconCircle =
  "flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-gold";
const link = "underline-offset-4 transition-colors hover:text-gold hover:underline";

export default function ContactPage() {
  const { address, contact } = storeConfig;
  const [name, setName] = useState("");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [message, setMessage] = useState("");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    window.open(
      whatsappLink(`Olá! Meu nome é ${name.trim()}.\nAssunto: ${subject}\n\n${message.trim()}`),
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <StorePage>
      <div className="container mx-auto grid grid-cols-1 gap-14 px-6 pb-20 pt-28 md:pt-40 lg:grid-cols-2 lg:gap-20">
        <div>
          <h1 className="mb-10 font-serif text-4xl leading-tight md:text-6xl">
            Entre em Contato
          </h1>

          <ul className="space-y-7">
            <li className="flex items-start gap-4">
              <span className={iconCircle}>
                <MapPin className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="mb-1 font-serif text-lg">Visite nossa loja</h2>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address.street}, ${address.city} - ${address.state}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block leading-relaxed text-muted-foreground ${link}`}
                >
                  {address.street}
                  <br />
                  {address.neighborhood}, {address.city} - {address.state}
                </a>
              </div>
            </li>
            <li className="flex items-start gap-4">
              <span className={iconCircle}>
                <Phone className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="mb-1 font-serif text-lg">Ligue para nós</h2>
                <a
                  href={`tel:+${contact.phoneClean}`}
                  className={`block py-1 tabular-nums text-muted-foreground ${link}`}
                >
                  {contact.phone}
                </a>
              </div>
            </li>
            <li className="flex items-start gap-4">
              <span className={iconCircle}>
                <Mail className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="mb-1 font-serif text-lg">Envie um e-mail</h2>
                <a
                  href={`mailto:${contact.email}`}
                  className={`block break-words py-1 text-muted-foreground ${link}`}
                >
                  {contact.email}
                </a>
              </div>
            </li>
            <li className="flex items-start gap-4">
              <span className={iconCircle}>
                <Clock className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="mb-1 font-serif text-lg">Horário</h2>
                <p className="py-1 text-muted-foreground">{contact.hours}</p>
              </div>
            </li>
          </ul>
        </div>

        <form
          onSubmit={handleSubmit}
          className="h-fit space-y-5 rounded-xl border border-border bg-card p-5 md:p-8"
        >
          <div>
            <h2 className="font-serif text-2xl md:text-3xl">
              Envie uma Mensagem
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              O WhatsApp abre com sua mensagem pronta, é só enviar.
            </p>
          </div>

          <div>
            <label htmlFor="contact-name" className={label}>
              Nome
            </label>
            <Input
              id="contact-name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 bg-background"
            />
          </div>

          <div>
            <label htmlFor="contact-subject" className={label}>
              Assunto
            </label>
            <select
              id="contact-subject"
              name="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={`${field} h-11 bg-background`}
            >
              {SUBJECTS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="contact-message" className={label}>
              Mensagem
            </label>
            <textarea
              id="contact-message"
              name="message"
              rows={5}
              required
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={`${field} bg-background py-2.5`}
            />
          </div>

          <Button type="submit" className="h-12 w-full font-semibold">
            <MessageCircle />
            Enviar pelo WhatsApp
          </Button>
        </form>
      </div>
    </StorePage>
  );
}
