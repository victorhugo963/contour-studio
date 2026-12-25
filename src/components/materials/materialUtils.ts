// Utilidades compartilhadas da biblioteca de materiais (rótulos, cores, filtros).

import { FileText, Image, Layers, Sparkles, Sticker, type LucideIcon } from "lucide-react";
import { MATERIAL_CATEGORIES, type Material, type MaterialTest } from "../../types";

export const CUSTOM_CATEGORY = "Materiais personalizados";

export const HONEST_NOTICE =
  "A gramatura não define a espessura nem a configuração de corte. A compatibilidade com a Cameo 5 depende da espessura real, da lâmina e da base. Faça sempre um teste de corte.";

export const TESTS_DISCLAIMER =
  "Estas são as suas anotações pessoais, não são recomendações. Configure lâmina, força, velocidade e passadas no Silhouette Studio.";

export interface CategoryStyle {
  icon: LucideIcon;
  bg: string;
  fg: string;
  ring: string;
}

const STYLES: Record<string, CategoryStyle> = {
  "Papéis adesivos": { icon: Sticker, bg: "bg-violet-100", fg: "text-violet-600", ring: "from-violet-50 to-fuchsia-50" },
  "Papéis fotográficos": { icon: Image, bg: "bg-sky-100", fg: "text-sky-600", ring: "from-sky-50 to-cyan-50" },
  "Papéis comuns": { icon: FileText, bg: "bg-amber-100", fg: "text-amber-600", ring: "from-amber-50 to-orange-50" },
  "Materiais personalizados": { icon: Sparkles, bg: "bg-emerald-100", fg: "text-emerald-600", ring: "from-emerald-50 to-teal-50" },
};

export function categoryStyle(category: string): CategoryStyle {
  return STYLES[category] ?? { icon: Layers, bg: "bg-slate-100", fg: "text-slate-600", ring: "from-slate-50 to-slate-100" };
}

export type LibraryTab = "todos" | "favoritos" | "recentes" | (typeof MATERIAL_CATEGORIES)[number];

export const LIBRARY_TABS: { value: LibraryTab; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "favoritos", label: "Favoritos" },
  { value: "recentes", label: "Recentes" },
  ...MATERIAL_CATEGORIES.map((c) => ({ value: c as LibraryTab, label: c })),
];

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function filterMaterials(list: Material[], tab: LibraryTab, search: string): Material[] {
  let out: Material[];
  if (tab === "todos") out = list;
  else if (tab === "favoritos") out = list.filter((m) => m.favorite);
  else if (tab === "recentes")
    out = list
      .filter((m) => m.lastUsed)
      .sort((a, b) => (b.lastUsed ?? "").localeCompare(a.lastUsed ?? ""))
      .slice(0, 8);
  else out = list.filter((m) => m.category === tab);
  const q = normalize(search.trim());
  if (q) {
    out = out.filter((m) => normalize(`${m.name} ${m.finish} ${m.category} ${m.cutProfile} ${m.grammage ?? ""}`).includes(q));
  }
  return out;
}

export function formatNumber(n: number): string {
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function formatGrammage(m: Material): string | null {
  return m.grammage != null ? `${formatNumber(m.grammage)} g/m²` : null;
}

export function formatThickness(m: Material): string | null {
  return m.thicknessMm != null ? `${formatNumber(m.thicknessMm)} mm` : null;
}

export function formatDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export const RESULT_INFO: Record<string, { label: string; cls: string }> = {
  bom: { label: "Bom", cls: "bg-emerald-100 text-emerald-700" },
  ajustar: { label: "Precisa ajustar", cls: "bg-amber-100 text-amber-800" },
  ruim: { label: "Ruim", cls: "bg-rose-100 text-rose-700" },
};

export function resultInfo(r: string) {
  return RESULT_INFO[r] ?? { label: r || "Sem resultado", cls: "bg-slate-100 text-slate-600" };
}

/** Texto curto com os ajustes anotados num teste (ex.: "Lâmina 3 · Força 20 · ..."). */
export function testSettingsSummary(t: MaterialTest): { label: string; value: string }[] {
  const items: { label: string; value: string }[] = [];
  if (t.blade) items.push({ label: "Lâmina", value: t.blade });
  if (t.force != null) items.push({ label: "Força", value: formatNumber(t.force) });
  if (t.speed != null) items.push({ label: "Velocidade", value: formatNumber(t.speed) });
  if (t.passes != null) items.push({ label: "Passadas", value: formatNumber(t.passes) });
  return items;
}

export function emptyMaterial(category: string = CUSTOM_CATEGORY): Material {
  return {
    id: null,
    name: "",
    category,
    grammage: null,
    thicknessMm: null,
    finish: "",
    notes: "",
    cutProfile: "",
    warnings: "",
    builtin: false,
    favorite: false,
    lastUsed: null,
    testCount: 0,
  };
}
