/**
 * The registry of the Piteco Lite guided tours.
 *
 * HOW TO ADD A TOUR FOR A NEW FEATURE
 *   1. Give the elements to point at a `data-tour="area-name"` attribute (in a Lite-owned file), or reuse a stable
 *      aria-label / id. Prefer `data-tour`: it survives wording changes.
 *   2. Add an entry to TOURS below: a permanent `id`, `version: 1`, `match` (the screen), and the `steps`
 *      (title and body in plain Portuguese, at most 220 characters each body). A step whose target is not on the
 *      screen (a hidden button on a phone, an empty list) is skipped by itself.
 *   3. When you later add steps to a tour students already finished, give the new steps `since: 2` and raise the
 *      tour `version` to 2: finished students see only the new steps; skipped tours stay skipped.
 *   Nothing else changes: the provider, the overlay and Ajustes > Tutoriais read this list.
 *
 * Order matters: with the automatic tours on, a screen that matches several tours starts the first pending one (one
 * automatic tour per visit), so put the most basic tour first. A tour of creating or importing is `onRequest`.
 */
import { findByLabel, findByText, nthVisible, queryVisible, resolveTarget } from "./dom";
import { firstFolderPath, firstListPath } from "./startPaths";
import type { TourDefinition } from "./types";

const strip = (pathname: string): string => (pathname.replace(/\/+$/, "") || "/");
const exact = (path: string) => (pathname: string): boolean => strip(pathname) === path;
const LIST_ROOT = /^\/list\/[^/]+$/;
const LIST_GAMES = /^\/list\/[^/]+\/games$/;
const FOLDER_ROOT = /^\/folder\/[^/]+$/;
const PRACTICE = /^\/list\/[^/]+\/(?:study|mixed-study)$/;

const tab = (label: string): string[] => [
  `aside[aria-label="Menu lateral"] button[aria-label="${label}"]`,
  `nav[aria-label="Navegação principal"] [aria-label="${label}"]`,
];

const byTour = (name: string): string => `[data-tour="${name}"]`;

/** The rounded card around the heading (an h3 CardTitle) that matches `title`. */
function cardByTitle(title: RegExp): () => Element | null {
  return () => {
    const heading = findByText("h3", title);
    return heading?.closest(".rounded-lg.border, .rounded-\\[14px\\].border") ?? heading;
  };
}

const button = (label: RegExp): (() => Element | null) => () => findByText("button, a[href]", label);

const FAVORITE_TOOL = ['[aria-label="Favoritar"]', '[aria-label="Remover favorito"]'];
const NOTE_TOOL = ['[aria-label="Guardar ponto de atenção"]', '[aria-label="Editar ponto de atenção"]', '[aria-label="Anotar este card"]'];
const AUDIO_TOOL = ['button.listen-button', 'button[aria-label="Ouvir"]', 'button[title="Ouvir áudio"]'];
const SPEED_TOOL = ['[aria-label^="Velocidade da fala"]', '[aria-label="Fala didática"]', '[aria-label="Velocidade rápida"]', '[aria-label="Velocidade natural"]'];
const TOOLS_MENU = ['[title="Ferramentas do card"]', '[aria-label="Ferramentas da sessão"]'];

/** Whether a question or a typed answer is being written: an in-practice tour waits for a quiet moment. */
function practiceIsQuiet(): boolean {
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && (active as HTMLInputElement).value.trim() !== "") return false;
  return queryVisible('main textarea:not([readonly]), main input[type="text"]').every((field) => (field as HTMLInputElement).value.trim() === "");
}

