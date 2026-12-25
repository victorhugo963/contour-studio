// Peças comuns dos painéis da direita (um adesivo / vários adesivos).

import { useEffect, useState, type ReactNode } from "react";
import { Circle, RectangleHorizontal, Spline, Square } from "lucide-react";
import { Segmented, Slider } from "../ui";
import { fmtMm } from "../../services/geometry";
import type { CutShape } from "../../types";

export function Section({ title, hint, right, children }: { title: string; hint?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-slate-100 px-5 py-4 last:border-b-0">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h4 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">{title}</h4>
        {right}
      </div>
      {children}
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </section>
  );
}

export const Value = ({ children }: { children: ReactNode }) => <span className="text-base font-bold tabular-nums text-brand-700">{children}</span>;

const SHAPES: { value: CutShape; label: string; icon: ReactNode }[] = [
  { value: "contour", label: "Contorno", icon: <Spline className="size-5" /> },
  { value: "rounded", label: "Arredondado", icon: <RectangleHorizontal className="size-5" /> },
  { value: "rect", label: "Retângulo", icon: <Square className="size-5" /> },
  { value: "circle", label: "Círculo", icon: <Circle className="size-5" /> },
];

/** `value` null = valores diferentes na seleção. */
export function ShapePicker({ value, disabled, onChange }: { value: CutShape | null; disabled?: boolean; onChange: (v: CutShape) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {SHAPES.map((o) => (
        <button
          key={o.value}
          disabled={disabled}
          onClick={() => value !== o.value && onChange(o.value)}
          className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
            value === o.value ? "border-brand-400 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const PRESETS = [
  { mm: 1.5, label: "Fina" },
  { mm: 3, label: "Média" },
  { mm: 5, label: "Grossa" },
];

/** Borda branca em mm: atalhos + slider. Só chama `onCommit` ao soltar/clicar. */
export function MarginControl({ value, disabled, onCommit }: { value: number | null; disabled?: boolean; onCommit: (mm: number) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => setDrag(null), [value]);
  const v = drag ?? value ?? 3;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.mm}
            disabled={disabled}
            onClick={() => value !== p.mm && onCommit(p.mm)}
            className={`rounded-xl border py-1.5 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
              value === p.mm ? "border-brand-400 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Slider value={v} min={0} max={10} step={0.5} onChange={setDrag} onCommit={(x) => !disabled && x !== value && onCommit(x)} />
        <span className="w-14 shrink-0 text-right">
          <Value>{fmtMm(v)}</Value>
        </span>
      </div>
    </div>
  );
}

export function SmoothingControl({ value, disabled, onChange }: { value: number | null; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <div className={disabled ? "pointer-events-none opacity-50" : ""}>
      <Segmented
        value={value == null ? "" : String(value)}
        options={[
          { value: "0", label: "Nenhuma" },
          { value: "1", label: "Leve" },
          { value: "2", label: "Média" },
          { value: "3", label: "Forte" },
        ]}
        onChange={(x) => onChange(Number(x))}
      />
    </div>
  );
}
