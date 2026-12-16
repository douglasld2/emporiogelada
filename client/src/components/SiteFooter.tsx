import { Link } from "wouter";
import {
  Clock,
  Facebook,
  Instagram,
  Mail,
  MapPin,
  Phone,
  Shield,
} from "lucide-react";
import { storeConfig } from "@/config/store";
import logoImg from "/logo.webp";

const LINKS = [
  { label: "Início", href: "/" },
  { label: "Loja", href: "/shop" },
  { label: "Sobre Nós", href: "/about" },
  { label: "Kits & Presentes", href: "/kits" },
  { label: "Políticas", href: "/politicas" },
  { label: "Contato", href: "/contact" },
];

const link = "transition-colors hover:text-gold";
const contactIcon = "h-4 w-4 flex-shrink-0 text-gold";

export function SiteFooter() {
  const { address, contact, footer, social } = storeConfig;

  return (
    <div className="mt-auto">
      <div className="flex items-center justify-center gap-2 bg-[#111] px-6 py-4 text-xs text-white/70">
        <Shield className="h-4 w-4 flex-shrink-0 text-gold" />
        <span>{footer.ageWarning}</span>
      </div>

      <footer className="border-t border-gold/15 bg-black px-6 pb-24 pt-12 text-white md:pb-10 md:pt-16">
        <div className="container mx-auto">
          <div className="mb-10 grid grid-cols-1 gap-10 md:grid-cols-4">
            <div className="md:col-span-2">
              <img
                src={logoImg}
                alt={storeConfig.name}
                width={64}
                height={64}
                loading="lazy"
                className="mb-4 h-16 w-auto object-contain"
              />
              <p className="mb-3 max-w-xs text-sm leading-relaxed text-white/65">
                {storeConfig.description}
              </p>
              <div className="-ml-3 flex">
                {social.instagram && (
                  <a
                    href={social.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram da Empório Gelada"
                    className={`flex h-11 w-11 items-center justify-center text-white/70 ${link}`}
                  >
                    <Instagram className="h-5 w-5" />
                  </a>
                )}
                {social.facebook && (
                  <a
                    href={social.facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Facebook da Empório Gelada"
                    className={`flex h-11 w-11 items-center justify-center text-white/70 ${link}`}
                  >
                    <Facebook className="h-5 w-5" />
                  </a>
                )}
              </div>
            </div>

            <nav aria-label="Rodapé">
              <h2 className="mb-3 font-sans text-sm font-semibold tracking-normal text-gold">
                Navegação
              </h2>
              <ul className="grid grid-cols-2 text-sm text-white/70 md:grid-cols-1">
                {LINKS.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className={`block py-2 md:py-1.5 ${link}`}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div>
              <h2 className="mb-3 font-sans text-sm font-semibold tracking-normal text-gold">
                Contato
              </h2>
              <ul className="space-y-1 text-sm text-white/70">
                <li className="flex items-start gap-2 py-1">
                  <MapPin className={`mt-0.5 ${contactIcon}`} />
                  <span>
                    {address.street}, {address.city} - {address.state}
                  </span>
                </li>
                <li>
                  <a
                    href={`https://wa.me/${contact.phoneClean}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-2 py-1.5 ${link}`}
                  >
                    <Phone className={contactIcon} />
                    {contact.phone}
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${contact.email}`}
                    className={`flex items-center gap-2 break-all py-1.5 ${link}`}
                  >
                    <Mail className={contactIcon} />
                    {contact.email}
                  </a>
                </li>
                <li className="flex items-center gap-2 py-1">
                  <Clock className={contactIcon} />
                  <span>{contact.hours}</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/60 md:flex-row md:items-center">
            <p>
              © {new Date().getFullYear()} {storeConfig.name}. {footer.copyright}
            </p>
            <p>
              Desenvolvido por{" "}
              <a
                href={footer.developer.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`underline underline-offset-2 ${link}`}
              >
                {footer.developer.name}
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
