/** What only the student can answer before anything is written: homonyms and languages. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CREATE_NEW, type DestinationGroup, type GroupQuestion, type LanguageChoice, type PlanChoices } from "./importPlan";
import { LanguagePicker } from "./LanguagePicker";
import { languagePlainName } from "./languageOptions";

export interface ImportQuestionsProps {
  groups: readonly DestinationGroup[];
  disabled: boolean;
  onChoose: (change: (choices: PlanChoices) => PlanChoices) => void;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const quoted = (names: string[]) => names.map((name) => `“${name}”`).join(", ");
const pair = (langA: string | null, langB: string | null) => `frente em ${languagePlainName(langA)} e verso em ${languagePlainName(langB)}`;

/** One question per folder: several lists of the file may be in it. */
export function openQuestions(groups: readonly DestinationGroup[]): Array<{ id: string; group: DestinationGroup; question: GroupQuestion }> {
  const seen = new Set<string>();
  const result: Array<{ id: string; group: DestinationGroup; question: GroupQuestion }> = [];
  for (const group of groups) {
    for (const question of group.questions) {
      const id = question.kind === "folder" ? `folder:${question.folderKey}` : `${question.kind}:${group.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push({ id, group, question });
    }
  }
  return result;
}

function Answer({ children, ...props }: { children: React.ReactNode; onClick: () => void; disabled: boolean }) {
  return (
    <Button type="button" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" {...props}>
      {children}
    </Button>
  );
}

function MixedLanguages({ id, group, question, disabled, onAnswer }: {
  id: string;
  group: DestinationGroup;
  question: Extract<GroupQuestion, { kind: "mixed-languages" }>;
  disabled: boolean;
  onAnswer: (choice: LanguageChoice) => void;
}) {
  const [langA, setLangA] = useState(group.langA);
  const [langB, setLangB] = useState(group.langB);
  return (
    <div className="space-y-3">
      <p className="text-sm">
        O arquivo traz mais de um idioma, ou um idioma que não conheço, na mesma lista
        {question.front.length > 0 && <>. Na frente: {quoted(question.front)}</>}
        {question.back.length > 0 && <>. No verso: {quoted(question.back)}</>}.
        {group.listId ? " Se você escolher idiomas diferentes dos da lista, ela passa a usar os novos." : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-a`}>Idioma da frente</Label>
          <LanguagePicker id={`${id}-a`} value={langA} onChange={setLangA} disabled={disabled} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-b`}>Idioma do verso</Label>
          <LanguagePicker id={`${id}-b`} value={langB} onChange={setLangB} disabled={disabled} />
        </div>
      </div>
      <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={() => onAnswer({ kind: "set", langA, langB })}>
        Usar estes idiomas na lista
      </Button>
    </div>
  );
}

export function ImportQuestions({ groups, disabled, onChoose }: ImportQuestionsProps) {
  const questions = openQuestions(groups);
  if (questions.length === 0) return null;
  const answerLanguages = (key: string, choice: LanguageChoice) => onChoose((c) => ({ ...c, langs: { ...c.langs, [key]: choice } }));
  const answerList = (key: string, id: string) => onChoose((c) => ({ ...c, lists: { ...c.lists, [key]: id } }));
  const answerFolder = (key: string, id: string) => onChoose((c) => ({ ...c, folders: { ...c.folders, [key]: id } }));

  return (
    <section className="space-y-3" aria-labelledby="import-questions-title">
      <h3 id="import-questions-title" className="text-base font-semibold">Preciso da sua escolha</h3>
      <ul className="space-y-3">
        {questions.map(({ id, group, question }, index) => {
          const titleId = `import-question-${index}`;
          return (
            <li key={id} className="space-y-3 rounded-lg border border-primary/60 p-3" role="group" aria-labelledby={titleId}>
              <p id={titleId} className="break-words font-medium">
                {question.kind === "folder" ? `Pasta “${question.title}”` : `${group.folderTitle} › ${group.listTitle}`}
              </p>
              {question.kind === "folder" && (
                <>
                  <p className="text-sm">Você tem {question.options.length} pastas com este nome. Em qual delas entram as listas do arquivo?</p>
                  <div className="space-y-2">
                    {question.options.map((option, position) => (
                      <Answer key={option.id} disabled={disabled} onClick={() => answerFolder(question.folderKey, option.id)}>
                        {option.parentTitle ? `${option.parentTitle} › ` : ""}{option.title} ({position + 1}ª, {count(option.listCount, "lista", "listas")})
                      </Answer>
                    ))}
                    <Answer disabled={disabled} onClick={() => answerFolder(question.folderKey, CREATE_NEW)}>Criar outra pasta com este nome</Answer>
                  </div>
                </>
              )}
              {question.kind === "list" && (
                <>
                  <p className="text-sm">
                    {question.options.length === 1 ? "Já existe uma lista com este nome nesta pasta." : `Há ${question.options.length} listas com este nome nesta pasta.`} Onde entram os cards?
                  </p>
                  <div className="space-y-2">
                    {question.options.map((option, position) => (
                      <Answer key={option.id} disabled={disabled} onClick={() => answerList(group.key, option.id)}>
                        Na lista que já existe{question.options.length > 1 ? `, a ${position + 1}ª` : ""} ({count(option.cardCount, "card", "cards")})
                      </Answer>
                    ))}
                    <Answer disabled={disabled} onClick={() => answerList(group.key, CREATE_NEW)}>Em outra lista nova com o mesmo nome</Answer>
                  </div>
                </>
              )}
              {question.kind === "mixed-languages" && (
                <MixedLanguages id={titleId} group={group} question={question} disabled={disabled} onAnswer={(choice) => answerLanguages(group.key, choice)} />
              )}
              {question.kind === "other-languages" && (
                <>
                  <p className="text-sm">
                    A sua lista está com {pair(question.list.langA, question.list.langB)}. O arquivo diz {pair(question.langA, question.langB)}. A voz dos cards segue os idiomas da lista.
                  </p>
                  <div className="space-y-2">
                    {question.canSwap && (
                      <Answer disabled={disabled} onClick={() => answerLanguages(group.key, { kind: "swap" })}>Trocar os lados do arquivo para combinar com a lista</Answer>
                    )}
                    <Answer disabled={disabled} onClick={() => answerLanguages(group.key, { kind: "keep" })}>Importar como está e manter os idiomas da lista</Answer>
                    <Answer disabled={disabled} onClick={() => answerLanguages(group.key, { kind: "change" })}>Mudar a lista para {pair(question.langA, question.langB)}</Answer>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
