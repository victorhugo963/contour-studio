// Biblioteca visual: abas de categoria, busca e grade de cartões.

import { useMemo, useState } from "react";
import { Layers, Search, X } from "lucide-react";
import type { Material } from "../../types";
import { EmptyState, Spinner } from "../ui";
import { MaterialCard } from "./MaterialCard";
import { LIBRARY_TABS, filterMaterials, type LibraryTab } from "./materialUtils";

export function MaterialLibrary({
  materials,
  loading,
  selectedId,
  onSelect,
  onToggleFavorite,
  gridClass = "grid-cols-[repeat(auto-fill,minmax(230px,1fr))]",
}: {
  materials: Material[];
  loading: boolean;
  selectedId: number | null;
  onSelect: (m: Material) => void;
  onToggleFavorite: (m: Material) => void;
  gridClass?: string;
}) {
  const [tab, setTab] = useState<LibraryTab>("todos");
  const [search, setSearch] = useState("");
  const shown = useMemo(() => filterMaterials(materials, tab, search), [materials, tab, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of LIBRARY_TABS) c[t.value] = filterMaterials(materials, t.value, "").length;
    return c;
  }, [materials]);

  const emptyText =
    tab === "favoritos"
      ? "Toque na estrela de um material para ele aparecer aqui."
      : tab === "recentes"
        ? "Os materiais que você usar nos projetos aparecem aqui."
        : search
          ? "Tente outra palavra na busca."
          : "Nenhum material nesta categoria ainda.";

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar material pelo nome, acabamento…"
          className="w-full h-12 rounded-2xl border border-slate-200 bg-white pl-12 pr-11 text-[15px] outline-none shadow-soft focus:border-brand-400 focus:ring-4 focus:ring-brand-100 transition"
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            aria-label="Limpar busca"
            className="absolute right-3 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {LIBRARY_TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition cursor-pointer ${
              tab === t.value ? "bg-brand-600 text-white shadow-soft" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label}
            <span className={`ml-1.5 text-xs ${tab === t.value ? "text-white/80" : "text-slate-400"}`}>{counts[t.value] ?? 0}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-slate-500">
          <Spinner /> Carregando materiais…
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon={<Layers className="size-8" />} title="Nada por aqui" text={emptyText} />
      ) : (
        <div className={`grid gap-4 ${gridClass}`}>
          {shown.map((m) => (
            <MaterialCard
              key={m.id ?? m.name}
              m={m}
              selected={m.id != null && m.id === selectedId}
              onClick={() => onSelect(m)}
              onToggleFavorite={() => onToggleFavorite(m)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
