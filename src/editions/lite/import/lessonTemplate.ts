/** The teacher's model: one CSV with folders, lists, languages, cards and glossary (2 folders, 3 lists, 3 cards, 4 meanings). */
export const LESSON_TEMPLATE_FILE = "modelo-piteco-aula.csv";

export const LESSON_TEMPLATE_CSV = [
  "Pasta;Lista;Frente;Verso;Idioma frente;Idioma verso;Glossário",
  "Inglês A1;Saudações;Good morning;Bom dia;en;pt;good = bom | morning = manhã",
  "Inglês A1;Alimentos;An apple;Uma maçã;en;pt;apple = maçã",
  "Revisão;Semana 1;Good morning;Bom dia;en;pt;morning = manhã",
].join("\r\n");

/** With the mark that makes Excel open the file in UTF-8. */
export const lessonTemplateFileText = () => `\ufeff${LESSON_TEMPLATE_CSV}\r\n`;
