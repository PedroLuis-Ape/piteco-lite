# Changelog

All notable changes are listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/), and the project follows
[Semantic Versioning](https://semver.org/). / Todas as mudanças importantes ficam aqui, da mais nova para a mais antiga.

## 1.1.0

### Added

- **Criar flashcards** on the home screen opens the form directly. The first saved card creates the folder "Minhas listas" and the list "Minha primeira
  lista"; **Salvar e estudar** opens the first game.
- **One CSV for a whole lesson:** the columns `Pasta`, `Lista`, `Idioma frente`, `Idioma verso`, `Glossário` and the optional `Glossário verso` create folders,
  lists, languages, cards and word meanings. **Importar e estudar** opens the first list. A teacher's template can be downloaded in the app.
- **Word meanings in the five games**, offline: the underlined word opens by tap, click or keyboard. A meaning that is the whole answer waits for the answer.
- The AI prompt generator can ask for a whole lesson (CSV with lists and glossary).
- Study with the phone lying down: question on the left, answer on the right.
- A Microsoft Store package for Windows and a Google Play bundle for Android. The shop updates that copy; the app never looks for updates by itself there.
- The licence text and copyright notice of every component are inside the app, in **Ajustes > Privacidade e licenças**.

### Changed

- Several lists in one file are kept as separate lists (before, all cards went to one list). **Juntar tudo em uma lista** does what it did before.
- The importer starts with the file or the text; the destination comes after, already filled in. It asks when two folders or lists have the same name and
  when the languages do not match.
- Importing a file again can add missing meanings to the cards you already have; nothing you wrote is replaced.
- Large files import much faster: the cards go to the database 50 at a time instead of one by one.
- Guided tours start only when asked. A choice you had already made is kept.
- The key Tab moves the focus. "Pular" is now F2 in the classic shortcuts; other shortcuts you changed are kept.
- Files that are not UTF-8 are read as Windows files, with a notice; a spreadsheet file explains how to save as CSV.

### Fixed

- A card that could not be saved was reported as created and the text was lost. Now the text stays and **Tentar novamente** repeats it.
- A double tap could create the same card twice.
- Keyboard and screen reader: names on icon buttons, selected options announced, focus kept visible and returned when a dialog closes.
- The virtual keyboard and the bottom bar no longer cover the field being typed in.
- On very small screens and with the text very enlarged, words are no longer cut in two and the bar of sections no longer squeezes the page.
- Pasted text whose first line names the languages ("Francês / Português") creates the list in those languages.
- **Salvar e estudar** opens the list shown on the screen after you change it.
- A card with an opening bracket that never closed and many slashes could freeze the app when the voice read it.

### Security

- React Router 7.18.5 and Zod 4.6.6, the first versions without two known high-severity flaws.

## 1.0.0 (source code only / só o código)

The first version of Piteco Lite: a free, offline flashcard app with a built-in voice, for Windows and Android.

### Added

- **Library:** folders and lists; creating, renaming, moving and deleting; favorite folders and lists; list description; front and back languages per
  list (32 languages); trash with restore and a quick "Desfazer".
- **Cards:** manual creation with front, back and an optional description; edit and delete; favorites; swap front and back of a whole list; select several
  cards to delete.
- **Importer:** one card per line as `front / back`; slashes without spaces kept as text; ambiguous lines refused, never guessed; legacy separators
  (tab, `|`, `=>`, long and short dashes); numbering, bullets and bold removed; header detection; CSV and TSV with quotes, comma, semicolon or tab, optional
  language and list-name columns; files up to 20 MB; preview with counters, fix-in-place for refused lines, duplicate detection with a switch, side inversion,
  safe import in batches of 250 with retry that never duplicates; language confirmation for existing lists.
- **AI prompt generator:** a local, offline builder of a request (topic, languages, level, quantity, content type, context, extra guidelines) to paste into any AI,
  followed by pasting the answer into the importer.
- **Study:** five games (Virar Cartas, Escrever, Múltipla Escolha, Desembaralhar, Prática Mista); favorites-only switch; session settings;
  resume where you stopped; points of the week and days in a row; notes on cards; card hints; adjustable keyboard shortcuts.
- **Voice:** Supertonic 3 neural voice bundled in the app and running offline; 31 languages, 10 voices, quality steps, speed control, optional automatic sound
  when the card changes.
- **Backup and restore** of the whole library on Windows, with a checked copy and the current library kept aside on restore.
- **Updates:** signed updates on Windows from the official channel; version notice and official download page on Android.
- **In-app help:** an offline manual (Ajustes > Ajuda e manual) with the import template, a shortcut to the prompt generator, and links to this documentation.
- **Appearance and comfort:** light and dark themes, adjustable interface size, performance presets, guided tutorials.
- **Privacy:** no account, no cloud, no ads, no tracking; the only network use is the update check.
- Public documentation in English and Portuguese, `llms.txt` and `llms-full.txt` for AI assistants, SBOM and SHA-256 hashes with every release.

### Known limitations

- Backup and restore are not available on Android.
- No synchronization between devices; move cards with the list export and the importer.
- The Windows installer has no paid Authenticode certificate, so SmartScreen may show an "unknown publisher" warning.
- The Windows update downloads the whole package (about 400 MB), voice included.
- The voice model has no Chinese voice.
- The app screens are in Portuguese (Brazil) only.
