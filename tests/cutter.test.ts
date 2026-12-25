import { describe, expect, it, vi } from "vitest";

const settingsDb: Record<string, string> = {};
const testsDb: unknown[] = [];
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("../src/services/api", () => ({
  api: {
    getSettings: async () => ({ ...settingsDb }),
    setSetting: async (k: string, v: string) => {
      settingsDb[k] = v;
    },
    listMaterials: async () => [
      { id: 1, name: "Papel fotográfico" },
      { id: 2, name: "Vinil" },
    ],
    listMaterialTests: async () => [],
    saveMaterialTest: async (t: unknown) => {
      testsDb.push(t);
    },
    cutterTestCut: async () => {},
  },
}));

const c = await import("../src/components/cutter/cutterStore");
const S = () => c.useCutter.getState();

describe("corte direto: testes e ajustes por papel", () => {
  it("salva os ajustes para cada papel e recupera ao trocar", async () => {
    await c.ensureSetup();
    await c.chooseMaterial(1);
    c.setCutSettings({ force: 12, depth: 3 });
    await c.chooseMaterial(2);
    c.setCutSettings({ force: 25, depth: 6 });
    await c.chooseMaterial(1);
    expect(S().settings.force).toBe(12);
    expect(S().settings.depth).toBe(3);
    expect(S().savedForMaterial).toBe(true);
    await c.chooseMaterial(2);
    expect(S().settings.force).toBe(25);
    const saved = JSON.parse(settingsDb.cutterSettings);
    expect(saved.byMaterial["1"].force).toBe(12);
    expect(saved.materialId).toBe(2);
  });

  it("cada teste sai ao lado do anterior e o 'como ficou' ajusta a força", async () => {
    c.useCutter.setState({ device: { name: "Cameo 5", supported: true, path: "x" } as never });
    c.resetTestSlot();
    await c.chooseMaterial(1);
    c.setCutSettings({ force: 12 });
    await c.startTestCut();
    expect(S().testSlot).toBe(1);
    await c.answerTest("fraco");
    expect(S().settings.force).toBe(15);
    await c.startTestCut();
    expect(S().testSlot).toBe(2);
    await c.answerTest("forte");
    expect(S().settings.force).toBe(12);
    await c.startTestCut();
    const msg = await c.answerTest("perfeito");
    expect(msg).toContain("Papel fotográfico");
    expect(testsDb.at(-1)).toMatchObject({ materialId: 1, result: "bom", force: 12 });
    expect(c.slotLabel(8)).toBe("linha 2, posição 1");
  });
});
