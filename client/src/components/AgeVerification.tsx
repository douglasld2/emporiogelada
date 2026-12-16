import { useEffect, useRef, useState } from "react";
import { storeConfig } from "@/config/store";
import { AlertTriangle } from "lucide-react";
import logoImg from "/logo.webp";

const STORAGE_KEY = "age_verified";

export function AgeVerification() {
  const { ageVerification } = storeConfig;
  const [visible, setVisible] = useState(
    () => ageVerification.enabled && !sessionStorage.getItem(STORAGE_KEY),
  );
  const [denied, setDenied] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // A native modal dialog: the page behind it cannot be reached by keyboard
  // or by a screen reader until the question is answered.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!visible || !dialog || dialog.open) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  const handleConfirm = () => {
    sessionStorage.setItem(STORAGE_KEY, "true");
    setVisible(false);
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => event.key === "Escape" && event.preventDefault()}
      aria-labelledby="age-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-gold/30 bg-black p-6 text-center text-white backdrop:bg-black/90 md:p-8"
    >
      {denied ? (
        <div className="flex flex-col items-center gap-5" role="alert">
          <AlertTriangle className="h-10 w-10 text-gold" />
          <h2 id="age-title" className="font-serif text-2xl">
            Acesso Restrito
          </h2>
          <p className="leading-relaxed text-white/75">
            {ageVerification.deniedMessage}
          </p>
          <p className="text-sm text-white/65">
            A venda de bebidas alcoólicas e produtos de tabaco é proibida para
            menores de 18 anos.
          </p>
        </div>
      ) : (
        <>
          <img
            src={logoImg}
            alt={storeConfig.name}
            width={96}
            height={96}
            className="mx-auto mb-5 h-24 w-auto object-contain"
          />
          <h2 id="age-title" className="mb-3 font-serif text-2xl">
            {ageVerification.title}
          </h2>
          <p className="mb-7 leading-relaxed text-white/75">
            {ageVerification.message}
          </p>
          <div className="space-y-3">
            <button
              onClick={handleConfirm}
              className="min-h-12 w-full rounded-lg bg-gold px-6 text-sm font-semibold text-black transition-colors hover:bg-[#d9bd88]"
              data-testid="button-age-confirm"
            >
              {ageVerification.confirmText}
            </button>
            <button
              onClick={() => setDenied(true)}
              className="min-h-12 w-full rounded-lg border border-white/25 px-6 text-sm font-medium text-white/80 transition-colors hover:bg-white/10"
              data-testid="button-age-deny"
            >
              {ageVerification.denyText}
            </button>
          </div>
          <p className="mt-6 text-xs leading-relaxed text-white/60">
            Proibida a venda de bebidas alcoólicas e produtos de tabaco para
            menores de 18 anos. Lei nº 9.294/96 e Estatuto da Criança e
            Adolescente.
          </p>
        </>
      )}
    </dialog>
  );
}
