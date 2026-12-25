// "Como usar": guia visual e simples, em português, para quem nunca usou o programa.

import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  CircleHelp,
  FileCog,
  ImagePlus,
  Layers,
  MousePointerClick,
  Printer,
  Ruler,
  Scissors,
  ScanSearch,
  Send,
  Settings2,
  SlidersHorizontal,
  Sticker,
  SquareDashed,
} from "lucide-react";
import { Button, Card, Notice } from "../components/ui";
import { useApp } from "../stores/appStore";

const steps = [
  { icon: ImagePlus, title: "Escolher imagem", text: "Arraste ou escolha uma imagem PNG, JPG ou WEBP com seus personagens. Fundo transparente ou branco funciona melhor." },
  { icon: Layers, title: "Escolher material", text: "Diga em que papel ou vinil vai imprimir e se quer meio-corte ou corte completo." },
  { icon: ScanSearch, title: "Conferir adesivos", text: "Eu encontro cada desenho e faço a linha de corte. Confira, ajuste a borda, separe ou junte desenhos." },
  { icon: FileCog, title: "Preparar arquivos", text: "Eu monto a folha e crio a arte para imprimir (PNG) e as linhas de corte (DXF)." },
];

const cutSteps: { icon: typeof Printer; title: string; body: ReactNode }[] = [
  {
    icon: Settings2,
    title: "Configure a página",
    body: (
      <>
        Abra o Silhouette Studio. No painel <b>Configurar página</b>, escolha o mesmo tamanho de folha do projeto (A4, A3 ou Carta) e a mesma orientação.
        Em <b>Marcas de registro</b>, ative as marcas com estilo <b>Tipo 1</b>. Confira se nenhum adesivo fica em cima da área riscada perto das marcas.
      </>
    ),
  },
  {
    icon: ImagePlus,
    title: "Traga a arte (PNG)",
    body: (
      <>
        Menu <b>Arquivo &gt; Mesclar</b> e escolha <b>arte_impressao.png</b>. Selecione a imagem e confira o tamanho: precisa ser o tamanho da folha
        (ex.: 210 x 297 mm no A4). Encoste a imagem no canto de cima, à esquerda: posição <b>X = 0</b> e <b>Y = 0</b>.
      </>
    ),
  },
  {
    icon: Scissors,
    title: "Traga as linhas de corte (DXF)",
    body: (
      <>
        Menu <b>Arquivo &gt; Mesclar</b> e escolha <b>linhas_corte.dxf</b>. Selecione todas as linhas e agrupe (<b>Ctrl+G</b>). Posicione o grupo com os números
        que aparecem na tela final do programa (e no arquivo <b>COMO_CORTAR.txt</b>): tamanho e posição X/Y do grupo. As linhas devem ficar em volta de cada
        desenho.
      </>
    ),
  },
  {
    icon: MousePointerClick,
    title: "Diga o que corta",
    body: (
      <>
        No painel <b>Enviar</b>, deixe a imagem <b>sem corte</b> e as linhas do DXF <b>com corte</b>. Assim a Cameo corta só em volta dos adesivos.
      </>
    ),
  },
  {
    icon: Printer,
    title: "Imprima em 100%",
    body: (
      <>
        <b>Arquivo &gt; Imprimir</b> em tamanho real (<b>100%</b>). Não use "Ajustar à página": isso muda o tamanho e o corte sai fora do lugar.
      </>
    ),
  },
  {
    icon: SquareDashed,
    title: "Coloque na base de corte",
    body: <>Cole a folha impressa na base de corte (mat), alinhada ao canto marcado, e carregue na Cameo 5.</>,
  },
  {
    icon: SlidersHorizontal,
    title: "Ajuste a lâmina e faça um teste",
    body: (
      <>
        No painel <b>Enviar</b> do Silhouette Studio, escolha o material mais parecido e ajuste <b>lâmina, força, velocidade e passadas</b>. Use as anotações de{" "}
        <b>Meus materiais</b>. Faça sempre um <b>teste de corte</b> pequeno antes.
      </>
    ),
  },
  {
    icon: Send,
    title: "Envie",
    body: <>Clique em <b>Enviar</b>. A Cameo lê as marcas de registro e corta. Se a leitura falhar, veja as dúvidas abaixo.</>,
  },
];

