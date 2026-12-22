# Import format

[Português](pt-BR/IMPORT_FORMAT.md) | English

This page is the exact contract of the Piteco Lite importer (screen **Importar**). Everything here is checked by the
automated tests of the project, and every example marked "valid" or "invalid" is run through the real importer.

The app screens are in Portuguese, so button names and error messages are quoted in Portuguese, with a translation.

## The short version

Write **one flashcard per line**, front and back separated by a slash with **a space on each side**:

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

- The text **before** the slash becomes the **front** (side A). The text **after** it becomes the **back** (side B).
- If you want it the other way round, tap **Inverter lados** before importing. Nothing in the text changes.
- Nothing is saved until you check the summary and confirm.
- A teacher can put a whole lesson in **one CSV**: folders, lists, languages, cards and the meaning of words. See
  [A whole lesson in one CSV](#a-whole-lesson-in-one-csv).

## Line rules

| Rule | What happens |
| --- | --- |
| One line = one card | Blank lines are ignored and are not counted. |
| The separator is ` / ` | A slash with a space (or tab) on **both** sides. Exactly one per line. |
| Slash without spaces | It is part of the text (`he/she`, `and/or`, a web address). It never splits the line. |
| Two or more ` / ` in a line | The line is refused. The importer never guesses where the split is. Rephrase the text. |
| A missing side | The line is refused (`hello /`, `/ olá`). |
| Spaces around each side | Removed. |
| Maximum length | **5,000 characters per side**. |
| File encoding | UTF-8, with or without a byte-order mark. UTF-16 with its mark is read too. Anything else is read as a Windows file (Windows-1252), with a notice asking you to check the accents. Windows line endings are handled. |
| Maximum file size | **20 MB** per file. |

### Slashes inside the content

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

If the text itself needs a slash with spaces, such as "black / white", rewrite it ("black and white / preto e branco").

### What the importer cleans for you

AI answers often add decoration. These are removed before the line is read:

- a leading number (`1.` or `1)`, up to four digits) or bullet (`-`, `•`, `*`) followed by a space;
- `**bold**` marks;
- lines that are only a code fence (three backticks), which some AIs add around the answer.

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

Because of this, a card whose text really starts with a number and a dot (`3. something`) or a dash and a space loses that start.
Put another word first, or fix the card after importing.

### Other separators from older files

If a line has **no** ` / `, these separators are accepted, but only when the separator appears **exactly once** in the line:
one tab, ` | `, ` => `, ` — ` (long dash) and ` – ` (short dash, spaces around it). A plain hyphen is **not** a separator.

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

### A header line

If the **first line** is a header, it is not counted as a card. A header is a line where both sides are role names
(`Frente / Verso`, `Front / Back`, `Termo`, `Palavra`, `Tradução`, `Question / Answer` and similar) or language names
(`Inglês / Português`, `English / Portuguese`). The languages named there are offered as a suggestion for the list.
A real card whose two sides are both language names would be taken for a header.

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid
Inglês / Português
Good morning / Bom dia
Apple / Maçã
```

## Lines the importer refuses

A refused line is never dropped silently. It appears in the check with its line number and the reason. You can fix the text
right there or leave the line out. While something is wrong, importing waits until you fix it or tick **Importar o resto e deixar de fora…**.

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

| Message in the app | Meaning |
| --- | --- |
| `Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.` | No separator found: the line has no ` / ` (or the slash has no spaces, or a hyphen was used). |
| `Mais de uma barra com espaços: deixe só uma.` | Two or more ` / ` in one line. |
| `Falta o texto de um dos lados da barra.` | The front or the back of a `front / back` line is empty. |
| `Falta o texto da frente.` / `Falta o texto do verso.` / `Faltam a frente e o verso.` | The same, in a row of a CSV or a card of a JSON file. |
| `Não achei as colunas Frente e Verso no cabeçalho. Confira os nomes na primeira linha.` | The header has lesson columns such as `Pasta` or `Lista`, but not the two sides. |
| `Esta linha tem mais colunas que o cabeçalho. Um texto com o separador do arquivo precisa ficar entre aspas.` | A text that contains the delimiter was not quoted. |
| `Texto muito longo (mais de 5000 letras).` | One side is longer than 5,000 characters. |
| `Mais de uma tabulação: deixe só uma, entre a frente e o verso.` | Two or more tabs in a tab-separated line. |
| `Mais de um "\|": deixe só um separador por linha.` | The same older separator (here `\|`, also `=>`, `—`, `–`) appears twice. |
| `Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.` | A CSV quote was opened and never closed. |
| `Este arquivo JSON não é uma exportação do Piteco.` | A `.json` file that is not a Piteco export. |
| `Este arquivo é grande demais. Use um arquivo de até 20 MB.` | The file is over 20 MB. |
| `Este arquivo é uma planilha. No Excel ou no Google Planilhas, salve como CSV e escolha o arquivo .csv.` | An `.xlsx`, `.xls` or `.ods` file. |
| `Este arquivo não é de texto. Escolha um arquivo .csv, .tsv, .txt ou .json.` | A picture, a PDF or another file that is not text. |
| `Não consegui ler este arquivo.` | The file could not be read. |

Another refused case: a legacy separator used twice.

<!-- errors
Mais de um "|": deixe só um separador por linha.
-->
```text import-invalid
Apple | Maçã | Fruit
```

## Files: CSV, TSV, TXT

On **Importar**, tap **Escolher arquivo**. Accepted: `.csv`, `.tsv`, `.txt` and `.json`. **Ver o texto** shows the text of the
file, so you can still edit it. The file itself is never changed.

### CSV and TSV

- The delimiter is detected from the first line: comma, semicolon or tab. A `.tsv` file is always tab-separated.
- Use quotes for cells that contain the delimiter, a line break or a quote. A quote inside quotes is doubled (`""`).
- The first column is the front and the second is the back. Extra columns are ignored, with a warning.
- The first row is a header when it names the roles (`Frente`, `Front`, `Termo`, `Term`, `Pergunta`, `Question`, `Palavra`,
  `Word`, `Original`, `Source`, `Lado A`, `Side A` for the front; `Verso`, `Back`, `Tradução`, `Translation`, `Resposta`,
  `Answer`, `Significado`, `Target`, `Lado B`, `Side B` for the back) or has two language names.
  With a header, the order of columns is free, and columns with other names are ignored.
- Optional header columns: front language (`Front language`, `Lang A`, `Idioma frente`, `Source language`), back language
  (`Back language`, `Lang B`, `Idioma verso`, `Target language`), and the columns of a lesson, described below.
- A `.csv` file whose lines are really `front / back` is read as plain lines, so commas inside the text are safe.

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

Columns in another order, plus a column the Lite does not use (it is ignored and listed in a warning):

<!-- expect
Good morning | Bom dia
Apple | Maçã
-->
```text import-valid kind=csv
Back,Notes,Front
Bom dia,greeting,Good morning
Maçã,fruit,Apple
```

An unclosed quote is reported on the line where it opened:

<!-- errors
Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.
-->
```text import-invalid kind=csv
"Good morning,Bom dia
```

### A whole lesson in one CSV

One file can bring folders, lists, languages, cards and a small glossary. The first line is this header:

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

This file creates 2 folders, 3 lists, 3 cards and 4 glossary meanings. The app gives you the same file to start from:
**Importar > Como escrever e modelos > Baixar modelo do professor**.

| Column | Other accepted names | What it does |
| --- | --- | --- |
| `Pasta` | `Folder`, `Folder name`, `Nome da pasta` | The folder. A folder with this name is reused; otherwise it is created. |
| `Lista` | `List`, `List name`, `Nome da lista` | The list, inside that folder. The same list name in two folders is two lists. |
| `Frente`, `Verso` | the names listed under CSV and TSV | The two sides of the card. Required. |
| `Idioma frente`, `Idioma verso` | `Front language`, `Back language`, `Lang A`, `Lang B` | The languages of the list: a code (`en`, `pt`, `pt-BR`) or a name (`Inglês`, `English`). |
| `Glossário` | `Glossary`, `Glossário frente`, `Front glossary` | Meanings of words or expressions of the **front**. |
| `Glossário verso` | `Back glossary`, `Glossary back` | Meanings of words or expressions of the **back**. Optional, and usually not needed. |

Rules:

- The order of the columns is free, and every column except the two sides is optional. The delimiter can be a semicolon, a comma or a tab.
- Rows of the same list do not have to be together. The order of the file is kept inside each list.
- A row without a folder goes to **Minhas listas**. A row without a list goes to the first list named in the file or, when no row names one, to a list with the name of the file.
- A row without a language uses the languages of the list; a new list starts with English on the front and Portuguese on the back.

The app asks before it writes anything, never guesses, when:

- two folders, or two lists of one folder, have the name in the file: you say which one, or ask for another;
- the languages of the file are not the languages of the list that exists: you keep the list, change it, or swap the sides;
- rows of the same list name different languages, or a language the app does not know.

If you would rather have everything together, tap **Juntar tudo em uma lista**.

#### The glossary cell

- Write `word = translation`. Put `|` between two pairs: `good = bom | morning = manhã`.
- An expression counts as one piece: with `give up = desistir`, the whole *give up* opens, not only *give*.
- The word must be in the card, written the same way (upper and lower case do not matter). A pair whose word is not in the text is
  listed in the check, to fix or to leave out. The card is imported either way.
- To write the characters themselves, put a backslash before them: `\|`, `\=` and `\\`. After the first `=`, other `=` belong to the translation.
- A cell with the delimiter, a line break or a quote goes in quotes, like any other cell of a CSV.

| Message in the app | Meaning |
| --- | --- |
| `Falta o sinal de igual. Escreva assim: palavra = tradução.` | The pair has no `=`. |
| `Falta a palavra antes do sinal de igual.` | Nothing before the `=`. |
| `Falta a tradução depois do sinal de igual.` | Nothing after the `=`. |
| `"…" não aparece na frente deste card.` / `"…" não aparece no verso deste card.` | The word is not in that side of the card. |

The meanings belong to that card and that side. During study, the word is underlined: tap it, or reach it with Tab and press Enter, to see
the meaning. It works offline. When the meaning is the whole answer of the card, the app shows it only after you answer or turn the card.

### Files exported from Piteco

The importer also reads files that Piteco itself exported (the library **Exportar** file in JSON, the text export with
`=== PASTA: ... ===` and `--- LISTA: ... ---` headings, and the super-import JSON of the larger Piteco app). It keeps the folders,
the lists, the languages, the two sides and the word meanings stored in each card. Tips, images, layers, the glossaries of a list, a folder or the
account and other advanced fields do not exist in the Lite: they are listed in a warning and skipped, and the original file is never changed.

## Where the cards go

1. **Choose a file or paste the text.** **Início > Importar material** and the **Importar** tab open this step directly. From a list,
   **Mais ações da lista > Importar para esta lista** opens it with that list as the destination.
2. **Para onde vai.** For a lesson, the folders and lists of the file. For plain lines, a new list with a name the app suggests, in the folder
   **Minhas listas**, or a list you pick. You can change the name, the folder and the languages here.
   - The supported languages are English, Portuguese, Spanish, French, German, Italian, Japanese, Chinese, Korean,
     Russian, Arabic, Hindi, Bulgarian, Czech, Danish, Greek, Estonian, Finnish, Croatian, Hungarian, Indonesian, Lithuanian,
     Latvian, Dutch, Polish, Romanian, Slovak, Slovenian, Swedish, Turkish, Ukrainian and Vietnamese.
   - The languages of a list that already exists change only after you tick **Sim, mudar os idiomas desta lista**. The voice of the
     cards follows the languages, so a wrong choice would make the wrong voice read the cards.
3. **Confira antes de importar.** The numbers of folders, lists, cards that will enter, glossary meanings, repeated cards and pending
   questions; then what needs your answer, and the cards of each list.
4. **Importar e estudar** saves and opens the first list. **Só importar** saves and shows the result, with an **Estudar** button for each list.

## Duplicates

Two cards are the same when the front and the back match after trimming, collapsing repeated spaces and ignoring upper and
lower case. This is compared **after** the sides are placed (so **Inverter lados** matters), inside each destination list: against earlier lines of
the file and against the cards already in that list. The same card in two lists is not a duplicate.

- Duplicates are skipped by default. Untick **Pular os repetidos** to import them anyway. Importing the same file twice creates no copy.
- With **Completar o glossário dos cards que já tenho**, a repeated card receives the meanings it does not have yet. What you wrote is never replaced.
- A card whose **front** already exists with a **different back** is not a duplicate: you may want both meanings.

## What is saved, and how

- Cards are written in batches of **250**, each batch in one database transaction, with a progress bar. A new folder and a new list are written with
  their first cards, so a failure never leaves an empty one.
- If something fails halfway, the batches already saved stay, and the app says how many (**A importação parou**). **Tentar de novo** saves only what is
  missing, without creating duplicates.
- If the app is closed halfway, import the same file again: the cards already saved appear as repeated, and only the rest enters.
- At the end you get the result: cards and meanings imported, repeated cards skipped, what was left out, and the lists to study.

## Getting cards out again

On a list, **Mais ações da lista > Exportar** shows the cards as `front / back` lines (line breaks inside a card become spaces).
That text can be pasted into **Importar** again. In **Biblioteca**, **Exportar** on a folder produces files with the card texts
and languages. These exports do not carry progress, favorites or notes: use **Cópia de segurança** for those (see the
[user guide](USER_GUIDE.md)).
