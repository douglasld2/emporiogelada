import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu, ShoppingBag, X, User, ChevronDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useCart } from "@/lib/CartContext";
import { useScrollDirection } from "@/hooks/useScrollDirection";
import { useAuth } from "@/lib/AuthContext";
import { storeConfig } from "@/config/store";
import { useStore } from "@/lib/StoreContext";
import logoImg from "/logo.webp";

const iconButton =
  "pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:text-gold";
const textLink =
  "pointer-events-auto hidden py-3 text-xs uppercase tracking-widest text-white/80 transition-colors hover:text-gold md:block";

export function Navigation() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false);
  const [location] = useLocation();
  const { itemCount, setIsCartOpen } = useCart();
  const { user } = useAuth();
  const { groups } = useStore();
  const isNavVisible = useScrollDirection();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const activeGroups = groups.filter((g) => g.isActive !== false);

  const accountHref = user
    ? user.role === "admin"
      ? "/admin"
      : "/account"
    : "/login";

  const topLinks = [
    { label: "Início", href: "/" },
    { label: "Loja", href: "/shop" },
    { label: "Kits & Presentes", href: "/kits" },
  ];

  const bottomLinks = [
    {
      label: user
        ? user.role === "admin"
          ? "Painel Admin"
          : "Minha Conta"
        : "Entrar",
      href: accountHref,
    },
    { label: "Sobre", href: "/about" },
    { label: "Contato", href: "/contact" },
    { label: "Políticas", href: "/politicas" },
  ];

  const closeMenu = () => {
    setIsMenuOpen(false);
    setIsCategoriesOpen(false);
  };

  // While the menu covers the page: no scrolling behind it, focus stays inside,
  // Esc closes it and focus goes back to the button that opened it.
  useEffect(() => {
    if (!isMenuOpen) return;
    const opener = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>("a[href], button") ?? [],
      );
    focusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") return closeMenu();
      if (event.key !== "Tab") return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus({ preventScroll: true });
    };
  }, [isMenuOpen]);

  const menuLinkColor = (href: string, rest: string) =>
    location === href ? "text-gold" : `${rest} hover:text-gold`;

  return (
    <>
      <header
        className={`site-navigation fixed left-0 right-0 top-0 z-40 border-b border-white/10 py-2 transition-[transform,opacity] duration-300 focus-within:translate-y-0 focus-within:opacity-100 md:py-3 ${
          isNavVisible
            ? "translate-y-0 opacity-100"
            : "-translate-y-full opacity-0"
        }`}
      >
        <div className="container relative mx-auto flex items-center justify-between px-4 md:px-6">
          <div className="-ml-2 flex items-center gap-6">
            <button
              ref={menuButtonRef}
              onClick={() => setIsMenuOpen(true)}
              className={iconButton}
              aria-label="Abrir menu"
              aria-haspopup="dialog"
              aria-expanded={isMenuOpen}
              data-testid="button-open-menu"
            >
              <Menu className="h-6 w-6" />
            </button>
            <Link href="/shop" className={textLink}>
              Loja
            </Link>
            <Link href="/about" className={textLink}>
              Sobre
            </Link>
          </div>

          <Link
            href="/"
            className="pointer-events-auto absolute left-1/2 -translate-x-1/2"
          >
            <img
              src={logoImg}
              alt={`${storeConfig.name}, página inicial`}
              width={56}
              height={56}
              className="h-12 w-auto object-contain md:h-14"
            />
          </Link>

          <div className="-mr-2 flex items-center gap-1 md:gap-4">
            <Link href={accountHref} className={textLink}>
              {user
                ? user.name?.split(" ")[0] || user.email.split("@")[0]
                : "Entrar"}
            </Link>
            <Link
              href={accountHref}
              className={`${iconButton} md:hidden`}
              aria-label={user ? "Minha conta" : "Entrar"}
            >
              <User className="h-5 w-5" />
            </Link>
            <button
              onClick={() => setIsCartOpen(true)}
              className={`relative ${iconButton}`}
              aria-label={
                itemCount > 0
                  ? `Abrir sacola, ${itemCount} ${itemCount === 1 ? "item" : "itens"}`
                  : "Abrir sacola"
              }
              data-testid="button-open-cart"
            >
              <ShoppingBag className="h-5 w-5" />
              {itemCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-0.5 top-0.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold tabular-nums text-black"
                >
                  {itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ opacity: 0, clipPath: "circle(0% at 3% 4%)" }}
            animate={{ opacity: 1, clipPath: "circle(150% at 3% 4%)" }}
            exit={{ opacity: 0, clipPath: "circle(0% at 3% 4%)" }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-[60] flex flex-col bg-black text-white"
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                background:
                  "radial-gradient(ellipse at top right, #8b1a1a 0%, transparent 60%)",
              }}
            />

            <div className="relative z-10 flex items-center justify-between px-6 pb-2 pt-[calc(1rem+env(safe-area-inset-top,0px))] md:px-8">
              <img
                src={logoImg}
                alt=""
                width={48}
                height={48}
                className="h-12 w-auto object-contain"
              />
              <button
                onClick={closeMenu}
                className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-white/80 transition-colors hover:text-gold"
                aria-label="Fechar menu"
                data-testid="button-close-menu"
              >
                <X className="h-7 w-7" />
              </button>
            </div>

            <nav
              aria-label="Principal"
              className="relative z-10 flex flex-1 flex-col overflow-y-auto overscroll-contain px-8 md:px-16"
            >
              {/* my-auto centers the list and still lets a long one scroll */}
              <div className="my-auto space-y-1 py-4">
                {topLinks.map((item, i) => (
                  <motion.div
                    key={item.label}
                    initial={{ opacity: 0, x: -30 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 + i * 0.05, ease: "easeOut" }}
                  >
                    <Link
                      href={item.href}
                      onClick={closeMenu}
                      aria-current={location === item.href ? "page" : undefined}
                      className={`block py-1 font-serif text-3xl transition-colors md:text-5xl ${menuLinkColor(item.href, "text-white")}`}
                      data-testid={`menu-link-${item.label.toLowerCase().replace(/\s/g, "-")}`}
                    >
                      {item.label}
                    </Link>
                  </motion.div>
                ))}

                <motion.div
                  initial={{ opacity: 0, x: -30 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    delay: 0.05 + topLinks.length * 0.05,
                    ease: "easeOut",
                  }}
                >
                  <button
                    onClick={() => setIsCategoriesOpen((open) => !open)}
                    aria-expanded={isCategoriesOpen}
                    aria-controls="menu-categorias"
                    className={`flex w-full items-center gap-3 py-1 text-left font-serif text-3xl transition-colors hover:text-gold md:text-5xl ${isCategoriesOpen ? "text-gold" : "text-white"}`}
                    data-testid="menu-btn-categorias"
                  >
                    Categorias
                    <ChevronDown
                      className={`mt-1 h-5 w-5 transition-transform duration-300 md:h-7 md:w-7 ${isCategoriesOpen ? "rotate-180" : ""}`}
                    />
                  </button>

                  <AnimatePresence>
                    {isCategoriesOpen && (
                      <motion.div
                        id="menu-categorias"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: "easeInOut" }}
                        className="overflow-hidden pl-4 md:pl-6"
                      >
                        <div className="py-2">
                          {activeGroups.length === 0 ? (
                            <span className="text-sm text-white/60">
                              Nenhuma categoria cadastrada
                            </span>
                          ) : (
                            activeGroups.map((group) => (
                              <Link
                                key={group.id}
                                href={`/grupo/${group.id}`}
                                onClick={closeMenu}
                                className={`block py-2 font-serif text-xl transition-colors md:text-2xl ${menuLinkColor(`/grupo/${group.id}`, "text-white/80")}`}
                                data-testid={`menu-link-group-${group.id}`}
                              >
                                {group.name}
                              </Link>
                            ))
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>

                <div className="py-3">
                  <div className="h-px w-12 bg-gold/40" />
                </div>

                {bottomLinks.map((item, i) => (
                  <motion.div
                    key={item.label}
                    initial={{ opacity: 0, x: -30 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      delay: 0.1 + (topLinks.length + 1 + i) * 0.05,
                      ease: "easeOut",
                    }}
                  >
                    <Link
                      href={item.href}
                      onClick={closeMenu}
                      aria-current={location === item.href ? "page" : undefined}
                      className={`block py-1.5 font-serif text-xl transition-colors md:text-2xl ${menuLinkColor(item.href, "text-white/75")}`}
                      data-testid={`menu-link-${item.label.toLowerCase().replace(/\s/g, "-")}`}
                    >
                      {item.label}
                    </Link>
                  </motion.div>
                ))}
              </div>
            </nav>

            <div className="relative z-10 flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-t border-gold/25 px-8 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-5 text-xs text-white/65">
              <span>{storeConfig.contact.hours}</span>
              <span>
                Desde {storeConfig.foundedYear} em {storeConfig.address.city},{" "}
                {storeConfig.address.state}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
