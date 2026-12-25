import { useEffect, useState } from "react";
import { api, projectFileUrl } from "../../services/api";
import { useApp, showError } from "../../stores/appStore";
import { useProject } from "../../stores/projectStore";
import { goToStep } from "../../hooks/useWizard";
import { DropZone } from "../../components/import/DropZone";
import { ImageViewer } from "../../components/import/ImageViewer";
import { AnalysisPanel } from "../../components/import/AnalysisPanel";
import { ensureAppInfo } from "../../components/projects/projectUtils";

/** Identifica a detecção mais recente; resultados antigos são descartados. */
let analysisToken = 0;

async function runAnalysis(projectId: string) {
  const token = ++analysisToken;
  const store = useProject.getState();
  store.setAnalyzing(true);
  try {
    const result = await api.analyzeProject(projectId);
    if (token !== analysisToken || useProject.getState().project?.id !== projectId) return;
    useProject.getState().set(result.project);
    useProject.getState().setNotes(result.notes);
  } catch (e) {
    if (token === analysisToken) showError(e);
  } finally {
    if (token === analysisToken) useProject.getState().setAnalyzing(false);
  }
}

export default function Step1Import() {
  const project = useProject((s) => s.project);
  const analyzing = useProject((s) => s.analyzing);
  const notes = useProject((s) => s.notes);
  const [importing, setImporting] = useState(false);
  const [ready, setReady] = useState(false);

  // a pasta de projetos precisa ser conhecida para mostrar as imagens
  useEffect(() => {
    ensureAppInfo()
      .then(() => setReady(true))
      .catch(showError);
  }, []);

  const importFile = async (path: string) => {
    if (importing) return;
    setImporting(true);
    try {
      await ensureAppInfo();
      const p = await api.importImage(path);
      useProject.getState().open(p);
      void runAnalysis(p.id);
    } catch (e) {
      showError(e);
    } finally {
      setImporting(false);
    }
  };

  const replace = async () => {
    const ok = await useApp.getState().confirm({
      title: "Trocar imagem?",
      message: "Vou começar de novo com outra imagem.\nEste projeto continua guardado em Meus projetos.",
      confirmLabel: "Trocar imagem",
    });
    if (!ok) return;
    analysisToken++; // descarta uma detecção em andamento
    useProject.getState().setAnalyzing(false);
    await useProject.getState().close();
  };

  if (!project) return <DropZone busy={importing} onFile={importFile} />;

  const src = ready ? projectFileUrl(project.id, project.source.file) : "";

  return (
    <div className="flex h-full gap-6 p-6">
      <div className="min-w-0 flex-1">
        {src && <ImageViewer key={src} src={src} />}
      </div>
      <aside className="w-[360px] shrink-0 overflow-auto">
        <AnalysisPanel
          project={project}
          analyzing={analyzing}
          notes={notes}
          onContinue={() => goToStep(2)}
          onReplace={replace}
          onAnalyze={() => void runAnalysis(project.id)}
        />
      </aside>
    </div>
  );
}
