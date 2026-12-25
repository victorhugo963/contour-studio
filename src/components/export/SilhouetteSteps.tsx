import type { ReactNode } from "react";
import { Card } from "../ui";
import type { ExportResult } from "../../types";
import { mm } from "./format";

function Big({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-lg bg-brand-50 px-2 py-0.5 font-bold text-brand-700 tabular-nums whitespace-nowrap">
      {children}
    </span>
  );
}

function Path({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-slate-800">{children}</span>;
}

/** Passo a passo no Silhouette Studio Basic, com os números deste projeto. */
export function SilhouetteSteps({ result, traditional = false }: { result: ExportResult; traditional?: boolean }) {
  const [cx, cy, cw, ch] = result.cutBounds;
  const steps: ReactNode[] = [
    <>
      Abra o Silhouette Studio e vá em <Path>Configuração da página</Path>. Escolha o tamanho da folha:{" "}
      <Big>{mm(result.sheetWidthMm)}</Big> de largura por <Big>{mm(result.sheetHeightMm)}</Big> de altura. Ative as{" "}
      <Path>Marcas de registro</Path> no estilo <Path>Tipo 1</Path>.
    </>,
    <>
      Vá em <Path>Arquivo &gt; Mesclar</Path> e escolha <Path>arte_impressao.png</Path>. Confira o tamanho da imagem:{" "}
      <Big>{mm(result.sheetWidthMm)}</Big> × <Big>{mm(result.sheetHeightMm)}</Big> e a posição <Big>X 0</Big> <Big>Y 0</Big>.
    </>,
    <>
      Vá de novo em <Path>Arquivo &gt; Mesclar</Path> e escolha <Path>linhas_corte.dxf</Path>. Selecione todas as linhas e{" "}
      <Path>agrupe</Path>. Confira o tamanho: largura <Big>{mm(cw)}</Big> e altura <Big>{mm(ch)}</Big>. Coloque o canto
      superior esquerdo em <Big>X = {mm(cx)}</Big> e <Big>Y = {mm(cy)}</Big>.
    </>,
    <>
      Na aba de corte, deixe a <Path>imagem sem corte</Path> e as <Path>linhas com corte</Path>.
    </>,
    <>
      Imprima em <Big>100%</Big>, sem marcar “Ajustar à página”.
    </>,
    <>
      Coloque a folha impressa na <Path>base de corte</Path> e carregue na Cameo 5.
    </>,
    <>
      No Silhouette Studio, escolha o material e ajuste <Path>lâmina, força, velocidade e passadas</Path>. Faça um{" "}
      <Path>teste de corte</Path> antes.
    </>,
    <>
      Clique em <Path>Enviar</Path>. A Cameo lê as marcas de registro sozinha e corta em volta dos adesivos.
    </>,
  ];
  return (
    <Card className="p-7">
      <h3 className="text-xl font-semibold">{traditional ? "Jeito tradicional: imprimir pelo Silhouette Studio" : "Como cortar no Silhouette Studio"}</h3>
      <p className="mt-1 text-slate-500">Siga com calma, um passo de cada vez.</p>
      <ol className="mt-5 flex flex-col gap-4">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-base font-bold text-white">
              {i + 1}
            </span>
            <p className="pt-1 text-[15px] leading-relaxed text-slate-600">{s}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
