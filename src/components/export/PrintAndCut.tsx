// "Imprimir a folha" pela janela de impressão do Windows (com as Preferências da impressora)
// e "Cortar" — sempre liberado, porque a folha pode já ter sido impressa antes.

import { useState } from "react";
import { CheckCircle2, ExternalLink, Printer, Scissors } from "lucide-react";
import { Button, Card, Notice } from "../ui";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";
import type { ExportResult, Sheet } from "../../types";
import { mm } from "./format";
import { CutterPanel } from "../cutter/CutterPanel";
import { useProject } from "../../stores/projectStore";

function Num({ children }: { children: string }) {
  return <span className="inline-flex rounded-lg bg-brand-50 px-2 py-0.5 font-bold text-brand-700 tabular-nums whitespace-nowrap">{children}</span>;
}

export function PrintAndCut({ result, sheet }: { result: ExportResult; sheet: Sheet }) {
  const project = useProject((s) => s.project);
  const [printing, setPrinting] = useState(false);
  const [printed, setPrinted] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const dxf = result.files.find((f) => f.toLowerCase().endsWith(".dxf"));
  const [cx, cy, cw, ch] = result.cutBounds;

  const doPrint = async () => {
    if (!result.printFile) return;
    setPrinting(true);
    try {
      const r = await api.printSheet(result.printFile, result.sheetWidthMm, result.sheetHeightMm, sheet.regInsetMm);
      if (r.printed) {
        setPrinted(true);
        setWarnings(r.warnings);
        useApp.getState().toast("Folha enviada para a impressora.", "success");
      }
    } catch (e) {
      showError(e);
    } finally {
      setPrinting(false);
    }
  };

  const openDxf = async () => {
    if (!dxf) return;
    setOpening(true);
    try {
      await api.openFile(dxf);
    } catch (e) {
      showError(e);
    } finally {
      setOpening(false);
    }
  };

  return (
    <Card className="p-7 flex flex-col gap-6">
      <div>
        <h3 className="text-xl font-semibold">Imprimir e cortar</h3>
        <p className="mt-1 text-slate-500">Imprima a folha por aqui e depois corte na Cameo. Se você já tem a folha impressa, pode ir direto para o corte.</p>
      </div>

      {/* 1. imprimir */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-5">
        <div className="flex items-center gap-3">
          <span className={`flex size-9 items-center justify-center rounded-full text-base font-bold text-white ${printed ? "bg-emerald-500" : "bg-brand-600"}`}>
            {printed ? <CheckCircle2 className="size-5" /> : "1"}
          </span>
          <p className="text-lg font-semibold">Imprimir a folha</p>
        </div>
        <p className="text-[15px] text-slate-600">
          Vai abrir a janela de impressão do Windows. Escolha a impressora e, se quiser, clique em <b>Preferências</b> para escolher a{" "}
          <b>qualidade</b> e o <b>tipo de papel</b>. O tamanho já sai certo (<Num>100%</Num>, tamanho real). As marcas pretas nos cantos são as
          marcas de registro que a Cameo lê.
        </p>
        {warnings.map((w) => (
          <Notice key={w} kind="warning">
            {w}
          </Notice>
        ))}
        <Button variant="primary" size="lg" loading={printing} onClick={doPrint} icon={<Printer className="size-5" />}>
          {printed ? "Imprimir de novo" : "Imprimir a folha"}
        </Button>
      </div>

      {/* 2. cortar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50/40 p-5">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-base font-bold text-white">2</span>
          <p className="text-lg font-semibold">Cortar</p>
        </div>
        <p className="text-[15px] text-slate-600">Coloque a folha impressa na base de corte, bem reta e encostada no canto de cima à esquerda, e carregue na Cameo. As 4 marcas dos cantos precisam ter saído inteiras e bem pretas.</p>
        {project && <CutterPanel project={project} materialId={project.materialId} />}
        {(
          <details className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <summary className="cursor-pointer font-semibold text-slate-700">Prefere cortar pelo Silhouette Studio?</summary>
            <div className="mt-3 flex flex-col gap-3">
            <Button size="lg" loading={opening} disabled={!dxf} onClick={openDxf} icon={<ExternalLink className="size-5" />}>
              Abrir as linhas de corte no Silhouette Studio
            </Button>
            <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600">
              <li>
                Só na primeira vez: no Silhouette Studio, <b>Editar &gt; Preferências &gt; Importar</b> e deixe “Abrir DXF” como <b>Como está</b> (As-is).
              </li>
              <li>
                Em <b>Configuração da página</b>: folha <Num>{mm(result.sheetWidthMm)}</Num> × <Num>{mm(result.sheetHeightMm)}</Num>.
              </li>
              <li>
                Em <b>Marcas de registro</b>: ative, <b>Tipo 1</b>, comprimento <Num>{mm(sheet.regLengthMm)}</Num>, espessura{" "}
                <Num>{mm(sheet.regThicknessMm)}</Num>, recuo <Num>{mm(sheet.regInsetMm)}</Num>.
              </li>
              <li>
                Confira as linhas: grupo com <Num>{mm(cw)}</Num> × <Num>{mm(ch)}</Num>, canto superior esquerdo em X <Num>{mm(cx)}</Num> e Y{" "}
                <Num>{mm(cy)}</Num>.
              </li>
              <li>
                Coloque a folha impressa na <b>base de corte</b>, carregue na Cameo 5, escolha o material e clique em <b>Enviar</b>.{" "}
                <b>Não imprima de novo</b> pelo Silhouette Studio.
              </li>
            </ol>
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Scissors className="size-4" /> Se o arquivo abrir em outro programa, abra o Silhouette Studio e use Arquivo &gt; Abrir &gt; linhas_corte.dxf.
            </p>
            </div>
          </details>
        )}
      </div>

      <Notice kind="info">
        Na primeira vez, faça uma folha de teste. Se a Cameo não encontrar as marcas ou o corte sair torto, confira se os números das marcas são
        iguais nos dois programas — ou use o jeito tradicional logo abaixo (imprimir pelo Silhouette Studio). O corte direto é novo: na primeira vez, acompanhe a máquina.
      </Notice>
    </Card>
  );
}
