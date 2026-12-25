// Lista lateral de adesivos (miniatura, aprovar, tamanho, aviso, excluir).

import { memo, type MouseEvent } from "react";
import { AlertTriangle, Check, CheckCheck, Loader2, Trash2 } from "lucide-react";
import { projectFileUrl } from "../../services/api";
import { fmtCm } from "../../services/geometry";
import { useProject } from "../../stores/projectStore";
import type { Sticker } from "../../types";
import { useEditor } from "./editorStore";
import { deleteSticker, mergeStickers, selectAll, stickerMaxSideMm, toggleApproved } from "./actions";

const Item = memo(function Item({
  s,
  projectId,
  sizeMm,
  selected,
  inMulti,
  multiActive,
  busy,
  problem,
}: {
  s: Sticker;
  projectId: string;
  sizeMm: number;
  selected: boolean;
  inMulti: boolean;
  multiActive: boolean;
  busy: boolean;
  problem: boolean;
}) {
  const onClick = (e: MouseEvent) => {
    const merge = useEditor.getState().mergeSourceId;
    if (merge) {
      if (merge !== s.id) void mergeStickers(merge, s.id);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) useProject.getState().toggleMulti(s.id);
    else useProject.getState().select(s.id);
  };
  return (
    <li
      onClick={onClick}
      className={`group flex gap-3 rounded-2xl border p-2.5 cursor-pointer transition ${
        selected || inMulti ? "border-brand-300 bg-brand-50 shadow-soft" : "border-transparent hover:bg-slate-50"
      }`}
    >
      <div className="checker relative size-16 shrink-0 overflow-hidden rounded-xl border border-slate-100">
        <button
          title={inMulti ? "Tirar da seleção" : "Selecionar junto com outros"}
          aria-label={inMulti ? "Tirar da seleção" : "Selecionar junto com outros"}
          onClick={(e) => {
            e.stopPropagation();
            useProject.getState().toggleMulti(s.id);
          }}
          className={`absolute left-1 top-1 z-10 flex size-5 items-center justify-center rounded-full border-2 transition cursor-pointer ${
            inMulti || selected
              ? "border-brand-600 bg-brand-600 text-white"
              : `border-slate-300 bg-white/90 text-transparent ${multiActive ? "" : "opacity-0 group-hover:opacity-100"}`
          }`}
        >
          <Check className="size-3" strokeWidth={3} />
        </button>
        <img
          src={projectFileUrl(projectId, s.cutoutFile, s.rev)}
          alt=""
          draggable={false}
          className={`size-full object-contain p-1 ${s.approved ? "" : "opacity-40 grayscale"}`}
        />
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60">
            <Loader2 className="size-5 animate-spin text-brand-600" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1">
          <p className="flex-1 truncate font-semibold text-[15px] text-slate-800" title={s.name}>
            {s.name}
          </p>
          {(s.warning || problem) && (
            <span title={s.warning ?? "Este adesivo está encostando em outro, fora da área segura ou perto demais de uma marca de registro."}>
              <AlertTriangle className={`size-4 shrink-0 mt-0.5 ${s.warning ? "text-amber-500" : "text-rose-500"}`} />
            </span>
          )}
        </div>
        <p className="text-sm text-slate-500">{fmtCm(sizeMm)}</p>
        <div className="mt-1 flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-sm text-slate-700 cursor-pointer" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" checked={s.approved} onChange={() => toggleApproved(s.id)} className="size-4 accent-brand-600 cursor-pointer" />
            Usar este adesivo
          </label>
          <button
            title="Excluir adesivo"
            aria-label="Excluir adesivo"
            onClick={(e) => {
              e.stopPropagation();
              void deleteSticker(s.id);
            }}
            className="rounded-lg p-1.5 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </li>
  );
});

export default function StickerList({ problems }: { problems: Set<string> }) {
  const project = useProject((s) => s.project)!;
  const selectedId = useProject((s) => s.selectedId);
  const multiIds = useProject((s) => s.multiIds);
  const busy = useEditor((s) => s.busy);
  const approved = project.stickers.filter((s) => s.approved).length;
  const multi = new Set(multiIds);
  const allSelected = project.stickers.length > 1 && project.stickers.every((s) => multi.has(s.id));
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-slate-200/70 bg-white xl:w-72">
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-800">Adesivos</h3>
          {project.stickers.length > 1 && (
            <button
              onClick={() => (allSelected ? useProject.getState().setMulti([]) : selectAll())}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50 cursor-pointer"
              title="Atalho: Ctrl+A"
            >
              <CheckCheck className="size-4" />
              {allSelected ? "Limpar seleção" : "Selecionar todos"}
            </button>
          )}
        </div>
        <p className="text-sm text-slate-500">
          {multi.size > 1
            ? `${multi.size} selecionados`
            : `${approved} de ${project.stickers.length} ${project.stickers.length === 1 ? "será usado" : "serão usados"}`}
        </p>
      </div>
      <ul className="flex-1 space-y-1 overflow-auto px-2 pb-3">
        {project.stickers.map((s) => (
          <Item
            key={s.id}
            s={s}
            projectId={project.id}
            sizeMm={stickerMaxSideMm(project, s)}
            selected={s.id === selectedId}
            inMulti={multi.has(s.id)}
            multiActive={multi.size > 1}
            busy={!!busy[s.id]}
            problem={problems.has(s.id)}
          />
        ))}
        {!project.stickers.length && (
          <li className="px-3 py-8 text-center text-sm text-slate-500">Nenhum adesivo ainda. Use “Adicionar desenho” lá em cima.</li>
        )}
      </ul>
    </aside>
  );
}
