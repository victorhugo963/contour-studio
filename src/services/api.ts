// Ponte com o backend Rust (comandos Tauri). Todas as funções rejeitam com uma
// mensagem em português pronta para exibir ao usuário.

import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import type {
  AppInfo, CutSettings, CutterDevice, CutterInfo, ExportResult, Material, MaterialTest, Project, ProjectSummary, Sticker, Stroke,
} from "../types";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : (e as Error)?.message ?? "Algo deu errado.");
  }
}

let projectsDir = "";

export const api = {
  appInfo: async () => {
    const info = await call<AppInfo>("app_info");
    projectsDir = info.projectsDir;
    return info;
  },
  getSettings: () => call<Record<string, string>>("get_settings"),
  setSetting: (key: string, value: string) => call<void>("set_setting", { key, value }),
  openFolder: (path: string) => call<void>("open_folder", { path }),
  openFile: (path: string) => call<void>("open_file", { path }),
  printSheet: (path: string, widthMm: number, heightMm: number, insetMm: number) =>
    call<{ printed: boolean; warnings: string[] }>("print_sheet", { path, widthMm, heightMm, insetMm }),
  maxUniformSize: (project: Project, ids: string[]) => call<number>("max_uniform_size", { project, ids }),
  shrinkFactor: (project: Project) => call<number>("shrink_factor", { project }),
  cutterList: () => call<CutterDevice[]>("cutter_list"),
  cutterInfo: (path: string) => call<CutterInfo>("cutter_info", { path }),
  cutterCut: (path: string, project: Project, settings: CutSettings, useRegmarks: boolean) =>
    call<void>("cutter_cut", { path, project, settings, useRegmarks }),
  cutterTestCut: (path: string, settings: CutSettings, slot: number) => call<void>("cutter_test_cut", { path, settings, slot }),
  cutterCancel: () => call<void>("cutter_cancel"),
  releaseCache: () => call<void>("release_cache"),

  importImage: (path: string) => call<Project>("import_image", { path }),
  analyzeProject: (id: string) => call<{ project: Project; notes: string[] }>("analyze_project", { id }),
  loadProject: (id: string) => call<Project>("load_project", { id }),
  saveProject: (project: Project) => call<string>("save_project", { project }),
  listProjects: () => call<ProjectSummary[]>("list_projects"),
  duplicateProject: (id: string) => call<ProjectSummary>("duplicate_project", { id }),
  renameProject: (id: string, name: string) => call<void>("rename_project", { id, name }),
  deleteProject: (id: string) => call<void>("delete_project", { id }),

  recomputeSticker: (project: Project, sticker: Sticker) => call<Sticker>("recompute_sticker", { project, sticker }),
  recomputeAll: (project: Project) => call<Sticker[]>("recompute_all", { project }),
  editStickerMask: (project: Project, sticker: Sticker, strokes: Stroke[]) =>
    call<Sticker>("edit_sticker_mask", { project, sticker, strokes }),
  splitSticker: (project: Project, sticker: Sticker) => call<Sticker[]>("split_sticker", { project, sticker }),
  mergeStickers: (project: Project, a: Sticker, b: Sticker) => call<Sticker>("merge_stickers", { project, a, b }),
  /** rect = [x, y, largura, altura] em pixels de trabalho */
  addStickerFromRect: (project: Project, rect: [number, number, number, number]) =>
    call<Sticker>("add_sticker_from_rect", { project, rect }),
  duplicateSticker: (project: Project, sticker: Sticker) => call<Sticker>("duplicate_sticker", { project, sticker }),
  autoLayout: (project: Project) => call<{ stickers: Sticker[]; notPlaced: string[] }>("auto_layout", { project }),
  checkLayout: (project: Project) => call<string[]>("check_layout", { project }),

  exportProject: (project: Project) => call<ExportResult>("export_project", { project }),
  exportCalibration: () => call<string>("export_calibration"),

  listMaterials: () => call<Material[]>("list_materials"),
  saveMaterial: (material: Material) => call<Material>("save_material", { material }),
  deleteMaterial: (id: number) => call<void>("delete_material", { id }),
  duplicateMaterial: (id: number) => call<Material>("duplicate_material", { id }),
  setMaterialFavorite: (id: number, favorite: boolean) => call<void>("set_material_favorite", { id, favorite }),
  markMaterialUsed: (id: number) => call<void>("mark_material_used", { id }),
  listMaterialTests: (materialId: number) => call<MaterialTest[]>("list_material_tests", { materialId }),
  saveMaterialTest: (test: MaterialTest) => call<void>("save_material_test", { test }),
  deleteMaterialTest: (id: number) => call<void>("delete_material_test", { id }),
};

/** URL para exibir um arquivo do projeto (caminho relativo à pasta do projeto). */
export function projectFileUrl(projectId: string, relative: string, bust?: string | number): string {
  const sep = projectsDir.includes("\\") ? "\\" : "/";
  const full = [projectsDir, projectId, ...relative.split("/")].join(sep);
  const url = convertFileSrc(full);
  return bust !== undefined ? `${url}?v=${bust}` : url;
}

/** URL para um caminho absoluto dentro da pasta de dados do app. */
export function absoluteFileUrl(path: string, bust?: string | number): string {
  const url = convertFileSrc(path);
  return bust !== undefined ? `${url}?v=${bust}` : url;
}

export const isTauri = () => typeof (window as any).__TAURI_INTERNALS__ !== "undefined";
