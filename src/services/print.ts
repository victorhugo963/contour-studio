// Impressão da folha em tamanho real (100%) pela janela do próprio programa.

/**
 * Abre a janela de impressão do Windows com a imagem ocupando exatamente
 * `wMm` × `hMm` no papel (sem margens, sem ajuste à página).
 * Resolve quando a janela de impressão fecha.
 */
export function printSheet(url: string, wMm: number, hMm: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0", visibility: "hidden" });
    const cleanup = () => setTimeout(() => frame.remove(), 500);
    frame.onload = () => {
      const win = frame.contentWindow;
      const doc = frame.contentDocument;
      if (!win || !doc) {
        cleanup();
        return reject(new Error("Não foi possível preparar a impressão."));
      }
      const img = doc.querySelector("img")!;
      const go = () => {
        try {
          win.focus();
          win.addEventListener("afterprint", () => {
            cleanup();
            resolve();
          }, { once: true });
          win.print();
          // alguns ambientes não disparam "afterprint": print() bloqueia até fechar
          setTimeout(() => {
            cleanup();
            resolve();
          }, 300);
        } catch (e) {
          cleanup();
          reject(e);
        }
      };
      if (img.complete && img.naturalWidth > 0) go();
      else {
        img.onload = go;
        img.onerror = () => {
          cleanup();
          reject(new Error("Não encontrei a imagem para imprimir. Prepare os arquivos de novo."));
        };
      }
    };
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Folha de adesivos</title><style>
@page { size: ${wMm}mm ${hMm}mm; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
img { display: block; width: ${wMm}mm; height: ${hMm}mm; }
</style></head><body><img src="${url}" alt=""></body></html>`;
    document.body.appendChild(frame);
  });
}
