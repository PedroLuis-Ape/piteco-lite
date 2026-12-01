import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { languageNameInPortuguese } from "@/features/study/lib/cardOrientation";

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Asked once per language pair, the first time a list is rewritten. It can be changed later in the settings. */
export function RewriteLanguageQuestion({ langA, langB, labelA, labelB, onChoose }: { langA: string; langB: string; labelA: string; labelB: string; onChoose: (language: string) => void }) {
  const options = [
    { code: langA, label: capitalized(languageNameInPortuguese(langA) ?? labelA) },
    { code: langB, label: capitalized(languageNameInPortuguese(langB) ?? labelB) },
  ];
  return (
    <Card className="mx-auto w-full max-w-xl space-y-4 p-6 text-center" data-rewrite-language-question="true">
      <h2 className="text-lg font-semibold">Em qual língua você quer reescrever?</h2>
      <p className="text-sm text-muted-foreground">Os cards ficam sempre nessa língua. Você pode trocar depois nas configurações.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <Button key={option.code} type="button" variant="outline" className="min-h-11" onClick={() => onChoose(option.code)}>
            {option.label}
          </Button>
        ))}
      </div>
    </Card>
  );
}
