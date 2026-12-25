# Design system do Contour Studio

Tudo o que define o visual fica em dois arquivos:

- `src/styles/index.css`: tokens (cores, fontes, sombras) e escala de texto.
- `src/components/ui.tsx`: componentes (Button, IconButton, Card, Field, Modal, Notice, Segmented, Slider, Badge, PageHeader, Page, EmptyState).

Mude o token, não a tela: uma cor trocada em `@theme` vale para o app inteiro.

## Cores

| Papel | Token / classe | Uso |
| --- | --- | --- |
| Principal | `brand-50` … `brand-900` (600 = `#5f35f0`) | botão principal, seleção, links, foco |
| Neutros | `slate-50` … `slate-900` (cinza levemente frio) | textos, bordas, fundos de controles |
| Fundo do app | `canvas` `#f5f5f9` | atrás das páginas |
| Superfície | `surface` (branco) | cartões, painéis, diálogos |
| Linha de corte | `cut` `#e6007e` | só para a linha de corte na folha |
| Sucesso / aviso / erro | `emerald` / `amber` / `rose` do Tailwind | Notice, Badge, mensagens |

Regras:
- Texto principal `slate-800/900`, secundário `slate-500`, nunca abaixo de `slate-400` para texto que precisa ser lido.
- Use a cor principal para chamar atenção (a ação principal da tela) e não para enfeitar.

## Tipografia

- **Inter** (texto) e **Plus Jakarta Sans** (títulos). As duas fontes vêm junto com o app (pacotes `@fontsource-variable`) e funcionam sem internet.
- Escala de texto (classes utilitárias):

| Classe | Tamanho | Uso |
| --- | --- | --- |
| `text-display` | 28–36 px, fluido | título da página (`h1`), um por tela |
| `text-title` | 22 px | títulos de cartão e de diálogo |
| `text-heading` | 17 px | seções dentro de painéis |
| `text-body` | 15 px | texto corrido (padrão do app) |
| `text-caption` | 13 px | dicas e legendas (menor tamanho permitido) |

- Títulos ficam em frase normal, sem CAIXA ALTA.

## Botões

`<Button variant size icon loading>`

| Variante | Quando usar |
| --- | --- |
| `primary` | a ação principal da tela (só uma por tela) |
| `secondary` | ações comuns (padrão) |
| `soft` | destaque leve, alternativa recomendada |
| `ghost` | ações discretas (voltar, cancelar, limpar) |
| `danger` | excluir |

Alturas: `sm` 36 px · `md` 44 px (padrão) · `lg` 52 px · `xl` 60 px. Todos os botões têm foco visível (contorno violeta) ao navegar pelo teclado.

## Layout e responsividade

- A janela mínima é de 900 × 600. As margens das páginas encolhem: `px-4` → `sm:px-6` → `lg:px-8`.
- Use `<Page>` para o contêiner e `<PageHeader>` para o cabeçalho. As ações do cabeçalho passam para a linha de baixo quando falta espaço.
- **Editor:**
  - Lista de adesivos: 224 px, ou 288 px em telas ≥ 1280 px.
  - Painel de ajustes: 304 px, ou 352 px em telas ≥ 1280 px.
  - A folha ocupa o resto.
- **Barra superior:** em janelas estreitas, o nome do app, o texto "Início" e o texto "Tudo salvo" viram só ícones. Os passos do assistente mostram só os números, com o nome apenas no passo atual.
- Cantos: botões e campos `rounded-xl` (12 px), cartões e diálogos `rounded-2xl` (16 px).
- Movimento: animações curtas, desligadas quando o Windows pede "reduzir movimento".
