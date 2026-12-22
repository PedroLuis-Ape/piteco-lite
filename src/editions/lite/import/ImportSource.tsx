/** The first thing on the import screen: choose a file or paste the text. */
import { useRef, useState, type RefObject } from "react";
import { ChevronDown, Copy, Download, FileText, FileUp, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { downloadExportFile } from "@/features/export/folderExport";
import { LESSON_TEMPLATE_CSV, LESSON_TEMPLATE_FILE, lessonTemplateFileText } from "./lessonTemplate";

/** Android pickers go by type and some file managers give a CSV the type of a spreadsheet. */
const ACCEPT = [
  ".csv", ".tsv", ".txt", ".json", "text/plain", "text/csv", "text/comma-separated-values", "text/tab-separated-values",
  "application/csv", "application/json", "application/vnd.ms-excel",
].join(",");

const canDownload = () => !/Android/i.test(navigator.userAgent);

export interface ImportSourceProps {
  text: string;
  fileName: string | null;
  disabled: boolean;
  error: string | null;
  /** Lines that show how to write, in the current languages. */
  example: string[];
  howTo: string;
  textRef: RefObject<HTMLTextAreaElement>;
  onText: (text: string) => void;
  onFile: (file: File) => void;
  onClear: () => void;
  onOpenAi: () => void;
}

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Não consegui copiar. Selecione o texto e copie com Ctrl+C.");
  }
}

export function ImportSource({ text, fileName, disabled, error, example, howTo, textRef, onText, onFile, onClear, onOpenAi }: ImportSourceProps) {
  const picker = useRef<HTMLInputElement>(null);
  const [showFileText, setShowFileText] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const showText = !fileName || showFileText;

  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">Escolha um arquivo ou cole o texto</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2" data-tour="import-file">
          <Button type="button" className="min-h-11 w-full sm:w-auto" variant={fileName ? "outline" : "default"} disabled={disabled} onClick={() => picker.current?.click()} aria-describedby="import-file-kinds">
            <FileUp className="mr-2 h-4 w-4" aria-hidden="true" />
            {fileName ? "Trocar arquivo" : "Escolher arquivo"}
          </Button>
          <p id="import-file-kinds" className="text-sm text-muted-foreground">CSV, TSV, TXT ou JSON do Piteco, até 20 MB.</p>
          <input
            ref={picker} type="file" className="hidden" tabIndex={-1} aria-hidden="true" accept={ACCEPT}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so that choosing the same file again, after correcting it, is a change too.
              event.target.value = "";
              if (file) onFile(file);
            }}
          />
        </div>

        {error && <p role="alert" className="break-words text-sm font-medium text-destructive">{error}</p>}

        {fileName && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2 pl-3">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-all text-sm font-medium">{fileName}</span>
            <Button type="button" variant="ghost" className="min-h-11 w-auto" aria-expanded={showFileText} disabled={disabled} onClick={() => setShowFileText((v) => !v)}>
              {showFileText ? "Esconder o texto" : "Ver o texto"}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 w-11 px-0" disabled={disabled} onClick={onClear} aria-label={`Tirar o arquivo ${fileName}`}>
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {showText && (
          <div className="space-y-1.5" data-tour="import-text">
            <Label htmlFor="lite-import-text">{fileName ? "Texto do arquivo" : "Ou cole aqui"}</Label>
            <Textarea
              id="lite-import-text" ref={textRef} rows={6} value={text} disabled={disabled}
              className="min-w-0 font-mono text-base sm:text-sm"
              placeholder={example.join("\n")}
              onChange={(event) => onText(event.target.value)}
            />
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onOpenAi} data-tour="import-ai">
            <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
            Criar com IA
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" aria-expanded={showHelp} aria-controls="import-help" onClick={() => setShowHelp((v) => !v)} data-tour="import-howto">
            <ChevronDown className={`mr-2 h-4 w-4 transition-transform motion-reduce:transition-none ${showHelp ? "rotate-180" : ""}`} aria-hidden="true" />
            Como escrever e modelos
          </Button>
        </div>

        <div id="import-help" hidden={!showHelp} className="space-y-5 rounded-lg border p-3 text-sm">
          <section className="space-y-2" aria-labelledby="import-help-simple">
            <h3 id="import-help-simple" className="font-semibold">Uma lista simples</h3>
            <p className="break-words">{howTo}</p>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/50 p-3" aria-label="Exemplo de lista simples">{example.join("\n")}</pre>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void copyText(example.join("\n"), "Exemplo copiado.")}>
              <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
              Copiar exemplo
            </Button>
          </section>
          <section className="space-y-2" aria-labelledby="import-help-lesson">
            <h3 id="import-help-lesson" className="font-semibold">Uma aula inteira, com pastas, listas e glossário</h3>
            <p className="break-words">
              Um arquivo CSV com uma linha por card. Só Frente e Verso são obrigatórias. No Glossário, escreva <code>palavra = tradução</code> e separe vários pares com <code>|</code>.
              No Excel, salve como “CSV UTF-8” para não perder os acentos.
            </p>
            <pre className="overflow-x-auto whitespace-pre rounded-md border bg-muted/50 p-3 text-xs" tabIndex={0} aria-label="Modelo de aula em CSV">{LESSON_TEMPLATE_CSV}</pre>
            <div className="flex flex-wrap gap-2">
              {canDownload() && (
                <Button
                  type="button" variant="outline" className="min-h-11"
                  onClick={() => {
                    downloadExportFile(lessonTemplateFileText(), LESSON_TEMPLATE_FILE, "text/csv");
                    toast.success(`Modelo salvo na pasta de downloads: ${LESSON_TEMPLATE_FILE}`);
                  }}
                >
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  Baixar modelo do professor
                </Button>
              )}
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void copyText(LESSON_TEMPLATE_CSV, "Modelo copiado.")}>
                <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                Copiar modelo
              </Button>
            </div>
          </section>
        </div>
      </CardContent>
    </Card>
  );
}
