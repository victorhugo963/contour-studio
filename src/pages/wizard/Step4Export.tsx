import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, FileDown, FolderOpen, Layers, Scissors, Sticker as StickerIcon, StickyNote } from "lucide-react";
import { Button, Card, Notice, Segmented } from "../../components/ui";
import { api } from "../../services/api";
import { useApp, showError } from "../../stores/appStore";
import { useProject } from "../../stores/projectStore";
import { goToStep, startNewProject } from "../../hooks/useWizard";
import { ExportDone } from "../../components/export/ExportDone";
import { CalibrationNotice } from "../../components/export/CalibrationNotice";
import { sheetLabel } from "../../components/export/format";
import type { ExportResult, Material, Project } from "../../types";

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 py-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-500">{label}</p>
        <div className="mt-0.5 text-[17px] font-semibold">{children}</div>
      </div>
    </div>
  );
}

function useMaterialName(materialId: number | null) {
  const [materials, setMaterials] = useState<Material[] | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .listMaterials()
      .then((m) => alive && setMaterials(m))
      .catch((e) => {
        if (alive) setMaterials([]);
        showError(e);
      });
    return () => {
      alive = false;
    };
  }, []);
  if (materialId == null) return { loading: false, name: null as string | null };
  if (!materials) return { loading: true, name: null };
  return { loading: false, name: materials.find((m) => m.id === materialId)?.name ?? null };
}

function useLayoutWarnings(project: Project) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let alive = true;
    setChecking(true);
    const t = setTimeout(() => {
      api
        .checkLayout(project)
        .then((w) => alive && setWarnings(w))
        .catch((e) => alive && showError(e))
        .finally(() => alive && setChecking(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // só refaz a checagem quando algo que afeta a folha muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.stickers, project.sheet]);
  return { warnings, checking };
}

export default function Step4Export() {
  const project = useProject((s) => s.project);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [starting, setStarting] = useState(false);

  const newSheet = async () => {
    setStarting(true);
    try {
      await startNewProject();
    } catch (e) {
      showError(e);
      setStarting(false);
    }
  };

  if (!project) return null;

  if (result) {
    return (
      <ExportDone
        result={result}
        starting={starting}
        onBack={() => {
          setResult(null);
          goToStep(3);
        }}
        onNew={newSheet}
      />
    );
  }
  return <ExportSummary project={project} onDone={setResult} />;
}

function ExportSummary({ project, onDone }: { project: Project; onDone: (r: ExportResult) => void }) {
  const update = useProject((s) => s.update);
  const [exporting, setExporting] = useState(false);
  const [openingLast, setOpeningLast] = useState(false);
  const material = useMaterialName(project.materialId);
  const { warnings, checking } = useLayoutWarnings(project);
  const approved = project.stickers.filter((s) => s.approved).length;
  const cutType = project.cutType === "die" ? "die" : "kiss";

  const doExport = async () => {
    setExporting(true);
    try {
      // garante que o que está na tela foi salvo antes de gerar os arquivos
      await useProject.getState().saveNow();
      const current = useProject.getState().project ?? project;
      const r = await api.exportProject(current);
      update((p) => ({ ...p, lastExport: r.folder }));
      useApp.getState().toast("Arquivos prontos!", "success");
      onDone(r);
    } catch (e) {
      showError(e);
    } finally {
      setExporting(false);
    }
  };

  const openLast = async () => {
    if (!project.lastExport) return;
    setOpeningLast(true);
    try {
      await api.openFolder(project.lastExport);
    } catch (e) {
      showError(e);
    } finally {
      setOpeningLast(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-8 py-10 flex flex-col gap-6 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold tracking-tight font-[var(--font-display)]">Preparar arquivos</h1>
        <p className="mt-1 text-slate-500">Confira se está tudo certo. Depois é só clicar no botão roxo.</p>
      </div>

      <Card className="px-7 py-3 divide-y divide-slate-100">
        <Row icon={<StickerIcon className="size-5" />} label="Adesivos na folha">
          {approved === 0 ? (
            <span className="text-amber-700">Nenhum adesivo aprovado</span>
          ) : approved === 1 ? (
            "1 adesivo"
          ) : (
            `${approved} adesivos`
          )}
        </Row>
        <Row icon={<StickyNote className="size-5" />} label="Folha">
          {sheetLabel(project.sheet.format, project.sheet.widthMm, project.sheet.heightMm)}
        </Row>
        <Row icon={<Layers className="size-5" />} label="Material">
          {material.loading ? (
            <span className="text-slate-400">Carregando…</span>
          ) : material.name ? (
            material.name
          ) : (
            <span className="flex flex-wrap items-center gap-3">
              <span className="text-amber-700">Nenhum material escolhido</span>
              <Button variant="soft" size="sm" onClick={() => goToStep(2)}>
                Escolher material
              </Button>
            </span>
          )}
        </Row>
        <Row icon={<Scissors className="size-5" />} label="Tipo de corte">
          <div className="mt-1.5 flex flex-col gap-2">
            <Segmented
              size="lg"
              value={cutType}
              onChange={(v) => update((p) => ({ ...p, cutType: v }), { history: true })}
              options={[
                { value: "kiss", label: "Meio-corte", hint: "Corta só o adesivo; o papel de trás fica inteiro" },
                { value: "die", label: "Corte completo", hint: "Corta o adesivo e o papel de trás" },
              ]}
            />
            <p className="text-sm font-normal text-slate-500">
              {cutType === "kiss"
                ? "Corta só o adesivo. A folha fica inteira, boa para cartelas."
                : "Corta o adesivo e o papel de trás. Cada adesivo sai soltinho."}
            </p>
          </div>
        </Row>
      </Card>

      {approved === 0 && (
        <Notice kind="warning">
          Nenhum adesivo foi aprovado ainda. Volte e marque os adesivos que você quer na folha.
          <div className="mt-2">
            <Button size="sm" onClick={() => goToStep(3)} icon={<ArrowLeft className="size-4" />}>
              Voltar e ajustar
            </Button>
          </div>
        </Notice>
      )}

      {!checking && warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          {warnings.map((w, i) => (
            <Notice key={i} kind="warning">{w}</Notice>
          ))}
          <div>
            <Button onClick={() => goToStep(3)} icon={<ArrowLeft className="size-4" />}>
              Voltar e ajustar
            </Button>
          </div>
        </div>
      )}

      <Button
        variant="primary"
        size="xl"
        loading={exporting}
        disabled={approved === 0}
        onClick={doExport}
        icon={<FileDown className="size-6" />}
        className="w-full"
      >
        {exporting ? "Preparando seus arquivos…" : "Preparar meus arquivos"}
      </Button>

      {project.lastExport && !exporting && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-500">
          Você já preparou arquivos deste projeto antes.
          <Button variant="ghost" size="sm" loading={openingLast} onClick={openLast} icon={<FolderOpen className="size-4" />}>
            Abrir pasta anterior
          </Button>
        </div>
      )}

      <CalibrationNotice />

      <div>
        <Button onClick={() => goToStep(3)} icon={<ArrowLeft className="size-4" />}>
          Voltar para os adesivos
        </Button>
      </div>
    </div>
  );
}
