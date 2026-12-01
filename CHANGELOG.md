# Changelog

All notable changes are listed here, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/), and the project follows
[Semantic Versioning](https://semver.org/). / Todas as mudanças importantes ficam aqui, da mais nova para a mais antiga.

## 1.0.0 (first public version / primeira versão pública)

The first release of Piteco Lite: a free, offline flashcard app with a built-in voice, for Windows and Android.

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
