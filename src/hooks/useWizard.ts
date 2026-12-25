import { useProject } from "../stores/projectStore";
import { useApp } from "../stores/appStore";

/** Etapas do fluxo principal: 1 Imagem, 2 Material, 3 Adesivos, 4 Arquivos. */
export const STEPS = [
  { n: 1, label: "Escolher imagem" },
  { n: 2, label: "Escolher material" },
  { n: 3, label: "Conferir adesivos" },
  { n: 4, label: "Preparar arquivos" },
] as const;

export function goToStep(n: number) {
  const { project, update } = useProject.getState();
  if (!project) return;
  update((p) => ({ ...p, step: Math.max(1, Math.min(4, n)) }));
}

/** Abre a página do assistente começando do zero (sem projeto). */
export async function startNewProject() {
  await useProject.getState().close();
  useApp.getState().go("wizard");
}
