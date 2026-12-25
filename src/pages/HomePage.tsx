import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, BookOpen, FolderOpen, ImagePlus, Layers, Settings, Sparkles } from "lucide-react";
import { Button, Card, Spinner } from "../components/ui";
import { api } from "../services/api";
import { useApp, showError } from "../stores/appStore";
import { startNewProject } from "../hooks/useWizard";
import {
  ProjectThumb, formatDate, loadProjectList, openProjectById, stepLabel, stickerCountLabel,
} from "../components/projects/projectUtils";
import type { ProjectSummary } from "../types";

function ShortcutCard({
  icon, title, text, color, onClick,
}: { icon: ReactNode; title: string; text: string; color: string; onClick: () => void }) {
  return (
    <Card onClick={onClick} className="group p-6 flex flex-col gap-4">
      <div className={`flex size-14 items-center justify-center rounded-2xl ${color}`}>{icon}</div>
      <div>
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="mt-0.5 text-slate-500 leading-snug">{text}</p>
      </div>
      <span className="mt-auto flex items-center gap-1 text-sm font-semibold text-brand-600 opacity-0 transition group-hover:opacity-100">
        Abrir <ArrowRight className="size-4" />
      </span>
    </Card>
  );
}

function ContinueCard({ project, onOpen, opening }: { project: ProjectSummary; onOpen: () => void; opening: boolean }) {
  return (
    <Card className="animate-fade-in overflow-hidden">
      <div className="flex flex-col sm:flex-row">
        <ProjectThumb project={project} className="h-48 sm:h-auto sm:w-64 shrink-0" />
        <div className="flex flex-1 flex-col justify-center gap-3 p-7">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700">
            <Sparkles className="size-4" /> Continuar de onde parei
          </span>
          <div>
            <h3 className="text-2xl font-semibold font-[var(--font-display)] leading-tight">{project.name}</h3>
            <p className="mt-1 text-slate-500">
              {stepLabel(project.step)} · {stickerCountLabel(project.stickerCount)} · {formatDate(project.updatedAt)}
            </p>
          </div>
          <div>
            <Button variant="primary" size="lg" loading={opening} onClick={onOpen} icon={<ArrowRight className="size-5" />}>
              Continuar
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function RecentCard({ project, onOpen }: { project: ProjectSummary; onOpen: () => void }) {
  return (
    <Card onClick={onOpen} className="overflow-hidden">
      <ProjectThumb project={project} className="h-36 w-full rounded-t-3xl" />
      <div className="p-4">
        <h4 className="font-semibold truncate" title={project.name}>{project.name}</h4>
        <p className="text-sm text-slate-500">{formatDate(project.updatedAt)}</p>
      </div>
    </Card>
  );
}

export default function HomePage() {
  const go = useApp((s) => s.go);
  const [loading, setLoading] = useState(true);
  const [last, setLast] = useState<ProjectSummary | null>(null);
  const [recent, setRecent] = useState<ProjectSummary[]>([]);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [settings, list] = await Promise.all([api.getSettings(), loadProjectList()]);
        if (!alive) return;
        const lastId = settings.lastProjectId;
        const found = lastId ? list.find((p) => p.id === lastId) ?? null : null;
        setLast(found);
        setRecent(list.filter((p) => p.id !== found?.id).slice(0, 3));
      } catch (e) {
        showError(e);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const openProject = async (id: string) => {
    if (openingId) return;
    setOpeningId(id);
    const ok = await openProjectById(id);
    if (!ok) setOpeningId(null);
  };

  const newProject = async () => {
    setStarting(true);
    try {
      await startNewProject();
    } catch (e) {
      showError(e);
      setStarting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-8 py-10 flex flex-col gap-10">
      {/* Boas-vindas */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-500 to-fuchsia-500 px-10 py-12 text-white shadow-lift">
        <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute right-24 -bottom-20 size-48 rounded-full bg-white/10" />
        <div className="relative">
          <h1 className="text-4xl font-bold tracking-tight font-[var(--font-display)]">Meu Ateliê</h1>
          <p className="mt-2 text-xl text-white/85">Vamos criar adesivos?</p>
          <button
            onClick={newProject}
            disabled={starting}
            className="mt-8 inline-flex h-20 items-center gap-4 rounded-3xl bg-white px-10 text-xl font-semibold text-brand-700 shadow-lift transition hover:-translate-y-0.5 hover:shadow-2xl active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            {starting ? <Spinner className="size-7" /> : <ImagePlus className="size-7" />}
            Adicionar minha imagem
          </button>
          <p className="mt-4 text-white/75">Escolha uma imagem com seus desenhos. Eu separo cada um para você.</p>
        </div>
      </section>

      {/* Continuar */}
      {loading ? (
        <div className="flex items-center gap-3 text-slate-500">
          <Spinner className="size-5" /> Carregando seus projetos…
        </div>
      ) : (
        last && <ContinueCard project={last} opening={openingId === last.id} onOpen={() => openProject(last.id)} />
      )}

      {/* Atalhos */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <ShortcutCard
          icon={<FolderOpen className="size-7" />}
          color="bg-brand-50 text-brand-600"
          title="Meus projetos"
          text="Veja e continue suas cartelas."
          onClick={() => go("projects")}
        />
        <ShortcutCard
          icon={<Layers className="size-7" />}
          color="bg-pink-50 text-pink-600"
          title="Meus materiais"
          text="Papéis e configurações de corte."
          onClick={() => go("materials")}
        />
        <ShortcutCard
          icon={<BookOpen className="size-7" />}
          color="bg-amber-50 text-amber-600"
          title="Como usar"
          text="Passo a passo explicado com calma."
          onClick={() => go("help")}
        />
        <ShortcutCard
          icon={<Settings className="size-7" />}
          color="bg-sky-50 text-sky-600"
          title="Configurações"
          text="Ajuste o programa do seu jeito."
          onClick={() => go("settings")}
        />
      </section>

      {/* Recentes */}
      {!loading && recent.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="text-xl font-semibold">Projetos recentes</h2>
            <Button variant="ghost" size="sm" onClick={() => go("projects")}>
              Ver todos <ArrowRight className="size-4" />
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {recent.map((p) => (
              <RecentCard key={p.id} project={p} onOpen={() => openProject(p.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
