# Solução de problemas

Português | [English](../TROUBLESHOOTING.md)

As mensagens do app são em português e aparecem aqui como o app as mostra.

**Uma regra para tudo abaixo: nunca desative o antivírus, o Windows Defender, o SmartScreen ou qualquer outra proteção para usar o
Piteco Lite.** Nada neste projeto pede isso. Se um guia, um vídeo ou uma pessoa pedir, não faça.

## O Windows diz que o editor é desconhecido (SmartScreen)

O app para Windows vem só da **Microsoft Store**, que confere e assina o pacote, então esse aviso não deve aparecer. Se você vir **"O Windows protegeu
o computador"** ao abrir um arquivo chamado Piteco Lite, esse arquivo não veio da loja.

**O que fazer.** Não abra. Apague o arquivo e instale o app pela Microsoft Store.

Você nunca precisa desativar proteção nenhuma. Se o seu antivírus marcar o app instalado pela loja, não crie exceções por conselho de ninguém: avise o
projeto numa [issue](https://github.com/PedroLuis-Ape/piteco-lite/issues).

## A atualização foi recusada ou não terminou

No Windows, quem atualiza é a Microsoft Store: abra a loja, entre em **Biblioteca** e atualize por lá. As mensagens abaixo aparecem no Android e em
cópias que você mesmo compila.

| Mensagem no app | Significado | O que fazer |
| --- | --- | --- |
| `A atualização foi recusada porque a assinatura não confere. Nada foi instalado. Baixe só pelo link oficial do Piteco Lite.` | O pacote baixado não foi assinado com a chave do projeto (alterado, danificado ou de outra origem). Nada foi instalado. | Baixe só pela página oficial e instale à mão. Se acontecer de novo com um arquivo da página oficial, abra uma issue. |
| `A atualização não terminou (internet, espaço em disco ou cancelamento). Nada foi alterado: a versão atual continua instalada. Tente de novo mais tarde.` | O download foi cortado, o disco está cheio ou foi cancelado. | Libere espaço, confira a conexão e tente de novo. A versão que você tem continua funcionando. |
| `Não deu para procurar atualizações agora. Confira a internet e tente de novo. O app continua funcionando normalmente.` | A procura por versão nova não teve resposta (sem internet ou página inacessível). | Tente mais tarde. O estudo não é afetado. |
| `Abra no navegador: https://github.com/PedroLuis-Ape/piteco-lite/releases/latest` | O app não conseguiu abrir o navegador sozinho. | Copie esse endereço para o navegador. |

## Android: instalar por cima da versão antiga

- Instale o APK novo **por cima**. Não desinstale antes, porque isso apaga seus cards e ainda não há cópia de
  segurança no Android.
- Se o Android disser que o app não foi instalado ou que há conflito com um pacote existente, o APK foi assinado com uma chave diferente da do
  instalado (por exemplo uma cópia de teste, ou um APK de outra origem). O Android bloqueia isso de propósito para proteger você. Baixe o
  APK pela página oficial. Se precisar desinstalar para seguir, antes exporte suas listas (**Mais ações da lista > Exportar**) e copie o
  texto para um lugar seguro.
- Se o arquivo não abrir, permita a instalação pelo navegador ou gerenciador de arquivos **para esta instalação** e tente de novo.
- Sem espaço: o APK tem cerca de 420 MB e precisa de espaço para instalar por cima da versão antiga.

## A importação não funciona como esperado

Veja o [formato de importação](IMPORT_FORMAT.md). As causas mais comuns:

- **"Não achei a barra com espaço dos dois lados..."**: a linha não tem ` / `, ou a barra está sem espaços, ou foi usado um hífen.
- **"Mais de uma barra com espaços: deixe só uma."**: duas ` / ` na mesma linha. Reescreva.
- **Todos os cards ficaram invertidos**: use **Inverter lados** no importador, ou **Inverter conteúdo dos cards** na lista.
- **A primeira linha sumiu**: ela foi tomada por cabeçalho (`Inglês / Português` e parecidos).
- **Menos cards do que o esperado**: repetidos são pulados por padrão (veja os contadores na prévia).
- **Aviso sobre os idiomas da lista**: você escolheu idiomas diferentes dos de uma lista existente. Confirme só se quiser mudá-los.
- **Deu erro no meio**: os cards já salvos ficam. Toque em **Tentar de novo**; só os que faltam são salvos.

## A voz

- **"Preparando a voz neural… você pode continuar estudando."**: o áudio do card está sendo gerado. Espere alguns segundos ou continue estudando.
- **O idioma errado é lido**: os idiomas da frente/verso da lista estão errados. Corrija em **Mais ações da lista > Configurações da lista**.
- **"o motor de voz não carregou; reinicie o app"**: feche o app por completo e abra de novo.
- **Sem som nenhum**: confira o volume do aparelho e o botão do alto-falante; em **Ajustes > Som dos jogos** confira o volume dos efeitos. O som
  automático é configurado em **Ajustes > Voz > Som ao trocar de card**.
- **Cards em chinês sem áudio**: o modelo de voz não inclui chinês.

Veja o [guia de áudio](AUDIO_GUIDE.md).

## Cópia de segurança e restauração (Windows)

| Mensagem | Significado |
| --- | --- |
| `Este arquivo não é uma cópia de segurança do Piteco Lite.` | O arquivo escolhido não é uma cópia do Piteco Lite. |
| `Esta cópia não é do Piteco Lite (talvez seja de outro aplicativo). Nada foi alterado.` | O arquivo pertence a outro aplicativo. |
| `A cópia de segurança está danificada (falhou na verificação de integridade). Nada foi alterado.` | O arquivo está corrompido. Use outra cópia. |
| `Esta cópia foi feita por uma versão mais nova do Piteco Lite. Atualize o app e tente de novo.` | A cópia vem de uma versão mais nova. Atualize o app primeiro. |
| `Escolha uma cópia salva fora da pasta do app.` | Copie o arquivo de cópia para outra pasta (um pen drive, por exemplo) e escolha-o lá. |
| `Restaurar no celular ainda não está disponível.` | O Android ainda não restaura cópias. |

Restaurar nunca apaga a sua biblioteca atual: ela é movida para uma pasta `backups` dentro da pasta de dados do app, com um nome que começa com
`antes-de-restaurar-`.

## O app abre em branco ou fecha

1. Feche por completo e abra de novo.
2. Confira se o aparelho atende aos requisitos (Windows 10 ou 11 de 64 bits; Android 7.0+ ARM de 64 bits).
3. Se continuar, abra uma [issue](https://github.com/PedroLuis-Ape/piteco-lite/issues) com a versão do seu sistema e o que você fez
   logo antes. Não cole conteúdo particular de cards que você não queira compartilhar.
