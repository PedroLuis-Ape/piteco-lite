# Formato de importação

Português | [English](../IMPORT_FORMAT.md)

Esta página é o contrato exato do importador do Piteco Lite (tela **Importar**). Tudo o que está aqui é conferido pelos testes
automáticos do projeto, e cada exemplo marcado como "válido" ou "inválido" passa pelo importador de verdade.

## Em resumo

Escreva **um flashcard por linha**, com a frente e o verso separados por uma barra **com um espaço de cada lado**:

<!-- expect
Good morning | Bom dia
Apple | Maçã
I used to live here | Eu costumava morar aqui
-->
```text import-valid
Good morning / Bom dia
Apple / Maçã
I used to live here / Eu costumava morar aqui
```

- O texto **antes** da barra vira a **frente** (lado A). O texto **depois** vira o **verso** (lado B).
- Para o contrário, toque em **Inverter lados** antes de importar. O texto não muda.
- Nada é salvo até você conferir a prévia e confirmar.

## Regras das linhas

| Regra | O que acontece |
| --- | --- |
| Uma linha = um card | Linhas em branco são ignoradas e não contam. |
| O separador é ` / ` | Barra com espaço (ou tabulação) **dos dois lados**. Exatamente uma por linha. |
| Barra sem espaços | Faz parte do texto (`he/she`, `and/or`, um endereço de site). Nunca divide a linha. |
| Duas ou mais ` / ` na linha | A linha é recusada. O importador nunca adivinha onde dividir. Reescreva o texto. |
| Um lado faltando | A linha é recusada (`hello /`, `/ olá`). |
| Espaços nas pontas de cada lado | São removidos. |
| Tamanho máximo | **5.000 caracteres por lado**. |
| Codificação do arquivo | UTF-8. Marca de ordem de bytes no começo e quebras de linha do Windows são tratadas. |
| Tamanho máximo do arquivo | **20 MB** por arquivo. |

### Barras dentro do conteúdo

<!-- expect
he/she | ele/ela
and/or | e/ou
https://example.com | site de exemplo
-->
```text import-valid
he/she / ele/ela
and/or / e/ou
https://example.com / site de exemplo
```

Se o próprio texto precisa de uma barra com espaços, como "preto / branco", reescreva ("preto e branco").

### O que o importador limpa por você

Respostas de IA costumam trazer enfeites. Isto é removido antes de a linha ser lida:

- número no começo (`1.` ou `1)`, até quatro dígitos) ou marcador (`-`, `•`, `*`) seguido de espaço;
- marcas de **negrito** (`**texto**`);
- linhas que são só uma cerca de código (três crases), que algumas IAs colocam em volta da resposta.

<!-- expect
Apple | Maçã
Good morning | Bom dia
Hello | Olá
-->
```text import-valid
1. Apple / Maçã
- Good morning / Bom dia
**Hello** / Olá
```

Por isso, um card cujo texto começa de verdade com número e ponto (`3. algo`) ou com traço e espaço perde esse começo.
Coloque outra palavra antes, ou corrija o card depois de importar.

### Outros separadores de arquivos antigos

Se a linha **não** tem ` / `, estes separadores são aceitos, mas só quando aparecem **uma única vez** na linha:
uma tabulação, ` | `, ` => `, ` — ` (travessão) e ` – ` (meia-risca, com espaços em volta). Um hífen simples **não** é separador.

<!-- expect
Apple | Maçã
Good morning | Bom dia
Thank you | Obrigado
Yes | Sim
-->
```text import-valid
Apple | Maçã
Good morning => Bom dia
Thank you — Obrigado
Yes – Sim
```

### Linha de cabeçalho

