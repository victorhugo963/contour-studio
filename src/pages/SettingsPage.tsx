// Configurações: valores padrão dos novos projetos, pasta dos arquivos e calibração.

import { useEffect, useState, type ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ChevronDown, FolderOpen, FolderCog, RefreshCw, Ruler, RotateCcw, Scissors, Sparkles, Square, Wrench } from "lucide-react";
import { checkForUpdates, useUpdate } from "../components/UpdateHost";
import { CutterPanel } from "../components/cutter/CutterPanel";
import { AlignmentFix } from "../components/cutter/AlignmentFix";
import { Button, Card, Field, Notice, Segmented, Spinner, inputClass } from "../components/ui";
import { api } from "../services/api";
import { useApp, showError } from "../stores/appStore";
import type { AppInfo } from "../types";

type Border = "fina" | "media" | "grossa";
type Format = "A4" | "A3" | "Carta";

const DEFAULTS = { defaultBorder: "media", defaultSizeMm: "60", defaultFormat: "A4", defaultMargin: "20", exportDir: "", dxfScale: "1" };

function Section({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children: ReactNode }) {
  return (
    <Card className="p-7">
      <div className="mb-5 flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">{icon}</div>
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {text && <p className="text-slate-500 text-[15px]">{text}</p>}
        </div>
      </div>
      <div className="space-y-6">{children}</div>
    </Card>
  );
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fmt = (n: number, d = 1) => n.toLocaleString("pt-BR", { maximumFractionDigits: d });
const parseNum = (s: string) => Number(s.replace(",", "."));

export default function SettingsPage() {
  const updPhase = useUpdate((s) => s.phase);
  const toast = useApp((s) => s.toast);
  const [settings, setSettings] = useState<Record<string, string> | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [sizeCm, setSizeCm] = useState("");
  const [margin, setMargin] = useState("");
  const [measured, setMeasured] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [calibrating, setCalibrating] = useState(false);

  const refreshInfo = () => api.appInfo().then(setInfo).catch(showError);

  useEffect(() => {
    (async () => {
      try {
        const s = { ...DEFAULTS, ...(await api.getSettings()) };
        setSettings(s);
        setSizeCm(fmt(Number(s.defaultSizeMm) / 10));
        setMargin(fmt(Number(s.defaultMargin), 0));
        if (Number(s.dxfScale) !== 1) setAdvanced(true);
      } catch (e) {
        showError(e);
        setSettings({ ...DEFAULTS });
      }
    })();
    void refreshInfo();
  }, []);

  const save = async (key: string, value: string) => {
    try {
      await api.setSetting(key, value);
      setSettings((s) => ({ ...(s ?? DEFAULTS), [key]: value }));
      toast("Salvo", "success");
      return true;
    } catch (e) {
      showError(e);
      return false;
    }
  };

  const commitSize = () => {
    const cm = parseNum(sizeCm);
    if (!isFinite(cm) || cm <= 0) {
      setSizeCm(fmt(Number(settings?.defaultSizeMm ?? 60) / 10));
      return;
    }
    const mm = Math.round(clamp(cm * 10, 10, 400));
    setSizeCm(fmt(mm / 10));
    if (String(mm) !== settings?.defaultSizeMm) void save("defaultSizeMm", String(mm));
  };

  const commitMargin = () => {
    const v = parseNum(margin);
    if (!isFinite(v)) {
      setMargin(settings?.defaultMargin ?? "20");
      return;
    }
    const mm = Math.round(clamp(v, 0, 60));
    setMargin(String(mm));
    if (String(mm) !== settings?.defaultMargin) void save("defaultMargin", String(mm));
  };

  const chooseFolder = async () => {
    try {
      const dir = await openDialog({ directory: true, multiple: false, title: "Escolha a pasta onde os arquivos serão salvos" });
      if (typeof dir === "string" && dir) {
        if (await save("exportDir", dir)) void refreshInfo();
      }
    } catch (e) {
      showError(e);
    }
  };

  const restoreFolder = async () => {
    if (await save("exportDir", "")) void refreshInfo();
  };

  const applyCalibration = async () => {
    const m = parseNum(measured);
    if (!isFinite(m) || m <= 0) {
      toast("Digite a medida que o quadrado mostrou no Silhouette Studio (por exemplo 49,8).", "error");
      return;
    }
    const factor = 50 / m;
    if (factor < 0.001 || factor > 999) {
      toast("Essa medida parece errada. Confira o número e tente de novo.", "error");
      return;
    }
    if (await save("dxfScale", factor.toFixed(6))) setMeasured("");
  };

  const generateCalibration = async () => {
    setCalibrating(true);
    try {
      const folder = await api.exportCalibration();
      toast("Teste de calibração criado! Veja o arquivo LEIA-ME na pasta que abriu.", "success");
      await api.openFolder(folder).catch(showError);
    } catch (e) {
      showError(e);
    } finally {
      setCalibrating(false);
    }
  };

  const openFiles = async () => {
    try {
      const i = info ?? (await api.appInfo());
      await api.openFolder(i.exportDir);
    } catch (e) {
      showError(e);
    }
  };

  if (!settings) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-10" />
      </div>
    );
  }

  const factor = Number(settings.dxfScale) || 1;
  const usingDefaultFolder = !settings.exportDir;

  return (
    <div className="mx-auto max-w-3xl px-8 py-10 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight font-[var(--font-display)]">Configurações</h1>
        <p className="mt-1 text-slate-500">Tudo é salvo na hora. Estes valores valem para os próximos projetos.</p>
      </div>

      <Section icon={<Square className="size-5" />} title="Padrões dos novos projetos" text="Você sempre pode mudar dentro de cada projeto.">
        <Field label="Borda branca em volta dos adesivos">
          <div>
            <Segmented<Border>
              value={(settings.defaultBorder as Border) ?? "media"}
              onChange={(v) => void save("defaultBorder", v)}
              options={[
                { value: "fina", label: "Fina", hint: "1,5 mm" },
                { value: "media", label: "Média", hint: "3 mm" },
                { value: "grossa", label: "Grossa", hint: "5 mm" },
              ]}
            />
          </div>
        </Field>

        <Field label="Tamanho do maior adesivo (cm)" hint="O maior desenho da imagem fica com este tamanho; os outros acompanham na mesma proporção. Entre 1 e 40 cm.">
          <input
            className={`${inputClass} max-w-40`}
            inputMode="decimal"
            value={sizeCm}
            onChange={(e) => setSizeCm(e.target.value)}
            onBlur={commitSize}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        </Field>

        <Field label="Tamanho da folha">
          <div>
            <Segmented<Format>
              value={(settings.defaultFormat as Format) ?? "A4"}
              onChange={(v) => void save("defaultFormat", v)}
              options={[
                { value: "A4", label: "A4", hint: "210 x 297 mm" },
                { value: "A3", label: "A3", hint: "297 x 420 mm" },
                { value: "Carta", label: "Carta", hint: "216 x 279 mm" },
              ]}
            />
          </div>
        </Field>

        <Field
          label="Margem da folha (mm)"
          hint="Espaço livre nas bordas da folha. As marcas de registro do Silhouette Studio ficam nas bordas e precisam desse espaço: use 20 mm se não tiver certeza. Entre 0 e 60 mm."
        >
          <input
            className={`${inputClass} max-w-40`}
            inputMode="numeric"
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
            onBlur={commitMargin}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        </Field>
      </Section>

      <Section icon={<FolderCog className="size-5" />} title="Onde os arquivos são salvos" text="Os arquivos para imprimir e cortar ficam nesta pasta.">
        <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3 text-[15px] text-slate-700 break-all">
          {info?.exportDir ?? "…"}
          {usingDefaultFolder && <span className="ml-2 text-xs font-semibold text-slate-400">(padrão)</span>}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={chooseFolder} icon={<FolderOpen className="size-5" />}>
            Escolher outra pasta
          </Button>
          {!usingDefaultFolder && (
            <Button variant="ghost" onClick={restoreFolder} icon={<RotateCcw className="size-5" />}>
              Voltar para a pasta padrão
            </Button>
          )}
          <Button variant="soft" onClick={openFiles} icon={<FolderOpen className="size-5" />}>
            Abrir pasta dos meus arquivos
          </Button>
        </div>
      </Section>

      <Section icon={<Ruler className="size-5" />} title="Teste de calibração" text="Confere se o tamanho das linhas de corte entra certo no Silhouette Studio.">
        <p className="text-[15px] text-slate-600 leading-relaxed">
          O teste cria um quadrado de <b>50 mm</b>. Abra o arquivo <b>calibracao.dxf</b> no Silhouette Studio (Arquivo &gt; Mesclar) e veja o tamanho do
          quadrado. Se aparecer 50 x 50 mm, está tudo certo.
        </p>
        <div>
          <Button variant="primary" loading={calibrating} onClick={generateCalibration} icon={<Ruler className="size-5" />}>
            Gerar teste de calibração
          </Button>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <button className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer" onClick={() => setAdvanced((a) => !a)}>
            <Wrench className="size-4" />
            Mais opções / Calibração
            <ChevronDown className={`size-4 transition-transform ${advanced ? "rotate-180" : ""}`} />
          </button>
          {advanced && (
            <div className="mt-5 space-y-5 animate-fade-in">
              <Notice kind="info">
                Só use isto se o quadrado do teste <b>não</b> apareceu com 50 mm no Silhouette Studio. Digite o tamanho que apareceu e eu corrijo os próximos
                arquivos de corte.
              </Notice>
              <Field label="Tamanho que o quadrado mostrou no Silhouette Studio (mm)">
                <div className="flex flex-wrap gap-3">
                  <input
                    className={`${inputClass} max-w-40`}
                    inputMode="decimal"
                    placeholder="ex.: 49,8"
                    value={measured}
                    onChange={(e) => setMeasured(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void applyCalibration()}
                  />
                  <Button onClick={applyCalibration}>Aplicar correção</Button>
                </div>
              </Field>
              <div className="flex flex-wrap items-center gap-3 text-[15px]">
                <span className="text-slate-600">
                  Fator de correção atual: <b className="text-slate-800">{factor.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}</b>
                  {factor === 1 && <span className="text-slate-400"> (sem correção)</span>}
                </span>
                {factor !== 1 && (
                  <Button size="sm" variant="ghost" onClick={() => void save("dxfScale", "1")} icon={<RotateCcw className="size-4" />}>
                    Voltar para 1 (sem correção)
                  </Button>
                )}
              </div>
              {factor !== 1 && (
                <Notice kind="warning">Depois de mudar a correção, gere o teste de novo e confira se o quadrado ficou com 50 mm.</Notice>
              )}
            </div>
          )}
        </div>
      </Section>

      <Section icon={<Scissors className="size-5" />} title="Cameo — corte direto" text="Encontre a máquina, faça um teste de corte e ajuste o alinhamento.">
        <div className="flex flex-col gap-5">
          <CutterPanel />
          <AlignmentFix />
        </div>
      </Section>

      <Section icon={<Sparkles className="size-5" />} title="Atualizações" text="O programa procura uma versão nova sempre que abre (precisa de internet).">
        <Button loading={updPhase === "checking"} onClick={() => void checkForUpdates(true)} icon={<RefreshCw className="size-4" />}>
          Procurar atualização agora
        </Button>
      </Section>

      {info && (
        <p className="px-2 text-xs text-slate-400 break-all">
          Silhouette Contour Studio versão {info.version} · Pasta de dados: {info.dataDir}
        </p>
      )}
    </div>
  );
}
