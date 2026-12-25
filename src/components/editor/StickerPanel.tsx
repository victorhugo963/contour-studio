// Painel do adesivo selecionado (simples por padrão, ajustes finos em "Mais opções").

import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, Combine, Copy, Paintbrush, RotateCw, Scissors, Trash2, MousePointerClick } from "lucide-react";
import { Button, Segmented, Slider, inputClass } from "../ui";
import { fmtCm, fmtMm } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import type { CutShape, Sticker } from "../../types";
import { useEditor } from "./editorStore";
import GroupPanel from "./GroupPanel";
import {
  changeCut,
  deleteSticker,
  duplicateSticker,
  endGesture,
  renameSticker,
  rotate90,
  scaleForSize,
  splitSticker,
  stickerMaxSideMm,
} from "./actions";

const SHAPES: { value: CutShape; label: string }[] = [
  { value: "contour", label: "Contorno do desenho" },
  { value: "rect", label: "Retângulo" },
  { value: "rounded", label: "Retângulo arredondado" },
  { value: "circle", label: "Círculo" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-slate-700">{title}</p>
      {children}
    </div>
  );
}

export default function StickerPanel() {
  const project = useProject((s) => s.project)!;
  const selectedId = useProject((s) => s.selectedId);
  const multiCount = useProject((s) => s.multiIds.filter((id) => s.project?.stickers.some((x) => x.id === id)).length);
  const multiKey = useProject((s) => s.multiIds.join(","));
  if (multiCount > 1) return <GroupPanel key={multiKey} />;
  const s = project.stickers.find((x) => x.id === selectedId);
  if (!s) {
    return (
      <aside className="flex w-80 shrink-0 flex-col items-center justify-center gap-3 border-l border-slate-200/70 bg-white p-8 text-center">
        <div className="flex size-14 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
          <MousePointerClick className="size-7" />
        </div>
        <p className="font-semibold text-slate-800">Clique em um adesivo</p>
        <p className="text-sm text-slate-500">Para mudar o tamanho, girar ou corrigir o contorno, clique nele na folha ou na lista. Para mudar vários de uma vez, segure Ctrl e clique neles, ou use “Selecionar todos” na lista.</p>
      </aside>
    );
  }
  return <Panel key={s.id} s={s} />;
}

