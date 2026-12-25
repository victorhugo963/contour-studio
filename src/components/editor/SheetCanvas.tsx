// Folha em mm com zoom, arrastar, girar e redimensionar adesivos.

import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Loader2, Maximize, Minus, Plus } from "lucide-react";
import { projectFileUrl } from "../../services/api";
import { bounds, fmtCm, pathD, regKeepout, regMarkRects, stickerContourMm, stickerK, stickerSvgTransform, type LayoutIssues } from "../../services/geometry";
import Rulers, { type Extent } from "./Rulers";
import { useProject } from "../../stores/projectStore";
import type { Project, Pt, Sticker } from "../../types";
import { useEditor, type ViewMode } from "./editorStore";
import { mergeStickers, scheduleRecompute } from "./actions";

const CUT = "#e6007e";
const MIN_Z = 0.3;
const MAX_Z = 40;

interface View {
  z: number; // px por mm
  tx: number;
  ty: number;
}

type Drag =
  | { kind: "move"; id: string; sx: number; sy: number; start: Pt; orig: Pt; moved: boolean; group?: Map<string, Pt>; toggle?: boolean }
  | { kind: "pan"; sx: number; sy: number; tx: number; ty: number; moved: boolean; empty: boolean }
  | { kind: "rotate"; id: string; c: Pt; moved: boolean }
  | { kind: "scale"; id: string; c: Pt; startDist: number; origScale: number; moved: boolean };

// ------------------------------------------------------------------ adesivo

