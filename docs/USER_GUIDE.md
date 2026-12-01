# User guide

[Português](pt-BR/USER_GUIDE.md) | English

Every screen of Piteco Lite, in the order you meet them. The screens are in Portuguese; their names are written here in bold.

## Navigation

Four places: **Início**, **Biblioteca**, **Importar** and **Ajustes**. On a phone they are in the bottom bar. On a computer they are in the side
menu, which you can collapse. The **Voltar** button goes back one step.

## Início

- A greeting and your numbers: **Pontos da semana** (1 point per answer, plus 1 if correct, counted since Monday), **Dias seguidos**
  and **Listas**.
- **Continuar estudando:** if you left in the middle of a practice, this card takes you back to the same point.
- **Para começar** (empty library) or **Criar e importar**: shortcuts to **Criar uma lista**, **Importar cards** and **Criar com IA**.
- **Pastas recentes** and **Listas recentes**: tap to open, or tap play to study.

## Biblioteca

Folders and lists. See [Creating flashcards](FLASHCARD_CREATION.md) for creating, renaming, moving, deleting and favoriting.
**Exportar** on the folder exports the card texts and languages.

## A list

The cards, the form to add a card, a speaker and a menu on each card, and the button **Estudar**. The menu **Mais ações da lista**
has **Importar para esta lista**, **Exportar**, **Configurações A/B** (languages and labels of the sides) and **Inverter conteúdo dos cards**.

## Games

**Estudar** opens the games screen with the five games and the switch **Estudar apenas favoritos**. See [Study modes](STUDY_MODES.md).

## Importar

The import flow in four steps: where the cards go, languages and sides, paste or choose a file, check and confirm. The button
**Criar flashcards com IA** opens the prompt generator. See the [import format](IMPORT_FORMAT.md) and [AI prompts](AI_PROMPTS.md).

## Lixeira

Deleted folders, lists and cards wait here, and you can restore them. Permanent deletion is turned off to protect your study history.

## Ajustes

| Entry | What it does |
| --- | --- |
| **Tamanho da interface** | Makes letters and buttons larger or smaller. On a computer there is also a zoom. |
| **Voz** | Automatic sound, quality and voice per language. See the [audio guide](AUDIO_GUIDE.md). |
| **Som dos jogos** | Volume and the sounds for right and wrong answers. |
| **Desempenho** | Visual effects: a full experience on computers, **Equilibrado**, or **Performance** for phones and weaker devices, plus switches for each effect. |
| **Atalhos** | Keyboard keys used in study. See [Study modes](STUDY_MODES.md#keyboard-shortcuts). |
| **Cópia de segurança** | Backup, restore and what each file keeps (below). |
| **Ajuda e manual** | A short manual that works offline, a copy of the import template, the AI prompt generator, and links to this documentation. |
| **Privacidade e licenças** | A summary of what the app stores, the terms of use, and the full licence of the voice model. |
| **Atualizações** | Installed version, **Procurar atualização**, **Atualizar agora**, **Página oficial**. |
| **Tutoriais** | Review any guided tour, or turn the automatic tours off. |
| **Tema** | Light, dark, or follow the device. |

## Backup and restore

**Ajustes > Cópia de segurança** has a note, **O que cada arquivo guarda**:

- **Cópia de segurança** (`.db` file): everything: folders, lists, descriptions, cards, favorites, notes, trash, settings and progress.
  Use it to change computers or to go back.
- **Exportar cards** (in **Biblioteca**): only front and back texts and languages, to send to someone or to import again.
  It carries no progress, favorites or notes.
- Voice audio is not in the backup: the app creates it again when needed.

**Windows.** **Fazer backup**: choose a destination folder (a pen drive is ideal) and the app creates a checked copy; your library is not changed.
**Restaurar uma cópia**: **Escolher cópia…** opens the file dialog. The app checks the file and shows how many folders, lists and cards it has. Tick
the acknowledgement and tap **Restaurar e reiniciar**. Your current library is kept in a `backups` folder inside the app's data folder.

**Android.** Backup and restore are not available in version 1.0.0. To move cards, use **Exportar** on each list.

## Updates

See [Installation](INSTALL.md#updating). The app checks the official page at most every 12 hours, quietly, and only if it has internet.
It never installs anything without your tap.

## Privacy

No account, no cloud, no ads, no tracking and no statistics. Cards, notes, favorites, progress and audio stay on the device. The only connection the app
makes is the check for a new version on the official release page; it sends none of your content. Details: [SECURITY.md](../SECURITY.md).
