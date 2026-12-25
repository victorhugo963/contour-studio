// Atualização automática: procura uma versão nova na nuvem ao abrir o programa
// e instala por cima, sem desinstalar e sem perder projetos ou materiais.

import { useEffect } from "react";
import { create } from "zustand";
import { Download, Sparkles, X } from "lucide-react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { Button } from "./ui";
import { useApp } from "../stores/appStore";
import { useProject } from "../stores/projectStore";

type Phase = "idle" | "checking" | "available" | "downloading" | "installing" | "error";

interface UpdateState {
  phase: Phase;
  update: Update | null;
  progress: number; // 0..1 (ou -1 quando o tamanho é desconhecido)
  error: string | null;
  dismissed: boolean;
}

export const useUpdate = create<UpdateState>(() => ({ phase: "idle", update: null, progress: 0, error: null, dismissed: false }));

/** Procura atualização. manual=true mostra o resultado mesmo quando não há nada novo. */
export async function checkForUpdates(manual = false) {
  const st = useUpdate.getState();
  if (st.phase === "checking" || st.phase === "downloading" || st.phase === "installing") return;
  useUpdate.setState({ phase: "checking", error: null });
  try {
    const update = await check({ timeout: 15000 });
    if (update) {
      useUpdate.setState({ phase: "available", update, dismissed: false });
    } else {
      useUpdate.setState({ phase: "idle" });
      if (manual) useApp.getState().toast("Você já está com a versão mais nova.", "success");
    }
  } catch (e) {
    useUpdate.setState({ phase: "idle" });
    // sem internet ao abrir o programa: não incomoda
    if (manual) useApp.getState().toast("Não consegui procurar atualizações. Confira a internet e tente de novo.", "error");
    console.warn("update check", e);
  }
}

async function installNow() {
  const { update } = useUpdate.getState();
  if (!update) return;
  try {
    await useProject.getState().saveNow();
  } catch {
    /* o salvamento mostra o próprio erro */
  }
  useUpdate.setState({ phase: "downloading", progress: 0 });
  let total = 0;
  let got = 0;
  try {
    await update.downloadAndInstall((ev) => {
      if (ev.event === "Started") {
        total = ev.data.contentLength ?? 0;
        useUpdate.setState({ progress: total ? 0 : -1 });
      } else if (ev.event === "Progress") {
        got += ev.data.chunkLength;
        if (total) useUpdate.setState({ progress: Math.min(1, got / total) });
      } else if (ev.event === "Finished") {
        useUpdate.setState({ phase: "installing", progress: 1 });
      }
    });
    useUpdate.setState({ phase: "installing" });
    await relaunch();
  } catch (e) {
    useUpdate.setState({ phase: "error", error: String(e) });
  }
}

export default function UpdateHost() {
  const { phase, update, progress, error, dismissed } = useUpdate();

  useEffect(() => {
    const t = setTimeout(() => void checkForUpdates(false), 4000);
    return () => clearTimeout(t);
  }, []);

  if (dismissed || !update || phase === "idle" || phase === "checking") return null;

  return (
    <div className="fixed bottom-5 left-5 z-50 w-[380px] rounded-3xl border border-brand-100 bg-white p-5 shadow-lift animate-fade-in">
      <div className="flex items-start gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Sparkles className="size-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-800">Nova versão disponível: {update.version}</p>
          {update.body && <p className="mt-1 max-h-24 overflow-auto whitespace-pre-line text-sm text-slate-600">{update.body}</p>}
        </div>
        {phase === "available" && (
          <button
            aria-label="Fechar"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
            onClick={() => useUpdate.setState({ dismissed: true })}
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      {phase === "available" && (
        <div className="mt-4 flex gap-2">
          <Button className="flex-1" onClick={() => useUpdate.setState({ dismissed: true })}>
            Depois
          </Button>
          <Button className="flex-1" variant="primary" icon={<Download className="size-4" />} onClick={() => void installNow()}>
            Atualizar agora
          </Button>
        </div>
      )}

      {(phase === "downloading" || phase === "installing") && (
        <div className="mt-4">
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full bg-brand-600 transition-all ${progress < 0 ? "w-1/3 animate-pulse" : ""}`}
              style={progress >= 0 ? { width: `${Math.round(progress * 100)}%` } : undefined}
            />
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {phase === "downloading" ? "Baixando a atualização…" : "Instalando… o programa vai fechar e abrir de novo sozinho."}
          </p>
          <p className="text-xs text-slate-500">Seus projetos e materiais continuam salvos.</p>
        </div>
      )}

      {phase === "error" && (
        <div className="mt-3">
          <p className="text-sm text-rose-600">Não deu para atualizar agora. Tente de novo mais tarde.</p>
          <p className="mt-1 truncate text-xs text-slate-400" title={error ?? ""}>{error}</p>
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" onClick={() => useUpdate.setState({ dismissed: true })}>Fechar</Button>
            <Button className="flex-1" variant="primary" onClick={() => void installNow()}>Tentar de novo</Button>
          </div>
        </div>
      )}
    </div>
  );
}
