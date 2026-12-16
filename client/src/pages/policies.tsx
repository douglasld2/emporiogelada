import { useEffect } from "react";
import { StorePage } from "@/components/StorePage";
import { storeConfig } from "@/config/store";
import { whatsappLink } from "@/lib/whatsapp";
import { Truck, RefreshCw, Lock, AlertTriangle } from "lucide-react";

export default function PoliciesPage() {
  const { policies, contact } = storeConfig;

  // Links from other pages point to one policy (/politicas#trocas)
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  const sections = [
    { id: "entrega", icon: Truck, ...policies.shipping },
    { id: "trocas", icon: RefreshCw, ...policies.returns },
    { id: "privacidade", icon: Lock, ...policies.privacy },
    { id: "idade", icon: AlertTriangle, ...policies.ageRestriction },
  ];

  return (
    <StorePage>
      <div className="container mx-auto max-w-5xl px-6 pb-20 pt-28 md:pt-40">
        <h1 className="mb-4 font-serif text-4xl leading-tight md:text-6xl">
          Políticas da Loja
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Transparência e compromisso com nossos clientes em todas as etapas da
          compra.
        </p>

        <div className="mt-10 grid gap-10 md:mt-14 lg:grid-cols-[16rem_1fr] lg:gap-16">
          <nav aria-label="Nesta página">
            <ul className="divide-y divide-border border-y border-border lg:sticky lg:top-28">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex min-h-12 items-center gap-3 text-sm transition-colors hover:text-gold"
                  >
                    <section.icon className="h-4 w-4 flex-shrink-0 text-gold" />
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-14">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-28">
                <h2 className="mb-4 font-serif text-2xl md:text-3xl">
                  {section.title}
                </h2>
                <div className="max-w-prose space-y-3 leading-relaxed text-white/80">
                  {section.content.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}

            <div className="border-t border-border pt-8 text-sm text-muted-foreground">
              <p>
                Dúvidas? Entre em contato pelo{" "}
                <a
                  href={whatsappLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gold underline underline-offset-4"
                >
                  WhatsApp
                </a>{" "}
                ou{" "}
                <a
                  href={`mailto:${contact.email}`}
                  className="text-gold underline underline-offset-4"
                >
                  e-mail
                </a>
                .
              </p>
              <p className="mt-2">Última atualização: março de 2026</p>
            </div>
          </div>
        </div>
      </div>
    </StorePage>
  );
}
