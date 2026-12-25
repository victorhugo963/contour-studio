# Manual do usuário — Silhouette Contour Studio

Este programa transforma uma imagem com vários desenhos em uma folha de adesivos para imprimir e cortar na **Silhouette Cameo 5**, usando o **Silhouette Studio Basic** (o programa gratuito da Silhouette).

Você não precisa saber nada de desenho técnico. É só seguir os passos.

---

## Antes de começar

Você vai precisar de:

- uma imagem com seus personagens (PNG, JPG ou WEBP). Funciona melhor com **fundo transparente** ou **fundo branco**;
- uma impressora;
- papel adesivo ou vinil para impressão;
- a Cameo 5 com a base de corte (mat) e o Silhouette Studio instalado.

---

## Parte 1 — No Contour Studio

### Passo 1: Escolher imagem

Clique em **Novo projeto** e arraste a imagem para a janela (ou clique para procurar no computador).
O programa guarda uma cópia; sua imagem original não é alterada.

### Passo 2: Escolher material

Escolha o papel ou vinil que você vai usar e o tipo de corte:

- **Meio-corte:** corta só o adesivo e deixa o papel de trás inteiro (cartela de adesivos). É o mais comum.
- **Corte completo:** corta também o papel de trás; cada adesivo sai solto.

### Passo 3: Conferir adesivos

O programa encontra cada desenho e desenha a linha de corte (em rosa) em volta.

- Escolha a **borda branca**: Fina, Média ou Grossa.
- Mude o tamanho dos adesivos, se quiser.
- Se dois desenhos ficaram juntos: clique no adesivo e use **Separar desenhos grudados**.
- Se faltou ou sobrou um pedaço: use **Corrigir contorno** e pinte (ou apague) com o pincel.
- Se o programa não achou um desenho: use **Adicionar desenho** e marque com um retângulo.
- Se o desenho já tem borda branca, o corte segue essa borda.

### Passo 4: Preparar arquivos

Clique em **Preparar arquivos**. O programa cria uma pasta com:

- **arte_impressao.png** — a arte que vai para a impressora;
- **linhas_corte.dxf** — as linhas que a Cameo vai cortar;
- **previa.pdf** — uma prévia para conferir;
- **COMO_CORTAR.txt** — o passo a passo com os números da sua folha.

A pasta fica em **Documentos > Silhouette Contour Studio** (dá para mudar em Configurações).

---

## Parte 2 — No Silhouette Studio Basic

1. **Configure a página.** Em *Configurar página*, escolha o mesmo tamanho de folha (A4, A3 ou Carta) e a mesma orientação.
   Em *Marcas de registro*, ligue as marcas com estilo **Tipo 1**.
2. **Traga a arte.** *Arquivo > Mesclar* e escolha **arte_impressao.png**.
   Confira o tamanho (deve ser o tamanho da folha, ex.: 210 x 297 mm) e coloque em **X = 0, Y = 0**.
3. **Traga as linhas de corte.** *Arquivo > Mesclar* e escolha **linhas_corte.dxf**.
   Selecione todas as linhas, agrupe (**Ctrl+G**) e coloque na posição indicada na tela final do Contour Studio (ou no COMO_CORTAR.txt).
4. **Diga o que corta.** No painel *Enviar*: imagem **sem corte**, linhas do DXF **com corte**.
5. **Imprima em 100%.** Nunca use "Ajustar à página".
6. **Coloque a folha na base de corte**, alinhada ao canto, e carregue na Cameo.
7. **Ajuste a lâmina** (lâmina, força, velocidade e passadas) no Silhouette Studio conforme o material e **faça um teste de corte** pequeno.
8. **Envie.** A Cameo lê as marcas de registro e corta.

> **Importante:** o encaixe entre o que foi impresso e o corte depende da impressora, do papel e da leitura das marcas pela Cameo. Pode haver um pequeno desvio. Sempre faça um teste antes de produzir muitas folhas.

---

## Teste de calibração (faça uma vez)

Serve para ter certeza de que o tamanho do corte entra certo no Silhouette Studio.

1. Em **Configurações**, clique em **Gerar teste de calibração**. Abre uma pasta com o teste.
2. No Silhouette Studio, *Arquivo > Mesclar* > **calibracao.dxf**.
3. Clique no quadrado e veja o tamanho. Deve ser **50 x 50 mm**.
4. Se aparecer outro número, vá em **Configurações > Mais opções / Calibração**, digite o número que apareceu e clique em **Aplicar correção**. Gere o teste de novo e confira.
5. Se quiser, imprima e corte o teste: a linha cortada deve cair sobre a borda preta do quadrado impresso.

---

## Dúvidas comuns

**Por que dois arquivos?**
O Silhouette Studio Basic não abre SVG nem PDF com corte. Por isso a arte vai em PNG e o corte em DXF.

**O corte saiu deslocado.**
Faça o teste de calibração, confira se imprimiu em 100%, limpe o sensor da Cameo com um pincel macio, evite luz forte em cima da máquina e prefira papel fosco.

**Um adesivo ficou grudado no outro.**
Use **Separar desenhos grudados**. Se não der, use **Corrigir contorno** e apague a ligação entre eles.

**A imagem tem um fundo cheio de detalhes.**
O programa não consegue separar sozinho. Use **Adicionar desenho** para marcar cada personagem.

**Onde estão meus projetos?**
Em **Meus projetos**, dentro do programa. Tudo é salvo automaticamente.
