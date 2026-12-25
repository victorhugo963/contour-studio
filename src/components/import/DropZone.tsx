import { useEffect, useRef, useState } from "react";
import { ImagePlus, Upload } from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Button, Spinner } from "../ui";
import { isTauri } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];

export function isAcceptedImage(path: string): boolean {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXTENSIONS.includes(ext);
}

const WRONG_FILE = "Esse arquivo não é uma imagem que eu consigo abrir. Use uma imagem PNG, JPG ou WEBP.";

/** Área grande para arrastar ou escolher a imagem. Chama onFile com o caminho escolhido. */
export function DropZone({ busy, onFile }: { busy: boolean; onFile: (path: string) => void }) {
  const [over, setOver] = useState(false);
  const [valid, setValid] = useState(true);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | null = null;
    let disposed = false;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        const p = event.payload;
        if (p.type === "enter") {
          setOver(true);
          setValid(p.paths.length > 0 && isAcceptedImage(p.paths[0]));
        } else if (p.type === "over") {
          setOver(true);
        } else if (p.type === "drop") {
          setOver(false);
          setValid(true);
          if (busyRef.current) return;
          const path = p.paths.find(isAcceptedImage);
          if (!path) {
            useApp.getState().toast(WRONG_FILE, "error");
            return;
          }
          if (p.paths.length > 1) useApp.getState().toast("Você soltou vários arquivos. Vou usar só a primeira imagem.", "info");
          onFileRef.current(path);
        } else {
          setOver(false);
          setValid(true);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(showError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const choose = async () => {
    try {
      const picked = await openDialog({
        multiple: false,
        directory: false,
        title: "Escolha sua imagem",
        filters: [{ name: "Imagens", extensions: IMAGE_EXTENSIONS }],
      });
      if (typeof picked !== "string") return;
      if (!isAcceptedImage(picked)) {
        useApp.getState().toast(WRONG_FILE, "error");
        return;
      }
      onFile(picked);
    } catch (e) {
      showError(e);
    }
  };

  const tone = !over
    ? "border-slate-300 bg-white"
    : valid
      ? "border-brand-500 bg-brand-50 scale-[1.01]"
      : "border-rose-400 bg-rose-50";

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col justify-center px-8 py-10">
      <div className={`flex flex-col items-center justify-center rounded-[2rem] border-[3px] border-dashed px-10 py-20 text-center shadow-soft transition-all duration-200 ${tone}`}>
        {busy ? (
          <>
            <Spinner className="size-14" />
            <h2 className="mt-6 text-2xl font-semibold">Abrindo sua imagem…</h2>
            <p className="mt-2 text-slate-500">Só um instante.</p>
          </>
        ) : (
          <>
            <div className={`flex size-24 items-center justify-center rounded-[1.75rem] transition ${over && valid ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600"}`}>
              {over ? <Upload className="size-11" /> : <ImagePlus className="size-11" />}
            </div>
            <h2 className="mt-6 text-3xl font-bold tracking-tight font-[var(--font-display)]">
              {over ? (valid ? "Pode soltar!" : "Esse arquivo não serve") : "Arraste sua imagem aqui"}
            </h2>
            <p className="mt-2 max-w-md text-lg text-slate-500">
              {over && !valid
                ? "Use uma imagem PNG, JPG ou WEBP."
                : "Pode ser uma imagem com vários desenhos. Eu encontro e separo cada um deles."}
            </p>
            <div className="mt-8 flex items-center gap-4 text-slate-400">
              <span className="h-px w-16 bg-slate-200" /> ou <span className="h-px w-16 bg-slate-200" />
            </div>
            <Button variant="primary" size="xl" className="mt-8" onClick={choose} icon={<ImagePlus className="size-6" />}>
              Escolher imagem
            </Button>
            <p className="mt-5 text-sm text-slate-400">Imagens PNG, JPG ou WEBP. Fundo transparente dá o melhor resultado.</p>
          </>
        )}
      </div>
    </div>
  );
}
