// Corte direto na Cameo: encontra a máquina, ajusta lâmina/força/velocidade e corta.

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, RefreshCw, Scissors, SquareDashed, Usb, X } from "lucide-react";
import { Button, Slider } from "../ui";
import { useApp } from "../../stores/appStore";
import type { MaterialTest, Project } from "../../types";
import { api } from "../../services/api";
import { cancelCut, findCutter, setCutSettings, startCut, startTestCut, useCutter } from "./cutterStore";

function Row({ label, hint, value, min, max, onChange }: { label: string; hint: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        <span className="text-sm font-bold tabular-nums text-brand-700">{value}</span>
      </div>
      <Slider value={value} min={min} max={max} step={1} onChange={onChange} />
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  pronta: "pronta",
  ocupada: "ocupada (esperando terminar)",
  sem_base: "sem base carregada",
};

export function CutterPanel({ project, materialId }: { project?: Project; materialId?: number | null }) {
  const { searching, devices, device, info, infoError, settings, running, progress, result } = useCutter();
  const [more, setMore] = useState(false);
  const [goodTest, setGoodTest] = useState<MaterialTest | null>(null);

  useEffect(() => {
    if (!devices.length && !device) void findCutter();
  }, [devices.length, device]);

  useEffect(() => {
    if (materialId == null) return;
    api
      .listMaterialTests(materialId)
      .then((t) => setGoodTest(t.find((x) => x.result === "bom" && (x.force != null || x.speed != null)) ?? null))
      .catch(() => {});
  }, [materialId]);

  const confirm = useApp((s) => s.confirm);
  const ready = !!device?.path && device.supported && !running;

  const doCut = async () => {
    if (!project) return;
    const ok = await confirm({
      title: "Tudo pronto para cortar?",
      message:
        "1. A folha impressa está na base de corte, com o quadradinho preto no canto superior esquerdo.\n2. A base foi carregada na Cameo (botão de carregar).\n3. O Silhouette Studio está fechado.",
      confirmLabel: "Cortar agora",
    });
    if (ok) void startCut(project);
  };
  const doTest = async () => {
    const ok = await confirm({
      title: "Fazer um teste de corte?",
      message:
        "A Cameo vai cortar um quadradinho de 1,5 cm perto do canto superior esquerdo da base. Use um pedaço do mesmo material, não a folha impressa. Carregue a base antes.",
      confirmLabel: "Fazer teste",
    });
    if (ok) void startTestCut();
  };

  // ---------- andamento
  if (running || progress?.stage === "pronto" || result) {
    const frac = progress?.fraction ?? -1;
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-brand-200 bg-white p-5">
        {running ? (
          <>
            <div className="flex items-center gap-3">
              <Loader2 className="size-6 animate-spin text-brand-600" />
              <p className="text-lg font-semibold">{running === "teste" ? "Teste de corte" : "Cortando a folha"}</p>
            </div>
            <p className="text-slate-600">{progress?.message ?? "Conectando…"}</p>
            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full bg-brand-600 transition-all ${frac < 0 ? "w-1/3 animate-pulse" : ""}`}
                style={frac >= 0 ? { width: `${Math.max(3, Math.round(frac * 100))}%` } : undefined}
              />
            </div>
            <Button variant="ghost" icon={<X className="size-4" />} onClick={() => void cancelCut()}>
              Cancelar
            </Button>
            <p className="text-xs text-slate-500">Em emergência, aperte o botão de pausa/liga da própria Cameo.</p>
          </>
        ) : result ? (
          <>
            <div className={`flex items-start gap-3 ${result.ok ? "text-emerald-700" : "text-rose-700"}`}>
              {result.ok ? <CheckCircle2 className="size-6 shrink-0" /> : <AlertTriangle className="size-6 shrink-0" />}
              <p className="font-semibold">{result.message}</p>
            </div>
            <Button onClick={() => useCutter.setState({ result: null, progress: null })}>Ok</Button>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      {/* máquina */}
      <div className="flex items-start gap-3">
        <div className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${ready ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}>
          {searching ? <Loader2 className="size-5 animate-spin" /> : <Usb className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          {searching ? (
            <p className="font-semibold">Procurando a Cameo…</p>
          ) : !device ? (
            <>
              <p className="font-semibold">Não encontrei a Cameo</p>
              <p className="text-sm text-slate-500">Ligue a máquina, conecte o cabo USB no computador e clique em “Procurar de novo”.</p>
            </>
          ) : !device.supported ? (
            <>
              <p className="font-semibold">{device.name}</p>
              <p className="text-sm text-amber-700">Este modelo ainda não tem corte direto. Use o Silhouette Studio.</p>
            </>
          ) : !device.path ? (
            <>
              <p className="font-semibold">{device.name} encontrada, mas sem conexão</p>
              <p className="text-sm text-amber-700">
                O Windows não liberou a conexão de impressora USB para ela. Tente outra porta USB ou reinicie a máquina.
              </p>
              <p className="mt-1 break-all text-xs text-slate-400">Driver: {device.driver || "?"} · {device.vidPid}</p>
            </>
          ) : (
            <>
              <p className="font-semibold">{device.name} conectada</p>
              {info && (
                <p className="text-sm text-slate-500">
                  Situação: <b>{STATUS_TEXT[info.status] ?? info.status}</b>
                  {info.tools.length > 0 && ` · Ferramenta: ${info.tools[0]}`}
                </p>
              )}
              {infoError && <p className="text-sm text-amber-700">{infoError}</p>}
            </>
          )}
        </div>
        <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" />} disabled={searching} onClick={() => void findCutter()}>
          Procurar de novo
        </Button>
      </div>

      {/* ajustes */}
      <div className="rounded-2xl border border-slate-200">
        <button className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-slate-700 cursor-pointer" onClick={() => setMore((v) => !v)}>
          <span>
            Ajustes do corte · lâmina {settings.depth} · força {settings.force} · velocidade {settings.speed}
            {settings.passes > 1 ? ` · ${settings.passes} passadas` : ""}
          </span>
          <ChevronDown className={`size-4 transition ${more ? "rotate-180" : ""}`} />
        </button>
        {more && (
          <div className="space-y-4 border-t border-slate-100 px-4 py-4">
            {goodTest && (
              <Button
                size="sm"
                variant="soft"
                className="w-full"
                onClick={() =>
                  setCutSettings({
                    force: Math.round(goodTest.force ?? settings.force),
                    speed: Math.round(goodTest.speed ?? settings.speed),
                    passes: goodTest.passes ?? settings.passes,
                    depth: Number.parseInt(goodTest.blade, 10) || settings.depth,
                  })
                }
              >
                Usar os ajustes do meu último teste bom deste material
              </Button>
            )}
            <Row label="Lâmina (profundidade)" hint="AutoBlade: 1 = papel fino, 10 = material grosso." value={settings.depth} min={1} max={10} onChange={(v) => setCutSettings({ depth: v })} />
            <Row label="Força" hint="Quanto a lâmina aperta. Comece baixo e aumente." value={settings.force} min={1} max={33} onChange={(v) => setCutSettings({ force: v })} />
            <Row label="Velocidade" hint="Mais devagar corta melhor detalhes pequenos." value={settings.speed} min={1} max={30} onChange={(v) => setCutSettings({ speed: v })} />
            <Row label="Passadas" hint="Quantas vezes a lâmina passa em cada linha." value={settings.passes} min={1} max={5} onChange={(v) => setCutSettings({ passes: v })} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="sm:flex-1" icon={<SquareDashed className="size-4" />} disabled={!ready} onClick={() => void doTest()}>
          Teste de corte
        </Button>
        {project && (
          <Button className="sm:flex-[2]" variant="primary" size="lg" icon={<Scissors className="size-5" />} disabled={!ready} onClick={() => void doCut()}>
            Cortar agora na Cameo
          </Button>
        )}
      </div>
    </div>
  );
}
