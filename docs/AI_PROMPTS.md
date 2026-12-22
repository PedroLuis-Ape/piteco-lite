# Making flashcards with an AI

[Português](pt-BR/AI_PROMPTS.md) | English

Piteco Lite does not talk to any AI. It only helps you write the request. You copy it, paste it into the AI you like
(ChatGPT, Claude, Gemini, or any other), copy the answer, and paste it into the importer. Nothing you type is sent by
Piteco Lite anywhere.

**An AI can make mistakes.** Always read the preview before you confirm the import.

## Using the generator inside the app

1. On **Início** or in **Importar**, tap **Criar com IA**.
2. Choose **Uma lista simples** (one line per card) or **Uma aula com listas e glossário** (a CSV with folder, lists, languages and
   the meaning of words), and fill in what you want:

   | Field | What it does | Default |
   | --- | --- | --- |
   | Tema ou assunto (topic) | Subject of the cards, such as travel or restaurant. Optional. | empty |
   | Idioma da frente / do verso | Language before and after the slash. **Inverter idiomas** swaps them. | what the importer has (English front, Portuguese back) |
   | Nível (level) | A1, A2, B1, B2, C1, C2, or not informed. | not informed |
   | Quantidade | How many cards, from 1 to 500. | 20 |
   | Tipo de conteúdo | Words, expressions, complete sentences, or not informed. | words |
   | Contexto ou objetivo | A situation, such as a business trip. Optional. | empty |
   | Orientações adicionais | Extra wishes, such as an informal tone. They never override the format rules. | empty |

3. Tap **Copiar prompt**, paste it into the AI, and send it.
4. Copy the whole answer of the AI. If it comes inside a code block, that is fine.
5. Back in Piteco, tap **Colar resposta no importador**, paste, check the preview, and confirm.

The generated prompt is in Portuguese. For a simple list, it names the front and back languages, asks for exactly one card per line in the
form `front / back`, forbids titles, numbering, tables, code blocks and comments, and shows two example lines. The AI can
answer in any language you want to learn: only the language pair matters.

## The format the AI must follow

Exactly one flashcard per line, front, then a slash **with a space on each side**, then back. See the full
[import format](IMPORT_FORMAT.md). A correct answer looks like this:

<!-- expect
I like coffee | Eu gosto de café
Where is the station? | Onde fica a estação?
She has lived here for three years. | Ela mora aqui há três anos.
-->
```text import-valid
I like coffee / Eu gosto de café
Where is the station? / Onde fica a estação?
She has lived here for three years. / Ela mora aqui há três anos.
```

Common mistakes in AI answers, all refused by the importer (and shown in the list of lines to fix):

<!-- errors
Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.
Não achei a barra com espaço dos dois lados. Escreva assim: frente / verso.
Mais de uma barra com espaços: deixe só uma.
-->
```text import-invalid
I like coffee - Eu gosto de café
Where is the station?/Onde fica a estação?
She lives here / Ela mora aqui / (present tense)
```

Numbered lists (`1.`), bullets (`-`) and `**bold**` are cleaned automatically, so those do not need fixing.

## Ready-to-copy prompts

Replace the words in capitals (and delete the lines you do not need). The format block is the important part: do not edit it.

### English to Portuguese (front: English, back: Portuguese)

```text
You are a flashcard writer for people learning English. Create NUMBER flashcards about TOPIC, suited to CEFR level LEVEL (A1 to C2), using words, expressions or complete sentences.

Front language: English. Back language: Brazilian Portuguese.

FORMAT, strictly:
- Exactly one flashcard per line.
- Write the English text, then " / " (a slash with one space on each side), then the Portuguese translation.
- Use that order in every line.
- Do not use " / " inside the text of a side; rephrase instead.
- No titles, numbering, bullets, tables, code blocks, explanations, tips or comments. Output only the flashcard lines.

QUALITY:
- Natural English that a native speaker would really say, grammatically correct.
- Translate the meaning in context, not word by word. The Portuguese must be what a Brazilian would naturally say.
- Vocabulary that fits the level; vary the topics, structures and word types.
- No duplicates, and no two lines with the same English text.
- If a word has several meanings, use a short phrase that makes the intended meaning clear.

Example of the format (do not repeat these lines):
I like coffee / Eu gosto de café
Where is the station? / Onde fica a estação?
```

