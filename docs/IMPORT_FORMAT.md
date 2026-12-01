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
- Nothing is saved until you check the preview and confirm.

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
| File encoding | UTF-8. A byte-order mark at the start and Windows line endings are handled. |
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

A refused line is never dropped silently. It appears under **Linhas para corrigir**, with its line number. You can fix the
text there or remove the line. What stays wrong is not imported.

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
| `Falta o texto de um dos lados da barra.` | The front or the back is empty. |
| `Texto muito longo (mais de 5000 letras).` | One side is longer than 5,000 characters. |
| `Mais de uma tabulação: deixe só uma, entre a frente e o verso.` | Two or more tabs in a tab-separated line. |
| `Mais de um "\|": deixe só um separador por linha.` | The same older separator (here `\|`, also `=>`, `—`, `–`) appears twice. |
| `Há aspas abertas que não foram fechadas a partir daqui. Confira o arquivo.` | A CSV quote was opened and never closed. |
| `Este arquivo JSON não é uma exportação do Piteco.` | A `.json` file that is not a Piteco export. |
| `Este arquivo é grande demais. Use um arquivo de até 20 MB.` | The file is over 20 MB. |
| `Não consegui ler este arquivo.` | The file could not be read. |

Another refused case: a legacy separator used twice.

<!-- errors
Mais de um "|": deixe só um separador por linha.
-->
```text import-invalid
Apple | Maçã | Fruit
```

## Files: CSV, TSV, TXT

On **Importar**, tap **Escolher arquivo**. Accepted: `.csv`, `.tsv`, `.txt` and `.json`. The text of the file appears in the
box, so you can still edit it before the preview.

### CSV and TSV

- The delimiter is detected from the first line: comma, semicolon or tab. A `.tsv` file is always tab-separated.
- Use quotes for cells that contain the delimiter, a line break or a quote. A quote inside quotes is doubled (`""`).
- The first column is the front and the second is the back. Extra columns are ignored, with a warning.
- The first row is a header when it names the roles (`Frente`, `Front`, `Termo`, `Term`, `Pergunta`, `Question`, `Palavra`,
  `Word`, `Original`, `Source`, `Lado A`, `Side A` for the front; `Verso`, `Back`, `Tradução`, `Translation`, `Resposta`,
  `Answer`, `Significado`, `Target`, `Lado B`, `Side B` for the back) or has two language names.
  With a header, the order of columns is free, and columns with other names are ignored.
- Optional header columns that the importer understands as suggestions: front language (`Front language`, `Lang A`,
  `Idioma frente`, `Source language`), back language (`Back language`, `Lang B`, `Idioma verso`, `Target language`) and
  list name (`List name`, `Lista`, `List`).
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

### Files exported from Piteco

The importer also reads files that Piteco itself exported (the library **Exportar** file in JSON, the text export with
`=== PASTA: ... ===` and `--- LISTA: ... ---` headings, and the super-import JSON of the larger Piteco app). It keeps only the
front and back texts and the list languages. Tips, images, glossaries, layers and other advanced fields do not exist in the
Lite: they are listed in a warning and skipped, and the original file is never changed. Several lists in one file all go into
the single list you choose.

## Where the cards go

1. **Para onde vão os flashcards?** Pick an existing list, or create a new one (name + folder). With no folder chosen, the
   new list goes into the folder **Minhas listas (padrão)**. You can also type a new folder name.
2. **Idiomas e lados.** Choose the front language and the back language. The default is English on the front and Portuguese on
   the back. The supported languages are English, Portuguese, Spanish, French, German, Italian, Japanese, Chinese, Korean,
   Russian, Arabic, Hindi, Bulgarian, Czech, Danish, Greek, Estonian, Finnish, Croatian, Hungarian, Indonesian, Lithuanian,
   Latvian, Dutch, Polish, Romanian, Slovak, Slovenian, Swedish, Turkish, Ukrainian and Vietnamese.
   - If an existing list already has other languages, the app warns you (**Você escolheu idiomas diferentes dos da lista**) and
     only changes the list after you tick **Sim, mudar os idiomas desta lista**. The voice of the cards follows the languages,
     so a wrong choice would make the wrong voice read the cards.
   - If both sides are the same language, the app asks you to confirm it was intended.
3. **Cole ou escolha um arquivo.** Paste the lines or choose a file. You can reach the importer with a list already selected
   from the list screen, **Mais ações da lista > Importar para esta lista**.
4. **Confira antes de importar.** Four counters: *prontos* (valid), *com problema* (refused), *repetidos* (duplicates) and
   *vão entrar* (will be imported), then the lines to fix and a preview of the cards.

## Duplicates

Two cards are the same when the front and the back match after trimming, collapsing repeated spaces and ignoring upper and
lower case. This is compared **after** the sides are placed (so **Inverter lados** matters), against earlier lines of what
you pasted and against the cards already in the list.

- Duplicates are skipped by default. Untick **Pular os repetidos** to import them anyway.
- A card whose **front** already exists with a **different back** is not a duplicate: you may want both meanings.

## What is saved, and how

- Cards are written in batches of **250**, each batch in one database transaction, with a progress bar.
- If something fails halfway, the batches already saved stay, and the app says so: *"Algo deu errado. N flashcard(s) já foram
  salvos e não serão repetidos. Toque em "Tentar de novo" para salvar o resto."* **Tentar de novo** saves only what is missing,
  without creating duplicates.
- At the end you get the report: imported, skipped as duplicates, not imported (refused or removed lines), and the buttons
  **Ver a lista** and **Importar mais**.

## Getting cards out again

On a list, **Mais ações da lista > Exportar** shows the cards as `front / back` lines (line breaks inside a card become spaces).
That text can be pasted into **Importar** again. In **Biblioteca**, **Exportar** on a folder produces files with the card texts
and languages. These exports do not carry progress, favorites or notes: use **Cópia de segurança** for those (see the
[user guide](USER_GUIDE.md)).
