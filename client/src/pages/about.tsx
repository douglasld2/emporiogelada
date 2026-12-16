import { StorePage } from "@/components/StorePage";
import { storeConfig } from "@/config/store";

export default function AboutPage() {
  const { about, foundedYear } = storeConfig;

  return (
    <StorePage>
      <section className="container mx-auto px-6 pb-14 pt-32 text-center md:pb-20 md:pt-44">
        <h1 className="mb-5 font-serif text-5xl leading-tight md:text-7xl">
          {about.heroTitle}
        </h1>
        <p className="mx-auto max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-xl">
          {about.heroSubtitle}
        </p>
        <div className="gold-ornament mt-8">
          <span />
        </div>
      </section>

      <section className="border-y border-gold/15 bg-card">
        <div className="container mx-auto grid grid-cols-1 gap-10 px-6 py-16 md:py-24 lg:grid-cols-2 lg:items-center lg:gap-20">
          <blockquote className="font-serif text-3xl italic leading-snug text-gold md:text-5xl md:leading-tight">
            “{about.quote}”
          </blockquote>
          <div className="max-w-xl">
            <h2 className="mb-5 font-serif text-2xl md:text-3xl">
              {about.philosophy.title}
            </h2>
            <div className="space-y-4 leading-relaxed text-white/80">
              {about.philosophy.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-6 py-16 md:py-24">
        <h2 className="mb-3 font-serif text-3xl leading-tight md:text-5xl">
          {about.craftsmanship.title}
        </h2>
        <p className="mb-10 text-muted-foreground md:mb-14">
          {about.craftsmanship.subtitle}
        </p>
        <ul className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
          {about.craftsmanship.items.map((item) => (
            <li key={item.title} className="border-t border-gold/30 pt-6">
              <h3 className="mb-3 font-serif text-2xl">{item.title}</h3>
              <p className="leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-14 text-center font-serif text-lg text-gold">
          Estabelecida em {foundedYear}
        </p>
      </section>
    </StorePage>
  );
}
