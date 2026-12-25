// Estado do corte direto: máquina, papel escolhido, ajustes (salvos por papel),
// posição do próximo teste de corte e andamento.

import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api } from "../../services/api";
import type { CutProgress, CutSettings, CutterDevice, CutterInfo, Material, Project } from "../../types";

export const DEFAULT_CUT: CutSettings = { speed: 5, force: 10, depth: 2, passes: 1, toolholder: 1 };
/** testes por linha (igual ao programa: TEST_COLS) */
export const TEST_COLS = 8;

/** O que fica gravado no ajuste "cutterSettings". */
interface Saved {
  last: CutSettings;
  byMaterial: Record<string, CutSettings>;
  materialId: number | null;
  testSlot: number;
}

interface CutterState {
  searching: boolean;
  devices: CutterDevice[];
  device: CutterDevice | null;
  info: CutterInfo | null;
  infoError: string | null;
  settings: CutSettings;
  materials: Material[];
  materialId: number | null;
  /** true = os ajustes atuais vieram do que foi salvo para este papel */
  savedForMaterial: boolean;
  testSlot: number;
  running: null | "corte" | "teste";
  progress: CutProgress | null;
  result: null | { ok: boolean; message: string; kind: "corte" | "teste" };
}

export const useCutter = create<CutterState>(() => ({
  searching: false,
  devices: [],
  device: null,
  info: null,
  infoError: null,
  settings: DEFAULT_CUT,
  materials: [],
  materialId: null,
  savedForMaterial: false,
  testSlot: 0,
  running: null,
  progress: null,
  result: null,
}));

const S = () => useCutter.getState();
let listening = false;
let saved: Saved = { last: DEFAULT_CUT, byMaterial: {}, materialId: null, testSlot: 0 };
let loading: Promise<void> | null = null;

function persist() {
  void api.setSetting("cutterSettings", JSON.stringify(saved)).catch(() => {});
}

export function ensureSetup(): Promise<void> {
  if (!listening) {
    listening = true;
    void listen<CutProgress>("cutter-progress", (e) => useCutter.setState({ progress: e.payload }));
  }
  if (!loading) {
    loading = (async () => {
      try {
        const all = await api.getSettings();
        if (all.cutterSettings) {
          const v = JSON.parse(all.cutterSettings);
          // formato antigo: só os ajustes
          saved = "speed" in v ? { ...saved, last: { ...DEFAULT_CUT, ...v } } : { ...saved, ...v };
        }
      } catch {
        /* usa os padrões */
      }
      let materials: Material[] = [];
      try {
        materials = await api.listMaterials();
      } catch {
        /* sem lista */
      }
      useCutter.setState({ materials, settings: saved.last, testSlot: saved.testSlot ?? 0 });
      if (saved.materialId != null) await chooseMaterial(saved.materialId, { keepIfNone: true });
    })();
  }
  return loading;
}

/** Escolhe o papel: carrega os ajustes salvos para ele (ou do último teste bom anotado). */
export async function chooseMaterial(id: number | null, opts: { keepIfNone?: boolean } = {}) {
  saved.materialId = id;
  persist();
  if (id == null) {
    useCutter.setState({ materialId: null, savedForMaterial: false });
    return;
  }
  const mine = saved.byMaterial[String(id)];
  if (mine) {
    useCutter.setState({ materialId: id, settings: { ...DEFAULT_CUT, ...mine }, savedForMaterial: true });
    return;
  }
  useCutter.setState({ materialId: id, savedForMaterial: false });
  try {
    const tests = await api.listMaterialTests(id);
    const good = tests.find((t) => t.result === "bom" && (t.force != null || t.speed != null));
    if (good && S().materialId === id) {
      const cur = S().settings;
      useCutter.setState({
        settings: {
          ...cur,
          force: Math.round(good.force ?? cur.force),
          speed: Math.round(good.speed ?? cur.speed),
          passes: good.passes ?? cur.passes,
          depth: Number.parseInt(good.blade, 10) || cur.depth,
        },
        savedForMaterial: true,
      });
    } else if (!opts.keepIfNone && S().materialId === id) {
      useCutter.setState({ settings: S().settings });
    }
  } catch {
    /* mantém os ajustes atuais */
  }
}

