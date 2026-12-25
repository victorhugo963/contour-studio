import { create } from "zustand";

export type Page = "home" | "wizard" | "projects" | "materials" | "help" | "settings";

export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  text: string;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

interface AppState {
  page: Page;
  go: (page: Page) => void;
  toasts: Toast[];
  toast: (text: string, kind?: Toast["kind"]) => void;
  dismissToast: (id: number) => void;
  confirmReq: ConfirmRequest | null;
  /** Abre um diálogo de confirmação e resolve com true/false. */
  confirm: (opts: { title: string; message: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  closeConfirm: (ok: boolean) => void;
}

let nextId = 1;

export const useApp = create<AppState>((set, get) => ({
  page: "home",
  go: (page) => set({ page }),
  toasts: [],
  toast: (text, kind = "info") => {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, kind, text }] });
    setTimeout(() => get().dismissToast(id), kind === "error" ? 7000 : 3800);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  confirmReq: null,
  confirm: ({ title, message, confirmLabel = "Confirmar", danger = false }) =>
    new Promise<boolean>((resolve) => set({ confirmReq: { title, message, confirmLabel, danger, resolve } })),
  closeConfirm: (ok) => {
    const r = get().confirmReq;
    set({ confirmReq: null });
    r?.resolve(ok);
  },
}));

/** Atalho para mostrar erros vindos do backend. */
export function showError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  useApp.getState().toast(msg, "error");
}
