# Instalação

Português | [English](../INSTALL.md)

## Onde baixar

- **Windows:** só pela **Microsoft Store**. Em breve: o link entra no [README](../../README.pt-BR.md#baixar) assim que a loja aprovar o app.
- **Android:** só pela página oficial de versões, **https://github.com/PedroLuis-Ape/piteco-lite/releases/latest**

Não baixe o Piteco Lite de outros sites, conversas ou links de compartilhamento. Ninguém precisa que você desligue o antivírus para instalá-lo.

## Windows 10 ou 11 (64 bits)

1. Abra o **Piteco Lite** na Microsoft Store e toque em **Obter**. O download tem cerca de 400 MB, porque a voz vai dentro.
2. Abra o **Piteco Lite** pelo menu Iniciar.

Não precisa de senha de administrador. A loja confere e assina o app, então o Windows não mostra aviso de editor desconhecido. O app funciona sem
internet desde a primeira vez.

## Android 7.0 ou mais novo

O APK é feito para celulares ARM de 64 bits, que é quase todo celular fabricado nos últimos anos.

1. Baixe `Piteco-Lite-<versão>.apk` (cerca de 420 MB) pelo navegador do celular.
2. Abra o arquivo. O Android pede para permitir a instalação de apps desta origem (o navegador ou o gerenciador de arquivos). Permita **só
   para esta instalação** e desligue depois, nos ajustes do Android.
3. Confirme a instalação e abra o **Piteco Lite**.

### Conferir o arquivo (Android)

Cada versão publicada traz um `SHA256SUMS.txt` com a impressão digital SHA-256 do APK. No computador, antes de copiar o arquivo para o celular:

```powershell
Get-FileHash .\Piteco-Lite-1.1.0.apk -Algorithm SHA256
```

```bash
sha256sum Piteco-Lite-1.1.0.apk
```

O primeiro comando é do Windows; o segundo, de Linux e macOS. A impressão digital tem de ser idêntica à do `SHA256SUMS.txt`. Se diferir em um único
caractere, não instale: apague o arquivo e baixe de novo pela página oficial.

## Atualizando

**Não desinstale antes:** desinstalar apaga os dados do app (seus cards, anotações e progresso).

- **Windows:** a Microsoft Store atualiza o app sozinha.
- **Android:** o app avisa que existe versão nova e abre a página oficial. Baixe o APK novo e instale por cima do antigo. O Android só aceita se
  ele tiver sido assinado com a mesma chave, o que protege você de cópias falsas.

Seus cards, favoritos, anotações, progresso e áudios continuam depois de uma atualização.

## Desinstalando

Desinstalar remove o app **e os dados dele naquele aparelho**. No Windows, faça uma cópia de segurança antes (**Ajustes > Cópia de segurança**) ou exporte
suas listas. No Android ainda não há cópia de segurança, então exporte suas listas (**Mais ações da lista > Exportar**) antes de desinstalar.

## Onde ficam os dados

O Piteco Lite guarda os dados na pasta padrão de dados de aplicativos do sistema, com o identificador `org.apeeducation.piteco.lite`. Na cópia da
Microsoft Store, o Windows guarda essa pasta dentro do pacote do próprio app e a remove quando o app é desinstalado.
Ele não divide essa pasta com nenhum outro app.
