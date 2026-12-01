# Identidade visual — Piteco (edição pessoal: Windows e Android)

Arte "Piteco de hélice", escolhida pelo dono em 14/11/2026 entre três direções. O layout (posições) é o mesmo de antes; a arte é que mudou.

Modo da superfície: Operate (app de estudo usado todo dia). Público: o dono, estudando idiomas no PC wide e no celular.

## Cores (tokens em `src/styles/space-ui-v1.css`, blocos `claro` e `escuro`)
- Tiradas do mascote: azul da hélice (`--primary`, ações), amarelo (`--accent`/`--sun`, "você está aqui" e a saudação), verde da aba (`--leaf`/`--success`, acerto e progresso), vermelho do boné (`--cap`/`--destructive`, erro).
- `--ink`: o contorno dos objetos (azul-marinho no claro, azul médio no escuro); `--ink-shadow`: a sombra sólida.
- Todos os pares passam AA (`src/lib/__tests__/paletteContrast.contract.test.ts`). Sem roxo.

## Álbum de adesivos (16/11/2026)
O dono achou o app "todo da mesma cor" e escolheu os adesivos (contra a alternativa de tons por função). Adesivo é cor sólida em pastel, contorno e texto em `--sticker-ink`, igual nos dois temas (`--st-sun`, `--st-sky`, `--st-leaf`, `--st-cap`, `--st-blue`, `--st-tangerine`). O texto fica a pelo menos 7:1, testado.
- **Adesivo inteiro** (`data-sticker`): os três números do Início (pontos amarelo, sequência tangerina, listas azul), o "Voltar para onde parou" (verde), cada pasta, os três jeitos de estudar (ler céu, praticar verde, revisar amarelo) e a opção escolhida no estudo avançado (azul).
- **Faixa à esquerda** (`data-band`): as listas, que aparecem às dezenas. Um adesivo inteiro em cada uma ficaria barulhento.
- **Ficha colorida no ícone** (`data-chip`): cada lugar do menu tem sempre a mesma cor, no menu lateral, na barra de baixo e no "Mais". As linhas das Configurações se revezam nas cores.
- A cor de uma pasta ou lista sai do id dela (`src/lib/stickerTone.ts`), então é a mesma em toda tela e nos dois aparelhos.
- A carta de estudo ganhou uma faixa azul em cima. O resto da tela de estudo fica calmo, porque lá a cor é do acerto e do erro.

## Estudo avançado (rc.82, 01/12/2026)
- Cor da jornada: o verde do adesivo "2 · Praticar" (ícone do cabeçalho, "Continuar de onde parou", faixa verde no alto do card da atividade, etiqueta do modo na rodada).
- Tela inicial: ajustes como controles segmentados compactos (passos 1–3, opção escolhida = adesivo azul com ✓, o que ela faz numa linha abaixo); no PC, ao lado, "Seu progresso" (ciclo, erros abertos, Começar, Revisar erros) e "Teoria e materiais" (sequência, PDFs). No celular, Começar e Erros ficam numa barra fixa embaixo.
- Teoria x prática: regra = unidade própria (regra, explicação, estrutura em destaque com barra azul, exemplos numa lista só, "Entender a fundo" recolhível, erros comuns com barra âmbar, imagem, áudio), leitura "uma por vez" ou "todas"; a mesma unidade abre na ficha da regra.
- Frase de referência (reescrita/contexto) num card próprio, separado da atividade: lado a lado no PC largo (atividade maior), compacta acima no celular.
- Resumo: os quatro números são adesivos (amarelo, verde, vermelho, céu).
- Enunciado (rc.85): faixa própria antes da atividade (e do card de referência), fundo do card com a barra azul `data-band="blue"`, ícone de prancheta, rótulo "Enunciado" pequeno e o texto em semibold; em janela baixa (até 480 px de altura) o rótulo some e a faixa encolhe. O card da atividade diz só como responder.
- Feedback (rc.85): abaixo do título, a pílula da classificação (`data-pill`: verde alternativa válida, céu menos natural, sol fora da tarefa, boné erro gramatical); "Sua resposta" fica vermelha só no erro gramatical. Depois da explicação curta, "Possibilidades de construção" (contrastes em grade adaptativa, cada um com a pílula do veredito e a resposta do aluno com anel azul; aberto quando a resposta não foi a esperada) e "Quando se usa" (barra céu, pílula da obrigatoriedade, condições). Cada bloco é um componente separado (`ActivityPedagogyViews.tsx`).

## Tipografia
- Títulos (h1–h3): Baloo 2 (700–800). Texto, incluindo a palavra dos cards em qualquer modo, camada ou carrossel: Nunito, sempre a mesma (trocar a fonte do card fazia o texto piscar ao mudar de card ou de camada). As duas vêm dentro do app (`src/assets/fonts`, OFL), porque a versão Windows não carrega fontes da internet.

