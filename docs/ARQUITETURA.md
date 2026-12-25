# Arquitetura — Silhouette Contour Studio

## Visão geral

```
React (src/)  ──invoke──▶  comandos Tauri (src-tauri/src/commands)
                                  │
                                  ▼
                           pipeline.rs  (fluxo de projeto, sem dependência do Tauri)
             ┌──────────────┬─────┴───────┬──────────────┬─────────────┐
     image_processing/   geometry/     layout.rs     exporters/     database/
     (máscara, fundo,    (contorno,    (MaxRects,    (PNG, DXF,     (SQLite)
      componentes,        Douglas–      verificação)  PDF, JSON)
      offset EDT)         Peucker)
```

- O frontend nunca manipula pixels: ele mostra a arte e as linhas (em pixels de trabalho / mm) e envia ações.
- `pipeline.rs` contém todo o fluxo (importar, analisar, editar máscara, separar, juntar, duplicar, salvar/ler projeto) e é testável sem Tauri — os testes de integração em `src-tauri/tests/` o usam diretamente.
- `commands/` só faz a ponte: pega o estado (pastas, banco, cache da imagem carregada), chama o pipeline em thread separada (`spawn_blocking`) e devolve JSON em camelCase.

## Módulos do backend

| Módulo | Responsabilidade |
|---|---|
| `models.rs` | `Project`, `Sticker`, `Sheet`, `SourceImage`, `Material`, `MaterialTest`, `ExportResult` (serde camelCase). |
| `pipeline.rs` | Fluxo de projeto, arquivos do projeto (`project.json` + `project.backup.json`, gravação atômica via `.tmp` + rename), limpeza de arquivos órfãos. |
| `image_processing/mask.rs` | Máscara binária: componentes conectados, preencher buracos, dilatar/erodir/fechar (via distância euclidiana), pincel, PNG. |
| `image_processing/segment.rs` | Detecção de fundo, agrupamento de desenhos, borda branca existente, separar/juntar regiões, região a partir de retângulo. |
| `image_processing/distance.rs` | Transformada de distância euclidiana exata. |
| `image_processing/cutline.rs` | Linha de corte: offset + união de partes + suavização + vetorização + formas. |
| `image_processing/mod.rs` | Leitura de imagens, imagem de trabalho (máx. 3000 px), recorte da arte em resolução original. |
| `geometry/` | Marching squares subpixel, Douglas–Peucker, limpeza, validação, casco convexo, círculo mínimo, transformações. |
| `layout.rs` | Montagem automática MaxRects e verificação de sobreposição/margens. |
| `exporters/` | PNG 300 DPI com pHYs, DXF R12, PDF mínimo, JSON, `COMO_CORTAR.txt`, teste de calibração. |
| `database/` | SQLite: materiais (com biblioteca padrão), testes de corte, índice de projetos, configurações. |

## Coordenadas

- **Pixels de trabalho:** a imagem é reduzida para no máximo 3000 px no maior lado para a detecção. Máscaras e contornos ficam nesse espaço. A arte impressa sempre usa a imagem original em resolução total.
- **Milímetros na folha:** `ponto_mm = R(θ) · ((p − centro_do_adesivo) · k) + (x, y)`, com `k = base_mm_per_px × escala_do_adesivo`. A mesma fórmula (`geometry::transform_point`) é usada no frontend, no PNG, no DXF e no PDF — por isso arte e corte coincidem.
- **DXF:** origem no canto inferior esquerdo e Y para cima: `y_dxf = altura_da_folha − y`.

## Algoritmos

### 1. Detecção do fundo (`segment::analyze`)

1. **Transparente:** se mais de 0,5% dos pixels têm alfa < 16, o primeiro plano é `alfa ≥ 48`.
2. **Fundo liso:** pega uma moldura de 2 px nas bordas da imagem e calcula a **mediana** de R, G e B (robusta a desenhos que encostam na borda). Se menos de 60% da moldura está a até 30 unidades (distância RGB) dessa cor, o fundo é considerado **complexo**.
3. **Tolerância adaptativa:** o percentil 95 das distâncias da moldura (ruído de JPG) define `tol = clamp(1,5·p95 + 14, 18, 60)`.
4. **Flood fill** (vizinhança 4) a partir dos pixels da moldura parecidos com o fundo. Tudo que **não** foi alcançado é desenho. Assim, brancos internos (olhos, brilhos) que não tocam o fundo externo continuam no desenho e não geram linha de corte.
5. **Complexo:** a imagem inteira vira um adesivo e o usuário marca os desenhos manualmente.

### 2. Agrupamento por componentes conectados (`segment::find_regions`)

1. Remove pontinhos menores que `max(12, 0,003% da área)`.
2. Dilata a máscara por ~0,3% da diagonal e rotula **componentes conectados** — partes separadas por até ~0,6% da diagonal (ex.: chapéu separado da cabeça) viram um só desenho.
3. Descarta grupos com menos de 1% da área do maior (mínimo 80 px).
4. Cada grupo vira uma `Region` (máscara recortada + origem), ordenada em ordem de leitura.

### 3. Borda branca existente (`segment::has_white_border`)

Usa a distância ao fundo dentro da máscara: se ≥ 75% dos pixels da faixa externa (largura ~0,2% da diagonal) ou ≥ 80% da faixa logo abaixo são brancos (RGB ≥ 225, alfa ≥ 200), o adesivo já tem borda; o corte usa margem 0 e segue essa borda.

### 4. Offset com transformada de distância euclidiana (`distance.rs`, `cutline.rs`)

