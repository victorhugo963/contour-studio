// ETAPA 2 do assistente: escolher o papel (material) e o tipo de corte.

import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, FlaskConical, MousePointerClick, Plus, Scissors } from "lucide-react";
import { Button, Card, Notice, Spinner } from "../../components/ui";
import { MaterialLibrary } from "../../components/materials/MaterialLibrary";
import { MaterialDetails } from "../../components/materials/MaterialDetails";
import { MaterialFormModal } from "../../components/materials/MaterialFormModal";
import { useMaterialTests, useMaterials } from "../../components/materials/useMaterials";
import { TESTS_DISCLAIMER, formatDate, testSettingsSummary } from "../../components/materials/materialUtils";
import { TestResultBadge } from "../../components/materials/MaterialTestsPanel";
import { goToStep } from "../../hooks/useWizard";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";
import { useProject } from "../../stores/projectStore";
import type { Material } from "../../types";

function selectMaterial(id: number | null) {
  useProject.getState().update((p) => ({ ...p, materialId: id }), { history: true });
}

function setCutType(cutType: "kiss" | "die") {
  useProject.getState().update((p) => ({ ...p, cutType }), { history: true });
}

function LatestTest({ materialId }: { materialId: number }) {
  const { tests, loading } = useMaterialTests(materialId);
  const last = tests[0];
  return (
    <section className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-slate-800">
        <FlaskConical className="size-5 text-emerald-600" /> Seu último teste de corte
      </h3>
      {loading && !last ? (
        <div className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          <Spinner className="size-4" /> Procurando seus testes…
        </div>
      ) : !last ? (
        <p className="mt-2 text-sm text-slate-600">
          Você ainda não anotou testes para este papel. Faça um teste de corte antes de cortar a folha toda e anote o
          resultado em "Meus materiais".
        </p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <TestResultBadge result={last.result} />
            <span className="text-sm text-slate-500">{formatDate(last.date)}</span>
          </div>
          {testSettingsSummary(last).length > 0 ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[15px]">
              {testSettingsSummary(last).map((s) => (
                <div key={s.label} className="flex gap-1.5">
                  <dt className="text-slate-500">{s.label}:</dt>
                  <dd className="font-semibold text-slate-800">{s.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Sem ajustes anotados neste teste.</p>
          )}
          {last.notes && <p className="text-sm text-slate-600 whitespace-pre-line">{last.notes}</p>}
          <p className="text-xs text-slate-500">{TESTS_DISCLAIMER}</p>
        </div>
      )}
    </section>
  );
}

function CutTypeCard({
  active,
  title,
  text,
  onClick,
  illustration,
}: {
  active: boolean;
  title: string;
  text: string;
  onClick: () => void;
  illustration: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-4 rounded-3xl border-2 bg-white p-5 text-left transition cursor-pointer ${
        active ? "border-brand-500 ring-4 ring-brand-100 shadow-lift" : "border-slate-100 shadow-soft hover:border-slate-200 hover:shadow-lift"
      }`}
    >
      <div className={`flex size-16 shrink-0 items-center justify-center rounded-2xl ${active ? "bg-brand-100" : "bg-slate-50"}`}>
        {illustration}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={`flex size-5 items-center justify-center rounded-full border-2 ${active ? "border-brand-600" : "border-slate-300"}`}
          >
            {active && <span className="size-2.5 rounded-full bg-brand-600" />}
          </span>
          <h3 className="text-lg font-semibold">{title}</h3>
        </div>
        <p className="mt-1 text-[15px] leading-snug text-slate-600">{text}</p>
      </div>
    </button>
  );
}

/** Desenho simples: folha de trás + adesivo; linha tracejada mostra até onde a lâmina vai. */
function CutIllustration({ kind }: { kind: "kiss" | "die" }) {
  return (
    <svg viewBox="0 0 48 48" className="size-11" aria-hidden>
      <rect x="6" y="8" width="36" height="32" rx="5" fill="#e2e8f0" />
      <rect x="13" y="15" width="22" height="18" rx="5" fill="#a78bfa" />
      {kind === "kiss" ? (
        <rect x="13" y="15" width="22" height="18" rx="5" fill="none" stroke="#6d28d9" strokeWidth="2" strokeDasharray="3 2" />
      ) : (
        <rect x="6" y="8" width="36" height="32" rx="5" fill="none" stroke="#6d28d9" strokeWidth="2" strokeDasharray="3 2" />
      )}
    </svg>
  );
}

export default function Step2Material() {
  const project = useProject((s) => s.project);
  const { materials, loading, toggleFavorite, duplicate, remove, save } = useMaterials();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [continuing, setContinuing] = useState(false);

  if (!project) return null;

  const selected = materials.find((m) => m.id === project.materialId) ?? null;
  const cutType = project.cutType === "die" ? "die" : "kiss";

  const onContinue = async () => {
    setContinuing(true);
    try {
      if (selected?.id != null) await api.markMaterialUsed(selected.id);
    } catch (e) {
      // não impede de seguir: só não fica marcado como recente
      showError(e);
    } finally {
      setContinuing(false);
    }
    goToStep(3);
  };

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-8 px-8 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight font-[var(--font-display)]">Em qual papel você vai imprimir?</h1>
            <p className="mt-1 text-slate-500">
              Clique no papel que você vai usar. Assim o programa mostra os cuidados e as suas anotações de corte.
            </p>
          </div>
          <Button
            variant="soft"
            size="lg"
            icon={<Plus className="size-5" />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            Cadastrar novo material
          </Button>
        </div>

        <div className="flex items-start gap-6">
          <div className="min-w-0 flex-1">
            <MaterialLibrary
              materials={materials}
              loading={loading}
              selectedId={selected?.id ?? null}
              onSelect={(m) => m.id !== selected?.id && selectMaterial(m.id)}
              onToggleFavorite={toggleFavorite}
            />
          </div>

          <aside className="sticky top-6 w-[400px] shrink-0">
            {selected ? (
              <Card className="max-h-[calc(100vh-14rem)] overflow-auto p-6">
                <p className="mb-3 text-sm font-semibold uppercase tracking-wide text-brand-600">Papel escolhido</p>
                <MaterialDetails
                  m={selected}
                  compact
                  onEdit={() => {
                    setEditing(selected);
                    setFormOpen(true);
                  }}
                  onDuplicate={async () => {
                    const copy = await duplicate(selected);
                    if (copy?.id != null) selectMaterial(copy.id);
                  }}
                  onDelete={async () => {
                    if (await remove(selected)) selectMaterial(null);
                  }}
                  onToggleFavorite={() => void toggleFavorite(selected)}
                >
                  {selected.id != null && <LatestTest key={selected.id} materialId={selected.id} />}
                </MaterialDetails>
              </Card>
            ) : (
              <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <div className="flex size-14 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
                  {loading ? <Spinner /> : <MousePointerClick className="size-7" />}
                </div>
                <h3 className="text-lg font-semibold">Nenhum papel escolhido</h3>
                <p className="text-slate-500">
                  Clique em um cartão ao lado. Se o seu papel não estiver na lista, use "Cadastrar novo material".
                </p>
              </Card>
            )}
          </aside>
        </div>

        <section className="flex flex-col gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-semibold">
              <Scissors className="size-6 text-brand-600" /> Como vai ser o corte?
            </h2>
            <p className="mt-1 text-slate-500">
              Isso só muda as orientações dos próximos passos. A profundidade da lâmina você ajusta no Silhouette Studio.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <CutTypeCard
              active={cutType === "kiss"}
              onClick={() => setCutType("kiss")}
              title="Meio-corte"
              text="Corta só o adesivo, o papel de trás fica inteiro (ideal para cartelas)."
              illustration={<CutIllustration kind="kiss" />}
            />
            <CutTypeCard
              active={cutType === "die"}
              onClick={() => setCutType("die")}
              title="Corte completo"
              text="Corta o adesivo e o papel de trás (adesivos soltos)."
              illustration={<CutIllustration kind="die" />}
            />
          </div>
        </section>
      </div>

      <footer className="sticky bottom-0 z-10 border-t border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1400px] items-center gap-4 px-8 py-4">
          <Button size="lg" icon={<ArrowLeft className="size-5" />} onClick={() => goToStep(1)}>
            Voltar
          </Button>
          <div className="flex-1">
            {!selected && !loading && (
              <div className="mx-auto max-w-xl">
                <Notice>
                  Você pode continuar sem escolher o papel, mas escolher ajuda a lembrar dos cuidados e dos seus testes.
                </Notice>
              </div>
            )}
          </div>
          <Button variant="primary" size="xl" loading={continuing} onClick={onContinue}>
            Continuar
            <ArrowRight className="size-5" />
          </Button>
        </div>
      </footer>

      <MaterialFormModal
        open={formOpen}
        initial={editing}
        onClose={() => setFormOpen(false)}
        onSave={async (m) => {
          const saved = await save(m);
          // um material recém-cadastrado já fica escolhido
          if (!editing && saved.id != null) {
            selectMaterial(saved.id);
            useApp.getState().toast(`"${saved.name}" foi escolhido para este projeto.`, "info");
          }
          return saved;
        }}
      />
    </div>
  );
}
