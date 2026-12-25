# Corte direto na Cameo (sem o Silhouette Studio)

## Como funciona

- O programa fala com a Cameo pelo **driver de impressora USB do próprio Windows** (usbprint).
  Não instala nem troca driver nenhum, então o Silhouette Studio continua funcionando normalmente.
  Só não dá para os dois usarem a máquina **ao mesmo tempo**: feche o Silhouette Studio antes de cortar pelo Contour Studio.
- Os comandos seguem a linguagem das plotters Silhouette/Graphtec (texto terminado em ETX, unidades de 0,05 mm).
  O código foi escrito do zero em `src-tauri/src/cutter/`. A referência de comportamento é o projeto livre
  [inkscape-silhouette](https://github.com/fablabnbg/inkscape-silhouette), que já corta na Cameo 5.
- Sequência de um corte: conectar → conferir se a base está carregada → base 12×12 pol → ferramenta (força,
  velocidade, profundidade da AutoBlade) → procurar as marcas de registro → cortar em blocos, esperando a
  máquina a cada bloco → voltar a cabeça para o início.
- As coordenadas do corte são medidas a partir do quadrado preto (marca superior esquerda). A distância entre as
  marcas é a largura/altura da folha menos 2× a "distância da borda" configurada.

## Modelos

Cameo 5, 5 Plus, 5 Alpha, 5 Alpha Plus, Cameo 4 (todas), Cameo 3, Portrait 3 e 4.
**Só foi testado com máquina simulada** (testes automáticos). O primeiro teste numa máquina de verdade segue o roteiro abaixo.

## Roteiro do primeiro teste com a máquina

Faça cada passo e anote o que aconteceu. Se algo der errado, o texto da mensagem ajuda a corrigir.

1. **Detectar.** Cameo ligada no USB, Silhouette Studio fechado. Em *Configurações › Cameo — corte direto*,
   clique em "Procurar de novo". Esperado: "Silhouette Cameo 5 conectada · Situação: sem base carregada".
   - Se aparecer "encontrada, mas sem conexão", anote o texto "Driver: …" que aparece embaixo.
2. **Situação.** Carregue a base vazia (botão de carregar da Cameo) e clique em "Procurar de novo".
   Esperado: "Situação: pronta" e a ferramenta reconhecida (ex.: AutoBlade).
3. **Teste de corte.** Coloque um pedaço de papel comum na base, no canto superior esquerdo, e carregue.
   Use força baixa (ex.: 5). Clique em "Teste de corte". Esperado: um quadrado de 15 mm com um triângulo dentro,
   a uns 15 mm do canto. Confira se o quadrado mede 15 mm (escala) e se o triângulo está no canto superior esquerdo do quadrado.
4. **Ajuste do material.** Com papel adesivo, repita o teste aumentando a força/lâmina até cortar o adesivo
   sem cortar o papel de trás. Anote em *Meus materiais › Testes de corte* (resultado "bom").
5. **Folha completa.** Prepare uma cartela, clique em "Imprimir a folha" (100%, sem margens), coloque a folha
   na base com o quadrado preto no canto superior esquerdo, carregue e clique em "Cortar agora na Cameo".
   Esperado: a Cameo procura as 4 marcas em L dos cantos e corta em volta dos adesivos.
   - Se não achar as marcas: confira se elas saíram inteiras e bem pretas. Se a máquina procurar no lugar errado,
     a "distância da borda" em *Mais opções da folha* precisa ser ajustada.
   - Se o corte sair deslocado sempre igual, use *Configurações › Ajuste de alinhamento*.

## Segurança

- Antes de cortar, o programa confere se a base está carregada.
- "Cancelar" para de enviar comandos e manda a cabeça para o início. Em emergência, use o botão da própria máquina.
- Coordenadas fora da área são presas à borda (nunca manda posição negativa).
