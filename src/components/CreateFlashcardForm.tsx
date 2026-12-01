import { EDITION_FEATURES } from "@/editions/features";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Plus, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { supportsImages } from "@/features/study/lib/studyTypeConfig";
import { CardImageField } from "@/components/CardImageField";
import { WordHintEditor } from "@/features/study/components/WordHintEditor";
import { isPersonalEdition } from "@/local/personalEdition";
import { forgetWordIndex } from "@/local/wordLookup";
import { WordExistsHint } from "@/features/words/WordExistsHint";
import { warmWordIndex } from "@/features/words/useWordCheck";
import type { WordHint } from "@/features/study/lib/wordHints";

interface CreateFlashcardFormProps {
  onAdd: (term: string, translation: string, hint?: string, imageUrlA?: string, imageUrlB?: string, wordHints?: WordHint[]) => void;
  labelA?: string;
  labelB?: string;
  studyType?: string;
}

export const CreateFlashcardForm = ({ 
  onAdd,
  labelA = "Lado A (Termo)",
  labelB = "Lado B (Tradução)",
  studyType = "language",
}: CreateFlashcardFormProps) => {
  const [term, setTerm] = useState("");
  const [translation, setTranslation] = useState("");
  const [hint, setHint] = useState("");
  const personal = isPersonalEdition();
  const [showHint, setShowHint] = useState(false);
  const [imageUrlA, setImageUrlA] = useState("");
  const [imageUrlB, setImageUrlB] = useState("");
  const [imageBusyA, setImageBusyA] = useState(false);
  const [imageBusyB, setImageBusyB] = useState(false);
  const [wordHints, setWordHints] = useState<WordHint[]>([]);

  const showImages = EDITION_FEATURES.media && supportsImages(studyType);
  const showWordHints = EDITION_FEATURES.glossary && studyType === "language";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (imageBusyA || imageBusyB) return;
    
    if (!term.trim() || !translation.trim()) {
      toast.error("Preencha ambos os campos!");
      return;
    }

    // Filter out empty word hints before saving
    const validHints = wordHints.filter(h => h.text.trim() && h.translation.trim());

    onAdd(
      term,
      translation,
      hint.trim() || undefined,
      imageUrlA.trim() || undefined,
      imageUrlB.trim() || undefined,
      validHints.length > 0 ? validHints : undefined,
    );
    forgetWordIndex();
    setTerm("");
    setTranslation("");
    setHint("");
    setImageUrlA("");
    setImageUrlB("");
    setWordHints([]);
    toast.success("Flashcard criado com sucesso!");
  };

  return (
    <Card className={personal ? "p-4" : "p-6 bg-gradient-to-br from-card to-muted/10 shadow-[var(--shadow-card)]"}>
      <form onSubmit={handleSubmit} onFocus={personal ? warmWordIndex : undefined} className={personal ? "space-y-3" : "space-y-4"}>
        {personal && <h2 className="text-[15px] font-extrabold">Novo flashcard</h2>}
        <div className={personal ? "grid gap-3 md:grid-cols-2" : "space-y-4"}>
        <div className="space-y-2">
          <Label htmlFor="term" className="text-foreground">
            {labelA}
          </Label>
          <Input
            id="term"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={`Digite o conteúdo para ${labelA}...`}
            className="bg-background"
          />
          {EDITION_FEATURES.glossary && personal && <WordExistsHint text={term} />}
        </div>
        
        <div className="space-y-2">
          <Label htmlFor="translation" className="text-foreground">
            {labelB}
          </Label>
          <Input
            id="translation"
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            placeholder={`Digite o conteúdo para ${labelB}...`}
            className="bg-background"
          />
          {EDITION_FEATURES.glossary && personal && <WordExistsHint text={translation} />}
        </div>
        </div>

        {(!personal || showHint || hint) && <div className="space-y-2">
          <Label htmlFor="hint" className="text-foreground flex items-center gap-2">
            Descrição / Dica 
            <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
          </Label>
          <Textarea
            id="hint"
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder="Adicione uma explicação, observação ou dica para este card..."
            className="bg-background resize-none"
            rows={2}
          />
        </div>}

        {showImages && (
          <div className="space-y-3 p-3 border rounded-lg bg-muted/20">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ImageIcon className="h-4 w-4" />
              Imagens (opcional)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <CardImageField id="image-url-a" label="Imagem Lado A" value={imageUrlA} onChange={setImageUrlA} onBusyChange={setImageBusyA} />
              <CardImageField id="image-url-b" label="Imagem Lado B" value={imageUrlB} onChange={setImageUrlB} onBusyChange={setImageBusyB} />
            </div>
          </div>
        )}

        {showWordHints && (
          <WordHintEditor
            value={wordHints}
            onChange={setWordHints}
            sourceText={term}
            sourceTextB={translation}
            labelA={labelA}
            labelB={labelB}
          />
        )}

        {personal ? (
          <div className="flex items-center justify-between gap-2">
            {!showHint && !hint ? (
              <Button type="button" variant="ghost" size="sm" className="w-auto text-muted-foreground" onClick={() => setShowHint(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Descrição
              </Button>
            ) : <span />}
            <Button type="submit" variant="outline" className="w-auto" disabled={imageBusyA || imageBusyB}>
              <Plus className="mr-1.5 h-4 w-4" />
              Adicionar
            </Button>
          </div>
        ) : (
          <Button type="submit" className="w-full" size="lg" disabled={imageBusyA || imageBusyB}>
            <Plus className="mr-2 h-5 w-5" />
            Adicionar Flashcard
          </Button>
        )}
      </form>
    </Card>
  );
};
