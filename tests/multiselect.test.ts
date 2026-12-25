import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Project, Sticker } from "../src/types";

const BASE = 0.1; // mm por pixel de trabalho

// Simula o backend: a linha de corte é um quadrado da arte + margem em mm convertida para px.
function contourFor(artPx: number, offsetMm: number, scale: number): [number, number][] {
  const off = offsetMm / (BASE * scale);
  const a = -off, b = artPx + off;
  return [[a, a], [b, a], [b, b], [a, b]];
}
const art = new Map<string, number>();
let layoutQueue: string[][] = [];
let shrink = 1;

vi.mock("../src/services/api", () => ({
  api: {
    recomputeSticker: async (_p: Project, s: Sticker) => ({ contour: contourFor(art.get(s.id)!, s.offsetMm, s.scale), warning: null }),
    recomputeAll: async (p: Project) => p.stickers.map((s) => ({ ...s, contour: contourFor(art.get(s.id)!, s.offsetMm, s.scale), warning: null })),
    autoLayout: async (p: Project) => ({ stickers: p.stickers, notPlaced: layoutQueue.length ? layoutQueue.shift()! : [] }),
    shrinkFactor: async () => shrink,
    saveProject: async () => {},
  },
}));

const { useProject } = await import("../src/stores/projectStore");
const { useApp } = await import("../src/stores/appStore");
const actions = await import("../src/components/editor/actions");

function sticker(id: string, artPx: number, scale = 1): Sticker {
  art.set(id, artPx);
  return {
    id, name: id, rev: 0, maskOrigin: [0, 0], maskSize: [artPx, artPx], maskFile: "", cutoutFile: "",
    cutoutOrigin: [0, 0], cutoutSize: [artPx, artPx], contour: contourFor(artPx, 3, scale), center: [artPx / 2, artPx / 2],
    hasWhiteBorder: false, useExistingBorder: false, offsetMm: 3, smoothing: 2, shape: "contour",
    scale, rotation: 0, x: 50, y: 50, approved: true, warning: null,
  };
}

function project(): Project {
  return {
    id: "p", name: "t", baseMmPerPx: BASE, borderPreset: "media",
    sheet: { format: "A4", widthMm: 210, heightMm: 297, orientation: "retrato", marginMm: 10, spacingMm: 4, allowRotation: true },
    stickers: [sticker("a", 300), sticker("b", 500), sticker("c", 800, 0.5)],
  } as unknown as Project;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("seleção de vários adesivos", () => {
  beforeEach(() => useProject.getState().open(project()));

  it("Ctrl+clique soma e tira da seleção", () => {
    const st = useProject.getState();
    st.select("a");
    st.toggleMulti("b");
    expect(useProject.getState().multiIds).toEqual(["a", "b"]);
    expect(useProject.getState().selectedId).toBeNull();
    useProject.getState().toggleMulti("a");
    // sobrou um só: vira seleção simples
    expect(useProject.getState().multiIds).toEqual([]);
    expect(useProject.getState().selectedId).toBe("b");
  });

  it("Selecionar todos e clique simples limpa", () => {
    actions.selectAll();
    expect(useProject.getState().multiIds).toHaveLength(3);
    useProject.getState().select("c");
    expect(useProject.getState().multiIds).toEqual([]);
  });

  it("mesmo tamanho para todos deixa o lado maior igual (com a margem em mm mantida)", async () => {
    actions.selectAll();
    const ids = useProject.getState().multiIds;
    await actions.setGroupSize(ids, 50);
    const p = useProject.getState().project!;
    for (const s of p.stickers) expect(actions.stickerMaxSideMm(p, s)).toBeCloseTo(50, 6);
    // a margem continua 3 mm em todos
    expect(p.stickers.every((s) => s.offsetMm === 3)).toBe(true);
    // desfazer a organização e depois o tamanho volta tudo
    useProject.getState().undo();
    useProject.getState().undo();
    const back = useProject.getState().project!;
    expect(back.stickers.map((s) => s.scale)).toEqual([1, 1, 0.5]);
  });

  it("excluir vários pede confirmação e um desfazer traz todos de volta", async () => {
    useApp.setState({ confirm: async () => true } as never);
    await actions.deleteMany(["a", "c"]);
    expect(useProject.getState().project!.stickers.map((s) => s.id)).toEqual(["b"]);
    useProject.getState().undo();
    expect(useProject.getState().project!.stickers).toHaveLength(3);
  });

  it("se não couber, diminui todos por igual e organiza de novo", async () => {
    layoutQueue = [["a"], []];
    shrink = 0.5;
    const p0 = useProject.getState().project!;
    const before = p0.stickers.map((s) => actions.stickerMaxSideMm(p0, s));
    await actions.fitSheet();
    const p = useProject.getState().project!;
    p.stickers.forEach((s, i) => expect(actions.stickerMaxSideMm(p, s)).toBeCloseTo(before[i] * 0.5, 4));
    expect(p.stickers.every((s) => s.offsetMm === 3)).toBe(true);
    shrink = 1;
  });

  it("mudar a borda de vários recalcula as linhas", async () => {
    await actions.changeCutMany(["a", "b"], { offsetMm: 5 });
    const p = useProject.getState().project!;
    expect(p.stickers.filter((s) => s.offsetMm === 5).map((s) => s.id)).toEqual(["a", "b"]);
    expect(p.borderPreset).toBe("personalizada");
  });

  it("girar e usar/não usar em lote", () => {
    actions.rotateMany90(["a", "b"]);
    actions.setApprovedMany(["b", "c"], false);
    const s = useProject.getState().project!.stickers;
    expect(s.map((x) => x.rotation)).toEqual([90, 90, 0]);
    expect(s.map((x) => x.approved)).toEqual([true, false, false]);
  });
});
