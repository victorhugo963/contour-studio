// "Meus testes de corte": anotações pessoais por material.

import { useEffect, useState, type ReactNode } from "react";
import { FlaskConical, Pencil, Plus, Save, Trash2 } from "lucide-react";
import type { MaterialTest } from "../../types";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";
import { Button, Field, IconButton, Modal, Notice, Spinner, inputClass } from "../ui";
import { numberToInput, parseOptionalNumber } from "./MaterialFormModal";
import { TESTS_DISCLAIMER, formatDate, resultInfo, testSettingsSummary } from "./materialUtils";
import { useMaterialTests } from "./useMaterials";

function todayIso() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function TestResultBadge({ result }: { result: string }) {
  const r = resultInfo(result);
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.cls}`}>{r.label}</span>;
}

function TestFormModal({
  open,
  materialId,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  materialId: number;
  initial: MaterialTest | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [result, setResult] = useState("bom");
  const [blade, setBlade] = useState("");
  const [force, setForce] = useState("");
  const [speed, setSpeed] = useState("");
  const [passes, setPasses] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(initial?.date ? initial.date.slice(0, 10) : todayIso());
    setResult(initial?.result || "bom");
    setBlade(initial?.blade ?? "");
    setForce(numberToInput(initial?.force ?? null));
    setSpeed(numberToInput(initial?.speed ?? null));
    setPasses(numberToInput(initial?.passes ?? null));
    setNotes(initial?.notes ?? "");
    setError("");
  }, [open, initial]);

  const submit = async () => {
    const f = parseOptionalNumber(force);
    const s = parseOptionalNumber(speed);
    const p = parseOptionalNumber(passes);
    if ([f, s, p].some((n) => Number.isNaN(n) || (n != null && n < 0))) {
      setError("Força, velocidade e passadas devem ser números (ou ficar em branco).");
      return;
    }
    setError("");
    setSaving(true);
    try {
      // data de hoje em um teste novo: deixa o programa registrar a hora exata
      const isNewToday = !initial && date === todayIso();
      const keepOriginal = initial && initial.date.slice(0, 10) === date;
      const dateValue = isNewToday ? "" : keepOriginal ? initial.date : date ? `${date}T12:00:00` : "";
      await api.saveMaterialTest({
        id: initial?.id ?? null,
        materialId,
        date: dateValue,
        result,
        blade: blade.trim(),
        force: f,
        speed: s,
        passes: p == null ? null : Math.round(p),
        notes: notes.trim(),
      });
      useApp.getState().toast(initial ? "Teste atualizado." : "Teste anotado.", "success");
      onSaved();
      onClose();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };

  const resultOptions = [
    { value: "bom", label: "Bom", cls: "border-emerald-400 bg-emerald-50 text-emerald-800" },
    { value: "ajustar", label: "Precisa ajustar", cls: "border-amber-400 bg-amber-50 text-amber-900" },
    { value: "ruim", label: "Ruim", cls: "border-rose-400 bg-rose-50 text-rose-800" },
  ];

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={initial ? "Editar teste de corte" : "Anotar teste de corte"}
      width="max-w-xl"
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} loading={saving} icon={<Save className="size-5" />}>
            Salvar teste
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pt-1">
        <p className="text-sm text-slate-500">{TESTS_DISCLAIMER}</p>
        <div>
          <span className="block text-sm font-semibold text-slate-700 mb-1.5">Como ficou o corte?</span>
          <div className="grid grid-cols-3 gap-2">
            {resultOptions.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => setResult(o.value)}
                className={`h-12 rounded-2xl border-2 text-sm font-semibold transition cursor-pointer ${
                  result === o.value ? o.cls : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Data do teste">
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Lâmina" hint="Ex.: Lâmina automática, profundidade 3">
            <input className={inputClass} value={blade} onChange={(e) => setBlade(e.target.value)} />
          </Field>
          <Field label="Força">
            <input className={inputClass} inputMode="decimal" value={force} onChange={(e) => setForce(e.target.value)} />
          </Field>
          <Field label="Velocidade">
            <input className={inputClass} inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} />
          </Field>
          <Field label="Passadas">
            <input className={inputClass} inputMode="numeric" value={passes} onChange={(e) => setPasses(e.target.value)} />
          </Field>
        </div>
        <Field label="Observações" hint="O que deu certo, o que mudaria na próxima vez…">
          <textarea
            className={`${inputClass} h-auto min-h-[76px] py-2.5 resize-y leading-snug`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}

export function TestItem({ t, actions }: { t: MaterialTest; actions?: ReactNode }) {
  const settings = testSettingsSummary(t);
  return (
    <li className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5">
      <div className="flex items-center gap-2">
        <TestResultBadge result={t.result} />
        <span className="text-sm text-slate-500">{formatDate(t.date)}</span>
        <div className="ml-auto flex gap-1">{actions}</div>
      </div>
      {settings.length > 0 ? (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {settings.map((s) => (
            <div key={s.label} className="flex gap-1.5">
              <dt className="text-slate-500">{s.label}:</dt>
              <dd className="font-semibold text-slate-800">{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-slate-400">Sem ajustes anotados.</p>
      )}
      {t.notes && <p className="mt-2 text-sm text-slate-600 whitespace-pre-line">{t.notes}</p>}
    </li>
  );
}

export function MaterialTestsPanel({ materialId, onChanged }: { materialId: number; onChanged?: () => void }) {
  const { tests, loading, reload } = useMaterialTests(materialId);
  const [editing, setEditing] = useState<MaterialTest | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const afterChange = async () => {
    await reload();
    onChanged?.();
  };

  const del = async (t: MaterialTest) => {
    if (t.id == null) return;
    const ok = await useApp.getState().confirm({
      title: "Apagar teste de corte?",
      message: `O teste de ${formatDate(t.date)} será apagado. Esta ação não pode ser desfeita.`,
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    setDeletingId(t.id);
    try {
      await api.deleteMaterialTest(t.id);
      useApp.getState().toast("Teste apagado.", "success");
      await afterChange();
    } catch (e) {
      showError(e);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <FlaskConical className="size-5 text-brand-600" /> Meus testes de corte
        </h3>
        <Button
          size="sm"
          variant="soft"
          icon={<Plus className="size-4" />}
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          Anotar teste
        </Button>
      </div>
      <Notice>{TESTS_DISCLAIMER}</Notice>
      {loading && tests.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-slate-500">
          <Spinner className="size-5" /> Carregando testes…
        </div>
      ) : tests.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-500">
          Você ainda não anotou nenhum teste para este material. Depois de cortar uma folha de teste, anote aqui como ficou.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {tests.map((t) => (
            <TestItem
              key={t.id ?? t.date}
              t={t}
              actions={
                <>
                  <IconButton
                    label="Editar teste"
                    className="size-8"
                    onClick={() => {
                      setEditing(t);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton
                    label="Apagar teste"
                    className="size-8 hover:text-rose-600"
                    disabled={deletingId === t.id}
                    onClick={() => void del(t)}
                  >
                    {deletingId === t.id ? <Spinner className="size-4" /> : <Trash2 className="size-4" />}
                  </IconButton>
                </>
              }
            />
          ))}
        </ul>
      )}
      <TestFormModal
        open={formOpen}
        materialId={materialId}
        initial={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void afterChange()}
      />
    </section>
  );
}
