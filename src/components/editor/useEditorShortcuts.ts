// Atalhos de teclado da tela de revisão.

import { useKeyboard } from "../../hooks/useKeyboard";
import { useApp } from "../../stores/appStore";
import { useProject } from "../../stores/projectStore";
import { useEditor } from "./editorStore";
import { deleteMany, deleteSticker, duplicateSticker, multiStickers, selectAll, softCheckpoint } from "./actions";

export function useEditorShortcuts() {
  useKeyboard((e) => {
    if (useEditor.getState().modal || useApp.getState().confirmReq) return;
    const st = useProject.getState();
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (ctrl && key === "z" && !e.shiftKey) {
      e.preventDefault();
      st.undo();
      return;
    }
    if (ctrl && (key === "y" || (key === "z" && e.shiftKey))) {
      e.preventDefault();
      st.redo();
      return;
    }
    if (e.key === "Escape") {
      if (useEditor.getState().mergeSourceId) useEditor.getState().setMergeSource(null);
      else st.select(null);
      return;
    }

    if (ctrl && key === "a") {
      e.preventDefault();
      selectAll();
      return;
    }

    const group = multiStickers();
    if (group.length > 1) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        void deleteMany(group.map((g) => g.id));
        return;
      }
      const step = e.shiftKey ? 5 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const m = mv[e.key];
      if (m && !ctrl) {
        e.preventDefault();
        softCheckpoint("nudge-group");
        const ids = new Set(group.map((g) => g.id));
        st.update((p) => ({ ...p, stickers: p.stickers.map((x) => (ids.has(x.id) ? { ...x, x: x.x + m[0], y: x.y + m[1] } : x)) }));
      }
      return;
    }

    const id = st.selectedId;
    const s = id ? st.project?.stickers.find((x) => x.id === id) : undefined;
    if (!s) return;

    if (ctrl && key === "d") {
      e.preventDefault();
      void duplicateSticker(s.id);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void deleteSticker(s.id);
      return;
    }
    const step = e.shiftKey ? 5 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = moves[e.key];
    if (m && !ctrl) {
      e.preventDefault();
      softCheckpoint(`nudge-${s.id}`);
      st.updateSticker(s.id, { x: s.x + m[0], y: s.y + m[1] });
    }
  }, []);
}
