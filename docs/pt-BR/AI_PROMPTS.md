# Criar flashcards com uma IA

Português | [English](../AI_PROMPTS.md)

O Piteco Lite não conversa com nenhuma IA. Ele só ajuda você a escrever o pedido. Você copia, cola na IA que preferir
(ChatGPT, Claude, Gemini ou qualquer outra), copia a resposta e cola no importador. O Piteco Lite não envia nada do que você
digita para lugar nenhum.

**A IA pode errar.** Leia sempre a prévia antes de confirmar a importação.

## Usando o gerador dentro do app

1. Em **Início** ou em **Importar**, toque em **Criar com IA**.
2. Escolha **Uma lista simples** (uma linha por card) ou **Uma aula com listas e glossário** (um CSV com pasta, listas, idiomas e
   o sentido das palavras) e preencha o que você quer:

   | Campo | Para que serve | Padrão |
   | --- | --- | --- |
   | Tema ou assunto | Assunto dos cards, como viagens ou restaurante. Opcional. | vazio |
   | Idioma da frente / do verso | Idioma antes e depois da barra. **Inverter idiomas** troca os dois. | o que o importador tem (inglês na frente, português no verso) |
   | Nível | A1, A2, B1, B2, C1, C2 ou não informar. | não informar |
   | Quantidade | Quantos cards, de 1 a 500. | 20 |
   | Tipo de conteúdo | Palavras, expressões, frases completas ou não informar. | palavras |
   | Contexto ou objetivo | Uma situação, como uma viagem de trabalho. Opcional. | vazio |
   | Orientações adicionais | Pedidos extras, como um tom informal. Nunca mudam as regras de formato. | vazio |

3. Toque em **Copiar prompt**, cole na IA e envie.
4. Copie a resposta inteira da IA. Se ela vier dentro de um bloco de código, não tem problema.
5. De volta ao Piteco, toque em **Colar resposta no importador**, cole, confira a prévia e confirme.

O prompt gerado é em português. Para uma lista simples, ele diz os idiomas da frente e do verso, pede exatamente um card por linha no formato
`frente / verso`, proíbe títulos, numeração, tabelas, blocos de código e comentários, e mostra duas linhas de exemplo. A IA pode
responder em qualquer idioma que você queira aprender: só importa o par de idiomas.

## O formato que a IA deve seguir

Exatamente um flashcard por linha: frente, uma barra **com espaço dos dois lados** e o verso. Veja o
[formato de importação](IMPORT_FORMAT.md) completo. Uma resposta correta fica assim:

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

Erros comuns em respostas de IA, todos recusados pelo importador (e mostrados na lista de linhas para corrigir):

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

Listas numeradas (`1.`), marcadores (`-`) e **negrito** são limpos automaticamente, então não precisam de correção.

## Prompts prontos para copiar

Troque as palavras em maiúsculas (e apague as linhas de que não precisar). O bloco de formato é a parte importante: não o altere.

### Inglês para português (frente: inglês, verso: português)

```text
Você é um criador de flashcards para quem estuda inglês. Crie QUANTIDADE flashcards sobre TEMA, adequados ao nível LEVEL do CEFR (A1 a C2), usando palavras, expressões ou frases completas.

Idioma da frente: inglês. Idioma do verso: português do Brasil.

FORMATO, rigorosamente:
- Exatamente um flashcard por linha.
- Escreva o texto em inglês, depois " / " (uma barra com um espaço de cada lado) e então a tradução em português.
- Respeite essa ordem em todas as linhas.
- Não use " / " dentro do texto de um lado; reformule quando necessário.
- Sem títulos, numeração, marcadores, tabelas, blocos de código, explicações, dicas ou comentários. Entregue somente as linhas dos flashcards.

QUALIDADE:
- Inglês natural, que um nativo realmente diria, gramaticalmente correto.
- Traduza o sentido no contexto, não palavra por palavra. O português deve ser o que um brasileiro diria naturalmente.
- Vocabulário adequado ao nível; varie temas, estruturas e tipos de palavra.
- Sem duplicações, e sem duas linhas com o mesmo texto em inglês.
- Se uma palavra tem vários sentidos, use uma frase curta que deixe claro o sentido pretendido.

Exemplo do formato (não repita estas linhas):
I like coffee / Eu gosto de café
Where is the station? / Onde fica a estação?
```

