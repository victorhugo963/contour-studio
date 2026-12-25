// Tipos espelhando src-tauri/src/models.rs (JSON em camelCase).

export type Pt = [number, number];
export type BackgroundMode = "transparent" | "solid" | "complex";
export type CutShape = "contour" | "rect" | "rounded" | "circle";
export type BorderPreset = "fina" | "media" | "grossa" | "personalizada";

export interface SourceImage {
  file: string;
  originalName: string;
  width: number;
  height: number;
  workWidth: number;
  workHeight: number;
  /** pixels originais por pixel de trabalho */
  workScale: number;
  mode: BackgroundMode;
  bgColor: [number, number, number];
  thumbnail: string;
  analyzed: boolean;
}

export interface Sticker {
  id: string;
  name: string;
  rev: number;
  maskOrigin: [number, number];
  maskSize: [number, number];
  maskFile: string;
  cutoutFile: string;
  /** posição/tamanho do recorte em pixels de trabalho */
  cutoutOrigin: Pt;
  cutoutSize: Pt;
  /** linha de corte em pixels de trabalho (coordenadas absolutas na imagem) */
  contour: Pt[];
  /** centro de referência em pixels de trabalho */
  center: Pt;
  hasWhiteBorder: boolean;
  useExistingBorder: boolean;
  offsetMm: number;
  smoothing: number;
  shape: CutShape;
  scale: number;
  rotation: number;
  /** centro na folha, mm */
  x: number;
  y: number;
  approved: boolean;
  warning: string | null;
}

export interface Sheet {
  format: "A4" | "A3" | "Carta" | "Personalizado" | string;
  widthMm: number;
  heightMm: number;
  orientation: "retrato" | "paisagem" | string;
  marginMm: number;
  spacingMm: number;
  allowRotation: boolean;
  /** imprimir marcas de registro pelo Contour Studio */
  regMarks: boolean;
  regLengthMm: number;
  regInsetMm: number;
  regThicknessMm: number;
  /** "quad" = 4 cantos em L (Cameo 5); "type1" = quadrado + 2 L */
  regStyle?: "quad" | "type1";
}

export interface Project {
  id: string;
  name: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  source: SourceImage;
  /** mm por pixel de trabalho (tamanho base) */
  baseMmPerPx: number;
  stickers: Sticker[];
  sheet: Sheet;
  materialId: number | null;
  cutType: "kiss" | "die" | string;
  borderPreset: BorderPreset | string;
  borderColor: string;
  step: number;
  lastExport: string | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  thumbnail: string | null;
  stickerCount: number;
  step: number;
}

export interface Material {
  id: number | null;
  name: string;
  category: string;
  grammage: number | null;
  thicknessMm: number | null;
  finish: string;
  notes: string;
  cutProfile: string;
  warnings: string;
  builtin: boolean;
  favorite: boolean;
  lastUsed: string | null;
  testCount: number;
}

export interface MaterialTest {
  id: number | null;
  materialId: number;
  date: string;
  result: "bom" | "ajustar" | "ruim" | string;
  blade: string;
  force: number | null;
  speed: number | null;
  passes: number | null;
  notes: string;
}

export interface ExportResult {
  folder: string;
  files: string[];
  stickerCount: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  /** x, y, largura, altura (mm) */
  cutBounds: [number, number, number, number];
  previewFile: string;
  /** folha com marcas de registro (caminho absoluto), quando ativado */
  printFile: string | null;
  materialName: string | null;
  warnings: string[];
}

export interface AppInfo {
  dataDir: string;
  projectsDir: string;
  exportDir: string;
  version: string;
}

export interface Stroke {
  x: number;
  y: number;
  r: number;
  add: boolean;
}

export const MATERIAL_CATEGORIES = ["Papéis adesivos", "Papéis fotográficos", "Papéis comuns", "Materiais personalizados"] as const;

export const BORDER_PRESETS: Record<"fina" | "media" | "grossa", { label: string; mm: number }> = {
  fina: { label: "Fina", mm: 1.5 },
  media: { label: "Média", mm: 3 },
  grossa: { label: "Grossa", mm: 5 },
};

export const SHEET_FORMATS: Record<string, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: "A4 (210 × 297 mm)" },
  A3: { w: 297, h: 420, label: "A3 (297 × 420 mm)" },
  Carta: { w: 215.9, h: 279.4, label: "Carta (216 × 279 mm)" },
};

// ------------------------------------------------------------ corte direto na Cameo

export interface CutterDevice {
  name: string;
  /** caminho da conexão USB; null = a máquina aparece mas sem canal de comunicação */
  path: string | null;
  supported: boolean;
  driver: string;
  vidPid: string;
}

export interface CutterInfo {
  version: string;
  /** "pronta" | "ocupada" | "sem_base" | outro texto */
  status: string;
  tools: string[];
}

export interface CutSettings {
  speed: number;
  force: number;
  depth: number;
  passes: number;
  toolholder: number;
}

export interface CutProgress {
  stage: "conectando" | "marcas" | "cortando" | "pronto" | string;
  message: string;
  fraction: number;
}
