// "Mais opções" da folha: formato, orientação, margens e organização.

import { useState } from "react";
import { Button, Field, Modal, Segmented, inputClass } from "../ui";
import { useProject } from "../../stores/projectStore";
import { SHEET_FORMATS, type Sheet } from "../../types";
import { fitSheet } from "./actions";

const num = (v: string, fallback: number) => {
  const n = Number(v.replace(",", "."));
  return isFinite(n) ? n : fallback;
};

export default function SheetSettingsModal({ onClose }: { onClose: () => void }) {
  const project = useProject((s) => s.project)!;
  const [d, setD] = useState<Sheet>({ ...project.sheet });
  const landscape = d.widthMm > d.heightMm;

  const setFormat = (f: string) => {
    const fmt = SHEET_FORMATS[f];
    if (!fmt) return setD({ ...d, format: f });
    const [w, h] = landscape ? [fmt.h, fmt.w] : [fmt.w, fmt.h];
    setD({ ...d, format: f, widthMm: w, heightMm: h });
  };
  const setOrientation = (o: string) => {
    const wantLand = o === "paisagem";
    const swap = wantLand !== landscape;
    setD({ ...d, orientation: o, widthMm: swap ? d.heightMm : d.widthMm, heightMm: swap ? d.widthMm : d.heightMm });
  };

  const valid = d.widthMm >= 50 && d.heightMm >= 50 && d.widthMm <= 2000 && d.heightMm <= 2000 && d.marginMm >= 0 && d.spacingMm >= 0 && 2 * d.marginMm < Math.min(d.widthMm, d.heightMm);

  const save = async (organize: boolean) => {
    const sheet: Sheet = { ...d, orientation: d.widthMm > d.heightMm ? "paisagem" : "retrato" };
    useProject.getState().update((p) => ({ ...p, sheet }), { history: true });
    onClose();
    if (organize && project.stickers.length) await fitSheet();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Configurar a folha"
      width="max-w-xl"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button disabled={!valid} onClick={() => void save(false)}>
            Salvar
          </Button>
          <Button variant="primary" disabled={!valid} onClick={() => void save(true)}>
            Salvar e organizar
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Tamanho da folha">
          <Segmented
            value={SHEET_FORMATS[d.format] ? d.format : "Personalizado"}
            onChange={setFormat}
            options={[
              { value: "A4", label: "A4" },
              { value: "A3", label: "A3" },
              { value: "Carta", label: "Carta" },
              { value: "Personalizado", label: "Personalizado" },
            ]}
          />
        </Field>
        {!SHEET_FORMATS[d.format] && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Largura (mm)">
              <input
                className={inputClass}
                type="number"
                min={50}
                value={d.widthMm}
                onChange={(e) => setD({ ...d, widthMm: num(e.target.value, d.widthMm) })}
              />
            </Field>
            <Field label="Altura (mm)">
              <input
                className={inputClass}
                type="number"
                min={50}
                value={d.heightMm}
                onChange={(e) => setD({ ...d, heightMm: num(e.target.value, d.heightMm) })}
              />
            </Field>
          </div>
        )}
        <Field label="Orientação">
          <Segmented
            value={landscape ? "paisagem" : "retrato"}
            onChange={setOrientation}
            options={[
              { value: "retrato", label: "Retrato (em pé)" },
              { value: "paisagem", label: "Paisagem (deitada)" },
            ]}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Margem da folha (mm)" hint="A Silhouette precisa de espaço nas bordas para as marcas de registro. Recomendado: 20 mm.">
            <input
              className={inputClass}
              type="number"
              min={0}
              step={1}
              value={d.marginMm}
              onChange={(e) => setD({ ...d, marginMm: Math.max(0, num(e.target.value, d.marginMm)) })}
            />
          </Field>
          <Field label="Espaço entre adesivos (mm)" hint="Distância mínima entre um adesivo e outro.">
            <input
              className={inputClass}
              type="number"
              min={0}
              step={0.5}
              value={d.spacingMm}
              onChange={(e) => setD({ ...d, spacingMm: Math.max(0, num(e.target.value, d.spacingMm)) })}
            />
          </Field>
        </div>
        <label className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
          <input
            type="checkbox"
            className="size-5 accent-brand-600 cursor-pointer"
            checked={d.allowRotation}
            onChange={(e) => setD({ ...d, allowRotation: e.target.checked })}
          />
          <span className="text-sm text-slate-700">
            <span className="block font-semibold">Permitir girar ao organizar</span>
            Gira adesivos quando isso ajuda a caber mais na folha.
          </span>
        </label>
        <div className="rounded-2xl border border-slate-200 p-3 space-y-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-brand-600 cursor-pointer"
              checked={d.regMarks !== false}
              onChange={(e) => setD({ ...d, regMarks: e.target.checked })}
            />
            <span className="text-sm text-slate-700">
              <span className="block font-semibold">Imprimir pelo Contour Studio (com marcas de registro)</span>
              O programa imprime a folha já com as marcas que a Cameo lê. Depois é só abrir as linhas de corte no Silhouette Studio e cortar.
            </span>
          </label>
          {d.regMarks !== false && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Comprimento (mm)">
                  <input className={inputClass} type="number" min={5} step={0.5} value={d.regLengthMm ?? 20}
                    onChange={(e) => setD({ ...d, regLengthMm: Math.max(5, num(e.target.value, d.regLengthMm ?? 20)) })} />
                </Field>
                <Field label="Espessura (mm)">
                  <input className={inputClass} type="number" min={0.1} step={0.1} value={d.regThicknessMm ?? 0.5}
                    onChange={(e) => setD({ ...d, regThicknessMm: Math.min(5, Math.max(0.1, num(e.target.value, d.regThicknessMm ?? 0.5))) })} />
                </Field>
                <Field label="Distância da borda (mm)">
                  <input className={inputClass} type="number" min={0} step={0.5} value={d.regInsetMm ?? 10}
                    onChange={(e) => setD({ ...d, regInsetMm: Math.max(0, num(e.target.value, d.regInsetMm ?? 10)) })} />
                </Field>
              </div>
              <Field label="Estilo das marcas">
                <select
                  className={inputClass}
                  value={d.regStyle ?? "quad"}
                  onChange={(e) => setD({ ...d, regStyle: e.target.value as "quad" | "type1" })}
                >
                  <option value="quad">4 cantos em L (Cameo 5)</option>
                  <option value="type1">Quadrado + 2 cantos (modelo antigo)</option>
                </select>
              </Field>
              <p className="text-xs text-slate-500">
                Para a Cameo 5, use “4 cantos em L”. Se for cortar pelo Silhouette Studio, use os mesmos números do painel “Marcas de registro” de lá. Faça uma folha de teste antes de produzir.
              </p>
            </>
          )}
        </div>
        {!valid && <p className="text-sm text-rose-600">Confira as medidas: a folha precisa ter pelo menos 50 mm e a margem não pode ocupar a folha toda.</p>}
      </div>
    </Modal>
  );
}
