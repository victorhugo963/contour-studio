// Etapa 3 — Conferir adesivos: folha editável com lista, painel e ferramentas.

import { useDeferredValue, useEffect, useMemo } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, LayoutGrid } from "lucide-react";
import { Button } from "../../components/ui";
import { goToStep } from "../../hooks/useWizard";
import { layoutIssues } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import EditorToolbar from "../../components/editor/EditorToolbar";
import StickerList from "../../components/editor/StickerList";
import SheetCanvas from "../../components/editor/SheetCanvas";
import StickerPanel from "../../components/editor/StickerPanel";
import BrushEditorModal from "../../components/editor/BrushEditorModal";
import AddDrawingModal from "../../components/editor/AddDrawingModal";
import SheetSettingsModal from "../../components/editor/SheetSettingsModal";
import { useEditor } from "../../components/editor/editorStore";
import { fitSheet } from "../../components/editor/actions";
import { useEditorShortcuts } from "../../components/editor/useEditorShortcuts";

export default function Step3Review() {
  const project = useProject((s) => s.project);
  const modal = useEditor((s) => s.modal);
  const setModal = useEditor((s) => s.setModal);
  const mergeSourceId = useEditor((s) => s.mergeSourceId);
  const globalBusy = useEditor((s) => s.globalBusy);

  useEditorShortcuts();

  // sai do modo "juntar" ao trocar de etapa
  useEffect(() => () => useEditor.getState().setMergeSource(null), []);

  // fecha o editor de pincel se o adesivo sumir (ex.: desfazer)
  useEffect(() => {
    if (modal?.kind === "brush" && !project?.stickers.some((s) => s.id === modal.id)) setModal(null);
  }, [modal, project?.stickers, setModal]);

  const deferred = useDeferredValue(project);
  const issues = useMemo(
    () => (deferred ? layoutIssues(deferred) : { outside: new Set<string>(), overlapping: new Set<string>() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deferred?.stickers, deferred?.sheet, deferred?.baseMmPerPx],
  );
  const problems = useMemo(() => new Set([...issues.outside, ...issues.overlapping]), [issues]);

  if (!project) return null;
  const approved = project.stickers.filter((s) => s.approved).length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 bg-brand-50/60 px-5 py-2 text-sm text-brand-800 border-b border-brand-100">
        <span className="inline-block h-0.5 w-5 rounded bg-[#e6007e]" />
        Confira os adesivos. A linha rosa é onde a máquina vai cortar.
      </div>
      <EditorToolbar />

      <div className="flex min-h-0 flex-1">
        <StickerList problems={problems} />
        <div className="relative flex min-w-0 flex-1 flex-col">
          {problems.size > 0 && (
            <div className="flex items-center gap-3 border-b border-rose-100 bg-rose-50 px-4 py-2 text-sm text-rose-800">
              <AlertTriangle className="size-4 shrink-0" />
              <span className="flex-1">Alguns adesivos estão encostando um no outro, fora da área segura ou em cima das marcas de registro.</span>
              <Button
                size="sm"
                variant="secondary"
                icon={<LayoutGrid className="size-4" />}
                loading={globalBusy === "layout" || globalBusy === "fit" || globalBusy === "recompute" || globalBusy === "resize"}
                disabled={!!globalBusy}
                onClick={() => void fitSheet()}
              >
                Organizar automaticamente
              </Button>
            </div>
          )}
          {mergeSourceId && (
            <div className="flex items-center gap-3 border-b border-brand-100 bg-brand-50 px-4 py-2 text-sm text-brand-800">
              <span className="flex-1 font-medium">Clique no outro adesivo que você quer juntar com o selecionado.</span>
              <Button size="sm" variant="ghost" onClick={() => useEditor.getState().setMergeSource(null)}>
                Cancelar
              </Button>
            </div>
          )}
          <div className="min-h-0 flex-1">
            <SheetCanvas issues={issues} />
          </div>
        </div>
        <StickerPanel />
      </div>

      <footer className="flex items-center gap-3 border-t border-slate-200/70 bg-white px-5 py-3">
        <Button size="lg" variant="ghost" icon={<ArrowLeft className="size-5" />} onClick={() => goToStep(2)}>
          Voltar
        </Button>
        <p className="flex-1 text-center text-sm text-slate-500">
          {approved === 0
            ? "Marque pelo menos um adesivo com “Usar este adesivo” para continuar."
            : approved === 1
              ? "1 adesivo será preparado para corte."
              : `${approved} adesivos serão preparados para corte.`}
        </p>
        <Button size="lg" variant="primary" disabled={approved === 0 || !!globalBusy} onClick={() => goToStep(4)}>
          Continuar <ArrowRight className="size-5" />
        </Button>
      </footer>

      {modal?.kind === "brush" && <BrushEditorModal stickerId={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === "add" && <AddDrawingModal onClose={() => setModal(null)} />}
      {modal?.kind === "sheet" && <SheetSettingsModal onClose={() => setModal(null)} />}
    </div>
  );
}
