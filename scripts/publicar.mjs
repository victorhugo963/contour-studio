// Publica uma nova versão na nuvem (GitHub Releases). Os programas instalados
// avisam "Nova versão disponível" e se atualizam sozinhos, sem desinstalar.
//
// Uso:  npm run publicar -- 1.0.1 "O que mudou nesta versão"
//
// Precisa: gh (GitHub CLI) logado e a chave em %USERPROFILE%\.tauri\contour-studio.key
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { buildSigned, copyToOutput } from "./build-installer.mjs";

const REPO = "victorhugo963/contour-studio";

const [version, ...noteParts] = process.argv.slice(2);
const notes = noteParts.join(" ").trim() || "Melhorias e correções.";
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error('Informe a nova versão. Exemplo: npm run publicar -- 1.0.1 "Corrigi a impressão"');
  process.exit(1);
}

// 1. atualiza o número da versão nos 3 arquivos
const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const old = conf.version;
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
if (!newer(version, old)) {
  console.error(`A versão nova (${version}) precisa ser maior que a atual (${old}).`);
  process.exit(1);
}
conf.version = version;
writeFileSync("src-tauri/tauri.conf.json", JSON.stringify(conf, null, 2) + "\n");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
pkg.version = version;
writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
const cargo = readFileSync("src-tauri/Cargo.toml", "utf8").replace(/^version = ".*"$/m, `version = "${version}"`);
writeFileSync("src-tauri/Cargo.toml", cargo);
console.log(`Versão ${old} -> ${version}`);

// 2. gera o instalador assinado
buildSigned();
const exe = copyToOutput();
const sig = readFileSync(exe + ".sig", "utf8").trim();

// 3. arquivos da publicação (nomes sem espaços)
const dir = join("output", `publicar-${version}`);
mkdirSync(dir, { recursive: true });
const assetName = `SilhouetteContourStudio_${version}_x64-setup.exe`;
copyFileSync(exe, join(dir, assetName));
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": { signature: sig, url: `https://github.com/${REPO}/releases/download/v${version}/${assetName}` },
  },
};
writeFileSync(join(dir, "latest.json"), JSON.stringify(manifest, null, 2));

// 4. envia para o GitHub
execFileSync(
  "gh",
  ["release", "create", `v${version}`, join(dir, assetName), join(dir, "latest.json"), "--repo", REPO, "--title", `Versão ${version}`, "--notes", notes],
  { stdio: "inherit" },
);
console.log(`\nPublicado! Os programas instalados vão oferecer a versão ${version} na próxima vez que abrirem.`);
console.log(`Arquivos: ${basename(dir)} (${assetName}, latest.json)`);
