export const CONTEXTUAL_GLOSSARY_RULES = `GLOSSÁRIO HÍBRIDO — PRESERVAÇÃO SEMÂNTICA
Leia a frase completa, o outro lado do card, idiomas, context_tag e exemplos antes de escolher um sentido.
Separe significado base/global, significado contextual por ocorrência e expressão. Nenhuma camada substitui outra.
NÃO TRADUZA PALAVRAS ISOLADAMENTE QUANDO EXISTIR CONTEXTO.
Procure phrasal verbs, idioms, chunks e collocations úteis; não transforme qualquer bigrama em expressão.
workout (treino) não é work out. worked out pode ser deu certo ou malhou conforme front + back.
Registre sentidos específicos somente em word_hints do card; nunca os promova a entradas globais.
Quando o formato de saída aceitar word_hints: use scope contextual, kind word/expression e expression para a forma canônica.
text deve preservar a forma encontrada. Índices são UTF-16, início inclusivo/fim exclusivo, sobre o texto original intacto.
Para turn the light off, use segments com text/startIndex/endIndex para Turn e off, sem incluir the light.
Mantenha palavras individuais úteis e suas notas; não invente traduções literais para partículas.
Não repita traduções idênticas sem necessidade; não misture sentidos de cards diferentes.
Se o formato aceitar somente entradas globais, NÃO inclua campos contextuais nem generalize um sentido exclusivo de um card: solicite o fluxo de cards/Smart Import.
Não altere frases, referências, lados, posições ou evidências para acomodar a tradução.
Cobertura lexical não comprova cobertura de expressões nem qualidade semântica.

CONTRATO MULTILÍNGUE — AGNÓSTICO DE IDIOMA
Estas regras funcionam para qualquer combinação de idiomas suportada. Nunca assuma que o idioma de origem é inglês, que o idioma de destino é português, que o lado A é inglês ou que o lado B é português.
Use exclusivamente os idiomas declarados no contexto atual, pelos campos source_language / target_language ou front_language / back_language. A equivalência entre os lados é independente do idioma.

SOURCE: frase no idioma de origem.
TARGET: equivalente natural no idioma de destino.

TARGET deve preservar, com fidelidade suficiente, significado, relações semânticas importantes, vocabulário-alvo, tempo e aspecto relevantes, polaridade, modalidade, participantes, relações entre ideias e unidades lexicais importantes.
Naturalidade NÃO autoriza paráfrase livre. Não transforme uma frase em outra apenas semanticamente parecida. O objetivo é que, quando pedagogicamente apropriado, o aluno consiga observar qualquer um dos lados e reconstruir razoavelmente o outro sem depender de informação que só existe em um dos idiomas.
Isso vale igualmente para EN ↔ PT, EN ↔ DE, DE ↔ ZH, JA ↔ EN, ES ↔ FR, PT ↔ IT ou qualquer outro par suportado. Os exemplos de pares são somente exemplos de comportamento e nunca definem idiomas padrão do sistema.`;
