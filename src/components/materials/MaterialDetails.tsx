// Painel de detalhes de um material: informações, avisos honestos e ações.

import { useState, type ReactNode } from "react";
import { Copy, Pencil, Star, Trash2 } from "lucide-react";
import type { Material } from "../../types";
import { Button, Notice } from "../ui";
import { MaterialBadges, MaterialIcon } from "./MaterialCard";
import { HONEST_NOTICE, formatGrammage, formatThickness } from "./materialUtils";

export function MaterialNotices({ m }: { m: Material }) {
  return (
    <div className="flex flex-col gap-2.5">
      <Notice kind="info">{HONEST_NOTICE}</Notice>
      {m.warnings.trim() && (
        <Notice kind="warning">
          <span className="font-semibold">Atenção com este material: </span>
          <span className="whitespace-pre-line">{m.warnings}</span>
        </Notice>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-4 py-2 border-b border-slate-100 last:border-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className={`text-right font-medium ${value ? "text-slate-800" : "text-slate-400"}`}>{value || "Não informado"}</dd>
    </div>
  );
}

export function MaterialDetails({
  m,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleFavorite,
  children,
  compact = false,
}: {
  m: Material;
  onEdit: () => void;
  onDuplicate: () => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onToggleFavorite: () => void;
  children?: ReactNode;
  /** esconde observações/linhas vazias (uso no assistente) */
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<"dup" | "del" | null>(null);
  const run = async (kind: "dup" | "del", fn: () => Promise<unknown>) => {
    setBusy(kind);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const rows: { label: string; value: string | null }[] = [
    { label: "Categoria", value: m.category },
    { label: "Gramatura", value: formatGrammage(m) },
    { label: "Espessura", value: formatThickness(m) },
    { label: "Acabamento", value: m.finish || null },
    { label: "Perfil no Silhouette Studio", value: m.cutProfile || null },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <MaterialIcon category={m.category} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold leading-snug">{m.name}</h2>
          <p className="text-sm text-slate-500">{m.builtin ? "Da biblioteca do programa" : "Cadastrado por você"}</p>
          <div className="mt-2">
            <MaterialBadges m={m} />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Pencil className="size-4" />} onClick={onEdit}>
          Editar
        </Button>
        <Button size="sm" icon={<Copy className="size-4" />} loading={busy === "dup"} onClick={() => run("dup", onDuplicate)}>
          Duplicar
        </Button>
        <Button
          size="sm"
          icon={<Star className={`size-4 ${m.favorite ? "fill-amber-400 text-amber-400" : ""}`} />}
          onClick={onToggleFavorite}
        >
          {m.favorite ? "Favorito" : "Favoritar"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-rose-600 hover:bg-rose-50"
          icon={<Trash2 className="size-4" />}
          loading={busy === "del"}
          onClick={() => run("del", onDelete)}
        >
          Excluir
        </Button>
      </div>

      <dl className="rounded-2xl border border-slate-100 bg-white px-4 py-1 text-[15px]">
        {rows.filter((r) => !compact || r.value).map((r) => (
          <InfoRow key={r.label} label={r.label} value={r.value} />
        ))}
      </dl>

      {m.notes.trim() && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700 mb-1">Observações</h4>
          <p className="text-[15px] text-slate-600 whitespace-pre-line">{m.notes}</p>
        </div>
      )}

      <MaterialNotices m={m} />

      {children}
    </div>
  );
}

