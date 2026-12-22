# Compilar do código-fonte

Português | [English](../BUILDING.md)

Para desenvolvedores. Se você só quer usar o app, baixe na [página de versões](https://github.com/PedroLuis-Ape/piteco-lite/releases/latest).

O Piteco Lite é um aplicativo **Tauri 2** com frontend **React + TypeScript + Vite** e backend em Rust, para Windows e Android.

## Pré-requisitos

| Ferramenta | Para quê | Observações |
| --- | --- | --- |
| Node.js 20 ou mais novo, com npm | tudo | A CLI do Tauri vem do npm (`@tauri-apps/cli`), então não há nada para instalar globalmente. |
| Rust (stable) | tudo | Instale com o rustup. Para o APK, adicione o alvo Android: `rustup target add aarch64-linux-android`. |
| Ferramentas de build do Windows | build para Windows | Visual Studio Build Tools com a carga C++, e o WebView2 (presente no Windows 10/11). |
| Android SDK e NDK, JDK 21 | só o APK | Defina `ANDROID_HOME` / `ANDROID_SDK_ROOT`, `NDK_HOME` e `JAVA_HOME`. O APK é feito para `aarch64` (arm64-v8a). API mínima do Android: 24. |
| Os arquivos do modelo Supertonic 3 | voz | Veja abaixo. Não estão no repositório. |

## Obter o código e rodar

```bash
npm ci
npm run tauri:dev:lite
```

`npm run tauri:dev:lite` executa `node scripts/lite/tauri-lite.mjs dev`: inicia o frontend do Lite (`PITECO_EDITION=lite`) e o app em Rust em modo de
desenvolvimento. Sem o modelo de voz, o app abre, mas informa que a voz está indisponível.

Só o frontend, num navegador (sem os recursos nativos): `npm run dev:lite`.

## O modelo de voz (Supertonic 3)

Os pesos do modelo **não** estão no Git, e têm licença própria (BigScience OpenRAIL-M, veja
[THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)). Baixe a revisão fixada:

- Repositório: `supertone-oss-archive/supertonic-3` no Hugging Face (`https://huggingface.co/supertone-oss-archive/supertonic-3`)
- Revisão: `aafc6e32416a594460b32413efc49d7fe4ce6d46`

Coloque os arquivos numa pasta com esta estrutura:

```text
supertonic-3/
  onnx/{duration_predictor,text_encoder,tts,unicode_indexer,vector_estimator,vocoder}.*
  voice_styles/M1.json .. M5.json, F1.json .. F5.json
```

Depois aponte o build para ela antes de rodar ou compilar:

```powershell
$env:PITECO_TTS_MODEL_DIR = "C:\caminho\para\supertonic-3"
$env:PITECO_TTS_REQUIRED = "1"   # o build falha se o modelo estiver ausente
```

O build coloca o modelo nos recursos do app. Confira os arquivos com a revisão acima antes de usá-los.

## Testes

```bash
npx vitest run src/editions
npx tsc --noEmit -p tsconfig.app.json
```

`src/editions/lite/help/docsExamples.test.ts` confere todos os exemplos `import-valid` / `import-invalid` da documentação com o importador real.

## Build de versão (Windows)

```powershell
$env:PITECO_LITE_UPDATER_PUBKEY_FILE = "C:\caminho\para\piteco-lite-updater.key.pub"
node scripts/lite/tauri-lite.mjs build
```

`PITECO_LITE_UPDATER_PUBKEY_FILE` indica a chave minisign **pública** (`.pub`, gerada por `tauri signer generate`) em que o app compilado confia para conferir
as atualizações. Sem ela o build do Windows para, porque um atualizador sem chave não consegue iniciar. O instalador é NSIS, por usuário.

### Pacote da Microsoft Store

`node scripts/lite/build-store-package.mjs --exe-dir <target>\release --out <pasta nova> --identity <arquivo.json>` empacota o mesmo programa em MSIX. O
arquivo de identidade tem `name`, `publisher` e `publisherDisplayName`, como aparecem no Partner Center. Precisa do Windows SDK. O pacote sai sem
assinatura, porque quem assina é a loja. Dentro de um pacote, o app não carrega o atualizador próprio (`src-tauri/src/lite_channel.rs`).

## Build de versão (Android)

```bash
node scripts/lite/tauri-lite.mjs android build --apk --target aarch64
```

A saída é um APK **sem assinatura**. Assine com o `apksigner` e a sua própria keystore. O repositório traz scripts auxiliares em
`scripts/lite/` (`build-android-lite.ps1`, `sign-android-lite.ps1`) que usam pastas do mantenedor: leia e adapte os
caminhos. O Android só aceita atualizações de APKs assinados com a mesma chave, então guarde bem a sua keystore.

## Binários oficiais e seus próprios builds

- Os instaladores e APKs oficiais são assinados com as **chaves do mantenedor, que nunca estão neste repositório** e nunca são dadas a
  colaboradores. Um build que você mesmo fizer é assinado com a **sua** chave. Funciona, mas é outro app para o atualizador: ele não recebe as
  atualizações oficiais, e o app oficial não se instala por cima dele (nem o contrário) no Android.
- Para publicar o seu próprio fork, gere o seu par de chaves do atualizador e a sua keystore Android, e aponte `PITECO_LITE_UPDATER_PUBKEY_FILE` para a
  sua chave pública. Troque o endereço do canal de atualização em `src/editions/lite/update/liteUpdate.ts` e o endpoint do atualizador em `src-tauri/tauri.lite.conf.json`.
  Escolha também outro nome ou identificador de app, para ninguém confundir o seu build com o oficial.

## Notas de reprodutibilidade

- Use `npm ci` (não `npm install`) para que as versões venham do `package-lock.json`. O `Cargo.lock` fixa os crates Rust.
- Mantenha o modelo na revisão fixada.
- O build remove do binário os caminhos da máquina de build (`--remap-path-prefix`), então o pacote não vaza as suas pastas.
- Instaladores idênticos bit a bit não são garantidos (compiladores e datas diferem). Compare a lista de dependências: cada versão publica um SBOM
  (CycloneDX) com todos os componentes.
- Cada versão é publicada com `SHA256SUMS.txt`, `latest.json` e o SBOM.
