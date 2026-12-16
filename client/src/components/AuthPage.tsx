import { forwardRef, useState, type ComponentProps, type ReactNode } from "react";
import { CheckCircle, Clock, Eye, EyeOff, ShoppingBag, XCircle } from "lucide-react";
import { StorePage } from "@/components/StorePage";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Narrow centered page: sign in, sign up, password and order status. */
export function AuthPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <StorePage>
      <div className="mx-auto w-full max-w-md flex-1 px-6 pb-20 pt-32 md:pt-40">
        <div className="mb-8 text-center">
          <h1 className="font-serif text-4xl leading-tight">{title}</h1>
          {subtitle && <p className="mt-3 text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
      </div>
    </StorePage>
  );
}

const STATUS = {
  success: { icon: CheckCircle, color: "text-green-400" },
  error: { icon: XCircle, color: "text-red-400" },
  pending: { icon: Clock, color: "text-gold" },
  empty: { icon: ShoppingBag, color: "text-gold" },
};

/** Result of an action (verified, refused, waiting) with what to do next. */
export function StatusPage({
  status,
  title,
  children,
}: {
  status: keyof typeof STATUS;
  title: string;
  children: ReactNode;
}) {
  const { icon: Icon, color } = STATUS[status];
  return (
    <StorePage>
      <div className="mx-auto w-full max-w-md flex-1 px-6 pb-20 pt-32 text-center md:pt-40">
        <Icon className={`mx-auto mb-5 h-14 w-14 ${color}`} strokeWidth={1.5} />
        <h1 className="mb-4 font-serif text-3xl leading-tight md:text-4xl">
          {title}
        </h1>
        <div className="space-y-4 text-muted-foreground">{children}</div>
      </div>
    </StorePage>
  );
}

type FieldProps = ComponentProps<"input"> & {
  id: string;
  label: string;
  hint?: string;
};

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { id, label, hint, className = "", type, ...props },
  ref,
) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  return (
    <div>
      <Label htmlFor={id} className="mb-2 block text-sm font-medium">
        {label}
      </Label>
      <div className="relative">
        <Input
          ref={ref}
          id={id}
          type={isPassword && revealed ? "text" : type}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`h-12 bg-card md:h-12 ${isPassword ? "pr-12" : ""} ${className}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            aria-label={revealed ? "Esconder senha" : "Mostrar senha"}
            className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
          >
            {revealed ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
});
