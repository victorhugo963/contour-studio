// Estado de interface da tela "Conferir adesivos" (não vai para o projeto salvo).

import { create } from "zustand";

/** original = só a arte; borda = arte + fundo branco; contornos = só linhas; final = prévia de impressão */
export type ViewMode = "original" | "borda" | "contornos" | "final";
export type EditorModal = null | { kind: "brush"; id: string } | { kind: "add" } | { kind: "sheet" };

interface EditorState {
  viewMode: ViewMode;
  setViewMode: (m: ViewMode) => void;
  /** adesivos com cálculo em andamento no backend */
  busy: Record<string, number>;
  setBusy: (id: string, on: boolean) => void;
  /** ação global em andamento (ex.: "layout", "border", "split") */
  globalBusy: string | null;
  setGlobalBusy: (v: string | null) => void;
  /** modo "Juntar com outro": id do primeiro adesivo */
  mergeSourceId: string | null;
  setMergeSource: (id: string | null) => void;
  modal: EditorModal;
  setModal: (m: EditorModal) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  viewMode: "borda",
  setViewMode: (viewMode) => set({ viewMode }),
  busy: {},
  setBusy: (id, on) => {
    const busy = { ...get().busy };
    if (on) busy[id] = (busy[id] ?? 0) + 1;
    else if (busy[id]) {
      busy[id] -= 1;
      if (busy[id] <= 0) delete busy[id];
    }
    set({ busy });
  },
  globalBusy: null,
  setGlobalBusy: (globalBusy) => set({ globalBusy }),
  mergeSourceId: null,
  setMergeSource: (mergeSourceId) => set({ mergeSourceId }),
  modal: null,
  setModal: (modal) => set({ modal }),
}));
