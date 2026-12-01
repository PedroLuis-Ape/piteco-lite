# Frequently asked questions

[Português](pt-BR/FAQ.md) | English

**Is Piteco Lite really free?**
Yes. No ads, no subscriptions, no paid features, no accounts.

**Does it work without internet?**
Yes, completely: library, games, importer and voice. The only thing that uses the internet is the optional check for a new version.

**Do I need an account?**
No. There is no login.

**Where are my cards stored?**
Only on your device. Nothing is sent to anyone. See the privacy section of the [README](../README.md#privacy).

**Which systems are supported?**
Windows 10 or 11 (64-bit) and Android 7.0 or newer (64-bit ARM). There is no iPhone, Mac or Linux version.

**Why is the download so big (about 400 MB)?**
The voice model is inside the app, so that the voice works offline from the first minute.

**In which language is the app?**
The screens are in Portuguese (Brazil). The cards can be in any of 32 languages.

**Which languages can I study?**
English, Portuguese, Spanish, French, German, Italian, Japanese, Chinese, Korean, Russian, Arabic, Hindi and 20 more. The voice covers
31 of them (Chinese is not included). See the [import format](IMPORT_FORMAT.md#where-the-cards-go) and the [audio guide](AUDIO_GUIDE.md).

**Can I use the same cards on my phone and my computer?**
There is no sync. To move cards, export a list on one device (**Mais ações da lista > Exportar**) and paste the text into **Importar** on the other.
Progress and favorites do not travel that way. On Windows, a full backup file can be restored on another Windows computer.

**How do I make many cards quickly?**
Use the [importer](IMPORT_FORMAT.md) with lines like `Good morning / Bom dia`, or the [AI prompt generator](AI_PROMPTS.md).

**Does the app use an AI?**
No. It only builds the text of a request that you paste into an AI of your choice, outside the app. The app never sends anything to an AI.

**The AI gave me cards that the importer refuses.**
Open the lines to fix in the preview and correct them, or ask the AI again using the ready prompts in [AI prompts](AI_PROMPTS.md).

**Windows shows an "unknown publisher" warning. Is it safe?**
It is a reputation warning, because the installer has no paid code-signing certificate. Check the file's SHA-256 against `SHA256SUMS.txt` and only
download from the official page. Never turn off protections. See [Troubleshooting](TROUBLESHOOTING.md#windows-says-the-publisher-is-unknown-smartscreen).

**How do I update?**
Install the new version on top of the old one. Do not uninstall. See [Installation](INSTALL.md#updating).

**Will I lose my cards when I update?**
No. Cards, notes, favorites, progress and audio stay.

**Will I lose my cards if I uninstall?**
Yes: uninstalling removes the app data. Make a backup (Windows) or export your lists first.

**Can I back up on Android?**
Not in version 1.0.0. Export your lists instead.

**How can I contribute?**
Read [CONTRIBUTING.md](../CONTRIBUTING.md). Reporting a clear bug is already a great help.

**Is the voice free to use?**
The Supertonic 3 model comes with a licence (BigScience OpenRAIL-M) that has use restrictions. They are listed in **Ajustes > Privacidade e licenças**.

**What is the licence of the project?**
The code is Apache-2.0; the voice model keeps its own licence, and the Piteco name and artwork are not part of the code licence. See the [README](../README.md#licence).