### Portuguese to English (front: Portuguese, back: English)

```text
You are a flashcard writer for Brazilian people learning English. Create NUMBER flashcards about TOPIC, suited to CEFR level LEVEL (A1 to C2), using words, expressions or complete sentences.

Front language: Brazilian Portuguese. Back language: English.

FORMAT, strictly:
- Exactly one flashcard per line.
- Write the Portuguese text, then " / " (a slash with one space on each side), then the English translation.
- Use that order in every line.
- Do not use " / " inside the text of a side; rephrase instead.
- No titles, numbering, bullets, tables, code blocks, explanations, tips or comments. Output only the flashcard lines.

QUALITY:
- Natural Portuguese, grammatically correct.
- Translate the meaning in context, not word by word. The English must be what a native speaker would naturally say.
- Vocabulary that fits the level; vary the topics, structures and word types.
- No duplicates, and no two lines with the same Portuguese text.
- If a Portuguese word has several meanings, use a short phrase that makes the intended meaning clear.

Example of the format (do not repeat these lines):
Eu gosto de café / I like coffee
Onde fica a estação? / Where is the station?
```

If you import a Portuguese-to-English answer into a list that has English on the front, use **Inverter lados** in the importer
instead of asking the AI again.

### A whole lesson, with lists and glossary

The answer is a CSV. Paste it into **Importar** like any other text; the folders and lists are created for you.

```text
Você é um assistente de criação de flashcards para estudo de idiomas. Crie QUANTIDADE flashcards sobre TEMA, adequados ao nível LEVEL.

Use como frente o idioma Inglês e como verso o idioma Português. Entregue um CSV separado por ponto e vírgula. A primeira linha deve ser exatamente:
Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário
Depois, uma linha por flashcard. Em Pasta, escreva o nome da aula, igual em todas as linhas. Em Lista, escreva o assunto do flashcard e agrupe os assuntos em listas curtas. Em Idioma frente escreva en e em Idioma verso escreva pt.
Em Glossário, explique de uma a três palavras ou expressões da frente, com o sentido que elas têm naquela frase, no formato palavra = tradução. Copie a palavra exatamente como ela aparece na frente e separe os pares com | . Se não houver nada útil para explicar, deixe a coluna vazia.

Produza textos naturais, gramaticalmente corretos e traduções semanticamente equivalentes. Evite duplicações acidentais. Se um texto tiver ponto e vírgula ou aspas, coloque a célula inteira entre aspas e dobre as aspas de dentro. Não inclua títulos, numeração, explicações ou comentários. Entregue somente o CSV.
```

A correct answer looks like this:

<!-- expect
I like coffee | Eu gosto de café
Where is the station? | Onde fica a estação?
-->
```text import-valid kind=csv
Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário
Aula 1;Gostos;I like coffee;Eu gosto de café;en;pt;coffee = café
Aula 1;Na cidade;Where is the station?;Onde fica a estação?;en;pt;station = estação
```

## What makes good flashcards

Share these with the AI (the prompts above already do), and check them yourself in the preview:

- **Natural, contextual translations.** The back must mean the same as the front in context, not a dictionary guess.
- **Correct grammar** on both sides.
- **Level-appropriate vocabulary.** Do not ask for C2 idioms at A1.
- **Variety.** Mix word types, tenses and situations. A complete sentence teaches grammar; a single word teaches vocabulary.
- **No unnecessary duplicates.** The importer skips exact repeats, but near repeats still enter.
- **Semantic match.** If the translation says something different, fix or remove that line in the preview.
- **Strict format.** One line per card, one ` / ` per line.

Ask for a modest number of cards at a time (20 to 50). A few good cards teach more than hundreds of doubtful ones, and
they are easier to check.
