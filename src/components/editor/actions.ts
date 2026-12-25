// Ações da tela de revisão: chamadas ao backend com indicadores de carregamento,
// histórico (desfazer) e proteção contra respostas antigas.

import { api } from "../../services/api";
import { bounds, stickerK } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import { showError, useApp } from "../../stores/appStore";
import { BORDER_PRESETS, type Project, type Sticker } from "../../types";
import { useEditor } from "./editorStore";

const P = () => useProject.getState();
const E = () => useEditor.getState();
const findSticker = (id: string) => P().project?.stickers.find((s) => s.id === id);

/** Parâmetros que mudam a linha de corte. */
function cutKey(s: Sticker) {
  return `${s.offsetMm}|${s.smoothing}|${s.shape}|${s.useExistingBorder}|${s.scale}|${s.maskFile}|${s.rev}`;
}

// ------------------------------------------------------------ desfazer em gestos

let lastGesture = { key: "", t: 0 };
/** Cria um ponto de desfazer só no início de uma sequência de mudanças (slider, setas). */
export function softCheckpoint(key: string, windowMs = 900) {
  const now = Date.now();
  if (lastGesture.key !== key || now - lastGesture.t > windowMs) P().checkpoint();
  lastGesture = { key, t: now };
}
export function endGesture() {
  lastGesture = { key: "", t: 0 };
}

// ------------------------------------------------------------ recálculo do contorno

const seq = new Map<string, number>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Set<string>();

function markPending(id: string) {
  if (!pending.has(id)) {
    pending.add(id);
    E().setBusy(id, true);
  }
}
function clearPending(id: string) {
  if (pending.delete(id)) E().setBusy(id, false);
}

/** Recalcula a linha de corte de um adesivo no backend (com espera para sliders). */
export function scheduleRecompute(id: string, delay = 250) {
  markPending(id);
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      void runRecompute(id);
    }, delay),
  );
}

async function runRecompute(id: string) {
  const project = P().project;
  const s = project?.stickers.find((x) => x.id === id);
  if (!project || !s) return clearPending(id);
  const n = (seq.get(id) ?? 0) + 1;
  seq.set(id, n);
  try {
    const res = await api.recomputeSticker(project, s);
    if (seq.get(id) !== n) return;
    const cur = findSticker(id);
    // se os parâmetros mudaram (ou o usuário desfez), descarta o resultado antigo
    if (!cur || cutKey(cur) !== cutKey(s)) return;
    P().replaceSticker({ ...cur, contour: res.contour, warning: res.warning });
  } catch (e) {
    if (seq.get(id) === n) showError(e);
  } finally {
    if (seq.get(id) === n && !timers.has(id)) clearPending(id);
  }
}

/** Altera parâmetros de corte de um adesivo e agenda o recálculo. */
export function changeCut(id: string, patch: Partial<Sticker>, opts: { gesture?: string; delay?: number } = {}) {
  if (opts.gesture) {
    softCheckpoint(opts.gesture);
    P().updateSticker(id, patch);
  } else {
    P().updateSticker(id, patch, { history: true });
  }
  scheduleRecompute(id, opts.delay ?? 250);
}

/** Muda a borda de todos os adesivos (Fina/Média/Grossa). */
export async function setBorderPreset(preset: keyof typeof BORDER_PRESETS) {
  const mm = BORDER_PRESETS[preset].mm;
  P().update((p) => ({ ...p, borderPreset: preset, stickers: p.stickers.map((s) => ({ ...s, offsetMm: mm })) }), { history: true });
  const project = P().project;
  if (!project || !project.stickers.length) return;
  const sent = new Map(project.stickers.map((s) => [s.id, cutKey(s)]));
  E().setGlobalBusy("border");
  project.stickers.forEach((s) => E().setBusy(s.id, true));
  try {
    const res = await api.recomputeAll(project);
    const byId = new Map(res.map((s) => [s.id, s]));
    P().update((p) => ({
      ...p,
      stickers: p.stickers.map((cur) => {
        const r = byId.get(cur.id);
        return r && sent.get(cur.id) === cutKey(cur) ? { ...cur, contour: r.contour, warning: r.warning } : cur;
      }),
    }));
  } catch (e) {
    showError(e);
  } finally {
    project.stickers.forEach((s) => E().setBusy(s.id, false));
    E().setGlobalBusy(null);
  }
  await fitSheet({ quiet: true });
}

