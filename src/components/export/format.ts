/** Formata milímetros no padrão brasileiro com 1 casa decimal. */
export function mm(n: number): string {
  return `${n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mm`;
}

/** Formata milímetros sem a unidade. */
export function num(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function sheetLabel(format: string, w: number, h: number): string {
  const name = format === "Personalizado" || !format ? "Tamanho personalizado" : format;
  return `${name} · ${num(w)} × ${mm(h)}`;
}

export const FILE_DESCRIPTIONS: Record<string, string> = {
  "arte_impressao.png": "Arte para imprimir",
  "impressao_com_marcas.png": "Arte com marcas de registro",
  "linhas_corte.dxf": "Linhas de corte",
  "previa.pdf": "Prévia para conferir",
  "projeto.json": "Dados do projeto",
  "COMO_CORTAR.txt": "Instruções",
};
