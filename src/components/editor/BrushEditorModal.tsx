// "Corrigir contorno": pincel para adicionar/apagar partes do adesivo.

import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Eraser, PaintbrushVertical, Undo2 } from "lucide-react";
import { Button, Modal, Segmented, Slider } from "../ui";
import { projectFileUrl } from "../../services/api";
import { bounds, pathD } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import type { Stroke } from "../../types";
import { applyMaskEdit } from "./actions";

type Tool = "add" | "erase";

function svgPoint(svg: SVGSVGElement, clientX: number, clientY: number): [number, number] {
  const ctm = svg.getScreenCTM();
  if (!ctm) return [0, 0];
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return [p.x, p.y];
}

export default function BrushEditorModal({ stickerId, onClose }: { stickerId: string; onClose: () => void }) {
  const project = useProject((s) => s.project)!;
  const s = project.stickers.find((x) => x.id === stickerId);

  // região visível (pixels de trabalho)
  const vb = useMemo(() => {
    if (!s) return { x: 0, y: 0, w: 1, h: 1 };
    const b = bounds([
      ...s.contour,
      [s.cutoutOrigin[0], s.cutoutOrigin[1]],
      [s.cutoutOrigin[0] + s.cutoutSize[0], s.cutoutOrigin[1] + s.cutoutSize[1]],
    ]);
    const pad = Math.max(20, Math.max(b.w, b.h) * 0.3);
    return { x: b.x0 - pad, y: b.y0 - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stickerId]);

  const region = Math.max(vb.w, vb.h);
  const minR = Math.max(1, region / 250);
  const maxR = Math.max(minR + 1, region / 8);
  const [tool, setTool] = useState<Tool>("add");
  const [radius, setRadius] = useState(() => Math.max(minR, Math.min(maxR, region / 40)));
  const [groups, setGroups] = useState<Stroke[][]>([]);
  const [applying, setApplying] = useState(false);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const painting = useRef<{ last: [number, number] } | null>(null);

  const d = useMemo(() => (s ? pathD(s.contour) : ""), [s?.contour]);
  if (!s) return null;

  const add = tool === "add";

  const pushPoint = (p: [number, number], first: boolean) => {
    const pts: Stroke[] = [];
    const last = painting.current?.last;
    if (!first && last) {
      // amostra ao longo do movimento a cada ~r/2
      const dist = Math.hypot(p[0] - last[0], p[1] - last[1]);
      const step = Math.max(0.5, radius / 2);
      const n = Math.floor(dist / step);
      if (n === 0) return;
      for (let i = 1; i <= n; i++) {
        const t = (i * step) / dist;
        pts.push({ x: last[0] + (p[0] - last[0]) * t, y: last[1] + (p[1] - last[1]) * t, r: radius, add });
      }
    } else {
      pts.push({ x: p[0], y: p[1], r: radius, add });
    }
    const end = pts[pts.length - 1];
    painting.current = { last: [end.x, end.y] };
    setGroups((g) => (first ? [...g, pts] : [...g.slice(0, -1), [...(g[g.length - 1] ?? []), ...pts]]));
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || applying) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = svgPoint(e.currentTarget, e.clientX, e.clientY);
    painting.current = null;
    pushPoint(p, true);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const p = svgPoint(e.currentTarget, e.clientX, e.clientY);
    setHover(p);
    if (painting.current) pushPoint(p, false);
  };
  const onUp = () => {
    painting.current = null;
  };

  const strokes = groups.flat();
  const apply = async () => {
    if (!strokes.length) return onClose();
    setApplying(true);
    const ok = await applyMaskEdit(s.id, strokes);
    setApplying(false);
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={() => !applying && onClose()}
      title="Corrigir contorno"
      width="max-w-5xl"
      footer={
        <>
          <Button onClick={onClose} disabled={applying}>
            Cancelar
          </Button>
          <Button variant="primary" loading={applying} disabled={!strokes.length} onClick={() => void apply()}>
            Aplicar
          </Button>
        </>
      }
    >
      <p className="mb-4 text-slate-600">
        Pinte com o mouse: <b>Adicionar área</b> inclui partes que ficaram de fora, <b>Apagar área</b> tira pedaços que não são do desenho.
        A área roxa é o adesivo atual.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Segmented<Tool>
          value={tool}
          onChange={setTool}
          options={[
            {
              value: "add",
              label: (
                <span className="flex items-center gap-1.5">
                  <PaintbrushVertical className="size-4" /> Adicionar área
                </span>
              ),
            },
            {
              value: "erase",
              label: (
                <span className="flex items-center gap-1.5">
                  <Eraser className="size-4" /> Apagar área
                </span>
              ),
            },
          ]}
        />
        <div className="flex min-w-64 flex-1 items-center gap-3">
          <span className="text-sm font-semibold text-slate-700 whitespace-nowrap">Tamanho do pincel</span>
          <span className="text-xs text-slate-400">Pequeno</span>
          <Slider value={radius} min={minR} max={maxR} step={(maxR - minR) / 100} onChange={setRadius} />
          <span className="text-xs text-slate-400">Grande</span>
        </div>
        <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" />} disabled={!groups.length} onClick={() => setGroups((g) => g.slice(0, -1))}>
          Desfazer pincelada
        </Button>
      </div>
      <div className="checker overflow-hidden rounded-2xl border border-slate-200">
        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="block h-[58vh] w-full touch-none"
          style={{ cursor: "none" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <mask id="cs-brush-mask" maskUnits="userSpaceOnUse">
              <image
                href={projectFileUrl(project.id, s.maskFile, s.rev)}
                x={s.maskOrigin[0]}
                y={s.maskOrigin[1]}
                width={s.maskSize[0]}
                height={s.maskSize[1]}
                preserveAspectRatio="none"
                style={{ imageRendering: "pixelated" }}
              />
            </mask>
          </defs>
          <image
            href={projectFileUrl(project.id, project.source.file)}
            x={0}
            y={0}
            width={project.source.workWidth}
            height={project.source.workHeight}
            preserveAspectRatio="none"
          />
          <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#7c3aed" fillOpacity={0.28} mask="url(#cs-brush-mask)" />
          {strokes.map((st, i) => (
            <circle key={i} cx={st.x} cy={st.y} r={st.r} fill={st.add ? "#10b981" : "#f43f5e"} fillOpacity={0.35} />
          ))}
          <path d={d} fill="none" stroke="#e6007e" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {hover && (
            <circle
              cx={hover[0]}
              cy={hover[1]}
              r={radius}
              fill="none"
              stroke={add ? "#059669" : "#e11d48"}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
        </svg>
      </div>
      <p className="mt-2 text-sm text-slate-500">A linha rosa mostra o corte atual. Ela será refeita quando você clicar em Aplicar.</p>
    </Modal>
  );
}
