# Piteco Lite

Português (Brasil) | [English](README.md)

**Um app gratuito de flashcards, que funciona sem internet e tem voz própria, para quem estuda idiomas.** Windows e Android. Sem conta, sem anúncios, sem rastreamento, sem assinatura.

> **Licença:** o código do aplicativo é liberado sob a Apache License 2.0 (veja [LICENSE](LICENSE)). O modelo de voz **não** é
> Apache-2.0: ele mantém a licença própria dele. O nome, o logo e as artes do Piteco não fazem parte da licença do código (veja [Licença](#licença)).

## O que é

O Piteco Lite é um app pequeno de estudo. Você monta listas de flashcards (uma palavra ou frase na frente, a tradução no verso)
e treina com cinco jogos. Uma voz neural lê os cards em voz alta, mesmo sem internet. Tudo fica no seu próprio aparelho.

## Recursos

- **O primeiro card em segundos**: escreva a frente e o verso e comece a estudar; a pasta e a lista são criadas para você.
- **Biblioteca** de pastas e listas, com idioma da frente e do verso, dica opcional em cada card, favoritos e lixeira com restauração.
- **Importador simples**: cole linhas como `Good morning / Bom dia` ou escolha um arquivo `.csv`, `.tsv` ou `.txt`; resumo,
  correção de linhas, pular repetidos, inverter lados e importação em lotes seguros. Veja o [formato de importação](docs/pt-BR/IMPORT_FORMAT.md).
- **Uma aula inteira em um CSV**: o professor envia um arquivo com pastas, listas, idiomas, cards e o sentido das palavras; os significados
  abrem com um toque dentro dos cinco jogos, sem internet.
- **Gerador de prompt para IA**: monta um pedido pronto para ChatGPT, Claude, Gemini ou qualquer outra IA, para colar a resposta direto
  no importador. O Piteco Lite nunca fala com uma IA. Veja [prompts para IA](docs/pt-BR/AI_PROMPTS.md).
- **Cinco jogos de estudo**: Virar Cartas, Escrever, Múltipla Escolha, Desembaralhar e Prática Mista. Uma chave treina só os
  favoritos. Veja os [modos de estudo](docs/pt-BR/STUDY_MODES.md).
- **Voz offline** (Supertonic 3, dentro do app): 31 idiomas, 10 vozes, controle de velocidade, som automático opcional ao trocar de
  card. Veja o [guia de áudio](docs/pt-BR/AUDIO_GUIDE.md).
- **Anotações e favoritos** em cada card durante o estudo; atalhos de teclado que você pode mudar.
- **Progresso** salvo sozinho; tela inicial com pontos da semana, dias seguidos e atalho para continuar.
- **Cópia de segurança e restauração** da biblioteca inteira (Windows). No Android: ainda não disponível.
- **Atualizações** só pela Microsoft Store (Windows) e pela página oficial de versões (Android).
- **Ajuda offline** dentro do app (Ajustes > Ajuda e manual), temas claro e escuro, tamanho da interface ajustável, estudo com o
  celular em pé ou deitado e tudo ao alcance do teclado.

As telas do app são em **português do Brasil**. Os cards podem estar em qualquer um de 32 idiomas.

## Capturas de tela

| | |
| --- | --- |
| ![Início](docs/images/home.png) | ![Biblioteca](docs/images/library.png) |
| ![Importar](docs/images/import.png) | ![Gerador de prompt para IA](docs/images/ai-prompt.png) |
| ![Jogos de estudo](docs/images/games.png) | ![Jogo de virar cartas](docs/images/flip.png) |
| ![Ajustes de voz](docs/images/voice.png) | ![Tela no celular](docs/images/mobile.png) |

## Baixar

| Plataforma | Onde | Observações |
| --- | --- | --- |
| Windows 10 ou 11 (64 bits) | [**Microsoft Store**](https://apps.microsoft.com/detail/9NWQ08QWNHPD) | A página abre assim que a loja aprovar o app. Cerca de 400 MB, porque a voz vai dentro. |
| Android 7.0 ou mais novo (ARM de 64 bits) | [**Página oficial de versões**](https://github.com/PedroLuis-Ape/piteco-lite/releases/latest): `Piteco-Lite-<versão>.apk` | O Android pede para permitir a instalação pelo navegador ou gerenciador de arquivos. Permita só para essa instalação. Cerca de 420 MB. |

Não existe outro lugar oficial. **Não há instalador de Windows para baixar de um site:** se alguém mandar um, não abra.
**Nunca desative o antivírus nem as proteções do aparelho para instalar o Piteco Lite.** Não é preciso.

Para conferir o arquivo do Android, compare o SHA-256 dele com o `SHA256SUMS.txt` da página de versões (veja [Instalação](docs/pt-BR/INSTALL.md#conferir-o-arquivo-android)).

Passo a passo: [Instalação](docs/pt-BR/INSTALL.md). Primeiros passos: [Começando](docs/pt-BR/GETTING_STARTED.md).

## Privacidade

- Sem conta, sem login, sem nuvem. Cards, anotações, favoritos e progresso ficam no seu aparelho.
- Sem anúncios, sem rastreamento, sem estatísticas de uso, sem relatórios de erro enviados a ninguém.
- A única conexão é a **procura por versão nova** no Android, na página oficial de versões. No Windows, quem atualiza é a Microsoft Store.
  Estudar nunca precisa de internet.
- Cópias de segurança e exportações são arquivos que você mesmo salva e decide para quem enviar.
- O texto completo está em [PRIVACY.md](PRIVACY.md#política-de-privacidade).

## Filosofia

O Piteco Lite é gratuito e vai continuar gratuito: **sem anúncios, sem assinaturas, sem serviços pagos, sem contas.** O app não
depende de um servidor que possa ser desligado. O código e a documentação são públicos para que qualquer pessoa possa ler o que o app faz.

## Documentação

| Guia | O que cobre |
| --- | --- |
| [Começando](docs/pt-BR/GETTING_STARTED.md) | Da instalação à primeira sessão de estudo |
| [Instalação](docs/pt-BR/INSTALL.md) | Windows e Android, hashes, atualização |
| [Guia de uso](docs/pt-BR/USER_GUIDE.md) | Todas as telas e recursos |
| [Criando flashcards](docs/pt-BR/FLASHCARD_CREATION.md) | Biblioteca, pastas, listas, cards |
| [Formato de importação](docs/pt-BR/IMPORT_FORMAT.md) | As regras exatas do importador |
| [Prompts para IA](docs/pt-BR/AI_PROMPTS.md) | O gerador do app e prompts prontos |
| [Modos de estudo](docs/pt-BR/STUDY_MODES.md) | Os cinco jogos, favoritos, atalhos |
| [Guia de áudio](docs/pt-BR/AUDIO_GUIDE.md) | A voz, velocidade, som automático |
| [Solução de problemas](docs/pt-BR/TROUBLESHOOTING.md) | Avisos, erros e o que significam |
| [Perguntas frequentes](docs/pt-BR/FAQ.md) | Respostas curtas |
| [Compilar do código-fonte](docs/pt-BR/BUILDING.md) | Para desenvolvedores |
| [Segurança](SECURITY.md), [Contribuir](CONTRIBUTING.md), [Código de conduta](CODE_OF_CONDUCT.md), [Histórico de versões](CHANGELOG.md), [Avisos de terceiros](THIRD_PARTY_NOTICES.md) | Políticas do projeto (em inglês, com resumo em português) |

Para assistentes de IA: [`llms.txt`](llms.txt) é um índice dos documentos e [`llms-full.txt`](llms-full.txt) reúne a documentação em
inglês num só arquivo.

## Compilar do código-fonte

Resumo: Node 20+, Rust estável, depois `npm ci` e `npm run tauri:dev:lite`. O modelo de voz não está no repositório.
Instruções completas, inclusive a compilação assinada de versão: [docs/pt-BR/BUILDING.md](docs/pt-BR/BUILDING.md).

## Licença

- **Código do aplicativo e documentação:** Apache License 2.0. Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).
- **Nome, logo, mascote e artes:** © APE Education. **Não** são licenciados sob Apache-2.0; forks devem usar nome e logo próprios (veja [NOTICE](NOTICE)).
- **Modelo de voz Supertonic 3:** BigScience OpenRAIL-M, Copyright (c) 2026 Supertone Inc. Ele **não** é coberto pela Apache-2.0. Tem
  restrições de uso que todo usuário deve seguir; a licença completa vai junto com o app e fica em Ajustes > Privacidade e licenças.
- **Outros componentes:** licenças permissivas próprias, listadas em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
