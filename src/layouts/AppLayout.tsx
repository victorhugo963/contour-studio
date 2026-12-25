import type { ReactNode } from "react";
import { Check, CloudOff, Home, Loader2 } from "lucide-react";
import { useApp } from "../stores/appStore";
import { useProject } from "../stores/projectStore";

function SaveIndicator() {
  const project = useProject((s) => s.project);
  const state = useProject((s) => s.saveState);
  if (!project) return null;
  const map = {
    saved: { icon: <Check className="size-4" />, text: "Tudo salvo", cls: "text-emerald-600" },
    pending: { icon: <Loader2 className="size-4 animate-spin" />, text: "Salvando…", cls: "text-slate-500" },
    saving: { icon: <Loader2 className="size-4 animate-spin" />, text: "Salvando…", cls: "text-slate-500" },
    error: { icon: <CloudOff className="size-4" />, text: "Não foi possível salvar", cls: "text-rose-600" },
  }[state];
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-sm font-medium ${map.cls}`} title={map.text}>
      {map.icon}
      <span className="hidden lg:inline">{map.text}</span>
    </span>
  );
}

export default function AppLayout({ children, center }: { children: ReactNode; center?: ReactNode }) {
  const page = useApp((s) => s.page);
  const go = useApp((s) => s.go);
  const close = useProject((s) => s.close);
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200/70 bg-white/90 px-3 backdrop-blur sm:gap-4 sm:px-5">
        <button
          className="flex items-center gap-2.5 cursor-pointer rounded-xl px-2 py-1 hover:bg-slate-100"
          onClick={async () => {
            await close();
            go("home");
          }}
          title="Voltar para o início"
        >
          <img src="/icon.svg" alt="" className="size-8" />
          <span className="hidden font-display text-[17px] font-bold tracking-tight md:inline">Contour Studio</span>
        </button>
        {page !== "home" && (
          <button
            onClick={async () => {
              await close();
              go("home");
            }}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Home className="size-4" /> <span className="hidden lg:inline">Início</span>
          </button>
        )}
        <div className="flex min-w-0 flex-1 justify-center overflow-x-auto">{center}</div>
        <SaveIndicator />
      </header>
      <main className="flex-1 min-h-0 overflow-auto">{children}</main>
    </div>
  );
}
