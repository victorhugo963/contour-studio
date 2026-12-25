// Gera o instalador (assinado para atualização automática) e copia com o nome comercial para output/.
// Uso: npm run dist
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const KEY_PATH = process.env.CONTOUR_KEY_PATH ?? join(homedir(), ".tauri", "contour-studio.key");

export function buildSigned() {
  const env = { ...process.env };
  if (!env.TAURI_SIGNING_PRIVATE_KEY) {
    if (!existsSync(KEY_PATH)) {
      console.error(`\nNão encontrei a chave de assinatura em ${KEY_PATH}.\nSem ela não dá para gerar atualizações. Veja docs/ATUALIZACOES.md.\n`);
      process.exit(1);
    }
    env.TAURI_SIGNING_PRIVATE_KEY = readFileSync(KEY_PATH, "utf8");
    env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "";
  }
  execSync("npx tauri build", { stdio: "inherit", env });
}

export const nsisDir = join("src-tauri", "target", "release", "bundle", "nsis");
const msiDir = join("src-tauri", "target", "release", "bundle", "msi");
export const newest = (dir, suffix) =>
  readdirSync(dir).filter((f) => f.endsWith(suffix)).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];

export function copyToOutput() {
  const out = "output";
  mkdirSync(out, { recursive: true });
  const exe = newest(nsisDir, "-setup.exe");
  copyFileSync(exe, join(out, "SilhouetteContourStudio-Setup.exe"));
  console.log(`Instalador: ${join(out, "SilhouetteContourStudio-Setup.exe")} (de ${exe})`);
  try {
    const msi = newest(msiDir, ".msi");
    if (msi) {
      copyFileSync(msi, join(out, "SilhouetteContourStudio.msi"));
      console.log(`MSI: ${join(out, "SilhouetteContourStudio.msi")}`);
    }
  } catch {
    console.log("MSI não gerado (opcional).");
  }
  return exe;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildSigned();
  copyToOutput();
}
