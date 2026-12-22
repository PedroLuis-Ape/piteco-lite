# Guia de uso

Português | [English](../USER_GUIDE.md)

Todas as telas do Piteco Lite, na ordem em que você as encontra. Os nomes das telas e botões aparecem em **negrito**, como no app.

## Navegação

Quatro lugares: **Início**, **Biblioteca**, **Importar** e **Ajustes**. No celular ficam na barra de baixo. No computador ficam no menu lateral,
que pode ser recolhido. O botão **Voltar** volta um passo.

## Início

- Uma saudação e seus números: **Pontos da semana** (1 ponto por resposta, mais 1 se acertou, contados desde segunda-feira), **Dias seguidos**
  e **Listas**.
- **Continuar estudando:** se você saiu no meio de uma prática, este card leva ao mesmo ponto.
- **Para começar** (biblioteca vazia) ou **Criar e importar**: **Criar flashcards** abre direto o formulário, **Importar material** oferece escolher um
  arquivo ou colar o texto, e **Criar com IA** abre o gerador de prompt.
- **Pastas recentes** e **Listas recentes**: toque para abrir, ou no botão de jogar para estudar.

## Biblioteca

Pastas e listas. Veja [Criando flashcards](FLASHCARD_CREATION.md) para criar, renomear, mover, apagar e favoritar.
**Exportar** na pasta exporta os textos dos cards, os idiomas e o sentido das palavras.

## Uma lista

Os cards, o formulário para adicionar um card, um alto-falante e um menu em cada card, e o botão **Estudar**. O menu **Mais ações da lista**
tem **Importar para esta lista**, **Exportar**, **Configurações da lista** (idiomas, nomes dos lados e leitura em voz alta) e **Inverter conteúdo dos cards**.

## Jogos

**Estudar** abre a tela de jogos com os cinco jogos e a chave **Estudar apenas favoritos**. Veja [Modos de estudo](STUDY_MODES.md).

## Importar

Escolha um arquivo ou cole o texto; o app mostra para onde vão os cards e o que vai acontecer, e você confirma em **Importar e estudar** ou
**Só importar**. Um CSV pode trazer a aula inteira. **Criar com IA** abre o gerador de prompt, e **Como escrever e modelos** tem os
exemplos e o modelo do professor. Veja o [formato de importação](IMPORT_FORMAT.md) e os [prompts para IA](AI_PROMPTS.md).

## Lixeira

Pastas, listas e cards apagados ficam aqui, e você pode restaurá-los. A exclusão definitiva está desligada para proteger seu histórico de estudo.

## Ajustes

| Entrada | O que faz |
| --- | --- |
| **Tamanho da interface** | Deixa letras e botões maiores ou menores. No computador há também o zoom. |
| **Voz** | Som automático, qualidade e voz por idioma. Veja o [guia de áudio](AUDIO_GUIDE.md). |
| **Som dos jogos** | Volume e os sons de acerto e erro. |
| **Desempenho** | Efeitos visuais: experiência completa nos computadores, **Equilibrado**, ou **Performance** para celulares e aparelhos mais fracos, além de chaves para cada efeito. |
| **Atalhos** | Teclas usadas no estudo. Veja [Modos de estudo](STUDY_MODES.md#atalhos-de-teclado). |
| **Cópia de segurança** | Backup, restauração e o que cada arquivo guarda (abaixo). |
| **Ajuda e manual** | Um manual curto que funciona offline, uma cópia do modelo de importação, o gerador de prompt para IA e links para esta documentação. |
| **Privacidade e licenças** | Um resumo do que o app guarda, os termos de uso e a licença completa do modelo de voz. |
| **Atualizações** | Versão instalada, **Procurar atualização**, **Atualizar agora**, **Página oficial**. |
| **Tutoriais** | Começar qualquer tutorial, ou deixar que apareçam sozinhos ao abrir uma tela nova (vem desligado). |
| **Tema** | Claro, escuro, ou seguir o aparelho. |

## Cópia de segurança e restauração

**Ajustes > Cópia de segurança** tem uma nota, **O que cada arquivo guarda**:

- **Cópia de segurança** (arquivo `.db`): tudo: pastas, listas, descrições, cards, favoritos, anotações, lixeira, ajustes e progresso.
  Serve para trocar de computador ou voltar atrás.
- **Exportar cards** (na **Biblioteca**): só os textos da frente e do verso e os idiomas, para mandar a alguém ou importar de novo.
  Não leva progresso, favoritos nem anotações.
- Os áudios da voz não entram na cópia: o app cria de novo quando precisar.

**Windows.** **Fazer backup**: escolha a pasta de destino (um pen drive é o ideal) e o app cria uma cópia conferida; sua biblioteca não é alterada.
**Restaurar uma cópia**: **Escolher cópia…** abre a janela de arquivos. O app confere o arquivo e mostra quantas pastas, listas e cards ele tem. Marque
o aviso de ciência e toque em **Restaurar e reiniciar**. Sua biblioteca atual fica guardada numa pasta `backups` dentro da pasta de dados do app.

**Android.** Cópia de segurança e restauração ainda não estão disponíveis. Para levar cards, use **Exportar** em cada lista.

## Atualizações

Veja [Instalação](INSTALL.md#atualizando). O app procura na página oficial no máximo a cada 12 horas, em silêncio, e só se houver internet.
Ele nunca instala nada sem o seu toque.

## Privacidade

Sem conta, sem nuvem, sem anúncios, sem rastreamento e sem estatísticas. Cards, anotações, favoritos, progresso e áudios ficam no aparelho. A única conexão que o app
faz é a procura por versão nova na página oficial; ela não envia nenhum conteúdo seu. Detalhes: [SECURITY.md](../../SECURITY.md).
