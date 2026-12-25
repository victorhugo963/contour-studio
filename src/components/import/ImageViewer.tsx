import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { IconButton, Spinner } from "../ui";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

interface View {
  scale: number;
  x: number;
  y: number;
}

/** Visualizador com zoom (roda do mouse / botões) e arrastar para mover. Use key={src} ao trocar de imagem. */
export function ImageViewer({ src }: { src: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [fitMode, setFitMode] = useState(true);
  const [failed, setFailed] = useState(false);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const fit = useCallback(() => {
    const box = boxRef.current;
    if (!box || !natural) return;
    const cw = box.clientWidth;
    const ch = box.clientHeight;
    const scale = Math.min(cw / natural.w, ch / natural.h) * 0.92;
    setView({ scale, x: (cw - natural.w * scale) / 2, y: (ch - natural.h * scale) / 2 });
    setFitMode(true);
  }, [natural]);

  useLayoutEffect(() => {
    if (fitMode) fit();
  }, [natural, fit, fitMode]);

  // reajusta quando a janela muda de tamanho (se estiver em "Ajustar à tela")
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      if (fitMode) fit();
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit, fitMode]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setFitMode(false);
    setView((v) => {
      const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor));
      const k = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);

  const zoomCenter = (factor: number) => {
    const box = boxRef.current;
    if (!box) return;
    zoomAt(factor, box.clientWidth / 2, box.clientHeight / 2);
  };

  // listener nativo para poder impedir a rolagem da página
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setFitMode(false);
    setView((v) => ({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-soft">
      <div
        ref={boxRef}
        className={`checker absolute inset-0 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={fit}
      >
        {!failed && (
          <img
            src={src}
            alt="Sua imagem"
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setFailed(true)}
            className="absolute left-0 top-0 max-w-none origin-top-left select-none"
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              visibility: natural ? "visible" : "hidden",
              imageRendering: view.scale > 2 ? "pixelated" : "auto",
            }}
          />
        )}
        {!natural && !failed && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner className="size-10" />
          </div>
        )}
        {failed && (
          <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-slate-500">
            Não consegui mostrar a imagem aqui, mas ela foi guardada no projeto.
          </div>
        )}
      </div>

      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-slate-100 bg-white/95 p-1.5 shadow-lift backdrop-blur">
        <IconButton label="Diminuir" onClick={() => zoomCenter(1 / 1.25)} disabled={!natural}>
          <Minus className="size-5" />
        </IconButton>
        <span className="w-14 text-center text-sm font-semibold tabular-nums text-slate-600">{Math.round(view.scale * 100)}%</span>
        <IconButton label="Aumentar" onClick={() => zoomCenter(1.25)} disabled={!natural}>
          <Plus className="size-5" />
        </IconButton>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <button
          onClick={fit}
          disabled={!natural}
          className={`flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition cursor-pointer disabled:opacity-40 ${
            fitMode ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Maximize className="size-4" /> Ajustar à tela
        </button>
      </div>
    </div>
  );
}