/** Muda os ajustes e salva para o papel escolhido. */
export function setCutSettings(patch: Partial<CutSettings>) {
  const settings = { ...S().settings, ...patch };
  saved.last = settings;
  const id = S().materialId;
  if (id != null) saved.byMaterial[String(id)] = settings;
  useCutter.setState({ settings, savedForMaterial: id != null });
  persist();
}

function setSlot(n: number) {
  saved.testSlot = n;
  useCutter.setState({ testSlot: n });
  persist();
}
/** Pedaço novo de material: o próximo teste volta para o canto. */
export const resetTestSlot = () => setSlot(0);

export function slotLabel(n: number) {
  return `linha ${Math.floor(n / TEST_COLS) + 1}, posição ${(n % TEST_COLS) + 1}`;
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

async function run(kind: "corte" | "teste", fn: (path: string) => Promise<void>): Promise<boolean> {
  const d = S().device;
  if (!d?.path || S().running) return false;
  useCutter.setState({ running: kind, progress: { stage: "conectando", message: "Conectando à máquina…", fraction: -1 }, result: null });
  try {
    await fn(d.path);
    useCutter.setState({
      result: { ok: true, kind, message: kind === "teste" ? "Teste concluído! Como ficou o corte?" : "Corte concluído! Aperte o botão de descarregar da Cameo." },
    });
    return true;
  } catch (e) {
    useCutter.setState({ result: { ok: false, kind, message: (e as Error).message } });
    return false;
  } finally {
    useCutter.setState({ running: null });
  }
}

export const startCut = (project: Project) => run("corte", (p) => api.cutterCut(p, project, S().settings, true));

/** Teste de corte na próxima posição livre; ao terminar, a posição avança. */
export async function startTestCut() {
  const slot = S().testSlot;
  const ok = await run("teste", (p) => api.cutterTestCut(p, S().settings, slot));
  if (ok) setSlot(slot + 1);
}

export const cancelCut = () => api.cutterCancel().catch(() => {});

export type TestVerdict = "perfeito" | "fraco" | "forte";

/**
 * Resposta do "Como ficou?": anota o teste no papel escolhido e já ajusta para o próximo.
 * Devolve o texto para mostrar.
 */
export async function answerTest(v: TestVerdict): Promise<string> {
  const s = S().settings;
  const id = S().materialId;
  if (id != null) {
    await api
      .saveMaterialTest({
        id: null,
        materialId: id,
        date: "",
        result: v === "perfeito" ? "bom" : "ajustar",
        blade: String(s.depth),
        force: s.force,
        speed: s.speed,
        passes: s.passes,
        notes: v === "perfeito" ? "Teste de corte: perfeito" : v === "fraco" ? "Teste de corte: não cortou até o fim" : "Teste de corte: cortou demais",
      })
      .catch(() => {});
  }
  useCutter.setState({ result: null, progress: null });
  const name = S().materials.find((m) => m.id === id)?.name;
  if (v === "perfeito") {
    setCutSettings({});
    return name ? `Ajustes salvos para “${name}”. Da próxima vez já vêm prontos.` : "Ajustes salvos.";
  }
  if (v === "fraco") {
    if (s.force < 33) setCutSettings({ force: Math.min(33, s.force + (s.force < 10 ? 2 : 3)) });
    else setCutSettings({ depth: Math.min(10, s.depth + 1) });
  } else {
    if (s.force > 1) setCutSettings({ force: Math.max(1, s.force - (s.force <= 10 ? 2 : 3)) });
    else setCutSettings({ depth: Math.max(1, s.depth - 1) });
  }
  return "Ajustei para o próximo teste, que vai sair ao lado do anterior.";
}
