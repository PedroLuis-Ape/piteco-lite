# Installation

[Português](pt-BR/INSTALL.md) | English

## Where to download

- **Windows:** only from the **Microsoft Store**. Coming soon: the link will be in the [README](../README.md#download) as soon as the Store approves the app.
- **Android:** only from the official release page, **https://github.com/PedroLuis-Ape/piteco-lite/releases/latest**

Do not download Piteco Lite from other sites, chats or file-sharing links. Nobody needs your antivirus switched off to install it.

## Windows 10 or 11 (64-bit)

1. Open **Piteco Lite** in the Microsoft Store and choose **Obter** (Get). The download is about 400 MB, because the voice is inside.
2. Open **Piteco Lite** from the Start menu.

No administrator password is needed. The Store checks and signs the app, so Windows shows no warning about an unknown publisher. The app works
without internet from the first run.

## Android 7.0 or newer

The APK is built for 64-bit ARM phones, which is almost every phone made in recent years.

1. Download `Piteco-Lite-<version>.apk` (about 420 MB) with the phone's browser.
2. Open the file. Android asks you to allow installing apps from this source (the browser or the file manager). Allow it **for this
   installation only** and turn it off afterwards in the Android settings.
3. Confirm the installation and open **Piteco Lite**.

### Check the file (Android)

Every release lists a `SHA256SUMS.txt` with the SHA-256 fingerprint of the APK. On a computer, before copying the file to the phone:

```powershell
Get-FileHash .\Piteco-Lite-1.1.0.apk -Algorithm SHA256
```

```bash
sha256sum Piteco-Lite-1.1.0.apk
```

The first command is for Windows; the second is for Linux and macOS. The fingerprint must be identical to the one in `SHA256SUMS.txt`. If it
differs even by one character, do not install: delete the file and download it again from the official page.

## Updating

**Do not uninstall first:** uninstalling deletes the app data (your cards, notes and progress).

- **Windows:** the Microsoft Store updates the app by itself.
- **Android:** the app tells you that a new version exists and opens the official page. Download the new APK and install it over the old
  one. Android accepts it only if it was signed with the same key, which protects you from fake copies.

Your cards, favorites, notes, progress and audio stay through an update.

## Uninstalling

Uninstalling removes the app **and its data on that device**. On Windows, make a backup first (**Ajustes > Cópia de segurança**), or export
your lists. On Android there is no backup yet, so export your lists (**Mais ações da lista > Exportar**) before uninstalling.

## Where the data lives

Piteco Lite keeps its data in the standard app-data folder of the system, under the app identifier `org.apeeducation.piteco.lite`. In the
Microsoft Store copy, Windows keeps that folder inside the app's own package and removes it when the app is uninstalled.
It does not share that folder with any other app.