### Português para inglês (frente: português, verso: inglês)

```text
Você é um criador de flashcards para brasileiros que estudam inglês. Crie QUANTIDADE flashcards sobre TEMA, adequados ao nível LEVEL do CEFR (A1 a C2), usando palavras, expressões ou frases completas.

Idioma da frente: português do Brasil. Idioma do verso: inglês.

FORMATO, rigorosamente:
- Exatamente um flashcard por linha.
- Escreva o texto em português, depois " / " (uma barra com um espaço de cada lado) e então a tradução em inglês.
- Respeite essa ordem em todas as linhas.
- Não use " / " dentro do texto de um lado; reformule quando necessário.
- Sem títulos, numeração, marcadores, tabelas, blocos de código, explicações, dicas ou comentários. Entregue somente as linhas dos flashcards.

QUALIDADE:
- Português natural, gramaticalmente correto.
- Traduza o sentido no contexto, não palavra por palavra. O inglês deve ser o que um nativo diria naturalmente.
- Vocabulário adequado ao nível; varie temas, estruturas e tipos de palavra.
- Sem duplicações, e sem duas linhas com o mesmo texto em português.
- Se uma palavra em português tem vários sentidos, use uma frase curta que deixe claro o sentido pretendido.

Exemplo do formato (não repita estas linhas):
Eu gosto de café / I like coffee
Onde fica a estação? / Where is the station?
```

Se você importar uma resposta de português para inglês numa lista que tem inglês na frente, use **Inverter lados** no importador
em vez de pedir de novo à IA.

### Uma aula inteira, com listas e glossário

A resposta é um CSV. Cole no **Importar** como qualquer outro texto; as pastas e listas são criadas para você.

```text
Você é um assistente de criação de flashcards para estudo de idiomas. Crie QUANTIDADE flashcards sobre TEMA, adequados ao nível LEVEL.

Use como frente o idioma Inglês e como verso o idioma Português. Entregue um CSV separado por ponto e vírgula. A primeira linha deve ser exatamente:
Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário
Depois, uma linha por flashcard. Em Pasta, escreva o nome da aula, igual em todas as linhas. Em Lista, escreva o assunto do flashcard e agrupe os assuntos em listas curtas. Em Idioma frente escreva en e em Idioma verso escreva pt.
Em Glossário, explique de uma a três palavras ou expressões da frente, com o sentido que elas têm naquela frase, no formato palavra = tradução. Copie a palavra exatamente como ela aparece na frente e separe os pares com | . Se não houver nada útil para explicar, deixe a coluna vazia.

Produza textos naturais, gramaticalmente corretos e traduções semanticamente equivalentes. Evite duplicações acidentais. Se um texto tiver ponto e vírgula ou aspas, coloque a célula inteira entre aspas e dobre as aspas de dentro. Não inclua títulos, numeração, explicações ou comentários. Entregue somente o CSV.
```

Uma resposta correta fica assim:

<!-- expect
I like coffee | Eu gosto de café
Where is the station? | Onde fica a estação?
-->
```text import-valid kind=csv
Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário
Aula 1;Gostos;I like coffee;Eu gosto de café;en;pt;coffee = café
Aula 1;Na cidade;Where is the station?;Onde fica a estação?;en;pt;station = estação
```

## O que faz um bom flashcard

Passe estes critérios à IA (os prompts acima já passam) e confira você mesmo na prévia:

- **Traduções naturais e contextuais.** O verso precisa significar o mesmo que a frente no contexto, não um palpite de dicionário.
- **Gramática correta** nos dois lados.
- **Vocabulário do nível certo.** Não peça expressões C2 para quem está no A1.
- **Variedade.** Misture tipos de palavra, tempos verbais e situações. Uma frase completa ensina gramática; uma palavra isolada ensina vocabulário.
- **Sem repetições desnecessárias.** O importador pula repetições exatas, mas quase-repetições entram.
- **Sentido equivalente.** Se a tradução diz outra coisa, corrija ou remova a linha na prévia.
- **Formato estrito.** Uma linha por card, uma só ` / ` por linha.

Peça poucos cards de cada vez (de 20 a 50). Poucos cards bons ensinam mais do que centenas duvidosos, e são mais fáceis de conferir.