function Panel({ s }: { s: Sticker }) {
  const project = useProject((st) => st.project)!;
  const busy = useEditor((st) => !!st.busy[s.id]);
  const globalBusy = useEditor((st) => st.globalBusy);
  const mergeSourceId = useEditor((st) => st.mergeSourceId);
  const setModal = useEditor((st) => st.setModal);
  const setMergeSource = useEditor((st) => st.setMergeSource);

  const [name, setName] = useState(s.name);
  useEffect(() => setName(s.name), [s.name]);
  const [more, setMore] = useState(false);
  const [dragCm, setDragCm] = useState<number | null>(null);
  const [dragOff, setDragOff] = useState<number | null>(null);

  const sizeMm = stickerMaxSideMm(project, s);
  const sheetMax = Math.min(project.sheet.widthMm, project.sheet.heightMm) - 2 * project.sheet.marginMm;
  const maxCm = Math.max(Math.ceil(sizeMm / 10), Math.floor(Math.max(20, sheetMax) / 10));
  const sizeCm = dragCm ?? Math.round(sizeMm) / 10;

  const onSize = (cm: number) => {
    setDragCm(cm);
    const sc = scaleForSize(project, s, cm * 10);
    changeCut(s.id, { scale: sc }, { gesture: `size-${s.id}`, delay: 250 });
  };
  const commitSize = () => {
    setDragCm(null);
    endGesture();
  };

  const offset = dragOff ?? s.offsetMm;
  const onOffset = (mm: number) => {
    setDragOff(mm);
    changeCut(s.id, { offsetMm: mm }, { gesture: `off-${s.id}` });
    if (useProject.getState().project?.borderPreset !== "personalizada")
      useProject.getState().update((p) => ({ ...p, borderPreset: "personalizada" }));
  };

  const disabled = busy || !!globalBusy;

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200/70 bg-white">
      <div className="flex-1 space-y-5 overflow-auto p-5">
        <div>
          <label className="mb-1.5 block text-sm font-semibold text-slate-700">Nome</label>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => renameSticker(s.id, name)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") {
                setName(s.name);
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
        </div>

        {s.warning && (
          <div className="flex gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <span>{s.warning}</span>
          </div>
        )}

        <Section title="Tamanho">
          <div className="flex items-center gap-3">
            <Slider value={sizeCm} min={1} max={maxCm} step={0.1} onChange={onSize} onCommit={commitSize} />
            <span className="w-16 shrink-0 text-right font-semibold tabular-nums text-slate-800">{fmtCm(sizeCm * 10)}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Medida do lado maior do adesivo.</p>
        </Section>

        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" icon={<RotateCw className="size-4" />} onClick={() => rotate90(s.id)}>
            Girar 90°
          </Button>
          <Button size="sm" icon={<Copy className="size-4" />} disabled={disabled} onClick={() => void duplicateSticker(s.id)}>
            Duplicar
          </Button>
        </div>

        {s.hasWhiteBorder && (
          <label className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-brand-600 cursor-pointer"
              checked={s.useExistingBorder}
              onChange={(e) => changeCut(s.id, { useExistingBorder: e.target.checked }, { delay: 0 })}
            />
            <span className="text-sm text-slate-700">
              <span className="block font-semibold">Usar a borda branca que o desenho já tem</span>
              A máquina corta em volta da borda branca original, sem aumentar o adesivo.
            </span>
          </label>
        )}

        <div className="space-y-2">
          <Button className="w-full" icon={<Paintbrush className="size-4" />} disabled={disabled} onClick={() => setModal({ kind: "brush", id: s.id })}>
            Corrigir contorno
          </Button>
          <Button
            className="w-full"
            icon={<Scissors className="size-4" />}
            disabled={disabled}
            loading={globalBusy === "split" && busy}
            onClick={() => void splitSticker(s.id)}
          >
            Separar desenhos grudados
          </Button>
          {mergeSourceId === s.id ? (
            <div className="rounded-2xl border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800">
              Agora clique no outro adesivo que você quer juntar com este.
              <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setMergeSource(null)}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button
              className="w-full"
              icon={<Combine className="size-4" />}
              disabled={disabled || project.stickers.length < 2}
              loading={globalBusy === "merge" && busy}
              onClick={() => setMergeSource(s.id)}
            >
              Juntar com outro
            </Button>
          )}
          <Button className="w-full" variant="ghost" icon={<Trash2 className="size-4 text-rose-500" />} onClick={() => void deleteSticker(s.id)}>
            <span className="text-rose-600">Excluir</span>
          </Button>
        </div>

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
              <Section title="Margem personalizada">
                <div className="flex items-center gap-3">
                  <Slider
                    value={offset}
                    min={0}
                    max={10}
                    step={0.5}
                    onChange={onOffset}
                    onCommit={() => {
                      setDragOff(null);
                      endGesture();
                    }}
                  />
                  <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">{fmtMm(offset)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Distância entre o desenho e a linha de corte, só neste adesivo.
                  {s.useExistingBorder && " (Desligue “Usar a borda branca” para que isto tenha efeito.)"}
                </p>
              </Section>
              <Section title="Suavização">
                <Segmented
                  value={String(s.smoothing)}
                  options={[
                    { value: "0", label: "Nenhuma" },
                    { value: "1", label: "Leve" },
                    { value: "2", label: "Média" },
                    { value: "3", label: "Forte" },
                  ]}
                  onChange={(v) => changeCut(s.id, { smoothing: Number(v) }, { delay: 0 })}
                />
              </Section>
              <Section title="Formato do corte">
                <div className="grid grid-cols-2 gap-2">
                  {SHAPES.map((o) => (
                    <button
                      key={o.value}
                      onClick={() => s.shape !== o.value && changeCut(s.id, { shape: o.value }, { delay: 0 })}
                      className={`rounded-xl border px-2 py-2 text-sm font-semibold transition cursor-pointer ${
                        s.shape === o.value ? "border-brand-400 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </Section>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