export const TOURS: readonly TourDefinition[] = [
  {
    id: "home",
    title: "Início",
    description: "A tela inicial: por onde começar, continuar e navegar.",
    version: 1,
    match: exact("/dashboard"),
    startPath: "/dashboard",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "welcome", target: byTour("home-welcome"), title: "Bem-vindo ao Piteco Lite", body: "Aqui você estuda com flashcards, mesmo sem internet. Vamos dar uma volta rápida pela tela inicial." },
      { id: "start", target: byTour("home-start"), title: "Por onde começar", body: "Crie flashcards agora mesmo, importe o material da aula ou peça a uma IA para montar os cards para você." },
      { id: "resume", target: '[data-resume-card="true"]', title: "Continuar de onde parou", body: "Se você saiu no meio de uma prática, ela aparece aqui. Toque em Continuar para voltar ao mesmo ponto." },
      { id: "recents", target: byTour("home-recents"), title: "Suas pastas e listas", body: "As últimas que você usou ficam aqui. Toque em uma para abrir, ou no botão de jogar para estudar." },
      { id: "menu", target: ['aside[aria-label="Menu lateral"] nav[aria-label="Páginas"]', 'nav[aria-label="Navegação principal"]'], placement: "right", title: "O menu", body: "Use o menu para ir à Biblioteca, importar cards ou abrir os Ajustes. Ele fica sempre à mão." },
    ],
  },
  {
    id: "stats",
    title: "Estatísticas básicas",
    description: "Os três quadros da tela inicial: pontos, dias seguidos e listas.",
    version: 1,
    match: exact("/dashboard"),
    startPath: "/dashboard",
    steps: [
      { id: "points", target: () => nthVisible(`${byTour("home-stats")} > *`, 0), title: "Pontos da semana", body: "Cada resposta vale 1 ponto, e mais 1 se você acertar. A contagem recomeça toda segunda-feira." },
      { id: "streak", target: () => nthVisible(`${byTour("home-stats")} > *`, 1), title: "Dias seguidos", body: "Mostra há quantos dias você estuda sem parar. Estudar um pouquinho por dia mantém a sequência." },
      { id: "lists", target: () => nthVisible(`${byTour("home-stats")} > *`, 2), title: "Suas listas", body: "Quantas listas você já tem na Biblioteca." },
    ],
  },
  {
    id: "library",
    title: "Biblioteca e pastas",
    description: "Como criar e organizar pastas na Biblioteca.",
    version: 1,
    match: exact("/folders"),
    startPath: "/folders",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "new-folder", target: button(/^Nova pasta$/i), title: "Criar uma pasta", body: "Pastas organizam suas listas, como “Inglês” ou “Viagem”. Toque em Nova pasta, escolha um nome e pronto." },
      { id: "view-mode", target: '[aria-label="Modo de visualização das pastas"]', title: "Jeito de ver", body: "Veja as pastas em lista ou em grade, do jeito que ficar melhor para você." },
      { id: "open-folder", target: () => findByLabel("button", /^Ações da pasta /), placement: "left", title: "Ações de cada pasta", body: "Neste menu você abre, renomeia, move ou apaga a pasta. Para criar listas, abra a pasta." },
      { id: "favorite-folder", target: () => findByLabel("button", /favoritos$/), title: "Pastas favoritas", body: "A estrela deixa a pasta no topo da Biblioteca. Boa para o que você estuda todo dia." },
    ],
  },
  {
    id: "folder-lists",
    title: "Criar listas",
    description: "Dentro de uma pasta: criar listas e marcar favoritas.",
    version: 1,
    match: (pathname) => FOLDER_ROOT.test(strip(pathname)),
    startPath: firstFolderPath,
    needs: "Crie uma pasta primeiro.",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "new-list", target: button(/^Nova lista$/i), title: "Criar uma lista", body: "Uma lista guarda os cards de um assunto. Toque em Nova lista, escolha o nome e os idiomas da frente e do verso." },
      { id: "study-list", target: () => findByLabel("main button", /^Estudar /), title: "Estudar a lista", body: "O botão Estudar de cada lista abre os jogos. Para escrever os cards, abra a lista." },
      { id: "favorite-list", target: () => findByLabel("main button", /^(Favoritar|Desfavoritar) |favoritos$/), title: "Listas favoritas", body: "A estrela mantém a lista no topo da pasta. Use nas listas que você estuda sempre." },
      { id: "list-actions", target: () => findByLabel("main button", /^Ações da lista /), placement: "left", title: "Ações da lista", body: "Neste menu você renomeia, move ou apaga a lista. Apagar pede confirmação." },
    ],
  },
  {
    id: "flashcard-create",
    title: "Criar um flashcard",
    description: "Escrever um card à mão e começar a estudar.",
    version: 2,
    match: (pathname) => strip(pathname) === "/create" || LIST_ROOT.test(strip(pathname)),
    startPath: "/create",
    onRequest: true,
    docs: "pt-BR/FLASHCARD_CREATION.md",
    steps: [
      { id: "destination", since: 2, target: byTour("create-destination"), title: "Para onde vai o card", body: "Aqui estão a lista e os idiomas. Não precisa preparar nada antes: a lista é criada junto com o primeiro card. Toque em Alterar para trocar." },
      { id: "front", target: "form:has(#term) .space-y-2:has(#term), #term", placement: "bottom", title: "A frente do card", body: "Escreva aqui a palavra ou frase que você quer lembrar, no idioma mostrado acima do campo." },
      { id: "back", target: "form:has(#term) .space-y-2:has(#translation), #translation", placement: "bottom", title: "O verso do card", body: "Escreva aqui a tradução ou a resposta. Na prática, o app alterna o lado que aparece primeiro." },
      { id: "hint", target: () => document.getElementById("hint")?.closest(".space-y-2") ?? findByText("form button", /Adicionar dica/), title: "Uma dica, se quiser", body: "A dica é opcional. Use para uma explicação ou um exemplo que ajude a lembrar do card." },
      { id: "add", target: "form:has(#term) button[type=\"submit\"]", title: "Guardar o card", body: "Salvar e criar outro guarda o card e deixa o campo pronto para o próximo. Salvar e estudar guarda e abre a prática." },
    ],
  },
  {
    id: "list-study",
    title: "A sua lista",
    description: "Estudar a lista, ouvir um card e editar ou apagar cards.",
    version: 1,
    match: (pathname) => LIST_ROOT.test(strip(pathname)),
    startPath: firstListPath,
    needs: "Crie uma lista primeiro.",
    docs: "pt-BR/FLASHCARD_CREATION.md",
    steps: [
      { id: "study", target: button(/^Estudar$/i), title: "Começar a estudar", body: "Toque em Estudar para escolher um jogo. Quanto mais cards na lista, melhor a prática." },
      { id: "card-listen", target: () => findByLabel("main button", /^Ouvir /), title: "Ouvir um card", body: "O alto-falante lê o card em voz alta. A voz fica no seu aparelho e funciona sem internet." },
      { id: "card-actions", target: () => findByLabel("main button", /^Ações do card /), placement: "left", title: "Editar ou apagar", body: "Neste menu você edita o card para corrigir a frente, o verso ou a dica, ou apaga o card." },
    ],
  },
  {
    id: "games",
    title: "Modos de jogo",
    description: "Escolher como estudar uma lista.",
    version: 1,
    match: (pathname) => LIST_GAMES.test(strip(pathname)),
    startPath: () => firstListPath("/games"),
    needs: "Crie uma lista primeiro.",
    docs: "pt-BR/STUDY_MODES.md",
    steps: [
      { id: "hub", target: "h1", title: "Escolha como estudar", body: "Cada jogo treina de um jeito: virar o card, escolher a resposta, escrever ou ordenar palavras." },
      { id: "recommended", target: '[data-recommended="true"]', title: "O recomendado", body: "Este é o modo que o Piteco sugere para esta lista. Bom para começar." },
      { id: "first-game", target: () => nthVisible('button[data-motion-surface="game-card"]', 0), title: "Toque para jogar", body: "Toque em um jogo para começar a prática. Você pode sair quando quiser e continuar depois." },
    ],
  },
  {
    id: "favorites",
    title: "Favoritos",
    description: "Marcar cards favoritos e estudar só eles.",
    version: 1,
    match: (pathname) => LIST_ROOT.test(strip(pathname)) || LIST_GAMES.test(strip(pathname)),
    startPath: () => firstListPath("/games"),
    needs: "Crie uma lista primeiro.",
    steps: [
      { id: "star", target: ['button[title="Adicionar aos favoritos"]', 'button[title="Remover dos favoritos"]'], title: "Marque os favoritos", body: "Toque na estrela de um card para marcá-lo. Os favoritos ficam fáceis de achar e de praticar." },
      { id: "only-favorites", target: () => document.getElementById("favorites-only")?.closest(".rounded-lg") ?? null, title: "Estudar só os favoritos", body: "Ligue esta chave para praticar apenas os cards favoritos. Desligada, a prática usa a lista inteira." },
    ],
  },
  {
    id: "practice-tools",
    title: "Ferramentas durante a prática",
    description: "Favoritar, anotar e controlar o áudio e a velocidade durante o estudo.",
    version: 1,
    match: (pathname) => PRACTICE.test(strip(pathname)),
    startPath: () => firstListPath("/study"),
    needs: "Crie uma lista com cards primeiro.",
    practice: true,
    delayMs: 900,
    ready: practiceIsQuiet,
    docs: "pt-BR/STUDY_MODES.md",
    steps: [
      { id: "audio", target: AUDIO_TOOL, title: "Ouvir o áudio", body: "Toque para ouvir o card em voz alta quantas vezes quiser. Ouvir não conta como resposta." },
      { id: "speed", target: SPEED_TOOL, title: "Velocidade da voz", body: "Toque para alternar entre a voz mais devagar, natural e mais rápida." },
      { id: "favorite", target: FAVORITE_TOOL, title: "Favoritar o card", body: "Toque aqui para marcar o card atual como favorito. Isso não conta como resposta." },
      { id: "note", target: NOTE_TOOL, title: "Anotar o card", body: "Guarde um ponto de atenção ou uma anotação sua sobre este card, para lembrar depois." },
      { id: "tools", target: TOOLS_MENU, when: () => !resolveTarget(FAVORITE_TOOL), title: "Mais ferramentas", body: "Toque neste botão para abrir as ferramentas do card, como favoritar e anotar." },
    ],
  },
  {
    id: "import",
    title: "Importar material",
    description: "Escolher o arquivo da aula ou colar um texto para criar vários cards de uma vez.",
    version: 2,
    match: exact("/import"),
    startPath: "/import",
    onRequest: true,
    docs: "pt-BR/IMPORT_FORMAT.md",
    steps: [
      { id: "file", target: byTour("import-file"), title: "Escolha o arquivo", body: "Um arquivo CSV pode trazer a aula inteira: pastas, listas, idiomas e glossário. O Piteco organiza tudo e mostra o que vai criar." },
      { id: "text", target: byTour("import-text"), title: "Ou cole o texto", body: "Uma linha por card: a frente, uma barra (/) e o verso. Antes de importar, o Piteco mostra uma prévia para você conferir." },
      { id: "ai", target: byTour("import-ai"), title: "Criar com IA", body: "Quer ajuda para montar os cards? Este botão prepara um pedido pronto para você usar em uma IA." },
      { id: "howto", target: byTour("import-howto"), title: "Como escrever e modelos", body: "Aqui ficam os exemplos e o modelo do professor em CSV, para baixar ou copiar." },
      { id: "destination", target: byTour("import-dest"), title: "Para onde vão os cards", body: "Depois do arquivo ou do texto, confira a lista, a pasta e os idiomas. Dá para usar uma lista que você já tem." },
      { id: "check", target: byTour("import-check"), title: "Confira antes de importar", body: "Aqui aparecem os cards prontos, os repetidos e as linhas com problema. Nada é salvo antes de você confirmar." },
    ],
  },
  {
    id: "import-languages",
    title: "Idiomas da frente e do verso",
    description: "Escolher o idioma de cada lado do card na importação.",
    version: 1,
    match: exact("/import"),
    startPath: "/import",
    onRequest: true,
    needs: "Escolha um arquivo ou cole um texto primeiro.",
    docs: "pt-BR/IMPORT_FORMAT.md",
    steps: [
      { id: "languages", target: byTour("import-langs"), title: "Dois lados, dois idiomas", body: "Todo card tem uma frente e um verso. Diga em que idioma está cada lado. Num CSV com colunas de idioma isto já vem pronto." },
      { id: "front", target: byTour("import-lang-a"), title: "Idioma da frente", body: "É o idioma do texto que vem antes da barra. A voz do app usa este idioma para ler a frente." },
      { id: "back", target: byTour("import-lang-b"), title: "Idioma do verso", body: "É o idioma do texto depois da barra, normalmente a tradução. A voz do verso usa este idioma." },
    ],
  },
  {
    id: "ai-prompt",
    title: "Criar cards com IA",
    description: "Montar o pedido para uma IA e colar a resposta no importador.",
    version: 1,
    match: exact("/import"),
    startPath: "/import?ia=1",
    onRequest: true,
    docs: "pt-BR/AI_PROMPTS.md",
    steps: [
      { id: "how", target: '[role="dialog"] ol', title: "Um passo de cada vez", body: "O Piteco monta o pedido. Quem cria os cards é a IA que você escolher, fora do aplicativo." },
      { id: "topic", target: "#ai-topic", title: "Sobre o que é", body: "Diga o assunto, como “viagens” ou “restaurante”. Quanto mais claro, melhores os cards." },
      { id: "languages", target: () => document.getElementById("ai-front")?.closest(".grid") ?? document.getElementById("ai-front"), title: "Os idiomas", body: "Escolha o idioma da frente e o do verso. O botão Inverter troca um pelo outro." },
      { id: "quantity", target: "#ai-quantity", title: "Quantos cards", body: "Peça uma quantidade razoável. Poucos cards bem feitos ajudam mais que centenas de uma vez." },
      { id: "prompt", target: "#ai-prompt", title: "O pedido pronto", body: "Este texto vai para a IA. Toque em Copiar prompt, cole na IA e peça os cards." },
      { id: "paste", target: () => findByText('[role="dialog"] button', /Colar resposta/), title: "Trazer a resposta", body: "Quando a IA responder, copie a resposta e volte aqui. A IA pode errar: confira a prévia antes de importar." },
    ],
  },
  {
    id: "voice",
    title: "Voz e velocidade",
    description: "A voz de cada idioma, a reprodução automática e a velocidade.",
    version: 1,
    match: exact("/settings/voice"),
    startPath: "/settings/voice",
    docs: "pt-BR/AUDIO_GUIDE.md",
    steps: [
      { id: "auto", target: () => findByText("h3", /Som ao trocar de card/)?.closest(".rounded-lg") ?? null, title: "Som ao trocar de card", body: "Escolha se o app lê o card em voz alta sozinho quando ele aparece. Dá para ouvir só a frente, só o verso ou os dois." },
      { id: "voice", target: () => document.getElementById("neural-voice")?.closest(".rounded-lg") ?? nthVisible(".mx-auto.max-w-2xl > *", 1), title: "A voz de cada idioma", body: "Escolha o idioma e a voz que você prefere ouvir. A voz roda no seu aparelho, sem internet." },
    ],
  },
  {
    id: "backup",
    title: "Cópia de segurança",
    description: "Guardar uma cópia dos seus cards e restaurar quando precisar.",
    version: 1,
    match: exact("/local-backup"),
    startPath: "/local-backup",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "what", target: 'section[aria-label="O que cada arquivo guarda"]', title: "O que cada arquivo guarda", body: "A cópia de segurança leva tudo: cards, favoritos, anotações e progresso. Exportar leva só o texto dos cards." },
      { id: "make", target: cardByTitle(/Fazer backup/i), title: "Fazer uma cópia", body: "Escolha uma pasta fora da pasta do Piteco e toque em Fazer backup. Guarde o arquivo num lugar seguro." },
      { id: "restore", target: cardByTitle(/Restaurar uma cópia/i), title: "Restaurar uma cópia", body: "Escolha um arquivo de cópia para voltar a biblioteca ao que estava nele. A biblioteca atual fica guardada." },
    ],
  },
  {
    id: "settings",
    title: "Ajustes",
    description: "Tamanho da tela, voz, som, cópia de segurança e tema.",
    version: 1,
    match: (pathname, _search, hash) => strip(pathname) === "/settings" && hash !== "#atualizacoes",
    startPath: "/settings",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "size", target: '[aria-label="Tamanho da interface"]', title: "Tamanho da tela", body: "Deixe as letras e botões do tamanho que ficar confortável. No computador há também o zoom." },
      { id: "voice", target: byTour("settings-entry:/settings/voice"), title: "Voz", body: "Escolha a voz de cada idioma, a velocidade e se o app lê os cards sozinho." },
      { id: "backup", target: byTour("settings-entry:/local-backup"), title: "Cópia de segurança", body: "Guarde uma cópia dos seus cards e restaure quando precisar. Vale fazer de vez em quando." },
      { id: "theme", target: byTour("settings-theme"), title: "Tema", body: "Escolha o tema claro, o escuro ou deixe o app seguir o seu aparelho." },
      { id: "tutorials", target: byTour("settings-tutorials"), title: "Tutoriais", body: "Aqui você vê qualquer tutorial quando quiser e escolhe se eles podem abrir sozinhos." },
    ],
  },
  {
    id: "updates",
    title: "Atualizações",
    description: "Como procurar e instalar uma versão nova do app.",
    version: 1,
    match: exact("/settings"),
    startPath: "/settings#atualizacoes",
    docs: "pt-BR/USER_GUIDE.md",
    steps: [
      { id: "version", target: "#atualizacoes", title: "Versão do app", body: "Aqui aparece a versão instalada. Quando sai uma versão nova, o app avisa, e seus cards continuam intactos." },
      { id: "check", target: () => findByText("#atualizacoes button", /Procurar atualização|Atualizar agora|Baixar a versão nova/), title: "Procurar atualização", body: "Toque para ver se há versão nova. É preciso estar com internet só nesta hora." },
      { id: "official", target: () => findByText("#atualizacoes button", /Página oficial/), title: "Página oficial", body: "Abre a página oficial de downloads do Piteco Lite no navegador." },
    ],
  },
];

export function getTour(id: string): TourDefinition | undefined {
  return TOURS.find((tour) => tour.id === id);
}
