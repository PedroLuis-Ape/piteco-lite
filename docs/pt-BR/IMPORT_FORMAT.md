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
- Nada é salvo até você conferir o resumo e confirmar.
- O professor pode colocar a aula inteira em **um único CSV**: pastas, listas, idiomas, cards e o sentido das palavras. Veja
  [Uma aula inteira em um CSV](#uma-aula-inteira-em-um-csv).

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
| Codificação do arquivo | UTF-8, com ou sem marca de ordem de bytes. UTF-16 com a marca também é lido. O resto é lido como arquivo do Windows (Windows-1252), com um aviso para você conferir os acentos. Quebras de linha do Windows são tratadas. |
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

Uma linha recusada nunca some em silêncio. Ela aparece na conferência, com o número da linha e o motivo. Você corrige o texto ali mesmo ou
deixa a linha de fora. Enquanto houver algo errado, a importação espera você corrigir ou marcar **Importar o resto e deixar de fora…**.
As mensagens do app são exatamente estas:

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
| `Falta o texto de um dos lados da barra.` | A frente ou o verso de uma linha `frente / verso` está vazio. |
| `Falta o texto da frente.` / `Falta o texto do verso.` / `Faltam a frente e o verso.` | O mesmo, numa linha de CSV ou num card de arquivo JSON. |
| `Não achei as colunas Frente e Verso no cabeçalho. Confira os nomes na primeira linha.` | O cabeçalho tem colunas de aula, como `Pasta` ou `Lista`, mas não os dois lados. |
| `Esta linha tem mais colunas que o cabeçalho. Um texto com o separador do arquivo precisa ficar entre aspas.` | Um texto que contém o separador do arquivo ficou sem aspas. |
| `Texto muito longo (mais de 5000 letras).` | Um dos lados passa de 5.000 caracteres. |
| `Mais de uma tabulação: deixe só uma, entre a frente e o verso.` | Duas ou mais tabulações numa linha separada por tabulação. |
| `Mais de um "\|": deixe só um separador por linha.` | O mesmo separador antigo (aqui `\|`; também `=>`, `—`, `–`) aparece duas vezes. |
| `Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.` | Uma aspa de CSV foi aberta e nunca fechada. |
| `Este arquivo JSON não é uma exportação do Piteco.` | Um `.json` que não é exportação do Piteco. |
| `Este arquivo é grande demais. Use um arquivo de até 20 MB.` | O arquivo passa de 20 MB. |
| `Este arquivo é uma planilha. No Excel ou no Google Planilhas, salve como CSV e escolha o arquivo .csv.` | Um arquivo `.xlsx`, `.xls` ou `.ods`. |
| `Este arquivo não é de texto. Escolha um arquivo .csv, .tsv, .txt ou .json.` | Uma imagem, um PDF ou outro arquivo que não é texto. |
| `Não consegui ler este arquivo.` | O arquivo não pôde ser lido. |

Outro caso recusado: separador antigo usado duas vezes.

<!-- errors
Mais de um "|": deixe só um separador por linha.
-->
```text import-invalid
Apple | Maçã | Fruit
```

## Arquivos: CSV, TSV, TXT

Em **Importar**, toque em **Escolher arquivo**. Aceitos: `.csv`, `.tsv`, `.txt` e `.json`. **Ver o texto** mostra o texto do arquivo,
e você ainda pode editar. O arquivo em si nunca é alterado.

### CSV e TSV

- O delimitador é detectado pela primeira linha: vírgula, ponto e vírgula ou tabulação. Um arquivo `.tsv` é sempre separado por tabulação.
- Use aspas nas células que contêm o delimitador, uma quebra de linha ou aspas. Aspas dentro de aspas são dobradas (`""`).
- A primeira coluna é a frente e a segunda é o verso. Colunas extras são ignoradas, com um aviso.
- A primeira linha é cabeçalho quando nomeia os papéis (`Frente`, `Front`, `Termo`, `Term`, `Pergunta`, `Question`, `Palavra`,
  `Word`, `Original`, `Source`, `Lado A`, `Side A` para a frente; `Verso`, `Back`, `Tradução`, `Translation`, `Resposta`,
  `Answer`, `Significado`, `Target`, `Lado B`, `Side B` para o verso) ou tem dois nomes de idioma.
  Com cabeçalho, a ordem das colunas é livre, e colunas com outros nomes são ignoradas.
- Colunas opcionais: idioma da frente (`Front language`, `Lang A`, `Idioma frente`, `Source language`), idioma do verso
  (`Back language`, `Lang B`, `Idioma verso`, `Target language`) e as colunas de uma aula, descritas abaixo.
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

### Uma aula inteira em um CSV

Um arquivo pode trazer pastas, listas, idiomas, cards e um pequeno glossário. A primeira linha é este cabeçalho:

`Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário`

<!-- expect
Good morning | Bom dia
An apple | Uma maçã
Good morning | Bom dia
-->
```text import-valid kind=csv
Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário
Inglês A1;Saudações;Good morning;Bom dia;en;pt;good = bom | morning = manhã
Inglês A1;Alimentos;An apple;Uma maçã;en;pt;apple = maçã
Revisão;Semana 1;Good morning;Bom dia;en;pt;morning = manhã
```

Este arquivo cria 2 pastas, 3 listas, 3 cards e 4 vínculos de glossário. O app entrega este mesmo arquivo para você começar:
**Importar > Como escrever e modelos > Baixar modelo do professor**.

| Coluna | Outros nomes aceitos | Para que serve |
| --- | --- | --- |
| `Pasta` | `Folder`, `Folder name`, `Nome da pasta` | A pasta. Se já existe uma com este nome, ela é usada; se não, é criada. |
| `Lista` | `List`, `List name`, `Nome da lista` | A lista, dentro daquela pasta. O mesmo nome de lista em duas pastas são duas listas. |
| `Frente`, `Verso` | os nomes citados em CSV e TSV | Os dois lados do card. Obrigatórias. |
| `Idioma frente`, `Idioma verso` | `Front language`, `Back language`, `Lang A`, `Lang B` | Os idiomas da lista: um código (`en`, `pt`, `pt-BR`) ou um nome (`Inglês`, `English`). |
| `Glossário` | `Glossary`, `Glossário frente`, `Front glossary` | O sentido de palavras ou expressões da **frente**. |
| `Glossário verso` | `Back glossary`, `Glossary back` | O sentido de palavras ou expressões do **verso**. Opcional e quase sempre desnecessária. |

Regras:

- A ordem das colunas é livre, e todas são opcionais, menos os dois lados. O delimitador pode ser ponto e vírgula, vírgula ou tabulação.
- As linhas da mesma lista não precisam ficar juntas. A ordem do arquivo é mantida dentro de cada lista.
- Uma linha sem pasta vai para **Minhas listas**. Uma linha sem lista vai para a primeira lista citada no arquivo ou, se nenhuma linha citar uma, para uma lista com o nome do arquivo.
- Uma linha sem idioma usa os idiomas da lista; uma lista nova começa com inglês na frente e português no verso.

O app pergunta antes de gravar, e nunca adivinha, quando:

- duas pastas, ou duas listas de uma pasta, têm o nome que está no arquivo: você diz qual é, ou pede outra;
- os idiomas do arquivo não são os da lista que já existe: você mantém a lista, muda a lista ou troca os lados;
- linhas da mesma lista trazem idiomas diferentes, ou um idioma que o app não conhece.

Se preferir tudo junto, toque em **Juntar tudo em uma lista**.

#### A célula do glossário

- Escreva `palavra = tradução`. Coloque `|` entre dois pares: `good = bom | morning = manhã`.
- Uma expressão vale como uma peça só: com `give up = desistir`, abre o *give up* inteiro, e não só *give*.
- A palavra precisa estar no card, escrita do mesmo jeito (maiúsculas e minúsculas não importam). Um par cuja palavra não está no texto aparece
  na conferência, para corrigir ou deixar de fora. O card entra de qualquer jeito.
- Para escrever os próprios sinais, coloque uma barra invertida antes: `\|`, `\=` e `\\`. Depois do primeiro `=`, os outros `=` fazem parte da tradução.
- Uma célula com o delimitador, uma quebra de linha ou aspas fica entre aspas, como qualquer célula de CSV.

| Mensagem no app | Significado |
| --- | --- |
| `Falta o sinal de igual. Escreva assim: palavra = tradução.` | O par não tem `=`. |
| `Falta a palavra antes do sinal de igual.` | Não há nada antes do `=`. |
| `Falta a tradução depois do sinal de igual.` | Não há nada depois do `=`. |
| `"…" não aparece na frente deste card.` / `"…" não aparece no verso deste card.` | A palavra não está naquele lado do card. |

O sentido pertence àquele card e àquele lado. No estudo, a palavra aparece sublinhada: toque nela, ou chegue com Tab e aperte Enter, para ver o
significado. Funciona sem internet. Quando o significado é a resposta inteira do card, o app só o mostra depois que você responder ou virar o card.

### Arquivos exportados do Piteco

O importador também lê arquivos que o próprio Piteco exportou (o arquivo **Exportar** da biblioteca em JSON, a exportação em texto
com títulos `=== PASTA: ... ===` e `--- LISTA: ... ---`, e o JSON de super-importação do Piteco completo). Ele guarda as pastas, as listas,
os idiomas, os dois lados e o sentido das palavras que está em cada card. Dicas, imagens, camadas, os glossários de uma lista, de uma pasta ou da conta e
outros campos avançados não existem no Lite: são listados num aviso e pulados, e o arquivo original nunca é alterado.

## Para onde vão os cards

1. **Escolha um arquivo ou cole o texto.** **Início > Importar material** e a aba **Importar** abrem direto neste passo. Numa lista,
   **Mais ações da lista > Importar para esta lista** abre com ela como destino.
2. **Para onde vai.** Numa aula, as pastas e listas do arquivo. Em linhas simples, uma lista nova com um nome que o app sugere, na pasta
   **Minhas listas**, ou uma lista que você escolher. Aqui você pode mudar o nome, a pasta e os idiomas.
   - Os idiomas aceitos são inglês, português, espanhol, francês, alemão, italiano, japonês, chinês, coreano, russo, árabe, hindi, búlgaro,
     tcheco, dinamarquês, grego, estoniano, finlandês, croata, húngaro, indonésio, lituano, letão, holandês, polonês, romeno,
     eslovaco, esloveno, sueco, turco, ucraniano e vietnamita.
   - Os idiomas de uma lista que já existe só mudam depois que você marca **Sim, mudar os idiomas desta lista**. A voz dos cards acompanha
     os idiomas, então uma escolha errada faria a voz errada ler os cards.
3. **Confira antes de importar.** Os números de pastas, listas, cards que vão entrar, vínculos de glossário, repetidos e pendências; depois, o que
   precisa da sua resposta e os cards de cada lista.
4. **Importar e estudar** salva e abre a primeira lista. **Só importar** salva e mostra o resultado, com um botão **Estudar** para cada lista.

## Repetidos

Dois cards são iguais quando a frente e o verso coincidem depois de tirar espaços das pontas, juntar espaços repetidos e ignorar
maiúsculas e minúsculas. A comparação é feita **depois** de os lados serem colocados (então **Inverter lados** importa), dentro de cada lista de
destino: contra as linhas anteriores do arquivo e contra os cards que já estão naquela lista. O mesmo card em duas listas não é repetido.

- Os repetidos são pulados por padrão. Desmarque **Pular os repetidos** para importá-los mesmo assim. Importar o mesmo arquivo duas vezes não cria cópias.
- Com **Completar o glossário dos cards que já tenho**, um card repetido recebe os significados que ainda não tem. O que você escreveu nunca é trocado.
- Um card cuja **frente** já existe com um **verso diferente** não é repetido: você pode querer os dois sentidos.

## O que é salvo, e como

- Os cards são gravados em lotes de **250**, cada lote numa transação do banco, com uma barra de progresso. A pasta e a lista novas são gravadas junto com
  os primeiros cards delas, então uma falha nunca deixa uma vazia.
- Se algo falhar no meio, os lotes já salvos ficam, e o app diz quantos são (**A importação parou**). **Tentar de novo** salva só o que falta,
  sem criar repetidos.
- Se o app for fechado no meio, importe o mesmo arquivo de novo: os cards já salvos aparecem como repetidos, e só o resto entra.
- No fim aparece o resultado: cards e vínculos importados, repetidos pulados, o que ficou de fora e as listas para estudar.

## Tirar os cards de novo

Numa lista, **Mais ações da lista > Exportar** mostra os cards como linhas `frente / verso` (quebras de linha dentro de um card
viram espaços). Esse texto pode ser colado no **Importar** de novo. Na **Biblioteca**, **Exportar** numa pasta gera arquivos com
os textos dos cards e os idiomas. Essas exportações não levam progresso, favoritos nem anotações: para isso use a
**Cópia de segurança** (veja o [guia de uso](USER_GUIDE.md)).