const faq: { q: string; a: ReactNode }[] = [
  {
    q: "Por que são dois arquivos (PNG e DXF)?",
    a: (
      <>
        O Silhouette Studio <b>Basic</b> (a versão gratuita) não abre SVG nem PDF com linhas de corte. Por isso a arte vai em um PNG (para imprimir) e as linhas
        vão em um DXF (para cortar), que a versão Basic aceita.
      </>
    ),
  },
  {
    q: "O corte ficou deslocado. O que faço?",
    a: (
      <>
        Algumas coisas ajudam:
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>Faça o <b>Teste de calibração</b> (em Configurações) para conferir se o tamanho está certo.</li>
          <li>Confira se imprimiu em <b>100%</b>, sem "Ajustar à página".</li>
          <li>Limpe o sensor óptico da Cameo com um pincel macio e evite luz forte (sol ou lâmpada) em cima da máquina.</li>
          <li>Use papel fosco: papel muito brilhante atrapalha a leitura das marcas.</li>
          <li>Faça um teste de corte antes de produzir em quantidade.</li>
        </ul>
        <p className="mt-2">
          Um pequeno desvio (cerca de 1 mm) pode acontecer: depende da impressora, do papel e da máquina. É por isso que a borda branca em volta dos adesivos
          ajuda.
        </p>
      </>
    ),
  },
  {
    q: "Um adesivo ficou grudado no outro.",
    a: (
      <>
        Na tela <b>Conferir adesivos</b>, clique no adesivo e use <b>Separar desenhos grudados</b>. Se não der certo, use <b>Corrigir contorno</b> e apague com o
        pincel a ligação entre os dois.
      </>
    ),
  },
  {
    q: "Onde ficam meus arquivos?",
    a: (
      <>
        Os arquivos para imprimir e cortar ficam em <b>Documentos &gt; Silhouette Contour Studio</b>, em uma pasta com o nome do projeto e a data. Você pode mudar
        a pasta em <b>Configurações</b>. Os projetos ficam guardados no próprio programa, em <b>Meus projetos</b>.
      </>
    ),
  },
  {
    q: "A imagem tem fundo cheio de detalhes (foto, cenário).",
    a: (
      <>
        Nesse caso não dá para separar os personagens sozinho. Use <b>Adicionar desenho</b> e marque cada personagem com um retângulo; depois ajuste com{" "}
        <b>Corrigir contorno</b>.
      </>
    ),
  },
];

function Faq({ q, a }: { q: string; a: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button className="flex w-full items-center justify-between gap-4 py-4 text-left font-semibold text-slate-800 cursor-pointer" onClick={() => setOpen((o) => !o)}>
        {q}
        <ChevronDown className={`size-5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="pb-4 text-[15px] leading-relaxed text-slate-600 animate-fade-in">{a}</div>}
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h2 className="mb-4 flex items-center gap-2.5 text-xl font-semibold">
      <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
      {children}
    </h2>
  );
}

export default function HelpPage() {
  const go = useApp((s) => s.go);
  return (
    <div className="mx-auto max-w-5xl px-8 py-10 space-y-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight font-[var(--font-display)]">Como usar</h1>
        <p className="mt-1 text-slate-500">Da imagem aos adesivos cortados, em poucos passos.</p>
      </div>

      <section>
        <SectionTitle icon={<Sticker className="size-5" />}>No Contour Studio</SectionTitle>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <Card key={s.title} className="p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-brand-600 text-white">
                  <s.icon className="size-6" />
                </div>
                <span className="text-3xl font-bold text-brand-100">{i + 1}</span>
              </div>
              <h3 className="font-semibold text-[17px]">{s.title}</h3>
              <p className="mt-1 text-[15px] leading-snug text-slate-500">{s.text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle icon={<Scissors className="size-5" />}>Imprimir e cortar no Silhouette Studio Basic</SectionTitle>
        <Card className="p-7">
          <ol className="space-y-5">
            {cutSteps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">{i + 1}</div>
                </div>
                <div className="pt-1.5">
                  <h3 className="flex items-center gap-2 font-semibold text-slate-800">
                    <s.icon className="size-4 text-brand-500" />
                    {s.title}
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6">
            <Notice kind="warning">
              O alinhamento entre impressão e corte depende da sua impressora, do papel e da leitura das marcas pela Cameo. Ele pode não ficar perfeito: faça
              sempre um teste antes de produzir em quantidade.
            </Notice>
          </div>
        </Card>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle icon={<Layers className="size-5" />}>Meio-corte x Corte completo</SectionTitle>
          <Card className="p-6 space-y-4 text-[15px] leading-relaxed text-slate-600">
            <p>
              <b className="text-slate-800">Meio-corte</b> corta só o adesivo e deixa o papel de trás inteiro. Você entrega uma cartela e a pessoa descola cada
              adesivo. É o mais comum.
            </p>
            <p>
              <b className="text-slate-800">Corte completo</b> corta o adesivo e o papel de trás. Cada adesivo sai solto, já no formato do desenho.
            </p>
            <p className="text-slate-500">
              Quem decide a profundidade do corte é a regulagem da lâmina e da força no Silhouette Studio. Teste no seu material.
            </p>
          </Card>
        </section>

        <section>
          <SectionTitle icon={<Ruler className="size-5" />}>Teste de calibração (quadrado de 50 mm)</SectionTitle>
          <Card className="p-6 space-y-4 text-[15px] leading-relaxed text-slate-600">
            <p>
              O teste cria um quadrado de <b>50 x 50 mm</b>. Abra o arquivo DXF do teste no Silhouette Studio (Arquivo &gt; Mesclar) e veja o tamanho que
              aparece.
            </p>
            <p>
              Se mostrar <b>50 mm</b>, está tudo certo. Se mostrar outro valor, digite esse valor em <b>Configurações &gt; Mais opções</b> e eu corrijo os
              próximos arquivos. Depois imprima e corte o teste para ver o alinhamento real na sua máquina.
            </p>
            <Button variant="soft" onClick={() => go("settings")} icon={<Settings2 className="size-5" />}>
              Ir para Configurações
            </Button>
          </Card>
        </section>
      </div>

      <section>
        <SectionTitle icon={<CircleHelp className="size-5" />}>Dúvidas comuns</SectionTitle>
        <Card className="px-7 py-2">
          {faq.map((f) => (
            <Faq key={f.q} q={f.q} a={f.a} />
          ))}
        </Card>
      </section>
    </div>
  );
}
