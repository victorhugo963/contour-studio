// Mesma matemática de src-tauri/src/geometry/polygon.rs::transform_point.
// ponto_folha_mm = R(θ) · ((p − centro_origem) · k) + centro_folha

import type { Project, Pt, Sheet, Sticker } from "../types";

export function transformPoint(p: Pt, srcCenter: Pt, k: number, rotDeg: number, dst: Pt): Pt {
  const a = (rotDeg * Math.PI) / 180;
  const s = Math.sin(a);
  const c = Math.cos(a);
  const x = (p[0] - srcCenter[0]) * k;
  const y = (p[1] - srcCenter[1]) * k;
  return [x * c - y * s + dst[0], x * s + y * c + dst[1]];
}

/** mm por pixel de trabalho para este adesivo */
export function stickerK(project: Project, s: Sticker): number {
  return project.baseMmPerPx * s.scale;
}

export function stickerContourMm(project: Project, s: Sticker): Pt[] {
  const k = stickerK(project, s);
  return s.contour.map((p) => transformPoint(p, s.center, k, s.rotation, [s.x, s.y]));
}

export function bounds(pts: Pt[]): { x0: number; y0: number; x1: number; y1: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** Tamanho (largura × altura em mm) da linha de corte sem rotação. */
export function stickerSizeMm(project: Project, s: Sticker): { w: number; h: number } {
  const b = bounds(s.contour);
  const k = stickerK(project, s);
  return { w: b.w * k, h: b.h * k };
}

/** Transformação SVG equivalente (para desenhar em coordenadas de pixels de trabalho dentro de um <svg> em mm). */
export function stickerSvgTransform(project: Project, s: Sticker): string {
  const k = stickerK(project, s);
  return `translate(${s.x} ${s.y}) rotate(${s.rotation}) scale(${k}) translate(${-s.center[0]} ${-s.center[1]})`;
}

export function pathD(pts: Pt[]): string {
  if (!pts.length) return "";
  return "M" + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("L") + "Z";
}

export function pointInPolygon(pt: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segX(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function polygonsOverlap(a: Pt[], b: Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  const ba = bounds(a), bb = bounds(b);
  if (ba.x1 < bb.x0 || bb.x1 < ba.x0 || ba.y1 < bb.y0 || bb.y1 < ba.y0) return false;
  if (pointInPolygon(a[0], b) || pointInPolygon(b[0], a)) return true;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i], a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segX(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

export interface LayoutIssues {
  /** ids de adesivos fora da área segura */
  outside: Set<string>;
  /** ids de adesivos sobrepostos a outro */
  overlapping: Set<string>;
}

export function layoutIssues(project: Project): LayoutIssues {
  const outside = new Set<string>();
  const overlapping = new Set<string>();
  const sh = project.sheet;
  const polys = project.stickers.filter((s) => s.approved).map((s) => ({ id: s.id, p: stickerContourMm(project, s) }));
  for (const { id, p } of polys) {
    const b = bounds(p);
    if (b.x0 < sh.marginMm - 0.01 || b.y0 < sh.marginMm - 0.01 || b.x1 > sh.widthMm - sh.marginMm + 0.01 || b.y1 > sh.heightMm - sh.marginMm + 0.01)
      outside.add(id);
    else if (hitsKeepout(sh, p)) outside.add(id);
  }
  for (let i = 0; i < polys.length; i++)
    for (let j = i + 1; j < polys.length; j++)
      if (polygonsOverlap(polys[i].p, polys[j].p)) {
        overlapping.add(polys[i].id);
        overlapping.add(polys[j].id);
      }
  return { outside, overlapping };
}

export const fmtMm = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mm`;
export const fmtCm = (v: number) => `${(v / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} cm`;

// ------------------------------------------------------------ marcas de registro
// Mesmo desenho de src-tauri/src/regmarks.rs (quadrado + duas cantoneiras em L).

export const REG_SQUARE_MM = 5;
export const REG_CLEARANCE_MM = 3;
type R4 = [number, number, number, number];

export function regMarkRects(sh: Sheet): R4[] {
  const { widthMm: w, heightMm: h } = sh;
  const i = Math.max(0, sh.regInsetMm ?? 10);
  const l = Math.max(1, sh.regLengthMm ?? 20);
  const t = Math.min(5, Math.max(0.1, sh.regThicknessMm ?? 0.5));
  const type1 = sh.regStyle === "type1";
  const tl: R4[] = type1 ? [[i, i, REG_SQUARE_MM, REG_SQUARE_MM]] : [[i, i, l, t], [i, i, t, l]];
  const rest: R4[] = [
    [w - i - l, i, l, t],
    [w - i - t, i, t, l],
    [i, h - i - l, t, l],
    [i, h - i - t, l, t],
  ];
  if (!type1) rest.push([w - i - l, h - i - t, l, t], [w - i - t, h - i - l, t, l]);
  return [...tl, ...rest];
}

export function regKeepout(sh: Sheet): R4[] {
  if (sh.regMarks === false) return [];
  const { widthMm: w, heightMm: h } = sh;
  const i = Math.max(0, sh.regInsetMm ?? 10);
  const l = Math.max(1, sh.regLengthMm ?? 20);
  const c = REG_CLEARANCE_MM;
  const type1 = sh.regStyle === "type1";
  const tlSize = type1 ? REG_SQUARE_MM : l;
  const r: R4[] = [
    [i - c, i - c, tlSize + 2 * c, tlSize + 2 * c],
    [w - i - l - c, i - c, l + 2 * c, l + 2 * c],
    [i - c, h - i - l - c, l + 2 * c, l + 2 * c],
  ];
  if (!type1) r.push([w - i - l - c, h - i - l - c, l + 2 * c, l + 2 * c]);
  return r;
}

export function hitsKeepout(sh: Sheet, poly: Pt[]): boolean {
  return regKeepout(sh).some((r) => {
    const inside = (p: Pt) => p[0] > r[0] && p[0] < r[0] + r[2] && p[1] > r[1] && p[1] < r[1] + r[3];
    const corners: Pt[] = [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]];
    return poly.some(inside) || corners.some((c) => pointInPolygon(c, poly));
  });
}
