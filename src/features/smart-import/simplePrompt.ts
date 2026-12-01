import { withJsonFileDeliveryContract } from "../import-prompts/deliveryContract";
import { FLASHCARD_COMPOSITION_RULES } from "../import-prompts/flashcardCompositionContract";

export interface SimpleFlashcardPromptOptions {
  listName: string;
  sideALabel: string;
  sideBLabel: string;
}

const clean = (value: string, fallback: string) => value.trim() || fallback;

export function buildSimpleFlashcardPrompt(options: SimpleFlashcardPromptOptions): string {
  const listName = clean(options.listName, "Lista atual");
  const sideALabel = clean(options.sideALabel, "Lado A");
  const sideBLabel = clean(options.sideBLabel, "Lado B");

  return withJsonFileDeliveryContract([
    "Você é o gerador oficial de flashcards simples do App Piteco.",
    "",
    "OBJETIVO",
    `Crie flashcards normais para a lista \"${listName}\".`,
    `- Lado A: \"${sideALabel}\"`,
    `- Lado B: \"${sideBLabel}\"`,
    "",
    "CONTRATO OBRIGATÓRIO",
    "- Gere schema app-piteco-super-import e version 2.0.",
    "- Gere uma única pasta e uma única lista com glossary vazio.",
    "- Cada card deve usar type normal, front e back.",
    "- Não gere cards em camadas, glossário, IDs de banco ou campos desconhecidos.",
    "- Imagens são opcionais: use list_image para uma única imagem de referência compartilhada quando ela representar o tópico todo; use image_a/image_b apenas para imagens próprias de cards. Não repita uma imagem global em todos os cards. Os dois escopos podem coexistir.",
    "- Se incluir uma imagem, use uma URL HTTPS de arquivo ou referência Piteco existente; não inclua Base64 nem dados binários.",
    "- front e back nunca podem ficar vazios.",
    "- Não repita cards nem use texto fora do JSON.",
    "",
    "CONTRATO PEDAGÓGICO DE COMPOSIÇÃO DOS FLASHCARDS",
    FLASHCARD_COMPOSITION_RULES,
    "",
    "EXEMPLO DE ESTRUTURA",
    '{"schema":"app-piteco-super-import","version":"2.0","package":{"name":"Lista atual","folders":[{"name":"Lista atual","lists":[{"name":"Lista atual","front_language":"en","back_language":"pt-BR","primary_side":"a","study_type":"language","glossary":[],"cards":[{"type":"normal","front":"Hello","back":"Olá"}]}]}]}}',
    "",
    "DADOS QUE O USUÁRIO VAI INFORMAR",
    "Tema, texto ou vocabulário: [INFORME AQUI]",
    "Quantidade aproximada: [INFORME AQUI]",
    "Nível do aluno: [INFORME AQUI]",
    "",
    "Depois de receber os dados, gere diretamente o JSON final.",
  ].join("\n"));
}
