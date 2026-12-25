import { Copy, FolderOpen, Pencil, Trash2 } from "lucide-react";
import { Button, Card, IconButton, Spinner } from "../ui";
import type { ProjectSummary } from "../../types";
import { ProjectThumb, formatDate, stepLabel, stickerCountLabel } from "./projectUtils";

export function ProjectCard({
  project, busy, onOpen, onRename, onDuplicate, onDelete,
}: {
  project: ProjectSummary;
  /** ação em andamento neste cartão */
  busy: "open" | "duplicate" | "delete" | null;
  onOpen: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const disabled = busy !== null;
  return (
    <Card className="group flex flex-col overflow-hidden animate-fade-in">
      <button className="relative cursor-pointer" onClick={onOpen} disabled={disabled} title="Abrir projeto">
        <ProjectThumb project={project} className="h-44 w-full" />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-brand-700 shadow-soft">
          {stepLabel(project.step)}
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold" title={project.name}>{project.name}</h3>
          <p className="text-sm text-slate-500">
            {formatDate(project.updatedAt)} · {stickerCountLabel(project.stickerCount)}
          </p>
        </div>
        <div className="mt-auto flex items-center gap-1">
          <Button variant="primary" size="sm" className="flex-1" loading={busy === "open"} disabled={disabled} onClick={onOpen} icon={<FolderOpen className="size-4" />}>
            Abrir
          </Button>
          <IconButton label="Renomear" onClick={onRename} disabled={disabled}>
            <Pencil className="size-[18px]" />
          </IconButton>
          <IconButton label="Duplicar" onClick={onDuplicate} disabled={disabled}>
            {busy === "duplicate" ? <Spinner className="size-[18px]" /> : <Copy className="size-[18px]" />}
          </IconButton>
          <IconButton label="Excluir" onClick={onDelete} disabled={disabled} className="hover:!bg-rose-50 hover:!text-rose-600">
            {busy === "delete" ? <Spinner className="size-[18px]" /> : <Trash2 className="size-[18px]" />}
          </IconButton>
        </div>
      </div>
    </Card>
  );
}
