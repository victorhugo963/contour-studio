import { useState } from "react";
import { ArrowLeft, CheckCircle2, FileText, FolderOpen, Plus } from "lucide-react";
import { Button, Card, Notice } from "../ui";
import { api, absoluteFileUrl } from "../../services/api";
import { showError } from "../../stores/appStore";
import type { ExportResult } from "../../types";
import { FILE_DESCRIPTIONS, baseName, mm } from "./format";
import { SilhouetteSteps } from "./SilhouetteSteps";
import { CalibrationNotice } from "./CalibrationNotice";
import { PrintAndCut } from "./PrintAndCut";
import { useProject } from "../../stores/projectStore";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-lg font-semibold leading-tight">{value}</p>
    </div>
  );
}

export function ExportDone({
  result, onBack, onNew, starting,
}: { result: ExportResult; onBack: () => void; onNew: () => void; starting: boolean }) {
  const sheet = useProject((s) => s.project?.sheet);
  const [opening, setOpening] = useState(false);
  const [bust] = useState(() => Date.now());
  const [previewFailed, setPreviewFailed] = useState(false);

  const openFolder = async () => {
    setOpening(true);
    try {
      await api.openFolder(result.folder);
    } catch (e) {
      showError(e);
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-8 py-8 flex flex-col gap-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="size-8" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight font-[var(--font-display)]">Seus arquivos estão prontos!</h1>
          <p className="text-slate-500">Agora é só levar para o Silhouette Studio.</p>
        </div>
      </div>

      {result.warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          {result.warnings.map((w, i) => (
            <Notice key={i} kind="warning">{w}</Notice>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card className="p-5 flex flex-col gap-4">
          <div className="checker flex items-center justify-center overflow-hidden rounded-2xl border border-slate-100 p-3">
            {previewFailed ? (
              <p className="py-16 text-slate-500">Prévia indisponível</p>
            ) : (
              <img
                src={absoluteFileUrl(result.previewFile, bust)}
                alt="Prévia da folha"
                draggable={false}
                onError={() => setPreviewFailed(true)}
                className="max-h-[420px] w-auto rounded-md shadow-soft"
              />
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <Stat label="Adesivos" value={String(result.stickerCount)} />
            <Stat label="Folha" value={`${mm(result.sheetWidthMm)} × ${mm(result.sheetHeightMm)}`} />
            <Stat label="Material" value={result.materialName ?? "Não escolhido"} />
          </div>
        </Card>

        <Card className="p-6 flex flex-col gap-4">
          <h3 className="text-xl font-semibold">Arquivos criados</h3>
          <ul className="flex flex-col gap-2">
            {result.files.map((f) => {
              const name = baseName(f);
              return (
                <li key={f} className="flex items-center gap-3 rounded-2xl border border-slate-100 px-4 py-3">
                  <FileText className="size-5 shrink-0 text-brand-500" />
                  <div className="min-w-0">
                    <p className="font-semibold">{FILE_DESCRIPTIONS[name] ?? name}</p>
                    <p className="truncate text-sm text-slate-500">{name}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <Button variant="primary" size="lg" loading={opening} onClick={openFolder} icon={<FolderOpen className="size-5" />}>
            Abrir pasta dos arquivos
          </Button>
        </Card>
      </div>

      {result.printFile && sheet && <PrintAndCut result={result} sheet={sheet} />}
      <SilhouetteSteps result={result} traditional={!!result.printFile} />
      <CalibrationNotice />

      <div className="flex flex-wrap justify-between gap-3 pb-4">
        <Button size="lg" onClick={onBack} icon={<ArrowLeft className="size-5" />}>
          Voltar para os adesivos
        </Button>
        <Button variant="soft" size="lg" loading={starting} onClick={onNew} icon={<Plus className="size-5" />}>
          Criar outra cartela
        </Button>
      </div>
    </div>
  );
}
