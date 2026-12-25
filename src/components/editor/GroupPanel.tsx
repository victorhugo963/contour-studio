// Painel para vários adesivos selecionados: mesmo tamanho, girar, usar, excluir, ajustes em lote.

import { useMemo, useState } from "react";
import { ChevronDown, Eye, EyeOff, Maximize2, Minimize2, RotateCw, Trash2, X } from "lucide-react";
import { Button, Segmented, Slider, inputClass } from "../ui";
import { fmtCm, fmtMm } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import { useApp } from "../../stores/appStore";
import type { CutShape } from "../../types";
import { useEditor } from "./editorStore";
import { changeCutMany, deleteMany, rotateMany90, setApprovedMany, setGroupSize, stickerMaxSideMm } from "./actions";

const SHAPES: { value: CutShape; label: string }[] = [
  { value: "contour", label: "Contorno do desenho" },
  { value: "rect", label: "Retângulo" },
  { value: "rounded", label: "Retângulo arredondado" },
  { value: "circle", label: "Círculo" },
];

export default function GroupPanel() {
  const project = useProject((s) => s.project)!;
  const multiIds = useProject((s) => s.multiIds);
  const busyMap = useEditor((s) => s.busy);
  const globalBusy = useEditor((s) => s.globalBusy);

  const stickers = useMemo(() => {
    const set = new Set(multiIds);
    return project.stickers.filter((s) => set.has(s.id));
  }, [project.stickers, multiIds]);
  const ids = stickers.map((s) => s.id);
  const sizes = stickers.map((s) => stickerMaxSideMm(project, s));
  const minMm = Math.min(...sizes);
  const maxMm = Math.max(...sizes);
  const allSame = maxMm - minMm < 0.6;

  const [cm, setCm] = useState(() => (Math.round(maxMm) / 10).toFixed(1).replace(".", ","));
  const [more, setMore] = useState(false);
  const [off, setOff] = useState(() => stickers[0]?.offsetMm ?? 3);

  const busy = !!globalBusy || ids.some((id) => busyMap[id]);
  const typed = Number(cm.replace(",", "."));
  const sheetMax = Math.max(project.sheet.widthMm, project.sheet.heightMm);
  const valid = isFinite(typed) && typed >= 0.5 && typed * 10 <= sheetMax;
  const approvedCount = stickers.filter((s) => s.approved).length;

  const apply = (mm: number) => {
    setGroupSize(ids, mm);
    setCm((Math.round(mm) / 10).toFixed(1).replace(".", ","));
    useApp.getState().toast(`Pronto! ${ids.length} adesivos com ${fmtCm(mm)} no lado maior.`, "success");
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200/70 bg-white">
      <div className="flex-1 space-y-5 overflow-auto p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-bold text-slate-800">{ids.length} adesivos selecionados</p>
            <p className="text-sm text-slate-500">O que você mudar aqui vale para todos eles.</p>
          </div>
          <button
            title="Limpar seleção"
            aria-label="Limpar seleção"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            onClick={() => useProject.getState().setMulti([])}
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
          <p className="mb-1 font-semibold text-slate-800">Mesmo tamanho para todos</p>
          <p className="mb-3 text-xs text-slate-500">
            {allSame ? `Todos têm ${fmtCm(maxMm)} agora.` : `Hoje vão de ${fmtCm(minMm)} a ${fmtCm(maxMm)}.`} Medida do lado maior de cada adesivo.
          </p>
          <div className="flex items-center gap-2">
            <input
              className={`${inputClass} w-24 text-center text-lg font-semibold`}
              inputMode="decimal"
              value={cm}
              onChange={(e) => setCm(e.target.value.replace(/[^0-9.,]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && valid && !busy && apply(typed * 10)}
            />
            <span className="font-semibold text-slate-600">cm</span>
            <Button className="flex-1" variant="primary" disabled={!valid || busy} onClick={() => apply(typed * 10)}>
              Aplicar
            </Button>
          </div>
          {!valid && cm !== "" && <p className="mt-1 text-xs text-rose-600">Use um valor entre 0,5 cm e {fmtCm(sheetMax)}.</p>}
          {!allSame && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="sm" icon={<Maximize2 className="size-4" />} disabled={busy} onClick={() => apply(maxMm)}>
                Igual ao maior
              </Button>
              <Button size="sm" icon={<Minimize2 className="size-4" />} disabled={busy} onClick={() => apply(minMm)}>
                Igual ao menor
              </Button>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">Depois de mudar o tamanho, use “Organizar automaticamente” para arrumar a folha.</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" icon={<RotateCw className="size-4" />} onClick={() => rotateMany90(ids)}>
            Girar 90°
          </Button>
          {approvedCount < ids.length ? (
            <Button size="sm" icon={<Eye className="size-4" />} onClick={() => setApprovedMany(ids, true)}>
              Usar todos
            </Button>
          ) : (
            <Button size="sm" icon={<EyeOff className="size-4" />} onClick={() => setApprovedMany(ids, false)}>
              Não usar
            </Button>
          )}
        </div>

        <Button className="w-full" variant="ghost" icon={<Trash2 className="size-4 text-rose-500" />} onClick={() => void deleteMany(ids)}>
          <span className="text-rose-600">Excluir os {ids.length} selecionados</span>
        </Button>

        <div className="rounded-2xl border border-slate-200">
          <button
            className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-700 cursor-pointer"
            onClick={() => setMore((v) => !v)}
          >
            Mais opções
            <ChevronDown className={`size-4 transition ${more ? "rotate-180" : ""}`} />
          </button>
          {more && (
            <div className="space-y-5 border-t border-slate-100 px-4 py-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-700">Margem personalizada</p>
                <div className="flex items-center gap-3">
                  <Slider value={off} min={0} max={10} step={0.5} onChange={setOff} onCommit={(v) => !busy && changeCutMany(ids, { offsetMm: v })} />
                  <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">{fmtMm(off)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">Distância entre o desenho e a linha de corte, nos adesivos selecionados.</p>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-700">Suavização</p>
                <Segmented
                  value={stickers.every((s) => s.smoothing === stickers[0].smoothing) ? String(stickers[0].smoothing) : ""}
                  options={[
                    { value: "0", label: "Nenhuma" },
                    { value: "1", label: "Leve" },
                    { value: "2", label: "Média" },
                    { value: "3", label: "Forte" },
                  ]}
                  onChange={(v) => !busy && changeCutMany(ids, { smoothing: Number(v) })}
                />
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-700">Formato do corte</p>
                <div className="grid grid-cols-2 gap-2">
                  {SHAPES.map((o) => {
                    const on = stickers.every((s) => s.shape === o.value);
                    return (
                      <button
                        key={o.value}
                        disabled={busy}
                        onClick={() => !on && changeCutMany(ids, { shape: o.value })}
                        className={`rounded-xl border px-2 py-2 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
                          on ? "border-brand-400 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
