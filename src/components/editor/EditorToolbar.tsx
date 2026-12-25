// Barra de ferramentas da tela "Conferir adesivos".

import { LayoutGrid, Plus, Redo2, Settings2, Undo2 } from "lucide-react";
import { Button, IconButton, Segmented } from "../ui";
import { useProject } from "../../stores/projectStore";
import { useEditor, type ViewMode } from "./editorStore";
import { fitSheet, setBorderPreset } from "./actions";

type PresetKey = "fina" | "media" | "grossa";

export default function EditorToolbar() {
  const preset = useProject((s) => s.project?.borderPreset ?? "media");
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);
  const hasStickers = useProject((s) => (s.project?.stickers.length ?? 0) > 0);
  const viewMode = useEditor((s) => s.viewMode);
  const setViewMode = useEditor((s) => s.setViewMode);
  const globalBusy = useEditor((s) => s.globalBusy);
  const setModal = useEditor((s) => s.setModal);

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200/70 bg-white px-4 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-600">Borda</span>
        <Segmented<string>
          value={preset}
          onChange={(v) => !globalBusy && v !== preset && void setBorderPreset(v as PresetKey)}
          options={[
            { value: "fina", label: "Fina", hint: "Borda branca fina" },
            { value: "media", label: "Média", hint: "Borda branca média (recomendado)" },
            { value: "grossa", label: "Grossa", hint: "Borda branca grossa" },
          ]}
        />
        {preset === "personalizada" && <span className="text-xs font-medium text-slate-500">Personalizada</span>}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-600">Ver</span>
        <Segmented<ViewMode>
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: "original", label: "Original", hint: "Só o desenho, sem a borda branca" },
            { value: "borda", label: "Com borda", hint: "Desenho com a borda branca" },
            { value: "contornos", label: "Só contornos", hint: "Só as linhas que a máquina vai cortar" },
            { value: "final", label: "Arte final", hint: "Como vai sair na impressora" },
          ]}
        />
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <IconButton label="Desfazer (Ctrl+Z)" disabled={!canUndo} onClick={() => useProject.getState().undo()}>
          <Undo2 className="size-5" />
        </IconButton>
        <IconButton label="Refazer (Ctrl+Y)" disabled={!canRedo} onClick={() => useProject.getState().redo()}>
          <Redo2 className="size-5" />
        </IconButton>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <Button
          size="sm"
          variant="soft"
          icon={<LayoutGrid className="size-4" />}
          loading={globalBusy === "layout" || globalBusy === "fit" || globalBusy === "recompute" || globalBusy === "resize"}
          disabled={!hasStickers || !!globalBusy}
          onClick={() => void fitSheet()}
        >
          Organizar automaticamente
        </Button>
        <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setModal({ kind: "add" })}>
          Adicionar desenho
        </Button>
        <Button size="sm" variant="ghost" icon={<Settings2 className="size-4" />} onClick={() => setModal({ kind: "sheet" })}>
          Mais opções
        </Button>
      </div>
    </div>
  );
}