Se a **primeira linha** é um cabeçalho, ela não conta como card. Cabeçalho é uma linha em que os dois lados são nomes de papel
(`Frente / Verso`, `Front / Back`, `Termo`, `Palavra`, `Tradução`, `Question / Answer` e parecidos) ou nomes de idioma
(`Inglês / Português`, `English / Portuguese`). Os idiomas citados viram sugestão para a lista.
Um card de verdade cujos dois lados sejam nomes de idioma seria tomado por cabeçalho.

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid
Inglês / Português
Good morning / Bom dia
Apple / Maçã
```

## Linhas que o importador recusa

Uma linha recusada nunca some em silêncio. Ela aparece em **Linhas para corrigir**, com o número da linha. Você corrige o texto
ali mesmo ou remove a linha. O que continuar errado não é importado. As mensagens do app (em português) são exatamente estas:

<!-- errors
Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.
Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.
Mais de uma barra com espaços: deixe só uma.
Falta o texto de um dos lados da barra.
Falta o texto de um dos lados da barra.
-->
```text import-invalid
Good morning
Good morning/Bom dia
Good morning / Bom dia / Hello
Good morning /
/ Bom dia
```

| Mensagem no app | Significado |
| --- | --- |
| `Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.` | Não há separador: a linha não tem ` / ` (ou a barra está sem espaços, ou foi usado um hífen). |
| `Mais de uma barra com espaços: deixe só uma.` | Duas ou mais ` / ` na mesma linha. |
| `Falta o texto de um dos lados da barra.` | A frente ou o verso está vazio. |
| `Texto muito longo (mais de 5000 letras).` | Um dos lados passa de 5.000 caracteres. |
| `Mais de uma tabulação: deixe só uma, entre a frente e o verso.` | Duas ou mais tabulações numa linha separada por tabulação. |
| `Mais de um "\|": deixe só um separador por linha.` | O mesmo separador antigo (aqui `\|`; também `=>`, `—`, `–`) aparece duas vezes. |
| `Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.` | Uma aspa de CSV foi aberta e nunca fechada. |
| `Este arquivo JSON não é uma exportação do Piteco.` | Um `.json` que não é exportação do Piteco. |
| `Este arquivo é grande demais. Use um arquivo de até 20 MB.` | O arquivo passa de 20 MB. |
| `Não consegui ler este arquivo.` | O arquivo não pôde ser lido. |

Outro caso recusado: separador antigo usado duas vezes.

<!-- errors
Mais de um "|": deixe só um separador por linha.
-->
```text import-invalid
Apple | Maçã | Fruit
```

## Arquivos: CSV, TSV, TXT

Em **Importar**, toque em **Escolher arquivo**. Aceitos: `.csv`, `.tsv`, `.txt` e `.json`. O texto do arquivo aparece na caixa,
então você ainda pode editar antes da prévia.

### CSV e TSV

- O delimitador é detectado pela primeira linha: vírgula, ponto e vírgula ou tabulação. Um arquivo `.tsv` é sempre separado por tabulação.
- Use aspas nas células que contêm o delimitador, uma quebra de linha ou aspas. Aspas dentro de aspas são dobradas (`""`).
- A primeira coluna é a frente e a segunda é o verso. Colunas extras são ignoradas, com um aviso.
- A primeira linha é cabeçalho quando nomeia os papéis (`Frente`, `Front`, `Termo`, `Term`, `Pergunta`, `Question`, `Palavra`,
  `Word`, `Original`, `Source`, `Lado A`, `Side A` para a frente; `Verso`, `Back`, `Tradução`, `Translation`, `Resposta`,
  `Answer`, `Significado`, `Target`, `Lado B`, `Side B` para o verso) ou tem dois nomes de idioma.
  Com cabeçalho, a ordem das colunas é livre, e colunas com outros nomes são ignoradas.
- Colunas opcionais que o importador entende como sugestão: idioma da frente (`Front language`, `Lang A`,
  `Idioma frente`, `Source language`), idioma do verso (`Back language`, `Lang B`, `Idioma verso`, `Target language`) e
  nome da lista (`List name`, `Lista`, `List`).
- Um arquivo `.csv` cujas linhas são na verdade `frente / verso` é lido como linhas comuns, então vírgulas no texto não atrapalham.

<!-- expect
Good morning | Bom dia
Hello, world | Olá, mundo
He said "hi" | Ele disse "oi"
-->
```text import-valid kind=csv
Front,Back
Good morning,Bom dia
"Hello, world","Olá, mundo"
"He said ""hi""","Ele disse ""oi"""
```

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid kind=csv
Frente;Verso
Good morning;Bom dia
Apple;Maçã
```

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid kind=csv
Inglês,Português
Good morning,Bom dia
Apple,Maçã
```

Colunas em outra ordem, mais uma coluna que o Lite não usa (ela é ignorada e citada num aviso):

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid kind=csv
Back,Notes,Front
Bom dia,greeting,Good morning
Maçã,fruit,Apple
```