// ------------------------------------------------------------ organização

export async function autoLayout(opts: { quiet?: boolean; silent?: boolean } = {}): Promise<number> {
  const project = P().project;
  if (!project || E().globalBusy) return 0;
  E().setGlobalBusy("layout");
  try {
    const res = await api.autoLayout(project);
    const byId = new Map(res.stickers.map((s) => [s.id, s]));
    P().update(
      (p) => ({
        ...p,
        stickers: p.stickers.map((cur) => {
          const r = byId.get(cur.id);
          return r ? { ...cur, x: r.x, y: r.y, rotation: r.rotation } : cur;
        }),
      }),
      { history: true },
    );
    const n = res.notPlaced.length;
    const toast = useApp.getState().toast;
    if (opts.silent) return n;
    if (n > 0)
      toast(
        n === 1
          ? "1 adesivo não coube na folha — diminua o tamanho ou use outra folha."
          : `${n} adesivos não couberam na folha — diminua o tamanho ou use outra folha.`,
        "info",
      );
    else if (!opts.quiet) toast("Pronto! Os adesivos foram organizados na folha.", "success");
    return n;
  } catch (e) {
    showError(e);
    return 0;
  } finally {
    E().setGlobalBusy(null);
  }
}

/**
 * Organiza a folha e, se algum adesivo não couber, diminui todos por igual até caberem.
 */
export async function fitSheet(opts: { quiet?: boolean } = {}) {
  const n = await autoLayout({ silent: true });
  const toast = useApp.getState().toast;
  if (n === 0) {
    if (!opts.quiet) toast("Pronto! A folha foi organizada.", "success");
    return;
  }
  const project = P().project;
  if (!project) return;
  E().setGlobalBusy("fit");
  let f = 1;
  try {
    f = await api.shrinkFactor(project);
  } catch (e) {
    showError(e);
  } finally {
    E().setGlobalBusy(null);
  }
  if (f >= 0.999) return;
  const ids = project.stickers.filter((s) => s.approved).map((s) => s.id);
  const sizes = new Map(project.stickers.map((s) => [s.id, stickerMaxSideMm(project, s)]));
  const set = new Set(ids);
  P().update((p) => ({
    ...p,
    stickers: p.stickers.map((s) => (set.has(s.id) ? { ...s, scale: scaleForSize(p, s, (sizes.get(s.id) ?? 0) * f) } : s)),
  }));
  await recomputeMany(ids);
  const left = await autoLayout({ silent: true });
  if (left > 0) toast(`${left} adesivo(s) ainda não couberam. Diminua o tamanho ou use uma folha maior.`, "info");
  else toast(`Diminuí os adesivos para ${Math.round(f * 100)}% do tamanho para todos caberem na folha.`, "info");
}

/** Recalcula as linhas de corte de vários adesivos de uma vez (descarta resultados antigos). */
export async function recomputeMany(ids: string[]) {
  const project = P().project;
  if (!project || !ids.length) return;
  const set = new Set(ids);
  const sent = new Map(project.stickers.map((s) => [s.id, cutKey(s)]));
  E().setGlobalBusy("recompute");
  ids.forEach((id) => E().setBusy(id, true));
  try {
    const res = await api.recomputeAll(project);
    const byId = new Map(res.map((s) => [s.id, s]));
    P().update((p) => ({
      ...p,
      stickers: p.stickers.map((cur) => {
        const r = byId.get(cur.id);
        return r && set.has(cur.id) && sent.get(cur.id) === cutKey(cur) ? { ...cur, contour: r.contour, warning: r.warning } : cur;
      }),
    }));
  } catch (e) {
    showError(e);
  } finally {
    ids.forEach((id) => E().setBusy(id, false));
    E().setGlobalBusy(null);
  }
}

/** Muda margem/formato/suavização de um adesivo, recalcula e reorganiza a folha. */
export async function changeCutAndFit(id: string, patch: Partial<Sticker>) {
  P().updateSticker(id, patch, { history: true });
  if (patch.offsetMm !== undefined && P().project?.borderPreset !== "personalizada")
    P().update((p) => ({ ...p, borderPreset: "personalizada" }));
  await recomputeMany([id]);
  await fitSheet({ quiet: true });
}

// ------------------------------------------------------------ adesivos