## Forma
- Objetos (cartões de pasta e lista, números, painéis, botões, campos, a carta): contorno de 2px em `--ink` e sombra sólida para baixo (3px; 6px na carta e na saudação). Raios: 12px botões e campos, 16px cartões, 20–22px saudação e carta.
- Linhas divisórias, abas e itens dentro de um cartão ficam com a borda fina comum.
- Botões afundam ao apertar (sombra some, desce 2px); cartões de pasta e lista sobem 2px no hover. Nada disso com `prefers-reduced-motion`.

## Onde está
- `src/styles/piteco-helice.css`: toda a arte, por cima de `calm-ui.css`. O `:not(#helice)` em alguns seletores só serve para vencer o reset de sombras do `calm-ui.css`.
- Saudação do Início: o mascote (`src/assets/piteco-logo.png`) ao lado do nome, escondido no celular estreito.

## Restrições
- A logo oficial é travada (memória `logo-oficial-travada`): nada de outro desenho do mascote.
- Nunca mudar posições de elementos em nome da arte; nunca deixar texto fora da caixa no celular.
- A edição pública (web, Lite) não usa esta arte: tudo é escopado em `html[data-calm]`.

## Escala e layout adaptativo (padrão permanente)
- **Base:** "Automático" cresce com a janela pela largura e pela altura (`index.css`), "Fixo" mantém 16 px (`lib/displaySize`). **Zoom** 75–200% do WebView (`lib/uiZoom`): lupa na barra lateral, na barra compacta e no topo das práticas; Ctrl + / − / 0 e Ctrl + roda; salvo por aparelho; só desktop. Tudo em rem; nunca px fixo em texto, botão ou largura de página.
- **Larguras:** tokens `--page-reading` (texto, formulário), `--page-standard` (listas, painéis), `--page-wide` (catálogos) e as classes `page-*`. No app, `max-w-5xl/6xl/7xl` e `.container` sem largura própria herdam `--page-wide`; `max-w-4xl` herda `--page-standard`. Janelas e pop-ups não esticam.
- **Grades:** `.grid-adaptive` (mínimo `--grid-min`, ajustável por grade): uma coluna no celular, mais colunas na janela larga, nunca cards esticados.
- **Validação:** 16:9, 21:9, 32:9, janela pequena, zoom 200%, celular 320–430 px, claro e escuro, sem rolagem horizontal (`adaptiveLayout.contract.test.ts`).

## Motion (padrão permanente)
- Níveis em Configurações › Desempenho: Performance, Equilibrado, Motion avançado, mais a opção independente "Motion avançado" (só desktop; Android no máximo Equilibrado; "reduzir movimento" do sistema desliga).
- Tokens únicos em `src/styles/motion-tiers.css` (espelho JS `lib/motionTokens`): durações instant/fast/base/slow/emphasis, curvas out/in-out/exit e a mola `--motion-spring`.
- Toda animação nova entra por `html[data-motion="rich"]`, usa transform/opacity, nada começa escondido e nenhum clique espera animação. Grades que se reorganizam: `withLayoutTransition` + `layoutName` (`lib/motionLayout`), com a mudança garantida mesmo sem animação. Motion nunca altera avaliação, progresso, áudio ou digitação.

## Imagens (padrão permanente)
- Três formatos oficiais em `shared/image-formats.json`: **1:1** 1024 × 1024 (card de palavra: animais, frutas, objetos, conceitos), **4:3** 1600 × 1200 (infográfico, regra, fórmula, imagem global da lista), **16:9** 1600 × 900 (contexto de frase, situação, cenário).
- A interface reconhece o formato e dimensiona por ele (`ImageCard`), sempre inteira (`object-contain`), ampliável no visualizador. Outras proporções continuam aceitas; nenhuma imagem existente é regenerada ou alterada por estar fora do padrão. O MCP e o Knowledge Pack leem o mesmo arquivo.

## Navegação (padrão permanente)
- **Voltar** volta à etapa anterior do caminho realmente percorrido (a trilha de `lib/navigationPolicy`, gravada por `<NavigationTrail />`); nunca pula para o Início sozinho.
- **Sair da prática** salva e volta para onde a prática foi aberta (o hub de jogos, o Reforço, o card de retomada do Início); sem histórico, para o hub daquela lista (`leavePractice`). O fim de uma rodada volta pelo mesmo caminho.
- **Ir para o início** só por escolha (Início no menu). **Trocar de jogo**: Ajustes, o hub da lista. **Trocar de lista**: Voltar do hub, a pasta.
- Sem histórico ou com destino inexistente: o pai seguro na hierarquia (`safeParentRoute`: prática → hub → pasta → Biblioteca → Início).
- Ao voltar, a tela volta como estava: rolagem (restaurada quando a tela assenta) e buscas, filtros e abas da visita (`useStepState`). Uma visita nova começa limpa.
- Nada de `navigate("/dashboard")` ou destino fixo ao sair; use `goBack` / `leavePractice`. O Voltar do Android segue o mesmo histórico. Testes: `navigationPolicy.test.ts`.
