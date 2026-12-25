# Checklist de compatibilidade — Silhouette Studio Basic + Cameo 5

> **Atenção:** estes testes **não puderam ser executados durante o desenvolvimento**, porque o Silhouette Studio e a Cameo 5 não estão disponíveis no ambiente de build. Os arquivos gerados foram verificados por testes automáticos (tamanho em pixels, DPI, unidades e coordenadas do DXF, quadrado de 50 mm), mas **a importação no Silhouette Studio Basic e o corte real precisam ser confirmados por você**. Marque cada item ao conferir e anote a versão do Silhouette Studio.

Versão do Silhouette Studio: ____________  Versão do Contour Studio: ____________
Impressora: ____________  Papel/vinil: ____________  Data: ____________

---

## 1. Teste de calibração (obrigatório na primeira vez)

Em **Configurações > Gerar teste de calibração**.

- [ ] A pasta abriu com `calibracao.dxf`, `calibracao.png` e `LEIA-ME.txt`.
- [ ] No Silhouette Studio (página A4 retrato), *Arquivo > Mesclar* abre o `calibracao.dxf` sem erro.
- [ ] O quadrado mede **50,0 x 50,0 mm** no painel de tamanho.
  - Se não: medida mostrada = ______ mm → digitei em *Configurações > Mais opções / Calibração* → gerei de novo → agora mede 50,0 mm [ ]
- [ ] O triângulo aparece no canto **superior esquerdo** dentro do quadrado (o arquivo não entrou espelhado).
- [ ] Anotei onde o DXF entrou na página: X = ______ Y = ______ (o ideal é X = 40, Y = 60; se for diferente, posicione pelos números).
- [ ] `calibracao.png` entra com **210 x 297 mm**. Coloquei em X = 0, Y = 0.
- [ ] As linhas do DXF ficam sobre a borda preta do quadrado impresso na tela.
- [ ] Impresso em 100%, o quadrado mede 50 mm na régua.
- [ ] Cortado com marcas de registro: desvio entre corte e borda preta ≈ ______ mm (para cima/baixo/esquerda/direita).

## 2. Arquivos de um projeto real

- [ ] A pasta exportada contém `arte_impressao.png`, `linhas_corte.dxf`, `previa.pdf`, `projeto.json`, `COMO_CORTAR.txt`.
- [ ] `previa.pdf` abre e mostra a arte com as linhas em magenta.

### PNG

- [ ] *Arquivo > Mesclar* > `arte_impressao.png` abre sem aviso.
- [ ] O tamanho é exatamente o da folha (A4 = 210 x 297 mm; A3 = 297 x 420 mm; Carta = 215,9 x 279,4 mm).
  - Se não, o Studio ignorou o DPI: ajuste com proporção travada e anote aqui: ____________
- [ ] Coloquei em X = 0, Y = 0.

### DXF

- [ ] *Arquivo > Mesclar* > `linhas_corte.dxf` abre sem erro.
- [ ] Aparece **uma linha fechada por adesivo** (nenhuma linha dentro dos desenhos, nenhuma linha dupla).
- [ ] Depois de agrupar (Ctrl+G), o grupo mede o mesmo que diz a tela final / `COMO_CORTAR.txt`: ______ x ______ mm.
- [ ] Posicionado em X/Y indicado, as linhas ficam em volta de cada desenho, com a borda escolhida.
- [ ] No painel *Enviar*, as linhas aparecem como cortáveis; a imagem foi marcada **sem corte**.

## 3. Marcas de registro e margem

- [ ] *Configurar página > Marcas de registro > Tipo 1* ativado.
- [ ] Nenhum adesivo fica dentro da área riscada das marcas (margem padrão 20 mm).
  - Se ficou: aumentei a margem em Configurações / no projeto para ______ mm.
- [ ] A Cameo 5 leu as três marcas sem erro.

## 4. Corte

- [ ] Impressão em 100% (sem "Ajustar à página").
- [ ] Teste de corte do Silhouette Studio feito no material.
- [ ] Configuração usada: lâmina ____ força ____ velocidade ____ passadas ____
- [ ] **Meio-corte:** cortou o adesivo sem cortar o papel de trás.
- [ ] **Corte completo:** cortou adesivo e papel de trás.
- [ ] Alinhamento corte x impressão aceitável (desvio ≈ ______ mm).
- [ ] Anotei o resultado em *Meus materiais* no Contour Studio.

## 5. Casos especiais

- [ ] Folha **A3** (se sua impressora/base suportar): PNG e DXF entram com o tamanho certo.
- [ ] Folha em **paisagem**: Studio configurado em paisagem, arquivos entram certos.
- [ ] Adesivo **girado** na folha: corte acompanha a arte.
- [ ] Adesivo com **borda branca já desenhada**: corte segue a borda.
- [ ] Desenho com **olhos/detalhes brancos**: nenhuma linha de corte interna.
- [ ] Fator de calibração diferente de 1: o DXF novo entra no tamanho certo.

## Resultado

- [ ] Tudo certo — compatível com esta versão do Silhouette Studio Basic.
- [ ] Problemas encontrados (descreva): ______________________________________________
