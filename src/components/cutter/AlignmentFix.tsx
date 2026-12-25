// Ajuste fino de alinhamento do corte direto (quando o corte sai deslocado da impressão).

import { useEffect, useState } from "react";
import { Button, Field, inputClass } from "../ui";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";

const parse = (s: string) => Number(s.replace(",", "."));

export function AlignmentFix() {
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setX((s.cutterOffsetX ?? "0").replace(".", ","));
        setY((s.cutterOffsetY ?? "0").replace(".", ","));
      })
      .catch(() => {});
  }, []);
  const valid = [x, y].every((v) => isFinite(parse(v)) && Math.abs(parse(v)) <= 10);
  const save = async () => {
    try {
      await api.setSetting("cutterOffsetX", String(parse(x)));
      await api.setSetting("cutterOffsetY", String(parse(y)));
      useApp.getState().toast("Ajuste de alinhamento salvo.", "success");
    } catch (e) {
      showError(e);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">
        Se o corte sair sempre deslocado da impressão, meça com uma régua quanto e para onde. Exemplo: o corte saiu 1 mm para a direita →
        coloque <b>-1</b> em “para a direita”. Valores de -10 a 10 mm.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mover o corte para a direita (mm)">
          <input className={inputClass} inputMode="decimal" value={x} onChange={(e) => setX(e.target.value)} />
        </Field>
        <Field label="Mover o corte para baixo (mm)">
          <input className={inputClass} inputMode="decimal" value={y} onChange={(e) => setY(e.target.value)} />
        </Field>
      </div>
      <Button disabled={!valid} onClick={() => void save()}>
        Salvar ajuste
      </Button>
    </div>
  );
}
