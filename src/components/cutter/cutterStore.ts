// Estado do corte direto: máquina encontrada, ajustes e andamento do corte.

import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api } from "../../services/api";
import type { CutProgress, CutSettings, CutterDevice, CutterInfo, Project } from "../../types";

export const DEFAULT_CUT: CutSettings = { speed: 5, force: 10, depth: 2, passes: 1, toolholder: 1 };

interface CutterState {
  searching: boolean;
  devices: CutterDevice[];
  device: CutterDevice | null;
  info: CutterInfo | null;
  infoError: string | null;
  settings: CutSettings;
  running: null | "corte" | "teste";
  progress: CutProgress | null;
  result: null | { ok: boolean; message: string };
}

export const useCutter = create<CutterState>(() => ({
  searching: false,
  devices: [],
  device: null,
  info: null,
  infoError: null,
  settings: DEFAULT_CUT,
  running: null,
  progress: null,
  result: null,
}));

const S = () => useCutter.getState();
let listening = false;
let loaded = false;

async function ensureSetup() {
  if (!listening) {
    listening = true;
    await listen<CutProgress>("cutter-progress", (e) => useCutter.setState({ progress: e.payload }));
  }
  if (!loaded) {
    loaded = true;
    try {
      const all = await api.getSettings();
      if (all.cutterSettings) useCutter.setState({ settings: { ...DEFAULT_CUT, ...JSON.parse(all.cutterSettings) } });
    } catch {
      /* usa os padrões */
    }
  }
}

export function setCutSettings(patch: Partial<CutSettings>) {
  const settings = { ...S().settings, ...patch };
  useCutter.setState({ settings });
  void api.setSetting("cutterSettings", JSON.stringify(settings)).catch(() => {});
}

/** Procura a Cameo no USB e, se achar, pergunta o estado dela. */
export async function findCutter() {
  await ensureSetup();
  if (S().searching || S().running) return;
  useCutter.setState({ searching: true, info: null, infoError: null });
  try {
    const devices = await api.cutterList();
    const device = devices.find((d) => d.supported && d.path) ?? devices[0] ?? null;
    useCutter.setState({ devices, device });
    if (device?.path && device.supported) {
      try {
        useCutter.setState({ info: await api.cutterInfo(device.path) });
      } catch (e) {
        useCutter.setState({ infoError: (e as Error).message });
      }
    }
  } catch (e) {
    useCutter.setState({ devices: [], device: null, infoError: (e as Error).message });
  } finally {
    useCutter.setState({ searching: false });
  }
}

async function run(kind: "corte" | "teste", fn: (path: string) => Promise<void>) {
  const d = S().device;
  if (!d?.path || S().running) return;
  useCutter.setState({ running: kind, progress: { stage: "conectando", message: "Conectando à máquina…", fraction: -1 }, result: null });
  try {
    await fn(d.path);
    useCutter.setState({
      result: { ok: true, message: kind === "teste" ? "Teste concluído! Confira o corte e ajuste se precisar." : "Corte concluído! Aperte o botão de descarregar da Cameo." },
    });
  } catch (e) {
    useCutter.setState({ result: { ok: false, message: (e as Error).message } });
  } finally {
    useCutter.setState({ running: null });
  }
}

export const startCut = (project: Project) => run("corte", (p) => api.cutterCut(p, project, S().settings, true));
export const startTestCut = () => run("teste", (p) => api.cutterTestCut(p, S().settings));
export const cancelCut = () => api.cutterCancel().catch(() => {});
