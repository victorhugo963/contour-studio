// Design system do Contour Studio: botões, cartões, campos, diálogos e avisos.
// Tokens (cores, tipografia) em styles/index.css; guia em docs/DESIGN_SYSTEM.md.

import { useEffect, type ReactNode, type ButtonHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from "lucide-react";
import { useApp } from "../stores/appStore";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "sm" | "md" | "lg" | "xl";

/** primary = ação principal da tela (uma por tela) · secondary = ações comuns · soft = destaque leve
 *  ghost = ações discretas · danger = excluir */
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-brand",
  secondary: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-soft",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  soft: "bg-brand-50 text-brand-700 hover:bg-brand-100",
};
/** alturas: sm 36 · md 44 · lg 52 · xl 60 px */
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm gap-1.5 rounded-lg",
  md: "h-11 px-4 text-[15px] gap-2 rounded-xl",
  lg: "h-13 px-5 text-base gap-2.5 rounded-xl",
  xl: "h-15 px-7 text-lg gap-3 rounded-2xl",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer select-none ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  active = false,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      {...rest}
      title={label}
      aria-label={label}
      className={`inline-flex size-10 items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
        active ? "bg-brand-100 text-brand-700" : "text-slate-600 hover:bg-slate-100"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "", onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl bg-white border border-slate-200/70 shadow-soft ${onClick ? "cursor-pointer transition-all hover:shadow-lift hover:-translate-y-0.5" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function Spinner({ className = "size-6" }: { className?: string }) {
  return <Loader2 className={`animate-spin text-brand-600 ${className}`} />;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-3 sm:p-6" onMouseDown={onClose}>
      <div
        className={`animate-fade-in w-full ${width} max-h-[92vh] flex flex-col rounded-2xl bg-white shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 sm:px-7 sm:pt-6">
          <h2 className="text-title">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="px-5 pb-4 overflow-auto sm:px-7">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-3 px-5 py-4 border-t border-slate-100 sm:px-7 sm:py-5">{footer}</div>}
      </div>
    </div>
  );
}

/** Diálogo de confirmação global — use `useApp.getState().confirm(...)`. */
export function ConfirmHost() {
  const req = useApp((s) => s.confirmReq);
  const close = useApp((s) => s.closeConfirm);
  return (
    <Modal
      open={!!req}
      onClose={() => close(false)}
      title={req?.title ?? ""}
      footer={
        <>
          <Button onClick={() => close(false)}>Cancelar</Button>
          <Button variant={req?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
            {req?.confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-slate-600 leading-relaxed whitespace-pre-line">{req?.message}</p>
    </Modal>
  );
}

export function ToastHost() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="fixed bottom-4 right-4 left-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6 sm:left-auto">
      {toasts.map((t) => (
        <div key={t.id} className="animate-fade-in flex w-full max-w-[380px] items-start gap-3 rounded-2xl bg-white p-4 shadow-lift border border-slate-200/70">
          {t.kind === "success" && <CheckCircle2 className="size-5 text-emerald-500 shrink-0 mt-0.5" />}
          {t.kind === "error" && <XCircle className="size-5 text-rose-500 shrink-0 mt-0.5" />}
          {t.kind === "info" && <Info className="size-5 text-brand-500 shrink-0 mt-0.5" />}
          <p className="text-[15px] text-slate-700 flex-1 leading-snug">{t.text}</p>
          <button className="text-slate-400 hover:text-slate-600 cursor-pointer" onClick={() => dismiss(t.id)} aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warning" | "success"; children: ReactNode }) {
  const styles = {
    info: "bg-brand-50 text-brand-800 border-brand-100",
    warning: "bg-amber-50 text-amber-900 border-amber-200",
    success: "bg-emerald-50 text-emerald-900 border-emerald-100",
  }[kind];
  const Icon = kind === "warning" ? AlertTriangle : kind === "success" ? CheckCircle2 : Info;
  return (
    <div className={`flex gap-3 rounded-2xl border px-4 py-3 text-[15px] leading-snug ${styles}`}>
      <Icon className="size-5 shrink-0 mt-0.5" />
      <div>{children}</div>
    </div>
  );
}

/** Grupo de opções grandes (ex.: Fina / Média / Grossa). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: { value: T; label: ReactNode; hint?: string }[];
  onChange: (v: T) => void;
  size?: "md" | "lg";
}) {
  return (
    <div className="inline-flex max-w-full flex-wrap rounded-xl bg-slate-100 p-1 gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={`rounded-lg font-semibold transition-all cursor-pointer ${size === "lg" ? "px-5 py-2.5 text-base" : "px-3.5 py-1.5 text-sm"} ${
            value === o.value ? "bg-white text-brand-700 shadow-soft" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100 transition";

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** chamado ao soltar o controle */
  onCommit?: (v: number) => void;
}) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
      className="w-full accent-brand-600 cursor-pointer"
    />
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
      <h3 className="text-heading">{title}</h3>
      <p className="mt-1 max-w-sm text-slate-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Cabeçalho padrão das páginas: título, texto de apoio e ações à direita (quebram em telas estreitas). */
export function PageHeader({ title, text, actions }: { title: string; text?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-display">{title}</h1>
        {text && <p className="mt-1.5 max-w-2xl text-body text-slate-500">{text}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Contêiner das páginas com largura máxima e margens que encolhem em janelas pequenas. */
export function Page({ children, width = "max-w-6xl", className = "" }: { children: ReactNode; width?: string; className?: string }) {
  return <div className={`mx-auto w-full ${width} px-4 py-6 sm:px-6 lg:px-8 lg:py-10 ${className}`}>{children}</div>;
}

/** Etiqueta pequena de status. */
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brand" | "success" | "warning" | "danger" }) {
  const t = {
    neutral: "bg-slate-100 text-slate-600",
    brand: "bg-brand-50 text-brand-700",
    success: "bg-emerald-50 text-emerald-700",
    warning: "bg-amber-50 text-amber-800",
    danger: "bg-rose-50 text-rose-700",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-caption font-semibold ${t}`}>{children}</span>;
}
