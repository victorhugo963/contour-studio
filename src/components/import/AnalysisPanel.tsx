import { ArrowRight, Droplets, ImageIcon, RefreshCw, Search, Sparkles, Square, Wand2 } from "lucide-react";
import { Button, Card, Notice } from "../ui";
import { projectFileUrl } from "../../services/api";
import type { Project } from "../../types";

function backgroundInfo(mode: Project["source"]["mode"]) {
  switch (mode) {
    case "transparent":
      return { icon: <Droplets className="size-5" />, title: "Fundo transparente", text: "Ótimo! Assim fica fácil separar os desenhos." };
    case "solid":
      return { icon: <Square className="size-5" />, title: "Fundo liso", text: "Vou ignorar a cor do fundo." };
    default:
      return { icon: <ImageIcon className="size-5" />, title: "Fundo com detalhes", text: "Pode ser que alguns desenhos precisem de ajuste." };
  }
}

function qualityLabel(w: number, h: number) {
  const m = Math.min(w, h);
  if (m >= 1500) return "Qualidade ótima para impressão";
  if (m >= 800) return "Qualidade boa para impressão";
  return "Imagem pequena: os adesivos podem sair um pouco borrados";
}

function Searching() {
  return (
    <div className="flex flex-col items-center py-8 text-center">
      <div className="relative flex size-24 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-brand-200/60" />
        <span className="absolute inset-2 rounded-full bg-brand-100" />
        <Search className="relative size-10 text-brand-600 animate-pulse" />
      </div>
      <h3 className="mt-6 text-xl font-semibold">Procurando seus desenhos…</h3>
      <p className="mt-1 text-slate-500">Estou separando cada desenho da imagem. Isso leva alguns segundos.</p>
    </div>
  );
}

export function AnalysisPanel({
  project, analyzing, notes, onContinue, onReplace, onAnalyze,
}: {
  project: Project;
  analyzing: boolean;
  notes: string[];
  onContinue: () => void;
  onReplace: () => void;
  onAnalyze: () => void;
}) {
  const bg = backgroundInfo(project.source.mode);
  const n = project.stickers.length;
  const analyzed = project.source.analyzed;
  const lowQuality = Math.min(project.source.width, project.source.height) < 800;

  return (
    <div className="flex h-full flex-col gap-4">
      <Card className="p-5">
        <p className="truncate text-sm text-slate-500" title={project.source.originalName}>{project.source.originalName}</p>
        <div className="mt-3 flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">{bg.icon}</div>
          <div>
            <p className="font-semibold">{bg.title}</p>
            <p className="text-sm text-slate-500">{bg.text}</p>
          </div>
        </div>
        <p className={`mt-3 text-sm ${lowQuality ? "text-amber-700" : "text-slate-500"}`}>
          {qualityLabel(project.source.width, project.source.height)}
        </p>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col p-5">
        {analyzing ? (
          <Searching />
        ) : !analyzed ? (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="flex size-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
              <Wand2 className="size-8" />
            </div>
            <h3 className="mt-4 text-lg font-semibold">Ainda não procurei os desenhos</h3>
            <p className="mt-1 text-slate-500">Clique abaixo para eu encontrar cada desenho da imagem.</p>
            <Button variant="primary" size="lg" className="mt-5" onClick={onAnalyze} icon={<Search className="size-5" />}>
              Procurar desenhos
            </Button>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col animate-fade-in">
            <div className="flex items-center gap-3">
              <div className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${n ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                <Sparkles className="size-6" />
              </div>
              <h3 className="text-xl font-semibold leading-tight">
                {n === 0 ? "Não encontrei desenhos" : n === 1 ? "Encontrei 1 desenho!" : `Encontrei ${n} desenhos!`}
              </h3>
            </div>
            {n === 0 && (
              <p className="mt-2 text-slate-500">
                Tente outra imagem, de preferência com fundo transparente ou liso e desenhos bem separados.
              </p>
            )}
            {n > 0 && (
              <div className="mt-4 grid min-h-0 grid-cols-4 gap-2 overflow-auto pr-1">
                {project.stickers.map((s) => (
                  <div key={s.id} className="checker aspect-square overflow-hidden rounded-xl border border-slate-100 p-1" title={s.name}>
                    <img
                      src={projectFileUrl(project.id, s.cutoutFile, s.rev)}
                      alt={s.name}
                      draggable={false}
                      className="size-full object-contain"
                    />
                  </div>
                ))}
              </div>
            )}
            {notes.length > 0 && (
              <div className="mt-4 flex flex-col gap-2">
                {notes.map((t, i) => (
                  <Notice key={i} kind="info">{t}</Notice>
                ))}
              </div>
            )}
            {n > 0 && <p className="mt-4 text-sm text-slate-500">Na etapa 3 você poderá conferir e ajustar cada um.</p>}
          </div>
        )}
      </Card>

      <div className="flex flex-col gap-3">
        <Button
          variant="primary"
          size="xl"
          disabled={analyzing || !analyzed || n === 0}
          onClick={onContinue}
          icon={<ArrowRight className="size-6" />}
          className="w-full flex-row-reverse"
        >
          Continuar
        </Button>
        <Button variant="secondary" size="md" onClick={onReplace} icon={<RefreshCw className="size-4" />} className="w-full">
          Trocar imagem
        </Button>
      </div>
    </div>
  );
}
