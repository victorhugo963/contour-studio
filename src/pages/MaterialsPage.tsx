// "Meus materiais": biblioteca completa com cadastro, edição e testes de corte.

import { useState } from "react";
import { MousePointerClick, Plus } from "lucide-react";
import { Button, Card } from "../components/ui";
import { MaterialLibrary } from "../components/materials/MaterialLibrary";
import { MaterialDetails } from "../components/materials/MaterialDetails";
import { MaterialFormModal } from "../components/materials/MaterialFormModal";
import { MaterialTestsPanel } from "../components/materials/MaterialTestsPanel";
import { useMaterials } from "../components/materials/useMaterials";
import type { Material } from "../types";

export default function MaterialsPage() {
  const { materials, loading, reload, toggleFavorite, duplicate, remove, save } = useMaterials();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);

  const selected = materials.find((m) => m.id === selectedId) ?? null;

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight font-[var(--font-display)]">Meus materiais</h1>
          <p className="mt-1 text-slate-500">
            Os papéis que você usa para imprimir e cortar. Anote seus testes de corte para lembrar o que funcionou.
          </p>
        </div>
        <Button variant="primary" size="lg" icon={<Plus className="size-5" />} onClick={openNew}>
          Cadastrar material
        </Button>
      </div>

      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1">
          <MaterialLibrary
            materials={materials}
            loading={loading}
            selectedId={selectedId}
            onSelect={(m) => setSelectedId(m.id)}
            onToggleFavorite={toggleFavorite}
          />
        </div>

        <aside className="sticky top-6 w-[420px] shrink-0">
          {selected ? (
            <Card className="max-h-[calc(100vh-9rem)] overflow-auto p-6">
              <MaterialDetails
                m={selected}
                onEdit={() => {
                  setEditing(selected);
                  setFormOpen(true);
                }}
                onDuplicate={async () => {
                  const copy = await duplicate(selected);
                  if (copy?.id != null) setSelectedId(copy.id);
                }}
                onDelete={async () => {
                  if (await remove(selected)) setSelectedId(null);
                }}
                onToggleFavorite={() => void toggleFavorite(selected)}
              >
                {selected.id != null && (
                  <MaterialTestsPanel key={selected.id} materialId={selected.id} onChanged={() => void reload()} />
                )}
              </MaterialDetails>
            </Card>
          ) : (
            <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <div className="flex size-14 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
                <MousePointerClick className="size-7" />
              </div>
              <h3 className="text-lg font-semibold">Escolha um material</h3>
              <p className="text-slate-500">
                Clique em um cartão para ver os detalhes, os avisos e os seus testes de corte.
              </p>
            </Card>
          )}
        </aside>
      </div>

      <MaterialFormModal
        open={formOpen}
        initial={editing}
        onClose={() => setFormOpen(false)}
        onSave={async (m) => {
          const saved = await save(m);
          if (saved.id != null) setSelectedId(saved.id);
          return saved;
        }}
      />
    </div>
  );
}
