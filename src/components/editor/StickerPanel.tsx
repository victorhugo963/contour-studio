// Painel da direita: tudo à mostra, do mais usado (tamanho, borda) ao menos usado.
// Mudanças de borda/formato recalculam a linha e reorganizam a folha sozinhas.

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Combine, Copy, MousePointerClick, Paintbrush, RotateCw, Scissors, Trash2 } from "lucide-react";
import { Button, Slider, inputClass } from "../ui";
import { fmtCm } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import type { Sticker } from "../../types";
import { useEditor } from "./editorStore";
import GroupPanel from "./GroupPanel";
import { MarginControl, Section, ShapePicker, SmoothingControl, Value } from "./panelParts";
import {
  autoLayout,
  changeCutAndFit,
  deleteSticker,
  duplicateSticker,
  endGesture,
  recomputeMany,
  renameSticker,
  rotate90,
  scaleForSize,
  softCheckpoint,
  splitSticker,
  stickerMaxSideMm,
} from "./actions";

export const PANEL_W = "w-[19rem] xl:w-[22rem]";

export default function StickerPanel() {
  const project = useProject((s) => s.project)!;
  const selectedId = useProject((s) => s.selectedId);
  const multiCount = useProject((s) => s.multiIds.filter((id) => s.project?.stickers.some((x) => x.id === id)).length);
  const multiKey = useProject((s) => s.multiIds.join(","));
  if (multiCount > 1) return <GroupPanel key={multiKey} />;
  const s = project.stickers.find((x) => x.id === selectedId);
  if (!s) {
    return (
      <aside className={`flex ${PANEL_W} shrink-0 flex-col items-center justify-center gap-3 border-l border-slate-200/70 bg-white p-8 text-center`}>
        <div className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <MousePointerClick className="size-7" />
        </div>
        <p className="font-semibold text-slate-800">Clique em um adesivo</p>
        <p className="text-sm text-slate-500">
          Para mudar tamanho, borda ou formato, clique nele na folha ou na lista. Para mudar vários de uma vez, use “Selecionar todos” na lista (ou
          segure Ctrl e clique).
        </p>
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
  const [dragCm, setDragCm] = useState<number | null>(null);
  const base = useRef<Sticker | null>(null);

  const sizeMm = stickerMaxSideMm(project, s);
  const sheetMax = Math.min(project.sheet.widthMm, project.sheet.heightMm) - 2 * project.sheet.marginMm;
  const maxCm = Math.max(Math.ceil(sizeMm / 10), Math.floor(Math.max(20, sheetMax) / 10));
  const sizeCm = dragCm ?? Math.round(sizeMm) / 10;
  const disabled = busy || !!globalBusy;

  // tamanho: muda ao vivo; ao soltar recalcula a linha e reorganiza a folha
  const onSize = (cm: number) => {
    if (!base.current) base.current = s;
    const b = base.current;
    setDragCm(cm);
    softCheckpoint(`size-${s.id}`);
    useProject.getState().updateSticker(s.id, { scale: scaleForSize(project, b, cm * 10) });
  };
  const commitSize = async () => {
    endGesture();
    base.current = null;
    await recomputeMany([s.id]);
    setDragCm(null);
    await autoLayout({ quiet: true });
  };

  return (
    <aside className={`flex ${PANEL_W} shrink-0 flex-col border-l border-slate-200/70 bg-white`}>
      <div className="flex-1 overflow-auto">
        <div className="px-5 pt-5 pb-3">
          <input
            className={`${inputClass} font-semibold`}
            value={name}
            aria-label="Nome do adesivo"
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
          {s.warning && (
            <div className="mt-3 flex gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{s.warning}</span>
            </div>
          )}
        </div>

        <Section title="Tamanho" right={<Value>{fmtCm(sizeCm * 10)}</Value>} hint="Lado maior do adesivo. Ao soltar, a folha se arruma sozinha.">
          <Slider value={sizeCm} min={1} max={maxCm} step={0.1} onChange={onSize} onCommit={() => void commitSize()} />
        </Section>

        <Section title="Borda branca" hint={s.useExistingBorder ? "Desligue “usar a borda que já tem” para mudar." : "Distância entre o desenho e o corte."}>
          <MarginControl
            value={s.useExistingBorder ? null : s.offsetMm}
            disabled={disabled || s.useExistingBorder}
            onCommit={(mm) => void changeCutAndFit(s.id, { offsetMm: mm })}
          />
          {s.hasWhiteBorder && (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                className="mt-0.5 size-4 cursor-pointer accent-brand-600"
                checked={s.useExistingBorder}
                disabled={disabled}
                onChange={(e) => void changeCutAndFit(s.id, { useExistingBorder: e.target.checked })}
              />
              <span>Usar a borda branca que o desenho já tem</span>
            </label>
          )}
        </Section>

        <Section title="Formato do corte">
          <ShapePicker value={s.shape} disabled={disabled} onChange={(v) => void changeCutAndFit(s.id, { shape: v })} />
        </Section>

        <Section title="Suavização" hint="Deixa a linha de corte mais lisa, sem cantinhos.">
          <SmoothingControl value={s.smoothing} disabled={disabled} onChange={(v) => void changeCutAndFit(s.id, { smoothing: v })} />
        </Section>

        <Section title="Ações">
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" icon={<RotateCw className="size-4" />} onClick={() => rotate90(s.id)}>
              Girar 90°
            </Button>
            <Button size="sm" icon={<Copy className="size-4" />} disabled={disabled} onClick={() => void duplicateSticker(s.id)}>
              Duplicar
            </Button>
            <Button size="sm" icon={<Paintbrush className="size-4" />} disabled={disabled} onClick={() => setModal({ kind: "brush", id: s.id })}>
              Corrigir contorno
            </Button>
            <Button size="sm" icon={<Scissors className="size-4" />} disabled={disabled} loading={globalBusy === "split" && busy} onClick={() => void splitSticker(s.id)}>
              Separar grudados
            </Button>
            {mergeSourceId === s.id ? (
              <Button size="sm" variant="soft" onClick={() => setMergeSource(null)}>
                Cancelar juntar
              </Button>
            ) : (
              <Button
                size="sm"
                icon={<Combine className="size-4" />}
                disabled={disabled || project.stickers.length < 2}
                loading={globalBusy === "merge" && busy}
                onClick={() => setMergeSource(s.id)}
              >
                Juntar com outro
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-4 text-rose-500" />} onClick={() => void deleteSticker(s.id)}>
              <span className="text-rose-600">Excluir</span>
            </Button>
          </div>
          {mergeSourceId === s.id && <p className="mt-2 text-sm text-brand-700">Agora clique no outro adesivo que você quer juntar com este.</p>}
        </Section>
      </div>
    </aside>
  );
}
