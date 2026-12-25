// Formulário para cadastrar ou editar um material.

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { MATERIAL_CATEGORIES, type Material } from "../../types";
import { showError, useApp } from "../../stores/appStore";
import { Button, Field, Modal, inputClass } from "../ui";
import { emptyMaterial } from "./materialUtils";

/** Converte texto digitado ("0,25", "135") em número; vazio vira null; inválido vira NaN. */
export function parseOptionalNumber(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export function numberToInput(n: number | null): string {
  return n == null ? "" : String(n).replace(".", ",");
}

const textareaClass = `${inputClass} h-auto min-h-[76px] py-2.5 resize-y leading-snug`;

export function MaterialFormModal({
  open,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  /** null = cadastrar novo */
  initial: Material | null;
  onClose: () => void;
  /** deve salvar e devolver o material salvo; erros são mostrados aqui */
  onSave: (m: Material) => Promise<Material>;
}) {
  const [form, setForm] = useState<Material>(emptyMaterial());
  const [grammage, setGrammage] = useState("");
  const [thickness, setThickness] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const base = initial ?? emptyMaterial();
    setForm(base);
    setGrammage(numberToInput(base.grammage));
    setThickness(numberToInput(base.thicknessMm));
    setErrors({});
  }, [open, initial]);

  const set = <K extends keyof Material>(k: K, v: Material[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    const errs: Record<string, string> = {};
    const name = form.name.trim();
    if (!name) errs.name = "Escreva um nome para o material.";
    const g = parseOptionalNumber(grammage);
    if (Number.isNaN(g) || (g != null && g <= 0)) errs.grammage = "Use só números, por exemplo 135.";
    const t = parseOptionalNumber(thickness);
    if (Number.isNaN(t) || (t != null && t <= 0)) errs.thickness = "Use só números, por exemplo 0,25.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await onSave({
        ...form,
        name,
        finish: form.finish.trim(),
        notes: form.notes.trim(),
        cutProfile: form.cutProfile.trim(),
        warnings: form.warnings.trim(),
        grammage: g,
        thicknessMm: t,
      });
      useApp.getState().toast(initial ? "Material atualizado." : "Material cadastrado.", "success");
      onClose();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };

  const categories: string[] = [...MATERIAL_CATEGORIES];
  if (form.category && !categories.includes(form.category)) categories.push(form.category);

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={initial ? "Editar material" : "Cadastrar material"}
      width="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} loading={saving} icon={<Save className="size-5" />}>
            {initial ? "Salvar alterações" : "Cadastrar"}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-2 gap-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {initial?.builtin && (
          <p className="col-span-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Este material veio com o programa. Você pode ajustar as informações à vontade.
          </p>
        )}
        <div className="col-span-2">
          <Field label="Nome do material *">
            <input
              autoFocus
              className={`${inputClass} ${errors.name ? "border-rose-400 focus:border-rose-400 focus:ring-rose-100" : ""}`}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Ex.: Adesivo vinil brilho da loja X"
            />
          </Field>
          {errors.name && <p className="mt-1 text-sm text-rose-600">{errors.name}</p>}
        </div>
        <Field label="Categoria">
          <select className={inputClass} value={form.category} onChange={(e) => set("category", e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Acabamento" hint="Ex.: brilhante, fosco, transparente">
          <input className={inputClass} value={form.finish} onChange={(e) => set("finish", e.target.value)} />
        </Field>
        <div>
          <Field label="Gramatura (g/m²)" hint="Opcional. Vem escrita no pacote do papel.">
            <input
              className={`${inputClass} ${errors.grammage ? "border-rose-400" : ""}`}
              inputMode="decimal"
              value={grammage}
              onChange={(e) => setGrammage(e.target.value)}
              placeholder="Ex.: 135"
            />
          </Field>
          {errors.grammage && <p className="mt-1 text-sm text-rose-600">{errors.grammage}</p>}
        </div>
        <div>
          <Field label="Espessura (mm)" hint="Opcional — preencha quando souber.">
            <input
              className={`${inputClass} ${errors.thickness ? "border-rose-400" : ""}`}
              inputMode="decimal"
              value={thickness}
              onChange={(e) => setThickness(e.target.value)}
              placeholder="Ex.: 0,25"
            />
          </Field>
          {errors.thickness && <p className="mt-1 text-sm text-rose-600">{errors.thickness}</p>}
        </div>
        <div className="col-span-2">
          <Field label="Perfil de corte associado" hint="Nome do material/perfil que você usa no Silhouette Studio">
            <input
              className={inputClass}
              value={form.cutProfile}
              onChange={(e) => set("cutProfile", e.target.value)}
              placeholder="Ex.: Papel adesivo brilhante (meu ajuste)"
            />
          </Field>
        </div>
        <div className="col-span-2">
          <Field label="Observações">
            <textarea className={textareaClass} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
        <div className="col-span-2">
          <Field label="Avisos" hint="Cuidados com este material (aparecem sempre que ele for escolhido).">
            <textarea className={textareaClass} value={form.warnings} onChange={(e) => set("warnings", e.target.value)} />
          </Field>
        </div>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
