import type { ReactNode } from "react";
import { Link } from "wouter";
import { Navigation } from "@/components/Navigation";
import { SiteFooter } from "@/components/SiteFooter";

/** Frame of every store page: header, content and footer. */
export function StorePage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <Navigation />
      <main className="flex flex-1 flex-col">{children}</main>
      <SiteFooter />
    </div>
  );
}

/** Shown in place of a page that does not exist (or no longer does). */
export function StoreMessage({ title, text }: { title: string; text: string }) {
  return (
    <StorePage>
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-20 pt-32 text-center">
        <h1 className="mb-3 font-serif text-3xl md:text-4xl">{title}</h1>
        <p className="mb-8 max-w-md text-muted-foreground">{text}</p>
        <Link
          href="/shop"
          className="inline-flex min-h-12 items-center rounded-lg bg-gold px-8 text-sm font-semibold text-black transition-colors hover:bg-[#d9bd88]"
        >
          Ver a loja
        </Link>
      </div>
    </StorePage>
  );
}

export function StoreLoading() {
  return (
    <StorePage>
      <div className="flex min-h-[70vh] flex-1 items-center justify-center" role="status">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="sr-only">Carregando</span>
      </div>
    </StorePage>
  );
}

interface PageHeroProps {
  title: string;
  description?: string | null;
  image?: string | null;
  crumbs: { label: string; href: string }[];
}

/** Photo on top of group and category pages, with the path back. */
export function PageHero({ title, description, image, crumbs }: PageHeroProps) {
  return (
    <section className="relative flex min-h-[44svh] flex-col justify-end overflow-hidden md:min-h-[52svh]">
      {image && (
        <img
          src={image}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/40" />

      <div className="container relative mx-auto px-4 pb-8 pt-28 md:px-6 md:pb-12">
        <nav aria-label="Você está em" className="mb-3">
          <ol className="flex flex-wrap items-center gap-x-2 text-sm text-white/80">
            {crumbs.map((crumb) => (
              <li key={crumb.href} className="flex items-center gap-x-2">
                <Link
                  href={crumb.href}
                  className="py-2 transition-colors hover:text-gold"
                >
                  {crumb.label}
                </Link>
                <span aria-hidden="true" className="text-white/50">
                  /
                </span>
              </li>
            ))}
            <li aria-current="page" className="text-gold">
              {title}
            </li>
          </ol>
        </nav>
        <h1 className="font-serif text-4xl leading-tight text-white md:text-6xl">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-xl text-base leading-relaxed text-white/85 md:text-lg">
            {description}
          </p>
        )}
      </div>
    </section>
  );
}
