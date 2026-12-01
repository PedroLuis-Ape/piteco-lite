# Installation

[Português](pt-BR/INSTALL.md) | English

## Where to download

Only from the official release page:

**https://github.com/PedroLuis-Ape/piteco-lite/releases/latest**

Do not download Piteco Lite from other sites, chats or file-sharing links. Nobody needs your antivirus switched off to install it.

## Check the file (recommended)

Every release lists a `SHA256SUMS.txt`. Each line holds the SHA-256 fingerprint of one file.

**Windows (PowerShell):**

```powershell
Get-FileHash .\Piteco-Lite_1.0.0_x64-setup.exe -Algorithm SHA256
```

**Android (on a computer, before copying the file to the phone), or Linux and macOS:**

```bash
sha256sum Piteco-Lite-1.0.0.apk
```

The fingerprint must be identical to the one in `SHA256SUMS.txt`. If it differs even by one character, do not install: delete the file
and download it again from the official page.

## Windows 10 or 11 (64-bit)

1. Download `Piteco-Lite_<version>_x64-setup.exe` (about 400 MB, because the voice is inside).
2. Open it. The installer installs for your user only and does not ask for an administrator password.
3. If Windows shows a warning about an unknown publisher, read [Troubleshooting](TROUBLESHOOTING.md#windows-says-the-publisher-is-unknown-smartscreen).
   It does not mean you must turn anything off.
4. Open **Piteco Lite** from the Start menu.

The app works without internet from the first run.

## Android 7.0 or newer

The APK is built for 64-bit ARM phones, which is almost every phone made in recent years.

1. Download `Piteco-Lite-<version>.apk` (about 420 MB) with the phone's browser.
2. Open the file. Android asks you to allow installing apps from this source (the browser or the file manager). Allow it **for this
   installation only** and turn it off afterwards in the Android settings.
3. Confirm the installation and open **Piteco Lite**.

## Updating

Install new versions **on top** of the old one. **Do not uninstall first:** uninstalling deletes the app data (your cards, notes
and progress).

- **Windows:** when a new version exists, the app tells you. In **Ajustes > Atualizações**, tap **Atualizar agora**. The app downloads the
  update only from the official channel and installs it only if its digital signature matches. The app closes and opens again by itself. You can also tap
  **Procurar atualização** whenever you want. The app checks automatically at most once every 12 hours, in the background and silently.
- **Android:** the app tells you that a new version exists and opens the official page. Download the new APK and install it over the old
  one. Android accepts it only if it was signed with the same key, which protects you from fake copies.

Your cards, favorites, notes, progress and audio stay through an update.

## Uninstalling

Uninstalling removes the app **and its data on that device**. On Windows, make a backup first (**Ajustes > Cópia de segurança**), or export
your lists. On Android there is no backup in version 1.0.0, so export your lists (**Mais ações da lista > Exportar**) before uninstalling.

## Where the data lives

Piteco Lite keeps its data in the standard app-data folder of the system, under the app identifier `org.apeeducation.piteco.lite`.
It does not share that folder with any other app.
