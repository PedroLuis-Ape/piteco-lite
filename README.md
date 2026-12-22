# Piteco Lite

[Português (Brasil)](README.pt-BR.md) | English

**A free, offline flashcard app with a built-in voice, for people learning languages.** Windows and Android. No account, no ads, no tracking, no subscription.

> **Licence:** the application code is released under the Apache License 2.0 (see [LICENSE](LICENSE)). The voice model is **not**
> Apache-2.0: it keeps its own licence. The Piteco name, logo and artwork are not covered by the code licence (see [Licence](#licence)).

## What it is

Piteco Lite is a small study app. You build lists of flashcards (a word or sentence on the front, its translation on the back),
and you practise them with five games. A neural voice reads the cards aloud, even without internet. Everything stays on your
own device.

## Features

- **First card in seconds**: write the front and the back and start studying; the folder and the list are created for you.
- **Library** of folders and lists, with front and back languages, an optional hint on each card, favorites, and a trash with restore.
- **Simple importer**: paste lines like `Good morning / Bom dia` or choose a `.csv`, `.tsv` or `.txt` file; summary, fix lines,
  skip duplicates, invert sides, import in safe batches. See the [import format](docs/IMPORT_FORMAT.md).
- **A whole lesson in one CSV**: a teacher sends one file with folders, lists, languages, cards and the meaning of words; the meanings
  open with a tap inside the five games, offline.
- **Prompt generator for AI**: builds a ready request for ChatGPT, Claude, Gemini or any other AI, so the answer can be pasted straight
  into the importer. Piteco Lite never contacts an AI. See [AI prompts](docs/AI_PROMPTS.md).
- **Five study games**: Virar Cartas (flip), Escrever (write), Múltipla Escolha (multiple choice), Desembaralhar (word order)
  and Prática Mista (mixed). A switch practises only your favorites. See [study modes](docs/STUDY_MODES.md).
- **Offline voice** (Supertonic 3, inside the app): 31 languages, 10 voices, speed control, optional automatic sound when the card
  changes. See the [audio guide](docs/AUDIO_GUIDE.md).
- **Notes and favorites** on each card during study; keyboard shortcuts you can change.
- **Progress** kept automatically; home screen with weekly points, days in a row, and a "continue" shortcut.
- **Backup and restore** of the whole library (Windows). Android: not available yet.
- **Updates** only from the Microsoft Store (Windows) and the official release page (Android).
- **Offline help** inside the app (Ajustes > Ajuda e manual), light and dark themes, adjustable interface size, study with the
  phone upright or lying down, and everything within reach of the keyboard.

The app screens are in **Portuguese (Brazil)**. The cards can be in any of 32 languages.

## Screenshots

| | |
| --- | --- |
| ![Home](docs/images/home.png) | ![Library](docs/images/library.png) |
| ![Import](docs/images/import.png) | ![AI prompt generator](docs/images/ai-prompt.png) |
| ![Study games](docs/images/games.png) | ![Flip game](docs/images/flip.png) |
| ![Voice settings](docs/images/voice.png) | ![Mobile layout](docs/images/mobile.png) |

## Download

| Platform | Where | Notes |
| --- | --- | --- |
| Windows 10 or 11 (64-bit) | [**Microsoft Store**](https://apps.microsoft.com/detail/9NWQ08QWNHPD) | The page opens as soon as the Store approves the app. About 400 MB, because the voice is inside. |
| Android 7.0 or newer (64-bit ARM) | [**Official release page**](https://github.com/PedroLuis-Ape/piteco-lite/releases/latest): `Piteco-Lite-<version>.apk` | Android asks you to allow installing from the browser or file manager. Allow it only for this install. About 420 MB. |

There is no other official place. **There is no Windows installer to download from a website:** if someone sends you one, do not open it.
**Never turn off your antivirus or system protections to install Piteco Lite.** You do not need to.

To check the Android file, compare its SHA-256 with `SHA256SUMS.txt` on the release page (see [Installation](docs/INSTALL.md#check-the-file-android)).

Step by step: [Installation](docs/INSTALL.md). First steps: [Getting started](docs/GETTING_STARTED.md).

## Privacy

- No account, no login, no cloud. Cards, notes, favorites and progress stay on your device.
- No ads, no tracking, no usage statistics, no crash reports sent anywhere.
- The only network use is the **check for a new version** on Android, on the official release page. On Windows the Microsoft Store updates the app.
  Studying never needs internet.
- Backups and exports are files you save yourself and decide who gets.
- The full text is in [PRIVACY.md](PRIVACY.md).

## Philosophy

Piteco Lite is free and will stay free: **no ads, no subscriptions, no paid services, no accounts.** The app does not depend on a server
that could be switched off. The code and the documentation are public so anyone can read what the app does.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Getting started](docs/GETTING_STARTED.md) | From install to your first study session |
| [Installation](docs/INSTALL.md) | Windows and Android, hashes, updating |
| [User guide](docs/USER_GUIDE.md) | Every screen and feature |
| [Creating flashcards](docs/FLASHCARD_CREATION.md) | Library, folders, lists, cards |
| [Import format](docs/IMPORT_FORMAT.md) | The exact rules of the importer |
| [AI prompts](docs/AI_PROMPTS.md) | The in-app generator and ready prompts |
| [Study modes](docs/STUDY_MODES.md) | The five games, favorites, shortcuts |
| [Audio guide](docs/AUDIO_GUIDE.md) | The voice, speed, automatic sound |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Warnings, errors and what they mean |
| [FAQ](docs/FAQ.md) | Short answers |
| [Building from source](docs/BUILDING.md) | For developers |
| [Security](SECURITY.md), [Contributing](CONTRIBUTING.md), [Code of conduct](CODE_OF_CONDUCT.md), [Changelog](CHANGELOG.md), [Third-party notices](THIRD_PARTY_NOTICES.md) | Project policies |

For AI assistants: [`llms.txt`](llms.txt) is an index of the documents, and [`llms-full.txt`](llms-full.txt) holds the English documentation
in one file.

## Building from source

Short version: Node 20+, Rust stable, then `npm ci` and `npm run tauri:dev:lite`. The voice model is not in the repository.
Full instructions, including the signed release build: [docs/BUILDING.md](docs/BUILDING.md).

## Licence

- **Application code and documentation:** Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
- **Name, logo, mascot and artwork:** © APE Education. They are **not** licensed under Apache-2.0; forks must use their own name and logo (see [NOTICE](NOTICE)).
- **Supertonic 3 voice model:** BigScience OpenRAIL-M, Copyright (c) 2026 Supertone Inc. It is **not** covered by Apache-2.0. It has
  use restrictions that every user must follow; the full licence is shipped with the app and under
  Ajustes > Privacidade e licenças.
- **Other components:** their own permissive licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
