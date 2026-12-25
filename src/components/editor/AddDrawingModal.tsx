// "Adicionar desenho": marcar um retângulo em volta de um desenho da imagem original.

import { useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Button, Modal } from "../ui";
import { projectFileUrl } from "../../services/api";
import { pathD } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import { addStickerFromRect } from "./actions";

type Rect = [number, number, number, number];

export default function AddDrawingModal({ onClose }: { onClose: () => void }) {
  const project = useProject((s) => s.project)!;
  const W = project.source.workWidth;
  const H = project.source.workHeight;
  const [rect, setRect] = useState<Rect | null>(null);
  const [adding, setAdding] = useState(false);
  const start = useRef<[number, number] | null>(null);

  const pt = (svg: SVGSVGElement, x: number, y: number): [number, number] => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const p = new DOMPoint(x, y).matrixTransform(ctm.inverse());
    return [Math.max(0, Math.min(W, p.x)), Math.max(0, Math.min(H, p.y))];
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || adding) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pt(e.currentTarget, e.clientX, e.clientY);
    start.current = p;
    setRect([p[0], p[1], 0, 0]);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const s = start.current;
    if (!s) return;
    const p = pt(e.currentTarget, e.clientX, e.clientY);
    setRect([Math.min(s[0], p[0]), Math.min(s[1], p[1]), Math.abs(p[0] - s[0]), Math.abs(p[1] - s[1])]);
  };
  const onUp = () => {
    start.current = null;
  };

  const minSide = Math.max(4, Math.max(W, H) / 200);
  const valid = !!rect && rect[2] >= minSide && rect[3] >= minSide;

  const add = async () => {
    if (!rect || !valid) return;
    setAdding(true);
    const ok = await addStickerFromRect([Math.round(rect[0]), Math.round(rect[1]), Math.round(rect[2]), Math.round(rect[3])]);
    setAdding(false);
    if (ok) onClose();
  };

  // regiões já usadas (na posição original da imagem), para orientar
  const existing = project.stickers.map((s) => ({ id: s.id, d: pathD(s.contour) }));

  return (
    <Modal
      open
      onClose={() => !adding && onClose()}
      title="Adicionar desenho"
      width="max-w-5xl"
      footer={
        <>
          <Button onClick={onClose} disabled={adding}>
            Cancelar
          </Button>
          <Button variant="primary" loading={adding} disabled={!valid} onClick={() => void add()}>
            Adicionar
          </Button>
        </>
      }
    >
      <p className="mb-4 text-slate-600">
        Clique e arraste para desenhar um retângulo em volta do desenho que ficou de fora — o programa encontra o contorno sozinho.
      </p>
      <div className="checker flex justify-center overflow-hidden rounded-2xl border border-slate-200">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block max-h-[60vh] w-full touch-none"
          style={{ cursor: "crosshair", aspectRatio: `${W} / ${H}` }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <image href={projectFileUrl(project.id, project.source.file)} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
          {existing.map((e) => (
            <path key={e.id} d={e.d} fill="none" stroke="#e6007e" strokeOpacity={0.45} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          ))}
          {rect && (
            <>
              <path
                d={`M0 0H${W}V${H}H0Z M${rect[0]} ${rect[1]}v${rect[3]}h${rect[2]}v${-rect[3]}Z`}
                fill="#0f172a"
                fillOpacity={0.35}
                fillRule="evenodd"
                pointerEvents="none"
              />
              <rect
                x={rect[0]}
                y={rect[1]}
                width={rect[2]}
                height={rect[3]}
                fill="none"
                stroke="#7c3aed"
                strokeWidth={2.5}
                strokeDasharray="8 5"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            </>
          )}
        </svg>
      </div>
      <p className="mt-2 text-sm text-slate-500">As linhas rosa claras mostram os desenhos que já viraram adesivos.</p>
    </Modal>
  );
}
