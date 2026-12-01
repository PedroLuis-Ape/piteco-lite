import { ArrowLeft, BookOpen, Layers, ListChecks, Pencil, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { StudyMaterial } from "@/local/itemRepository";
import { EXPLANATION_BOX, EXPLANATION_ICON, EXPLANATION_TITLE } from "./explanationTone";
import type { StickerTone } from "@/lib/stickerTone";

/**
 * A list with rules holds different materials, studied in different engines: reading the rules (Sequência para
 * memorizar), practising them with sentences (Estudo avançado) and the cards (the games). Every way into studying such a
 * list opens this choice first, every time.
 *
 * Choosing Cards puts `material=cards` in the address of the games hub, replacing this entry: coming back from a card
 * game (history back) lands on the hub without asking again, and a new visit asks again.
 */
export function cardsChosenFor(search: string): boolean {
  return new URLSearchParams(search).get("material") === "cards";
}

/** The address of the games hub with the Cards choice in it, keeping the other parameters. */
export function withCardsChosen(search: string): string {
  const params = new URLSearchParams(search);
  params.set("material", "cards");
  return `?${params.toString()}`;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

type Tone = "sky" | "primary" | "amber";

// The explanation (Aprender) wears the explanation's own colour, as in Estudo avançado, so it is not passed by.
const TONES: Record<Tone, { surface: string; card: string; icon: string; step: string }> = {
  sky: { surface: EXPLANATION_BOX, card: "hover:border-sky-600 hover:bg-sky-200 focus-visible:border-sky-600 dark:hover:bg-sky-400/25", icon: EXPLANATION_ICON, step: EXPLANATION_TITLE },
  primary: { surface: "border bg-card", card: "hover:border-primary/70 hover:bg-accent/40 focus-visible:border-primary", icon: "bg-primary/15 text-primary", step: "text-primary" },
  amber: { surface: "border bg-card", card: "hover:border-amber-500/70 hover:bg-accent/40 focus-visible:border-amber-500", icon: "bg-amber-500/15 text-amber-600 dark:text-amber-400", step: "text-amber-600 dark:text-amber-400" },
};

/** The sticker of each way to study in the personal edition (piteco-helice.css): read, practise, review. */
const STICKER: Record<Tone, StickerTone> = { sky: "sky", primary: "leaf", amber: "sun" };

function Option({ step, title, description, facts, icon: Icon, tone, disabled, onClick }: {
  step: string;
  title: string;
  description: string;
  facts: string;
  icon: LucideIcon;
  tone: Tone;
  disabled?: boolean;
  onClick: () => void;
}) {
  const colors = TONES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-study-option={title}
      data-sticker={STICKER[tone]}
      className={cn(
        // A phone shows each way as one row (icon, step, name, counts) so the three fit one screen; the description
        // and the tall card come back on a wide screen.
        "flex h-full items-center gap-3 rounded-2xl p-3 text-left outline-none transition-colors md:flex-col md:items-stretch md:gap-3 md:p-6",
        colors.surface,
        disabled ? "cursor-not-allowed opacity-50" : colors.card,
      )}
    >
      <span className="flex shrink-0 items-center justify-between gap-3 md:w-full">
        <span data-sticker-icon="true" className={cn("flex h-11 w-11 items-center justify-center rounded-xl md:h-12 md:w-12", colors.icon)}><Icon className="h-6 w-6" aria-hidden="true" /></span>
        <span className={cn("hidden text-xs font-semibold uppercase tracking-wide md:inline", colors.step)}>{step}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:gap-3">
        <span className={cn("text-[11px] font-semibold uppercase tracking-wide md:hidden", colors.step)}>{step}</span>
        <span className="text-balance text-lg font-semibold leading-tight md:text-xl">{title}</span>
        <span className="hidden flex-1 text-pretty text-base text-muted-foreground md:block">{description}</span>
        <span className="text-sm font-medium text-foreground/80">{facts}</span>
      </span>
    </button>
  );
}

export function StudyMaterialChooser({ listTitle, material, onCards, onRules, onSequence, onEdit, onBack }: {
  listTitle: string | null;
  material: StudyMaterial;
  onCards: () => void;
  onRules: () => void;
  onSequence: () => void;
  onEdit: () => void;
  onBack: () => void;
}) {
  return (
    <div className="ape-content-safe-bottom min-h-dvh bg-background" data-study-chooser="true">
      <div className="page-standard flex flex-col gap-4 px-3 py-3 sm:gap-6 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onBack} className="w-auto"><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />Voltar</Button>
          <Button variant="outline" size="sm" onClick={onEdit} className="w-auto gap-2"><Pencil className="h-4 w-4" aria-hidden="true" />Ver e editar a lista</Button>
        </div>

        <div>
          <h1 className="text-balance text-xl font-bold sm:text-2xl">{listTitle ?? "Estudar"}</h1>
          <p className="mt-1 text-pretty text-sm text-muted-foreground sm:text-base">Como você quer estudar agora? Para uma regra nova, siga a ordem: ler, praticar e revisar.</p>
        </div>

        <div className="grid gap-2.5 md:grid-cols-3 md:gap-4">
          <Option
            step="1 · Aprender"
            title="Sequência para memorizar"
            description="Cada regra com a explicação e exemplos destacados. Você lê, volta e repete, sem responder nada."
            facts={plural(material.rules, "regra", "regras")}
            icon={BookOpen}
            tone="sky"
            onClick={onSequence}
          />
          <Option
            step="2 · Praticar"
            title="Estudo avançado"
            description="Frases para completar a lacuna ou achar o erro. Cada rodada sorteia frases diferentes da mesma regra."
            facts={`${plural(material.rules, "regra", "regras")} · ${plural(material.sentences, "frase", "frases")}`}
            icon={ListChecks}
            tone="primary"
            onClick={onRules}
          />
          <Option
            step="3 · Revisar"
            title="Cards"
            description={material.cards > 0 ? "Revisão rápida nos jogos: virar, escrever, múltipla escolha e os outros." : "Esta lista ainda não tem cards."}
            facts={plural(material.cards, "card", "cards")}
            icon={Layers}
            tone="amber"
            disabled={material.cards === 0}
            onClick={onCards}
          />
        </div>
      </div>
    </div>
  );
}
