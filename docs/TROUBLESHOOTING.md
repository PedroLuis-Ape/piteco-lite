# Troubleshooting

[Português](pt-BR/TROUBLESHOOTING.md) | English

The app's messages are in Portuguese. They are quoted here with their meaning.

**One rule for everything below: never turn off your antivirus, Windows Defender, SmartScreen or any other protection to use
Piteco Lite.** Nothing in this project asks you to. If a guide, a video or a person tells you to, do not follow it.

## Windows says the publisher is unknown (SmartScreen)

When you open the installer, Windows may show **"O Windows protegeu o computador"** and an "unknown publisher".

**Why it happens.** Windows trusts installers that carry a digital certificate from a paid certificate authority ("code signing"),
or that many people have already installed. Piteco Lite is a free project, and its installer does not have that paid certificate.
So Windows has no reputation to show, and displays the warning. It is a warning about reputation, not a finding that the file is
harmful. Updates inside the app are separate: they are checked with a different digital signature, which the app verifies itself.

**What to do.**

1. Be sure the file came from **https://github.com/PedroLuis-Ape/piteco-lite/releases/latest**.
2. Compare its SHA-256 with `SHA256SUMS.txt` (see [Installation](INSTALL.md#check-the-file-recommended)).
3. If they match and you trust the source, you decide whether to continue. The warning window has a **Mais informações** link that shows
   the file name; the decision to run it is yours. If they do not match, delete the file.

You never need to disable any protection. If your antivirus flags the installer, do not add exceptions on someone's advice: report it
as a false positive to the antivirus vendor, and tell the project in an [issue](https://github.com/PedroLuis-Ape/piteco-lite/issues).

## The update was refused or did not finish

| Message in the app | Meaning | What to do |
| --- | --- | --- |
| `A atualização foi recusada porque a assinatura não confere. Nada foi instalado. Baixe só pelo link oficial do Piteco Lite.` | The downloaded package was not signed with the project's key (altered, damaged or from another origin). Nothing was installed. | Download only from the official page and install by hand. If it happens again with a file from the official page, open an issue. |
| `A atualização não terminou (internet, espaço em disco ou cancelamento). Nada foi alterado: a versão atual continua instalada. Tente de novo mais tarde.` | The download was cut, the disk is full, or it was cancelled. | Free some space, check the connection, try again. The version you have keeps working. |
| `Não deu para procurar atualizações agora. Confira a internet e tente de novo. O app continua funcionando normalmente.` | The check for a new version had no answer (no internet, or the page was unreachable). | Try later. Studying is not affected. |
| `Abra no navegador: https://github.com/PedroLuis-Ape/piteco-lite/releases/latest` | The app could not open your browser by itself. | Copy that address into your browser. |

The Windows update is about 400 MB, because the whole package, voice included, is downloaded each time.

## Android: installing over the old version

- Install the new APK **on top**. Do not uninstall first, because that deletes your cards and there is no backup on Android in
  version 1.0.0.
- If Android says the app was not installed or conflicts with an existing package, the APK was signed with a different key than the one
  installed (for example a test copy, or an APK from another source). Android blocks this on purpose to protect you. Download the
  APK from the official page. If you must uninstall to proceed, first export your lists (**Mais ações da lista > Exportar**) and copy
  the text somewhere safe.
- If the file does not open, allow installing from the browser or file manager **for this installation**, then try again.
- Not enough space: the APK is about 420 MB and needs room to install on top of the old version.

## Importing does not work as expected

See the [import format](IMPORT_FORMAT.md). The most common causes:

- **"Não achei a barra com espaço dos dois lados..."**: the line has no ` / `, or the slash has no spaces, or a hyphen was used.
- **"Mais de uma barra com espaços: deixe só uma."**: two ` / ` in one line. Rephrase.
- **All cards ended up reversed**: use **Inverter lados** in the importer, or **Inverter conteúdo dos cards** on the list.
- **The first line disappeared**: it was taken for a header (`Inglês / Português` and similar).
- **Fewer cards than expected**: repeated cards are skipped by default (see the counters in the preview).
- **A message about the list's languages**: you chose languages different from the ones of an existing list. Confirm only if you want to change them.
- **Something went wrong in the middle**: the cards already saved stay. Tap **Tentar de novo**; only the missing ones are saved.

## The voice

- **"Preparando a voz neural… você pode continuar estudando."**: the audio of the card is being generated. Wait a few seconds or keep studying.
- **The wrong language is read**: the list's front/back languages are wrong. Fix them in **Mais ações da lista > Configurações A/B**.
- **"o motor de voz não carregou; reinicie o app"**: close the app completely and open it again.
- **No sound at all**: check the device volume, then the speaker button; in **Ajustes > Som dos jogos** check the effects volume. Automatic
  sound is configured in **Ajustes > Voz > Som ao trocar de card**.
- **Chinese cards have no audio**: the voice model does not include Chinese.

See the [audio guide](AUDIO_GUIDE.md).

## Backup and restore (Windows)

| Message | Meaning |
| --- | --- |
| `Este arquivo não é uma cópia de segurança do Piteco Lite.` | The chosen file is not a Piteco Lite backup. |
| `Esta cópia não é do Piteco Lite (talvez seja de outro aplicativo). Nada foi alterado.` | The file belongs to another app. |
| `A cópia de segurança está danificada (falhou na verificação de integridade). Nada foi alterado.` | The file is corrupted. Use another copy. |
| `Esta cópia foi feita por uma versão mais nova do Piteco Lite. Atualize o app e tente de novo.` | The backup comes from a newer version. Update the app first. |
| `Escolha uma cópia salva fora da pasta do app.` | Copy the backup file to another folder (a pen drive, for example) and choose it there. |
| `Restaurar no celular ainda não está disponível.` | Android cannot restore backups in version 1.0.0. |

Restoring never deletes your current library: it is moved to a `backups` folder inside the app's data folder, under a name that begins with
`antes-de-restaurar-`.

## The app opens a blank screen or closes

1. Close it completely and open it again.
2. Make sure your device meets the requirements (Windows 10 or 11 64-bit; Android 7.0+ 64-bit ARM).
3. If it keeps happening, open an [issue](https://github.com/PedroLuis-Ape/piteco-lite/issues) with your system version and what you did
   just before. Do not paste private card content you do not want to share.
