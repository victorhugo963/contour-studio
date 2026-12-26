<div align="center">

<img src="assets/icon.svg" width="96" alt="Contour Studio" />

# Contour Studio

**Transforma seus desenhos em cartelas de adesivos prontas para imprimir e cortar na Silhouette Cameo.**

App desktop para Windows, 100% em português, feito para quem não é técnico.

[![Baixar para Windows](https://img.shields.io/github/v/release/victorhugo963/contour-studio?label=Baixar%20para%20Windows&style=for-the-badge&color=7c3aed)](https://github.com/victorhugo963/contour-studio/releases/latest)

![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri)
![Rust](https://img.shields.io/badge/Rust-backend-000000?logo=rust)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Offline](https://img.shields.io/badge/funciona-offline-22c55e)

</div>

---

## O que ele faz

Você escolhe uma imagem com vários personagens e o Contour Studio:

1. **Encontra cada desenho sozinho**, com fundo transparente, branco ou de cor lisa. Os brancos internos (olhos, brilhos) continuam fazendo parte do desenho.
2. **Cria a linha de corte** em volta de cada um, com borda branca fina, média ou grossa (1,5 / 3 / 5 mm), calculada em milímetros de verdade.
3. **Monta a folha** (A4, A3, Carta ou personalizada) sem sobreposição e sem invadir as marcas de registro.
4. **Imprime a folha** com as marcas de registro nos 4 cantos e **corta direto na Cameo pelo cabo USB**. Também gera as linhas de corte em DXF, para quem preferir cortar pelo Silhouette Studio Basic (a versão gratuita).

<div align="center">
<img src="docs/images/exemplo-folha.png" width="360" alt="Exemplo de folha gerada com marcas de registro" />
<br/><sub>Folha A4 gerada a partir de uma imagem de exemplo: adesivos organizados e marcas de registro nos cantos.</sub>
</div>

## Funcionalidades

| | |
|---|---|
| 🖼️ **Importar** | PNG, JPG/JPEG e WEBP, arrastando ou escolhendo. A imagem original nunca é alterada. |
| ✂️ **Contorno automático** | Offset geométrico real (transformada de distância euclidiana), suavização ajustável e formatos alternativos (retângulo, arredondado, círculo). Detecta adesivos que já têm borda branca. |
| 🧩 **Edição** | Corrigir o contorno com pincel, separar desenhos grudados, juntar, duplicar, girar, redimensionar, desfazer/refazer. |
| ☑️ **Vários de uma vez** | Selecionar todos (Ctrl+A) e deixar todos com o **mesmo tamanho** num slider que vai até o maior tamanho que cabe. A folha se reorganiza sozinha e, se faltar espaço, todos diminuem por igual. |
| 📏 **Régua** | Régua em centímetros na folha, com a medida do adesivo selecionado. |
| 📐 **Montagem automática** | MaxRects com rotação só quando ajuda, respeitando margens, espaçamento e as áreas das marcas de registro. |
| 🖨️ **Imprimir e cortar** | Imprime pelo próprio app em tamanho real com marcas de registro e **corta direto na Cameo pelo cabo USB**, sem precisar do Silhouette Studio (novo, ver [corte direto](docs/CORTE_DIRETO.md)). O Silhouette Studio continua como alternativa. |
| 🧪 **Teste de corte** | Pequenos testes que saem **um ao lado do outro** no mesmo pedaço de papel. O app pergunta "Como ficou?" e ajusta a força até ficar perfeito. |
| 🧵 **Meus materiais** | Os ajustes de corte ficam **salvos para cada papel** e voltam sozinhos quando ele é escolhido de novo. |
| 💾 **Projetos** | Salvamento automático, cópia de segurança e retomada de onde parou. |
| 🎨 **Visual padronizado** | Cores, letras e botões seguindo um design system, com telas que se adaptam a janelas a partir de 900 × 600. |
| 🔄 **Atualização automática** | O app avisa quando há versão nova e se atualiza sozinho, sem desinstalar e sem perder nada. |

## Instalação

1. Baixe o **`SilhouetteContourStudio_x.y.z_x64-setup.exe`** na [última versão](https://github.com/victorhugo963/contour-studio/releases/latest).
2. Dê dois cliques e siga o instalador. Não precisa de permissão de administrador.
3. Pronto. As próximas versões chegam pelo próprio programa.

> O Windows pode mostrar o aviso "O Windows protegeu o computador", porque o instalador não tem certificado comercial. Clique em **Mais informações → Executar assim mesmo**.

## Como usar

1. **Adicionar minha imagem**: escolha o arquivo com os desenhos.
2. **Material**: escolha onde vai imprimir (papel adesivo, vinil…).
3. **Conferir adesivos**: a linha rosa é onde a máquina corta. Ajuste o que quiser.
4. **Imprimir e cortar**: imprima a folha, coloque-a reta na base de corte e clique em **Cortar**. O botão Cortar fica sempre liberado, então dá para cortar folhas que já foram impressas antes.

Passo a passo completo em [`docs/MANUAL_DO_USUARIO.md`](docs/MANUAL_DO_USUARIO.md).

## Arquivos gerados

| Arquivo | Conteúdo |
|---|---|
| `arte_impressao.png` | Folha em 300 DPI (A4 = 2480 × 3508 px) com metadado de tamanho físico. |
| `impressao_com_marcas.png` | A mesma arte com as marcas de registro, usada na impressão pelo app. |
| `linhas_corte.dxf` | DXF R12 em milímetros, escala 1:1, uma polilinha fechada por adesivo (camada `CUT`), sem duplicatas. |
| `previa.pdf` | Prévia com as linhas de corte em magenta e uma página de informações. |
| `COMO_CORTAR.txt` | Passo a passo com as medidas e posições deste projeto. |
| `projeto.json` | Dados do projeto e linhas de corte em mm. |

**Por que DXF?** O Silhouette Studio Basic não abre SVG nem PDF com linhas de corte. O DXF é o formato vetorial que a versão gratuita aceita.

## Para desenvolvedores

### Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Zustand, Lucide (`src/`)
- **Backend:** Rust + Tauri 2 (`src-tauri/`). Processamento de imagem, geometria e exportação.
- **Dados locais:** SQLite (rusqlite, compilado junto)
- **Instalador:** NSIS via Tauri bundler, com atualização assinada (tauri-plugin-updater + GitHub Releases)

O processamento de imagem é **Rust puro**, sem OpenCV: o instalador fica com ~5 MB, sem DLLs externas, e há controle total da precisão em milímetros. Detalhes em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md). Cores, tipografia e botões estão em [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md).

### Requisitos

- Node.js 20+
- Rust stable com toolchain MSVC
- Visual Studio Build Tools 2022 ("Desenvolvimento para desktop com C++" + Windows SDK)

### Comandos

```bash
npm install                 # dependências
npm run tauri dev           # app em modo de desenvolvimento
npm test                    # testes do frontend (Vitest)
npm run test:rust           # testes do backend (unitários + ponta a ponta)
npm run dist                # instalador em output/
npm run publicar -- 1.3.0 "o que mudou"   # publica uma atualização
```

A publicação de atualizações e o cuidado com a chave de assinatura estão em [`docs/ATUALIZACOES.md`](docs/ATUALIZACOES.md).

### Estrutura

```
src/                      frontend React
  pages/                  telas (Início, Assistente, Projetos, Materiais, Ajuda, Configurações)
  components/             ui, editor, export, import, materials, projects, cutter
  services/               chamadas ao backend, geometria compartilhada
  stores/                 estado (Zustand)
src-tauri/src/
  commands/               comandos expostos ao frontend
  pipeline.rs             fluxo do projeto (importar, analisar, editar, salvar)
  image_processing/       máscara, segmentação, transformada de distância, linha de corte
  geometry/               marching squares, simplificação, validação, formas
  layout.rs               montagem automática e verificação
  regmarks.rs             marcas de registro e áreas reservadas
  printing.rs             impressão pela janela do Windows
  cutter/                 corte direto na Cameo pelo USB
  exporters/              PNG 300 DPI, DXF R12, PDF, JSON
  database/               SQLite + materiais padrão
src-tauri/tests/          testes de integração ponta a ponta
tests/                    testes do frontend
docs/                     manual, arquitetura, design system, corte direto, atualizações
```

## Limitações conhecidas

- A compatibilidade com o Silhouette Studio foi feita seguindo os formatos que ele aceita, mas **precisa ser confirmada na sua máquina** com o teste de calibração (Configurações) e o checklist em [`docs/TESTES_SILHOUETTE.md`](docs/TESTES_SILHOUETTE.md).
- As marcas de registro padrão são 4 cantos em L, que a Cameo 5 lê no corte direto (testado e confirmado numa Cameo 5 real). Para modelos antigos, existe a opção "Quadrado + 2 cantos" nas configurações da folha. Faça uma folha de teste antes de produzir.
- O corte direto pelo USB foi testado só na Cameo 5. Os outros modelos seguem o mesmo protocolo, mas ainda não foram testados.
- O alinhamento entre impressão e corte depende da impressora, do papel e da leitura das marcas. Nenhum software garante alinhamento perfeito sem teste.
- Fundos complexos (fotos, degradês) não são separados automaticamente. Nesses casos, marque cada desenho com "Adicionar desenho".
- Apenas Windows.

---

<div align="center"><sub>Contour Studio não é afiliado à Silhouette America, Inc. "Silhouette", "Cameo" e "Silhouette Studio" são marcas de seus respectivos donos.</sub></div>
