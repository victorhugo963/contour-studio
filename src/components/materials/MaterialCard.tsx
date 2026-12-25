import { Check, FlaskConical, Star } from "lucide-react";
import type { Material } from "../../types";
import { categoryStyle, formatGrammage } from "./materialUtils";

export function MaterialIcon({ category, size = "md" }: { category: string; size?: "sm" | "md" | "lg" }) {
  const st = categoryStyle(category);
  const Icon = st.icon;
  const box = size === "lg" ? "size-16 rounded-3xl" : size === "sm" ? "size-10 rounded-2xl" : "size-12 rounded-2xl";
  const ic = size === "lg" ? "size-8" : size === "sm" ? "size-5" : "size-6";
  return (
    <div className={`flex shrink-0 items-center justify-center ${box} ${st.bg} ${st.fg}`}>
      <Icon className={ic} />
    </div>
  );
}

export function MaterialBadges({ m }: { m: Material }) {
  if (m.testCount <= 0 && m.builtin) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {m.testCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
          <FlaskConical className="size-3.5" /> Meu teste: {m.testCount}
        </span>
      )}
      {!m.builtin && (
        <span className="inline-flex items-center rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
          Personalizado
        </span>
      )}
    </div>
  );
}

export function MaterialCard({
  m,
  selected = false,
  onClick,
  onToggleFavorite,
}: {
  m: Material;
  selected?: boolean;
  onClick: () => void;
  onToggleFavorite: () => void;
}) {
  const st = categoryStyle(m.category);
  const grammage = formatGrammage(m);
  const sub = [grammage, m.finish].filter(Boolean).join(" · ");
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={`group relative flex flex-col gap-3 rounded-3xl border bg-gradient-to-br p-4 text-left transition-all cursor-pointer outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${st.ring} ${
        selected
          ? "border-brand-500 ring-4 ring-brand-100 shadow-lift"
          : "border-slate-100 shadow-soft hover:shadow-lift hover:-translate-y-0.5"
      }`}
    >
      <div className="flex items-start gap-3">
        <MaterialIcon category={m.category} />
        <div className="min-w-0 flex-1 pr-8">
          <h3 className="font-semibold leading-snug text-slate-800">{m.name}</h3>
          <p className="mt-0.5 text-sm text-slate-500">{sub || m.category}</p>
        </div>
      </div>
      <MaterialBadges m={m} />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        title={m.favorite ? "Tirar dos favoritos" : "Marcar como favorito"}
        aria-label={m.favorite ? "Tirar dos favoritos" : "Marcar como favorito"}
        className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/80 hover:text-amber-500 cursor-pointer"
      >
        <Star className={`size-5 ${m.favorite ? "fill-amber-400 text-amber-400" : ""}`} />
      </button>
      {selected && (
        <span className="absolute -top-2 -left-2 flex size-7 items-center justify-center rounded-full bg-brand-600 text-white shadow-soft">
          <Check className="size-4" />
        </span>
      )}
    </div>
  );
}
