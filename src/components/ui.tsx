// Componentes visuais reutilizáveis (botões grandes, cartões, diálogos, avisos).

import { useEffect, type ReactNode, type ButtonHTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from "lucide-react";
import { useApp } from "../stores/appStore";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "md" | "lg" | "xl" | "sm";

const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 shadow-[0_6px_16px_-6px_rgb(124_58_237/0.6)]",
  secondary: "bg-white text-slate-800 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-soft",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  soft: "bg-brand-50 text-brand-700 hover:bg-brand-100",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm gap-1.5 rounded-xl",
  md: "h-11 px-4 text-[15px] gap-2 rounded-xl",
  lg: "h-13 px-6 text-base gap-2.5 rounded-2xl",
  xl: "h-16 px-8 text-lg gap-3 rounded-2xl",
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
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer select-none ${variants[variant]} ${sizes[size]} ${className}`}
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
      className={`rounded-3xl bg-white border border-slate-100 shadow-soft ${onClick ? "cursor-pointer transition-all hover:shadow-lift hover:-translate-y-0.5" : ""} ${className}`}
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-6" onMouseDown={onClose}>
      <div
        className={`animate-fade-in w-full ${width} max-h-[92vh] flex flex-col rounded-3xl bg-white shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-7 pt-6 pb-3">
          <h2 className="text-xl font-semibold font-[var(--font-display)]">{title}</h2>
          <IconButton label="Fechar" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="px-7 pb-4 overflow-auto">{children}</div>
        {footer && <div className="flex justify-end gap-3 px-7 py-5 border-t border-slate-100">{footer}</div>}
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
    <div className="fixed bottom-6 right-6 z-[60] flex flex-col gap-3 w-[380px]">
      {toasts.map((t) => (
        <div key={t.id} className="animate-fade-in flex items-start gap-3 rounded-2xl bg-white p-4 shadow-lift border border-slate-100">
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
    <div className="inline-flex rounded-2xl bg-slate-100 p-1 gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={`rounded-xl font-semibold transition-all cursor-pointer ${size === "lg" ? "px-5 py-2.5 text-base" : "px-3.5 py-1.5 text-sm"} ${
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
      <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">{icon}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-slate-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
