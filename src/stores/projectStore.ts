// Projeto aberto + desfazer/refazer + salvamento automático.

import { create } from "zustand";
import { api } from "../services/api";
import type { Project, Sticker } from "../types";
import { showError } from "./appStore";

const HISTORY_LIMIT = 60;
const AUTOSAVE_MS = 800;

type SaveState = "saved" | "pending" | "saving" | "error";

interface ProjectState {
  project: Project | null;
  past: Project[];
  future: Project[];
  saveState: SaveState;
  selectedId: string | null;
  /** seleção de vários adesivos (2 ou mais); vazio quando há só um ou nenhum */
  multiIds: string[];
  /** mensagens da última detecção automática */
  notes: string[];
  /** true enquanto a detecção roda em segundo plano */
  analyzing: boolean;

  open: (p: Project) => void;
  close: () => Promise<void>;
  /** Substitui o projeto. history=true cria ponto de desfazer. */
  set: (p: Project, opts?: { history?: boolean }) => void;
  update: (fn: (p: Project) => Project, opts?: { history?: boolean }) => void;
  updateSticker: (id: string, patch: Partial<Sticker>, opts?: { history?: boolean }) => void;
  replaceSticker: (s: Sticker, opts?: { history?: boolean }) => void;
  /** Cria um ponto de desfazer com o estado atual (antes de uma sequência de mudanças sem histórico, ex.: arrastar). */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  /** Liga/desliga um adesivo na seleção de vários (Ctrl+clique). */
  toggleMulti: (id: string) => void;
  /** Seleciona vários de uma vez (1 id vira seleção simples). */
  setMulti: (ids: string[]) => void;
  setNotes: (n: string[]) => void;
  setAnalyzing: (v: boolean) => void;
  saveNow: () => Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | null = null;

export const useProject = create<ProjectState>((set, get) => {
  const scheduleSave = () => {
    set({ saveState: "pending" });
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void get().saveNow(), AUTOSAVE_MS);
  };
  const pushHistory = (prev: Project) => {
    const past = [...get().past, prev];
    if (past.length > HISTORY_LIMIT) past.shift();
    return past;
  };

  return {
    project: null,
    past: [],
    future: [],
    saveState: "saved",
    selectedId: null,
    multiIds: [],
    notes: [],
    analyzing: false,

    open: (p) => set({ project: p, past: [], future: [], saveState: "saved", selectedId: null, multiIds: [], notes: [] }),
    close: async () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        await get().saveNow();
      }
      set({ project: null, past: [], future: [], selectedId: null, multiIds: [], notes: [] });
      api.releaseCache().catch(() => {});
    },
    set: (p, opts) => {
      const prev = get().project;
      set({
        project: p,
        past: opts?.history && prev ? pushHistory(prev) : get().past,
        future: opts?.history ? [] : get().future,
      });
      scheduleSave();
    },
    update: (fn, opts) => {
      const p = get().project;
      if (!p) return;
      get().set(fn(p), opts);
    },
    updateSticker: (id, patch, opts) =>
      get().update((p) => ({ ...p, stickers: p.stickers.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), opts),
    replaceSticker: (st, opts) =>
      get().update((p) => ({ ...p, stickers: p.stickers.map((s) => (s.id === st.id ? st : s)) }), opts),
    checkpoint: () => {
      const p = get().project;
      if (p) set({ past: pushHistory(p), future: [] });
    },
    undo: () => {
      const { past, project, future } = get();
      if (!past.length || !project) return;
      const prev = past[past.length - 1];
      set({ project: prev, past: past.slice(0, -1), future: [project, ...future] });
      scheduleSave();
    },
    redo: () => {
      const { past, project, future } = get();
      if (!future.length || !project) return;
      const next = future[0];
      set({ project: next, past: [...past, project], future: future.slice(1) });
      scheduleSave();
    },
    select: (id) => set({ selectedId: id, multiIds: [] }),
    toggleMulti: (id) => {
      const { multiIds, selectedId } = get();
      const base = multiIds.length ? multiIds : selectedId ? [selectedId] : [];
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      get().setMulti(next);
    },
    setMulti: (ids) => {
      const uniq = [...new Set(ids)];
      if (uniq.length <= 1) set({ selectedId: uniq[0] ?? null, multiIds: [] });
      else set({ selectedId: null, multiIds: uniq });
    },
    setNotes: (n) => set({ notes: n }),
    setAnalyzing: (v) => set({ analyzing: v }),
    saveNow: async () => {
      const p = get().project;
      if (!p) return;
      set({ saveState: "saving" });
      try {
        await api.saveProject(p);
        // pode ter mudado enquanto salvava
        if (get().project === p) set({ saveState: "saved" });
      } catch (e) {
        set({ saveState: "error" });
        showError(e);
      }
    },
  };
});