Uma aspa não fechada é apontada na linha em que foi aberta:

<!-- errors
Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.
-->
```text import-invalid kind=csv
"Good morning,Bom dia
```

### Arquivos exportados do Piteco

O importador também lê arquivos que o próprio Piteco exportou (o arquivo **Exportar** da biblioteca em JSON, a exportação em texto
com títulos `=== PASTA: ... ===` e `--- LISTA: ... ---`, e o JSON de super-importação do Piteco completo). Ele guarda só os textos
da frente e do verso e os idiomas da lista. Dicas, imagens, glossários, camadas e outros campos avançados não existem no Lite:
são listados num aviso e pulados, e o arquivo original nunca é alterado. Várias listas no mesmo arquivo entram todas na única
lista que você escolher.

## Para onde vão os cards

1. **Para onde vão os flashcards?** Escolha uma lista existente ou crie uma nova (nome + pasta). Sem pasta escolhida, a lista nova
   vai para a pasta **Minhas listas (padrão)**. Você também pode digitar o nome de uma pasta nova.
2. **Idiomas e lados.** Escolha o idioma da frente e o do verso. O padrão é inglês na frente e português no verso. Os idiomas
   aceitos são inglês, português, espanhol, francês, alemão, italiano, japonês, chinês, coreano, russo, árabe, hindi, búlgaro,
   tcheco, dinamarquês, grego, estoniano, finlandês, croata, húngaro, indonésio, lituano, letão, holandês, polonês, romeno,
   eslovaco, esloveno, sueco, turco, ucraniano e vietnamita.
   - Se uma lista existente já tem outros idiomas, o app avisa (**Você escolheu idiomas diferentes dos da lista**) e só muda a
     lista depois que você marca **Sim, mudar os idiomas desta lista**. A voz dos cards acompanha os idiomas, então uma escolha
     errada faria a voz errada ler os cards.
   - Se os dois lados estão no mesmo idioma, o app pede para você confirmar que é isso mesmo.
3. **Cole ou escolha um arquivo.** Cole as linhas ou escolha um arquivo. Dá para chegar ao importador com a lista já escolhida
   pela tela da lista: **Mais ações da lista > Importar para esta lista**.
4. **Confira antes de importar.** Quatro contadores: *prontos*, *com problema*, *repetidos* e *vão entrar*, depois as linhas
   para corrigir e a prévia dos cards.

## Repetidos

Dois cards são iguais quando a frente e o verso coincidem depois de tirar espaços das pontas, juntar espaços repetidos e ignorar
maiúsculas e minúsculas. A comparação é feita **depois** de os lados serem colocados (então **Inverter lados** importa), contra
as linhas anteriores do que você colou e contra os cards que já estão na lista.

- Os repetidos são pulados por padrão. Desmarque **Pular os repetidos** para importá-los mesmo assim.
- Um card cuja **frente** já existe com um **verso diferente** não é repetido: você pode querer os dois sentidos.

## O que é salvo, e como

- Os cards são gravados em lotes de **250**, cada lote numa transação do banco, com uma barra de progresso.
- Se algo falhar no meio, os lotes já salvos ficam, e o app avisa: *"Algo deu errado. N flashcard(s) já foram salvos e não serão
  repetidos. Toque em "Tentar de novo" para salvar o resto."* **Tentar de novo** salva só o que falta, sem criar repetidos.
- No fim aparece o relatório: importados, pulados por repetição, não importados (linhas recusadas ou removidas), e os botões
  **Ver a lista** e **Importar mais**.

## Tirar os cards de novo

Numa lista, **Mais ações da lista > Exportar** mostra os cards como linhas `frente / verso` (quebras de linha dentro de um card
viram espaços). Esse texto pode ser colado no **Importar** de novo. Na **Biblioteca**, **Exportar** numa pasta gera arquivos com
os textos dos cards e os idiomas. Essas exportações não levam progresso, favoritos nem anotações: para isso use a
**Cópia de segurança** (veja o [guia de uso](USER_GUIDE.md)).
