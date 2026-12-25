// Painel para vários adesivos selecionados: tudo à mostra.
// Tamanho com slider (até o máximo que cabe), borda, formato e suavização para todos de uma vez;
// a folha se reorganiza sozinha e, se faltar espaço, todos diminuem por igual.

import { useEffect, useMemo, useRef, useState } from "react";
import { Expand, Eye, EyeOff, Loader2, Maximize2, Minimize2, RotateCw, Trash2, X } from "lucide-react";
import { Button, Slider, inputClass } from "../ui";
import { fmtCm } from "../../services/geometry";
import { api } from "../../services/api";
import { useProject } from "../../stores/projectStore";
import { useApp } from "../../stores/appStore";
import type { Sticker } from "../../types";
import { useEditor } from "./editorStore";
import { MarginControl, Section, ShapePicker, SmoothingControl, Value } from "./panelParts";
import { changeCutMany, deleteMany, finishGroupResize, rotateMany90, setApprovedMany, setGroupScales, setGroupSize, stickerMaxSideMm } from "./actions";

const same = <T,>(xs: T[]): T | null => (xs.length && xs.every((x) => x === xs[0]) ? xs[0] : null);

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
  const busy = !!globalBusy || ids.some((id) => busyMap[id]);
  const approvedCount = stickers.filter((s) => s.approved).length;

  // ---------------- maior tamanho em que todos ainda cabem
  const [fitMm, setFitMm] = useState<number | null>(null);
  const idsKey = ids.join(",");
  const shapeKey = JSON.stringify([project.sheet, stickers.map((s) => [s.offsetMm, s.shape, s.smoothing, s.useExistingBorder, s.rotation, s.approved])]);
  useEffect(() => {
    let alive = true;
    setFitMm(null);
    const t = setTimeout(() => {
      const p = useProject.getState().project;
      if (p) api.maxUniformSize(p, idsKey.split(",")).then((mm) => alive && setFitMm(mm)).catch(() => {});
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [idsKey, shapeKey]);

  const [cm, setCm] = useState(() => (Math.round(maxMm) / 10).toFixed(1).replace(".", ","));
  const typed = Number(cm.replace(",", "."));
  const sheetMax = Math.max(project.sheet.widthMm, project.sheet.heightMm);
  const valid = isFinite(typed) && typed >= 0.5 && typed * 10 <= sheetMax;

  const done = (mm: number) => {
    setCm((Math.round(mm) / 10).toFixed(1).replace(".", ","));
    useApp.getState().toast(`Pronto! ${ids.length} adesivos com ${fmtCm(mm)} e a folha organizada.`, "success");
  };
  const apply = async (mm: number) => {
    await setGroupSize(ids, mm);
    done(mm);
  };

  // ---------------- slider: ao vivo enquanto arrasta; ao soltar recalcula e organiza
  const base = useRef<Map<string, Sticker> | null>(null);
  const [dragCm, setDragCm] = useState<number | null>(null);
  const limitMm = fitMm ?? Math.min(project.sheet.widthMm, project.sheet.heightMm) - 2 * project.sheet.marginMm;
  const sliderMaxCm = Math.max(1.5, Math.floor(limitMm) / 10);
  const currentCm = Math.min(sliderMaxCm, Math.round(maxMm) / 10);
  const onSlide = (v: number) => {
    if (!base.current) {
      useProject.getState().checkpoint();
      base.current = new Map(stickers.map((s) => [s.id, s]));
    }
    setDragCm(v);
    setGroupScales(ids, v * 10, { base: base.current });
  };
  const onSlideEnd = async (v: number) => {
    if (!base.current) return;
    base.current = null;
    await finishGroupResize(ids);
    setDragCm(null);
    done(v * 10);
  };

  const offsets = stickers.map((s) => (s.useExistingBorder ? -1 : s.offsetMm));
  const commonOffset = same(offsets);

  return (
    <aside className="flex w-[19rem] shrink-0 xl:w-[22rem] flex-col border-l border-slate-200/70 bg-white">
      <div className="flex-1 overflow-auto">
        <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-3">
          <div>
            <p className="text-lg font-bold text-slate-800">{ids.length} adesivos selecionados</p>
            <p className="text-sm text-slate-500">O que você mudar aqui vale para todos.</p>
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

        <Section
          title="Mesmo tamanho para todos"
          right={<Value>{fmtCm((dragCm ?? currentCm) * 10)}</Value>}
          hint={`${allSame ? `Todos têm ${fmtCm(maxMm)}.` : `Hoje vão de ${fmtCm(minMm)} a ${fmtCm(maxMm)}.`} Lado maior de cada adesivo. Ao soltar, a folha se arruma sozinha.`}
        >
          <Slider value={dragCm ?? currentCm} min={1} max={sliderMaxCm} step={0.1} onChange={onSlide} onCommit={(v) => void onSlideEnd(v)} />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>1 cm</span>
            <span>{fitMm == null ? "…" : `máximo que cabe: ${fmtCm(fitMm)}`}</span>
          </div>
          <Button
            className="mt-3 w-full"
            variant="primary"
            icon={fitMm == null ? <Loader2 className="size-4 animate-spin" /> : <Expand className="size-4" />}
            disabled={busy || fitMm == null}
            onClick={() => fitMm != null && void apply(fitMm)}
          >
            {fitMm == null ? "Calculando o maior tamanho…" : `Maior tamanho que cabe (${fmtCm(fitMm)})`}
          </Button>
          <div className="mt-2 flex items-center gap-2">
            <input
              className={`${inputClass} w-20 text-center font-semibold`}
              inputMode="decimal"
              aria-label="Tamanho em centímetros"
              value={cm}
              onChange={(e) => setCm(e.target.value.replace(/[^0-9.,]/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && valid && !busy && void apply(typed * 10)}
            />
            <span className="font-semibold text-slate-600">cm</span>
            <Button className="flex-1" size="sm" disabled={!valid || busy} onClick={() => void apply(typed * 10)}>
              Aplicar medida
            </Button>
          </div>
          {!valid && cm !== "" && <p className="mt-1 text-xs text-rose-600">Use um valor entre 0,5 cm e {fmtCm(sheetMax)}.</p>}
          {!allSame && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button size="sm" icon={<Maximize2 className="size-4" />} disabled={busy} onClick={() => void apply(maxMm)}>
                Igual ao maior
              </Button>
              <Button size="sm" icon={<Minimize2 className="size-4" />} disabled={busy} onClick={() => void apply(minMm)}>
                Igual ao menor
              </Button>
            </div>
          )}
        </Section>

        <Section title="Borda branca" hint="Se faltar espaço, todos diminuem um pouco para caber.">
          <MarginControl
            value={commonOffset != null && commonOffset >= 0 ? commonOffset : null}
            disabled={busy}
            onCommit={(mm) => void changeCutMany(ids, { offsetMm: mm, useExistingBorder: false })}
          />
        </Section>

        <Section title="Formato do corte">
          <ShapePicker value={same(stickers.map((s) => s.shape))} disabled={busy} onChange={(v) => void changeCutMany(ids, { shape: v })} />
        </Section>

        <Section title="Suavização">
          <SmoothingControl value={same(stickers.map((s) => s.smoothing))} disabled={busy} onChange={(v) => void changeCutMany(ids, { smoothing: v })} />
        </Section>

        <Section title="Ações">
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
            <Button className="col-span-2" size="sm" variant="ghost" icon={<Trash2 className="size-4 text-rose-500" />} onClick={() => void deleteMany(ids)}>
              <span className="text-rose-600">Excluir os {ids.length} selecionados</span>
            </Button>
          </div>
        </Section>
      </div>
    </aside>
  );
}