- **EDT exata** de Felzenszwalb & Huttenlocher (envelope inferior de parábolas, O(n) por linha/coluna).
- A margem de N mm é obtida selecionando todos os pixels a distância ≤ N/k do desenho (já com buracos preenchidos). Isso equivale a um offset vetorial: cantos ficam arredondados corretamente, sem o efeito "quadrado" de dilatações simples.
- Se o resultado tiver mais de uma parte, aplica **fechamento** (dilatar + erodir) com raios crescentes a partir de ~1 mm até unir tudo numa linha só (com aviso). Se não for possível, mantém a maior parte (com aviso).
- Buracos são preenchidos de novo: **nunca há linhas de corte internas**.

### 5. Suavização + marching squares (`geometry/contour.rs`)

- Desfoque gaussiano separável na máscara (σ = 0 / 0,15 / 0,35 / 0,75 mm conforme o nível).
- **Marching squares** no nível 0,5 com interpolação linear (precisão subpixel); fica o laço de maior área (contorno externo).

### 6. Douglas–Peucker (`geometry::simplify_closed`)

Simplificação de polígono fechado com tolerância de 0,04 mm (mínimo 0,25 px): divide no ponto mais distante do primeiro para não depender do ponto inicial e aplica RDP nas duas metades.

### 7. Validação (`geometry::validate`)

Remove pontos repetidos, garante ≥ 3 pontos e área > 0, troca por casco convexo se houver auto-interseção e padroniza a orientação. O DXF ainda limpa pontos a 0,0005 mm e descarta polígonos repetidos.

### 8. Formas alternativas

Retângulo, retângulo arredondado (raio 3 mm) a partir da caixa do contorno com offset; círculo pelo **círculo mínimo envolvente** (Welzl), 120 segmentos.

### 9. Separar e juntar

- **Separar:** se a máscara já tem partes desconectadas, separa por partes. Senão, erode progressivamente (pela distância ao fundo) até surgirem dois núcleos e distribui os pixels pelo núcleo mais próximo dentro da máscara (BFS geodésico, um "watershed" simplificado).
- **Juntar:** união das duas máscaras num retângulo comum.

### 10. Montagem MaxRects (`layout.rs`)

- Ordena por maior lado / área. Para cada adesivo testa a rotação atual e +90° (se permitido) e escolhe o retângulo livre com preferência topo-esquerda + "Best Short Side Fit".
- Área útil = folha − margens; o espaçamento entra como acréscimo em cada caixa.
- Depois centraliza o conjunto na horizontal.
- `check_layout` confere caixas dentro da área segura e sobreposição real entre polígonos (ponto-dentro + interseção de segmentos).
- Se não couber, o pipeline reduz o tamanho base em 12% e tenta de novo (até 8 vezes).

## Exportação

### PNG (`exporters/png.rs`)

Renderiza a folha em 300 DPI (A4 = 2480 x 3508 px) com amostragem bilinear pré-multiplicada sobre fundo branco. Opcionalmente preenche a borda com cor. Grava RGB 8 bits com chunk **pHYs = 11811 px/m** (300 DPI) usando o crate `png`.

### DXF R12 (`exporters/dxf.rs`)

- ASCII, `$ACADVER = AC1009` (o formato mais aceito por programas de corte), `$INSUNITS = 4` (mm), `$MEASUREMENT = 1`, `$EXTMIN/$EXTMAX` e `$LIMMIN/$LIMMAX` = folha.
- Tabelas mínimas: `LTYPE CONTINUOUS` e camada `CUT`.
- Cada adesivo: `POLYLINE` (66=1, 70=1 fechada) + `VERTEX` + `SEQEND`, todos na camada `CUT`. Coordenadas arredondadas a 0,001 mm, multiplicadas pelo fator de calibração (padrão 1).
- Sem textos, sem imagens, sem duplicatas (chave = conjunto de vértices ordenado).
- `parse_polylines` é um leitor mínimo usado nos testes.

### PDF (`exporters/pdf.rs`)

Gerador próprio, sem dependências: página 1 com a arte (JPEG 150 DPI via `DCTDecode`) e as linhas de corte em magenta como caminhos vetoriais em pontos (mm × 72/25,4); página 2 com informações (Helvetica, WinAnsi). Tabela xref escrita manualmente.

### Calibração

Quadrado de 50 x 50 mm em X = 40, Y = 60 mm (posição assimétrica para detectar espelhamento) com triângulo de orientação no canto superior esquerdo, em DXF e PNG 300 DPI, mais `LEIA-ME.txt`. O fator digitado pelo usuário é `50 ÷ medida`.

## Persistência

- Projetos: `%APPDATA%\br.atelie.silhouettecontourstudio\projetos\<id>\` com `project.json`, `project.backup.json`, `original.<ext>`, `thumb.png`, `foreground.png`, `masks/`, `cutouts/`.
- Banco: `atelie.db` (SQLite, WAL).
- Exportações: `Documentos\Silhouette Contour Studio\` ou a pasta escolhida em Configurações (`exportDir`).

## Testes

- Unitários dentro de cada módulo (`cargo test`).
- Integração ponta a ponta em `src-tauri/tests/pipeline_e2e.rs`, com imagens sintéticas (PNG transparente, JPG com fundo branco e olhos brancos, WEBP sem perdas, borda branca, ponte fina, círculo), conferindo precisão em mm, A4/A3, PNG 300 DPI, DXF, calibração, backup do projeto e banco.
- O que **não** dá para testar automaticamente: a importação real no Silhouette Studio e o corte na Cameo — veja `docs/TESTES_SILHOUETTE.md`.