export async function deleteSticker(id: string) {
  const s = findSticker(id);
  if (!s) return;
  const ok = await useApp.getState().confirm({
    title: "Excluir adesivo?",
    message: `"${s.name}" vai sair da folha. Você pode desfazer depois com Ctrl+Z.`,
    confirmLabel: "Excluir",
    danger: true,
  });
  if (!ok) return;
  P().update((p) => ({ ...p, stickers: p.stickers.filter((x) => x.id !== id) }), { history: true });
  if (P().selectedId === id) P().select(null);
}

export function rotate90(id: string) {
  const s = findSticker(id);
  if (!s) return;
  P().updateSticker(id, { rotation: (((s.rotation + 90) % 360) + 360) % 360 }, { history: true });
}

export function toggleApproved(id: string) {
  const s = findSticker(id);
  if (s) P().updateSticker(id, { approved: !s.approved }, { history: true });
}

export function renameSticker(id: string, name: string) {
  const s = findSticker(id);
  const n = name.trim();
  if (s && n && n !== s.name) P().updateSticker(id, { name: n }, { history: true });
}

async function withBusy<T>(id: string, fn: () => Promise<T>): Promise<T | undefined> {
  E().setBusy(id, true);
  try {
    return await fn();
  } catch (e) {
    showError(e);
    return undefined;
  } finally {
    E().setBusy(id, false);
  }
}

export async function duplicateSticker(id: string) {
  const project = P().project;
  const s = findSticker(id);
  if (!project || !s) return;
  const n = await withBusy(id, () => api.duplicateSticker(project, s));
  if (!n) return;
  P().update((p) => {
    const i = p.stickers.findIndex((x) => x.id === id);
    const stickers = [...p.stickers];
    stickers.splice(i < 0 ? stickers.length : i + 1, 0, n);
    return { ...p, stickers };
  }, { history: true });
  P().select(n.id);
}

export async function splitSticker(id: string) {
  const project = P().project;
  const s = findSticker(id);
  if (!project || !s) return;
  E().setGlobalBusy("split");
  try {
    const parts = await withBusy(id, () => api.splitSticker(project, s));
    if (!parts || !parts.length) return;
    P().update((p) => {
      const i = p.stickers.findIndex((x) => x.id === id);
      if (i < 0) return { ...p, stickers: [...p.stickers, ...parts] };
      const stickers = [...p.stickers];
      stickers.splice(i, 1, ...parts);
      return { ...p, stickers };
    }, { history: true });
    P().select(parts[0].id);
    if (parts.length > 1) useApp.getState().toast(`Pronto! Separei em ${parts.length} adesivos.`, "success");
  } finally {
    E().setGlobalBusy(null);
  }
}

export async function mergeStickers(aId: string, bId: string) {
  E().setMergeSource(null);
  if (aId === bId) return;
  const project = P().project;
  const a = findSticker(aId);
  const b = findSticker(bId);
  if (!project || !a || !b) return;
  E().setGlobalBusy("merge");
  E().setBusy(bId, true);
  try {
    const m = await withBusy(aId, () => api.mergeStickers(project, a, b));
    if (!m) return;
    P().update((p) => {
      const stickers: Sticker[] = [];
      for (const x of p.stickers) {
        if (x.id === aId) stickers.push(m);
        else if (x.id !== bId) stickers.push(x);
      }
      if (!stickers.includes(m)) stickers.push(m);
      return { ...p, stickers };
    }, { history: true });
    P().select(m.id);
    useApp.getState().toast("Pronto! Os dois desenhos agora são um adesivo só.", "success");
  } finally {
    E().setBusy(bId, false);
    E().setGlobalBusy(null);
  }
}

