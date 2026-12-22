# Security policy

English | [Português (resumo no fim)](#política-de-segurança-resumo-em-português)

## Reporting a vulnerability

**Please do not open a public issue for a security problem.** Report it privately with GitHub:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability** (GitHub private vulnerability reporting / Security Advisories).
3. Describe what you found, the version, the platform (Windows or Android), and the steps to reproduce it. Do not include real personal data.

The maintainer will read the report, answer in the private thread, and work with you on a fix and on when to disclose it. This is a
volunteer, free project: replies are best effort, but every report is read. If you prefer, you may ask for credit in the advisory.

## Supported versions

Only the **latest release** (the one at https://github.com/PedroLuis-Ape/piteco-lite/releases/latest) receives security fixes. The
app tells you when there is a new version.

| Version | Supported |
| --- | --- |
| Latest 1.x release | Yes |
| Older releases | No: update to the latest |

## What the app does and does not do with the network

- **No account, no cloud, no telemetry, no ads, no crash reports.** Cards, notes, favorites, progress and audio stay on the device.
- The **only** connection the app makes is the check for a new version on the official release channel,
  `https://github.com/PedroLuis-Ape/piteco-lite`, over HTTPS. It sends no card, no name, no device identifier and no statistics; only what any HTTP
  request carries (IP address and the client's user agent).
  - **Windows:** the Microsoft Store copy makes no connection at all; the Store updates it. A copy you build yourself uses the official Tauri updater,
    which reads `latest.json` from the latest release.
  - **Android:** the app asks the GitHub releases API (`api.github.com`) for the latest release, compares the version, and opens the official
    page in the browser. It never installs anything itself and does not hold the permission to install packages.
- The app's content security policy only allows the app's own content and `api.github.com`. The only external address the app can open in the
  system browser is the project's own GitHub pages.
- **Android permissions:** internet (for the version check) only; the app does not allow the system's automatic cloud backup.
- **Windows:** installs per user, with no administrator rights.
- The voice runs on the device. Text is never sent to a speech server.
- The importer and the prompt generator run locally. The generator only builds text; you paste it elsewhere yourself.

## Signing and update verification

- **Windows:** the package in the Microsoft Store is signed by Microsoft after its review, and Windows refuses a package that was changed. In copies
  outside the Store, updates are signed with minisign (Ed25519): the app contains only the **public** key and refuses any package whose signature does not match.
- **Android** installs only an APK signed with the same key and the same application ID as the installed app. This is enforced by the operating system.
- **There is no official Windows installer outside the Store.** A file that makes Windows SmartScreen show "unknown publisher" did not come from this
  project. See the [troubleshooting guide](docs/TROUBLESHOOTING.md).
- **The signing keys are never in this repository** and are never shared with contributors.

## Hashes and SBOM

Every release publishes:

- `SHA256SUMS.txt`: SHA-256 of the APK.
- A software bill of materials (CycloneDX) listing every component shipped in the package, with licences, checked against public vulnerability
  databases (OSV) before publishing.

Verify a download with `Get-FileHash <file> -Algorithm SHA256` (Windows) or `sha256sum <file>` and compare it with `SHA256SUMS.txt`.

## Scope

In scope: the app (Windows and Android), the importer and its file parsing, the update flow, the backup and restore, and the build scripts.
Out of scope: attacks that need physical control of an unlocked device or a malicious operating system, and third-party services
(report those to their owners). Findings in dependencies are welcome if you can show how they affect Piteco Lite.

---

## Política de segurança (resumo em português)

**Não abra uma issue pública para um problema de segurança.** Relate em particular pelo GitHub: aba **Security** do repositório, **Report a
vulnerability**. Descreva o que achou, a versão, a plataforma e os passos para reproduzir, sem dados pessoais reais.

Só a **versão mais recente** recebe correções de segurança. O app não tem conta, nuvem, telemetria nem anúncios; a única conexão é a procura por versão
nova no Android, no canal oficial (GitHub), em HTTPS, sem enviar conteúdo seu. No Windows, a Microsoft Store assina o pacote e atualiza o app; no Android, o sistema só aceita APK assinado com a mesma chave. As chaves de assinatura nunca estão no repositório. Cada
versão publica `SHA256SUMS.txt` e um SBOM. Não existe instalador oficial de Windows fora da loja: um arquivo que faça o SmartScreen avisar "editor
desconhecido" não veio deste projeto. Não desative proteções.
