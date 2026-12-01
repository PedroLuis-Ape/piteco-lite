# Instalação

Português | [English](../INSTALL.md)

## Onde baixar

Somente pela página oficial de versões:

**https://github.com/PedroLuis-Ape/piteco-lite/releases/latest**

Não baixe o Piteco Lite de outros sites, conversas ou links de compartilhamento. Ninguém precisa que você desligue o antivírus para instalá-lo.

## Conferir o arquivo (recomendado)

Cada versão publicada traz um `SHA256SUMS.txt`. Cada linha tem a impressão digital SHA-256 de um arquivo.

**Windows (PowerShell):**

```powershell
Get-FileHash .\Piteco-Lite_1.0.0_x64-setup.exe -Algorithm SHA256
```

**Android (no computador, antes de copiar o arquivo para o celular), Linux e macOS:**

```bash
sha256sum Piteco-Lite-1.0.0.apk
```

A impressão digital tem de ser idêntica à do `SHA256SUMS.txt`. Se diferir em um único caractere, não instale: apague o arquivo e
baixe de novo pela página oficial.

## Windows 10 ou 11 (64 bits)

1. Baixe `Piteco-Lite_<versão>_x64-setup.exe` (cerca de 400 MB, porque a voz vai dentro).
2. Abra o arquivo. O instalador instala só para o seu usuário e não pede senha de administrador.
3. Se o Windows mostrar um aviso de editor desconhecido, leia [Solução de problemas](TROUBLESHOOTING.md#o-windows-diz-que-o-editor-é-desconhecido-smartscreen).
   Isso não quer dizer que você precise desligar alguma coisa.
4. Abra o **Piteco Lite** pelo menu Iniciar.

O app funciona sem internet desde a primeira vez.

## Android 7.0 ou mais novo

O APK é feito para celulares ARM de 64 bits, que é quase todo celular fabricado nos últimos anos.

1. Baixe `Piteco-Lite-<versão>.apk` (cerca de 420 MB) pelo navegador do celular.
2. Abra o arquivo. O Android pede para permitir a instalação de apps desta origem (o navegador ou o gerenciador de arquivos). Permita **só
   para esta instalação** e desligue depois, nos ajustes do Android.
3. Confirme a instalação e abra o **Piteco Lite**.

## Atualizando

Instale as versões novas **por cima** da antiga. **Não desinstale antes:** desinstalar apaga os dados do app (seus cards, anotações e progresso).

- **Windows:** quando há versão nova, o app avisa. Em **Ajustes > Atualizações**, toque em **Atualizar agora**. O app baixa a atualização só do
  canal oficial e só instala se a assinatura digital conferir. O app fecha e abre de novo sozinho. Você também pode tocar em
  **Procurar atualização** quando quiser. O app procura sozinho no máximo a cada 12 horas, em segundo plano e em silêncio.
- **Android:** o app avisa que existe versão nova e abre a página oficial. Baixe o APK novo e instale por cima do antigo. O Android só aceita se
  ele tiver sido assinado com a mesma chave, o que protege você de cópias falsas.

Seus cards, favoritos, anotações, progresso e áudios continuam depois de uma atualização.

## Desinstalando

Desinstalar remove o app **e os dados dele naquele aparelho**. No Windows, faça uma cópia de segurança antes (**Ajustes > Cópia de segurança**) ou exporte
suas listas. No Android não há cópia de segurança na versão 1.0.0, então exporte suas listas (**Mais ações da lista > Exportar**) antes de desinstalar.

## Onde ficam os dados

O Piteco Lite guarda os dados na pasta padrão de dados de aplicativos do sistema, com o identificador `org.apeeducation.piteco.lite`.
Ele não divide essa pasta com nenhum outro app.