const StickerView = memo(function StickerView({
  s,
  projectId,
  baseMmPerPx,
  mode,
  issue,
}: {
  s: Sticker;
  projectId: string;
  baseMmPerPx: number;
  mode: ViewMode;
  issue: boolean;
}) {
  const d = useMemo(() => pathD(s.contour), [s.contour]);
  const transform = stickerSvgTransform({ baseMmPerPx } as Project, s);
  const showWhite = mode === "borda" || mode === "final";
  const showArt = mode !== "contornos";
  const showLine = mode !== "final";
  return (
    <g data-sticker={s.id} opacity={s.approved ? 1 : 0.3} style={{ cursor: "move" }}>
      {showWhite && (
        <g filter={mode === "borda" ? "url(#cs-shadow)" : undefined}>
          <path d={d} transform={transform} fill="#fff" />
        </g>
      )}
      <g transform={transform}>
        {showArt && (
          <image
            href={projectFileUrl(projectId, s.cutoutFile, s.rev)}
            x={s.cutoutOrigin[0]}
            y={s.cutoutOrigin[1]}
            width={s.cutoutSize[0]}
            height={s.cutoutSize[1]}
            preserveAspectRatio="none"
            style={{ pointerEvents: "none" }}
          />
        )}
        {issue && mode !== "final" && (
          <path d={d} fill="none" stroke="#ef4444" strokeOpacity={0.55} strokeWidth={6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        )}
        {showLine && (
          <path
            d={d}
            fill="none"
            stroke={s.approved ? CUT : "#94a3b8"}
            strokeDasharray={s.approved ? undefined : "4 3"}
            strokeWidth={1.4}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        )}
        {/* área de clique */}
        <path d={d} fill="transparent" stroke="transparent" strokeWidth={8} vectorEffect="non-scaling-stroke" pointerEvents="all" />
      </g>
    </g>
  );
});

// ------------------------------------------------------------------ tela

export default function SheetCanvas({ issues }: { issues: LayoutIssues }) {
  const project = useProject((s) => s.project)!;
  const selectedId = useProject((s) => s.selectedId);
  const multiIds = useProject((s) => s.multiIds);
  const viewMode = useEditor((s) => s.viewMode);
  const busy = useEditor((s) => s.busy);
  const mergeSourceId = useEditor((s) => s.mergeSourceId);

  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ z: 2, tx: 40, ty: 40 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<Drag | null>(null);
  const [space, setSpace] = useState(false);
  const spaceRef = useRef(false);
  const [panning, setPanning] = useState(false);

  const sheetW = project.sheet.widthMm;
  const sheetH = project.sheet.heightMm;
  const margin = project.sheet.marginMm;

  // tamanho do container
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const pad = 56;
    const z = Math.max(MIN_Z, Math.min((w - pad * 2) / sheetW, (h - pad * 2) / sheetH));
    setView({ z, tx: (w - sheetW * z) / 2, ty: (h - sheetH * z) / 2 });
  }, [sheetW, sheetH]);

  const hasSize = size.w > 0 && size.h > 0;
  useEffect(() => {
    if (hasSize) fit();
  }, [hasSize, fit]);

  const zoomAt = useCallback((factor: number, mx: number, my: number) => {
    const v = viewRef.current;
    const z = Math.max(MIN_Z, Math.min(MAX_Z, v.z * factor));
    const f = z / v.z;
    setView({ z, tx: mx - (mx - v.tx) * f, ty: my - (my - v.ty) * f });
  }, []);

  // roda do mouse (não-passivo para impedir rolagem)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      } else {
        const v = viewRef.current;
        setView({ ...v, tx: v.tx - e.deltaX });
      }
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [zoomAt]);

  // barra de espaço = mão para mover a visão
  useEffect(() => {
    const isField = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isField(e.target) || useEditor.getState().modal) return;
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpace(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceRef.current = false;
      setSpace(false);
    };
    const blur = () => {
      spaceRef.current = false;
      setSpace(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const toMm = (clientX: number, clientY: number): Pt => {
    const r = wrapRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [(clientX - r.left - v.tx) / v.z, (clientY - r.top - v.ty) / v.z];
  };

  const capture = (e: RPointerEvent) => {
    try {
      wrapRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignora */
    }
  };

  const startPan = (e: RPointerEvent, empty: boolean) => {
    const v = viewRef.current;
    drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, tx: v.tx, ty: v.ty, moved: false, empty };
    setPanning(true);
    capture(e);
  };

  const onBackgroundDown = (e: RPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    startPan(e, e.button === 0 && !spaceRef.current);
  };

  const onStickerDown = (e: RPointerEvent<SVGSVGElement>) => {
    const target = (e.target as Element).closest("[data-sticker]");
    if (!target) return;
    if (e.button === 1 || spaceRef.current) return; // vai para o fundo (mover visão)
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const id = target.getAttribute("data-sticker")!;
    const st = useProject.getState();
    const merge = useEditor.getState().mergeSourceId;
    if (merge) {
      if (merge !== id) void mergeStickers(merge, id);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      st.toggleMulti(id);
      return;
    }
    const s = st.project?.stickers.find((x) => x.id === id);
    if (!s) return;
    let group: Map<string, Pt> | undefined;
    if (st.multiIds.includes(id)) {
      // arrasta todos os selecionados juntos
      const ids = new Set(st.multiIds);
      group = new Map(st.project!.stickers.filter((x) => ids.has(x.id)).map((x) => [x.id, [x.x, x.y] as Pt]));
    } else st.select(id);
    drag.current = { kind: "move", id, sx: e.clientX, sy: e.clientY, start: toMm(e.clientX, e.clientY), orig: [s.x, s.y], moved: false, group };
    capture(e);
  };

  const startHandle = (e: RPointerEvent, kind: "rotate" | "scale", s: Sticker) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const c: Pt = [s.x, s.y];
    if (kind === "rotate") drag.current = { kind, id: s.id, c, moved: false };
    else {
      const p = toMm(e.clientX, e.clientY);
      drag.current = { kind, id: s.id, c, startDist: Math.max(0.5, Math.hypot(p[0] - c[0], p[1] - c[1])), origScale: s.scale, moved: false };
    }
    capture(e);
  };

  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const st = useProject.getState();
    if (d.kind === "pan") {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
      return;
    }
    if (d.kind === "move") {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
      if (!d.moved) st.checkpoint();
      d.moved = true;
      const p = toMm(e.clientX, e.clientY);
      const dx = p[0] - d.start[0];
      const dy = p[1] - d.start[1];
      const g = d.group;
      if (g) {
        st.update((pr) => ({
          ...pr,
          stickers: pr.stickers.map((x) => {
            const o = g.get(x.id);
            return o ? { ...x, x: o[0] + dx, y: o[1] + dy } : x;
          }),
        }));
      } else st.updateSticker(d.id, { x: d.orig[0] + dx, y: d.orig[1] + dy });
      return;
    }
    const p = toMm(e.clientX, e.clientY);
    if (!d.moved) st.checkpoint();
    d.moved = true;
    if (d.kind === "rotate") {
      let a = (Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) * 180) / Math.PI + 90;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      a = ((a % 360) + 360) % 360;
      st.updateSticker(d.id, { rotation: Math.round(a * 10) / 10 });
    } else {
      const dist = Math.hypot(p[0] - d.c[0], p[1] - d.c[1]);
      const scale = Math.max(0.02, Math.min(d.origScale * 20, (d.origScale * dist) / d.startDist));
      st.updateSticker(d.id, { scale });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    if (!d) return;
    if (d.kind === "pan" && !d.moved && d.empty) {
      if (useEditor.getState().mergeSourceId) useEditor.getState().setMergeSource(null);
      else useProject.getState().select(null);
    }
    if (d.kind === "scale" && d.moved) scheduleRecompute(d.id, 0);
    // clique simples (sem arrastar) num adesivo do grupo: fica só ele selecionado
    if (d.kind === "move" && d.group && !d.moved) useProject.getState().select(d.id);
  };

  const selected = project.stickers.find((s) => s.id === selectedId) ?? null;
  // caixa (mm) do que está selecionado, para a régua e a etiqueta de medida
  const selExtent: Extent | null = (() => {
    const ids = multiIds.length > 1 ? new Set(multiIds) : selected ? new Set([selected.id]) : null;
    if (!ids) return null;
    const pts = project.stickers.filter((s) => ids.has(s.id)).flatMap((s) => stickerContourMm(project, s));
    if (!pts.length) return null;
    const b = bounds(pts);
    return { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 };
  })();
  const z = view.z;
  const cursor = panning ? "grabbing" : space ? "grab" : mergeSourceId ? "copy" : "default";

  return (
    <div
      ref={wrapRef}
      className="relative h-full w-full overflow-hidden bg-slate-100 touch-none"
      style={{
        cursor,
        backgroundImage: "radial-gradient(rgb(148 163 184 / 0.35) 1px, transparent 1px)",
        backgroundSize: "18px 18px",
      }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="absolute inset-0 h-full w-full" onPointerDown={onStickerDown}>
        <defs>
          <filter id="cs-paper" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.14" />
          </filter>
          <filter id="cs-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0.5" stdDeviation="0.7" floodColor="#0f172a" floodOpacity="0.28" />
          </filter>
          <pattern id="cs-hatch" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="2" height="2" fill="rgb(148 163 184 / 0.12)" />
            <line x1="0" y1="0" x2="0" y2="2" stroke="rgb(100 116 139 / 0.35)" strokeWidth="0.5" />
          </pattern>
        </defs>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${z})`}>
          <rect x={0} y={0} width={sheetW} height={sheetH} fill="#fff" filter="url(#cs-paper)" />
          {margin > 0 && (
            <rect
              x={margin}
              y={margin}
              width={Math.max(0, sheetW - 2 * margin)}
              height={Math.max(0, sheetH - 2 * margin)}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth={1}
              strokeDasharray="6 5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {project.sheet.regMarks !== false && (
            <g pointerEvents="none">
              <title>Marcas de registro (a Cameo lê estas marcas). Não coloque adesivos na área riscada.</title>
              {regKeepout(project.sheet).map((r, i) => (
                <rect key={`k${i}`} x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill="url(#cs-hatch)" />
              ))}
              {regMarkRects(project.sheet).map((r, i) => (
                <rect key={`m${i}`} x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill="#111827" />
              ))}
            </g>
          )}
          {project.stickers.map((s) => (
            <StickerView
              key={s.id}
              s={s}
              projectId={project.id}
              baseMmPerPx={project.baseMmPerPx}
              mode={viewMode}
              issue={issues.outside.has(s.id) || issues.overlapping.has(s.id)}
            />
          ))}
          {mergeSourceId &&
            (() => {
              const m = project.stickers.find((s) => s.id === mergeSourceId);
              if (!m) return null;
              return (
                <path
                  d={pathD(m.contour)}
                  transform={stickerSvgTransform(project, m)}
                  fill="rgb(124 58 237 / 0.12)"
                  stroke="#7c3aed"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              );
            })()}
          {multiIds.length > 1 &&
            project.stickers
              .filter((s) => multiIds.includes(s.id))
              .map((s) => (
                <path
                  key={`m-${s.id}`}
                  d={pathD(s.contour)}
                  transform={stickerSvgTransform(project, s)}
                  fill="rgb(124 58 237 / 0.08)"
                  stroke="#7c3aed"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              ))}
          {selected && !mergeSourceId && <SelectionBox project={project} s={selected} z={z} onHandle={startHandle} />}
        </g>
      </svg>

      <Rulers view={view} w={size.w} h={size.h} sheetW={sheetW} sheetH={sheetH} sel={selExtent} />
      {selExtent && !panning && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-lg bg-brand-700 px-2 py-0.5 text-xs font-semibold text-white shadow-soft tabular-nums"
          style={{ left: view.tx + ((selExtent.x0 + selExtent.x1) / 2) * z, top: Math.max(28, view.ty + selExtent.y1 * z + 8) }}
        >
          {fmtCm(selExtent.x1 - selExtent.x0)} × {fmtCm(selExtent.y1 - selExtent.y0)}
        </div>
      )}

      {/* indicadores de carregamento por adesivo */}
      {project.stickers
        .filter((s) => busy[s.id])
        .map((s) => (
          <div
            key={s.id}
            className="pointer-events-none absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow-soft"
            style={{ left: view.tx + s.x * z, top: view.ty + s.y * z }}
          >
            <Loader2 className="size-5 animate-spin text-brand-600" />
          </div>
        ))}

      {/* controles de zoom */}
      <div
        className="absolute bottom-4 right-4 flex items-center gap-1 rounded-2xl bg-white/95 p-1 shadow-lift border border-slate-100"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          className="flex size-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
          title="Diminuir zoom"
          onClick={() => zoomAt(1 / 1.25, size.w / 2, size.h / 2)}
        >
          <Minus className="size-4" />
        </button>
        <span className="w-12 text-center text-xs font-semibold text-slate-500 tabular-nums">{Math.round((z / 3.78) * 100)}%</span>
        <button
          className="flex size-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"
          title="Aumentar zoom"
          onClick={() => zoomAt(1.25, size.w / 2, size.h / 2)}
        >
          <Plus className="size-4" />
        </button>
        <button
          className="ml-1 flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          onClick={fit}
        >
          <Maximize className="size-4" /> Ver folha inteira
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ seleção

function SelectionBox({
  project,
  s,
  z,
  onHandle,
}: {
  project: Project;
  s: Sticker;
  z: number;
  onHandle: (e: RPointerEvent, kind: "rotate" | "scale", s: Sticker) => void;
}) {
  const b = useMemo(() => bounds(s.contour), [s.contour]);
  if (!isFinite(b.w)) return null;
  const k = stickerK(project, s);
  const pad = 2 / z + 0.8;
  const x0 = (b.x0 - s.center[0]) * k - pad;
  const y0 = (b.y0 - s.center[1]) * k - pad;
  const x1 = (b.x1 - s.center[0]) * k + pad;
  const y1 = (b.y1 - s.center[1]) * k + pad;
  const px = 1 / z; // 1 pixel de tela em mm
  const rotY = y0 - 28 * px;
  return (
    <g transform={`translate(${s.x} ${s.y}) rotate(${s.rotation})`}>
      <rect
        x={x0}
        y={y0}
        width={x1 - x0}
        height={y1 - y0}
        fill="none"
        stroke="#7c3aed"
        strokeWidth={1.5}
        strokeDasharray="5 4"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      <line x1={(x0 + x1) / 2} y1={y0} x2={(x0 + x1) / 2} y2={rotY} stroke="#7c3aed" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <g style={{ cursor: "grab" }} onPointerDown={(e) => onHandle(e, "rotate", s)}>
        <title>Girar (segure Shift para girar de 15 em 15 graus)</title>
        <circle cx={(x0 + x1) / 2} cy={rotY} r={9 * px} fill="#fff" stroke="#7c3aed" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <path
          d={`M ${(x0 + x1) / 2 - 4 * px} ${rotY} a ${4 * px} ${4 * px} 0 1 1 ${4 * px} ${4 * px}`}
          fill="none"
          stroke="#7c3aed"
          strokeWidth={1.6}
          vectorEffect="non-scaling-stroke"
        />
      </g>
      <g style={{ cursor: "nwse-resize" }} onPointerDown={(e) => onHandle(e, "scale", s)}>
        <title>Arraste para mudar o tamanho</title>
        <rect
          x={x1 - 7 * px}
          y={y1 - 7 * px}
          width={14 * px}
          height={14 * px}
          rx={3 * px}
          fill="#7c3aed"
          stroke="#fff"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </g>
  );
}
