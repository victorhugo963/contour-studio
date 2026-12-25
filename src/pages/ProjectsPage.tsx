import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Plus } from "lucide-react";
import { Button, Card, EmptyState, Spinner } from "../components/ui";
import { api } from "../services/api";
import { useApp, showError } from "../stores/appStore";
import { startNewProject } from "../hooks/useWizard";
import { ProjectCard } from "../components/projects/ProjectCard";
import { RenameModal } from "../components/projects/RenameModal";
import { loadProjectList, openProjectById } from "../components/projects/projectUtils";
import type { ProjectSummary } from "../types";

type Busy = { id: string; action: "open" | "duplicate" | "delete" } | null;

export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Busy>(null);
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [starting, setStarting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProjects(await loadProjectList());
    } catch (e) {
      showError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const newProject = async () => {
    setStarting(true);
    try {
      await startNewProject();
    } catch (e) {
      showError(e);
      setStarting(false);
    }
  };

  const openP = async (p: ProjectSummary) => {
    setBusy({ id: p.id, action: "open" });
    const ok = await openProjectById(p.id);
    if (!ok) setBusy(null);
  };

  const duplicate = async (p: ProjectSummary) => {
    setBusy({ id: p.id, action: "duplicate" });
    try {
      await api.duplicateProject(p.id);
      useApp.getState().toast("Cópia criada!", "success");
      await refresh();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (p: ProjectSummary) => {
    const ok = await useApp.getState().confirm({
      title: "Excluir projeto?",
      message: `O projeto "${p.name}" será apagado para sempre, junto com as imagens dele.\nOs arquivos que você já preparou para cortar não serão apagados.`,
      confirmLabel: "Sim, excluir",
      danger: true,
    });
    if (!ok) return;
    setBusy({ id: p.id, action: "delete" });
    try {
      await api.deleteProject(p.id);
      setProjects((list) => list.filter((x) => x.id !== p.id));
      useApp.getState().toast("Projeto excluído.", "info");
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };

  const saveName = async (name: string) => {
    if (!renaming) return;
    setSavingName(true);
    try {
      await api.renameProject(renaming.id, name);
      setProjects((list) => list.map((x) => (x.id === renaming.id ? { ...x, name } : x)));
      setRenaming(null);
      useApp.getState().toast("Nome atualizado!", "success");
    } catch (e) {
      showError(e);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight font-[var(--font-display)]">Meus projetos</h1>
          <p className="mt-1 text-slate-500">Tudo o que você criou fica guardado aqui automaticamente.</p>
        </div>
        <Button variant="primary" size="lg" loading={starting} onClick={newProject} icon={<Plus className="size-5" />}>
          Novo projeto
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <Spinner className="size-10" />
        </div>
      ) : projects.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderOpen className="size-8" />}
            title="Você ainda não tem projetos"
            text="Comece adicionando uma imagem com seus desenhos. Eu guardo tudo para você continuar quando quiser."
            action={
              <Button variant="primary" size="lg" loading={starting} onClick={newProject} icon={<Plus className="size-5" />}>
                Criar meu primeiro projeto
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              busy={busy?.id === p.id ? busy.action : null}
              onOpen={() => openP(p)}
              onRename={() => setRenaming(p)}
              onDuplicate={() => duplicate(p)}
              onDelete={() => remove(p)}
            />
          ))}
        </div>
      )}

      <RenameModal
        open={!!renaming}
        initialName={renaming?.name ?? ""}
        saving={savingName}
        onClose={() => setRenaming(null)}
        onSave={saveName}
      />
    </div>
  );
}
