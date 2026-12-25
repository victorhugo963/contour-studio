// Utilidades compartilhadas pelas telas de projetos (início e "Meus projetos").

import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { api, projectFileUrl } from "../../services/api";
import { useApp, showError } from "../../stores/appStore";
import { useProject } from "../../stores/projectStore";
import { STEPS } from "../../hooks/useWizard";
import type { ProjectSummary } from "../../types";

let infoPromise: Promise<unknown> | null = null;

/** Garante que a pasta de projetos já é conhecida (necessário para montar URLs de imagens). */
export function ensureAppInfo(): Promise<unknown> {
  if (!infoPromise) {
    infoPromise = api.appInfo().catch((e) => {
      infoPromise = null;
      throw e;
    });
  }
  return infoPromise;
}

/** Lista os projetos já com a pasta de dados carregada. */
export async function loadProjectList(): Promise<ProjectSummary[]> {
  await ensureAppInfo();
  return api.listProjects();
}

/** Abre um projeto salvo e leva para o assistente. Retorna false se der erro. */
export async function openProjectById(id: string): Promise<boolean> {
  try {
    await ensureAppInfo();
    const p = await api.loadProject(id);
    useProject.getState().open(p);
    useApp.getState().go("wizard");
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Hoje às ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Ontem às ${time}`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

export function stepLabel(step: number): string {
  const s = STEPS.find((x) => x.n === step);
  return s ? `Etapa ${s.n}: ${s.label}` : "Começando";
}

export function stickerCountLabel(n: number): string {
  if (n === 0) return "Nenhum adesivo ainda";
  return n === 1 ? "1 adesivo" : `${n} adesivos`;
}

/** Miniatura do projeto com plano B caso a imagem não exista. */
export function ProjectThumb({ project, className = "" }: { project: ProjectSummary; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!project.thumbnail || failed) {
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-brand-50 to-pink-50 text-brand-300 ${className}`}>
        <ImageIcon className="size-10" />
      </div>
    );
  }
  return (
    <div className={`checker overflow-hidden ${className}`}>
      <img
        src={projectFileUrl(project.id, project.thumbnail, project.updatedAt)}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className="size-full object-contain"
      />
    </div>
  );
}
