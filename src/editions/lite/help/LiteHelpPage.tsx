/**
 * Ajustes › Ajuda e manual. A short manual that works offline (everything here is plain text in the app), plus two
 * ways to reach the full public documentation: copy its link, or open it in the system browser.
 * The only network use is the student's own tap on "Abrir documentação completa no GitHub".
 */
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { BookOpen, Copy, ExternalLink, Link2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The link people share and paste (the repository's front page, which shows the README). */
export const LITE_MANUAL_LINK = "https://github.com/PedroLuis-Ape/piteco-lite#readme";
/** What the button opens: the Portuguese README. It sits under the one address the opener capability allows. */
export const LITE_MANUAL_OPEN_URL = "https://github.com/PedroLuis-Ape/piteco-lite/blob/main/README.pt-BR.md";

/** The canonical import example (front / back, a slash with a space on both sides). */
export const LITE_HELP_EXAMPLE = ["Good morning / Bom dia", "Apple / Maçã", "I used to live here / Eu costumava morar aqui"].join("\n");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-[14px] border border-border bg-card p-4">
      <h2 className="text-sm font-bold">{title}</h2>
      <div className="space-y-2 text-sm">{children}</div>
    </section>
  );
}

export default function LiteHelpPage() {
  const navigate = useNavigate();
  const [shownText, setShownText] = useState<{ label: string; value: string } | null>(null);

  const copy = async (value: string, done: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setShownText(null);
      toast.success(done);
    } catch {
      setShownText({ label, value });
    }
  };

  const openDocs = async () => {
    try {
      await invoke("plugin:opener|open_url", { url: LITE_MANUAL_OPEN_URL });
    } catch (error) {
      console.warn("[lite-help] could not open the browser", error);
      setShownText({ label: "Abra este endereço no navegador", value: LITE_MANUAL_OPEN_URL });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <ApeAppBar title="Ajuda e manual" showBack backPath="/settings" />
      <div className="mx-auto max-w-2xl space-y-3 p-4 pb-32">
        <Section title="Como usar o Piteco Lite">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Na <strong>Biblioteca</strong>, crie uma pasta e, dentro dela, uma lista. Escolha o idioma da frente e o do verso.</li>
            <li>Coloque cards na lista: à mão, ou pelo <strong>Importar</strong> (cole várias linhas de uma vez).</li>
            <li>Abra a lista e toque em <strong>Estudar</strong>. Escolha um jogo: Virar Cartas, Escrever, Múltipla Escolha, Desembaralhar ou Prática Mista.</li>
            <li>Durante o estudo, use o alto-falante para ouvir, a estrela para favoritar e <strong>Anotar</strong> para guardar uma observação.</li>
          </ol>
          <p className="text-muted-foreground">Tudo fica só neste aparelho. Sem conta, sem internet para estudar.</p>
        </Section>

        <Section title="Como criar flashcards">
          <p>
            Abra a lista, escreva a frente e o verso nos campos e toque em <strong>Adicionar</strong>. A descrição é opcional e serve para
            uma dica. Na estrela de cada card você marca os favoritos; na tela de jogos, a chave <strong>Estudar apenas favoritos</strong> treina só eles.
          </p>
          <p className="text-muted-foreground">Cards, listas e pastas apagados vão para a Lixeira, de onde podem ser restaurados.</p>
          <Button variant="outline" className="min-h-[44px]" onClick={() => navigate("/trash")}>
            Abrir a Lixeira
          </Button>
        </Section>

        <Section title="Como importar listas">
          <p>
            Em <strong>Importar</strong>, escolha a lista, confira os idiomas, cole uma linha por card e confirme a prévia. Escreva a frente,
            uma barra com espaço dos dois lados e o verso:
          </p>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/50 p-3 text-sm" aria-label="Exemplo de importação">
            {LITE_HELP_EXAMPLE}
          </pre>
          <p className="text-muted-foreground">
            Uma barra sem espaços (como em he/she) é parte do texto. Uma linha com duas barras com espaços é recusada, para não adivinhar.
          </p>
          <Button variant="outline" className="min-h-[44px]" onClick={() => void copy(LITE_HELP_EXAMPLE, "Modelo copiado.", "Selecione o modelo e copie")}>
            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
            Copiar modelo
          </Button>
        </Section>

        <Section title="Copiar prompt para IA">
          <p>
            O Piteco monta o pedido; quem cria os cards é a IA que você escolher, fora do aplicativo. Copie o prompt, cole na IA, copie as
            linhas que ela devolver e cole no Importar. A IA pode errar: confira a prévia.
          </p>
          <Button className="min-h-[44px]" onClick={() => navigate("/import?ia=1")}>
            <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
            Abrir o gerador de prompt
          </Button>
        </Section>

        <Section title="Manual completo">
          <p>O manual completo, com todos os formatos de importação, fica na página pública do projeto. Abrir essa página usa a internet; o resto desta tela não.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="min-h-[44px]" onClick={() => void copy(LITE_MANUAL_LINK, "Link do manual copiado.", "Copie este endereço")}>
              <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Copiar link do manual oficial
            </Button>
            <Button className="min-h-[44px]" onClick={() => void openDocs()}>
              <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
              Abrir documentação completa no GitHub
            </Button>
          </div>
          {shownText && (
            <div className="space-y-1" role="status">
              <label htmlFor="lite-help-url" className="text-xs text-muted-foreground">{shownText.label}</label>
              <Input
                id="lite-help-url" readOnly value={shownText.value} className="min-h-11 break-all font-mono text-xs"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          )}
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-all">Endereço do manual: {LITE_MANUAL_LINK}</span>
          </p>
        </Section>
      </div>
    </div>
  );
}