export async function addStickerFromRect(rect: [number, number, number, number]): Promise<boolean> {
  const project = P().project;
  if (!project) return false;
  try {
    const s = await api.addStickerFromRect(project, rect);
    P().update((p) => ({ ...p, stickers: [...p.stickers, s] }), { history: true });
    P().select(s.id);
    useApp.getState().toast("Adesivo adicionado! Arraste para onde quiser na folha.", "success");
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}

export async function applyMaskEdit(id: string, strokes: { x: number; y: number; r: number; add: boolean }[]): Promise<boolean> {
  const project = P().project;
  const s = findSticker(id);
  if (!project || !s) return false;
  const res = await withBusy(id, () => api.editStickerMask(project, s, strokes));
  if (!res) return false;
  P().replaceSticker(res, { history: true });
  return true;
}

// ------------------------------------------------------------ tamanho

/** Maior lado da linha de corte, em mm (sem rotação). */
export function stickerMaxSideMm(project: Project, s: Sticker): number {
  const b = bounds(s.contour);
  if (!isFinite(b.w)) return 0;
  return Math.max(b.w, b.h) * stickerK(project, s);
}

/**
 * Escala necessária para que o maior lado fique com `targetMm`.
 * A margem em mm é constante, então só a arte cresce.
 */
export function scaleForSize(project: Project, s: Sticker, targetMm: number): number {
  const b = bounds(s.contour);
  if (!isFinite(b.w)) return s.scale;
  const k = stickerK(project, s);
  const off = s.useExistingBorder ? 0 : s.offsetMm;
  const artPx = Math.max(1, Math.max(b.w, b.h) - (2 * off) / k);
  const sc = (targetMm - 2 * off) / (artPx * project.baseMmPerPx);
  return Math.max(0.02, sc);
}

// ------------------------------------------------------------ vários adesivos

/** Adesivos da seleção múltipla que ainda existem no projeto. */
export function multiStickers(): Sticker[] {
  const { project, multiIds } = P();
  if (!project) return [];
  const set = new Set(multiIds);
  return project.stickers.filter((s) => set.has(s.id));
}

/**
 * Muda o tamanho (lado maior, mm) de vários adesivos. `base` = adesivos como estavam
 * antes de começar a arrastar o slider (evita acumular erro enquanto o contorno não é recalculado).
 */
export function setGroupScales(ids: string[], targetMm: number, opts: { base?: Map<string, Sticker>; history?: boolean } = {}) {
  const project = P().project;
  if (!project || !(targetMm > 0)) return;
  const set = new Set(ids);
  P().update(
    (p) => ({
      ...p,
      stickers: p.stickers.map((s) => (set.has(s.id) ? { ...s, scale: scaleForSize(project, opts.base?.get(s.id) ?? s, targetMm) } : s)),
    }),
    { history: opts.history },
  );
}

/** Recalcula as linhas de corte de vários adesivos e organiza a folha sozinha. */
export async function finishGroupResize(ids: string[]) {
  await recomputeMany(ids);
  await fitSheet({ quiet: true });
}

/** Deixa todos com o mesmo lado maior (em mm) e arruma a folha. Um único "desfazer" volta o tamanho. */
export async function setGroupSize(ids: string[], targetMm: number) {
  setGroupScales(ids, targetMm, { history: true });
  await finishGroupResize(ids);
}

/** Aplica a mesma mudança de corte (margem, formato, suavização) a vários adesivos. */
export async function changeCutMany(ids: string[], patch: Partial<Sticker>) {
  const set = new Set(ids);
  P().update((p) => ({ ...p, stickers: p.stickers.map((s) => (set.has(s.id) ? { ...s, ...patch } : s)) }), { history: true });
  if (patch.offsetMm !== undefined && P().project?.borderPreset !== "personalizada")
    P().update((p) => ({ ...p, borderPreset: "personalizada" }));
  await recomputeMany(ids);
  await fitSheet({ quiet: true });
}

export function rotateMany90(ids: string[]) {
  const set = new Set(ids);
  P().update(
    (p) => ({
      ...p,
      stickers: p.stickers.map((s) => (set.has(s.id) ? { ...s, rotation: (((s.rotation + 90) % 360) + 360) % 360 } : s)),
    }),
    { history: true },
  );
}

export function setApprovedMany(ids: string[], approved: boolean) {
  const set = new Set(ids);
  P().update((p) => ({ ...p, stickers: p.stickers.map((s) => (set.has(s.id) ? { ...s, approved } : s)) }), { history: true });
}

export async function deleteMany(ids: string[]) {
  if (!ids.length) return;
  if (ids.length === 1) return deleteSticker(ids[0]);
  const ok = await useApp.getState().confirm({
    title: `Excluir ${ids.length} adesivos?`,
    message: "Eles vão sair da folha. Você pode desfazer depois com Ctrl+Z.",
    confirmLabel: "Excluir todos",
    danger: true,
  });
  if (!ok) return;
  const set = new Set(ids);
  P().update((p) => ({ ...p, stickers: p.stickers.filter((x) => !set.has(x.id)) }), { history: true });
  P().setMulti([]);
}

export function selectAll() {
  const project = P().project;
  if (project) P().setMulti(project.stickers.map((s) => s.id));
}
