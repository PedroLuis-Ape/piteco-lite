import { useCallback, useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Link } from "react-router-dom";
import { CheckCircle2, Download, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getOfflineNeuralTtsStatus, installVoiceModel, voiceModelState } from "@/features/study/lib/offlineNeuralTts";

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;
const insideApp = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type Where = "loading" | "bundled" | "downloaded" | "missing";

/** Where the voice is read from: the app's own files, the one-time download in the data folder, or nowhere yet. */
async function voiceWhere(): Promise<{ where: Where; totalBytes: number; missingBytes: number }> {
  const [status, downloaded] = await Promise.all([getOfflineNeuralTtsStatus().catch(() => null), voiceModelState()]);
  const totalBytes = downloaded?.totalBytes ?? 401_000_000;
  const missingBytes = downloaded?.missingBytes ?? totalBytes;
  if (status?.available) {
    const downloadedBase = downloaded?.installed ? convertFileSrc(downloaded.path).replace(/\/$/, "") : null;
    return { where: downloadedBase && status.assetBaseUrl === downloadedBase ? "downloaded" : "bundled", totalBytes, missingBytes };
  }
  return { where: "missing", totalBytes, missingBytes };
}

/**
 * Configurações > Voz: where the voice is, and the one-time download when the app no longer carries it. The download
 * checks every file by its SHA-256 and keeps what already arrived, so pressing it again continues.
 */
export function VoiceDownloadCard() {
  const [state, setState] = useState<{ where: Where; totalBytes: number; missingBytes: number }>({ where: "loading", totalBytes: 0, missingBytes: 0 });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => { void voiceWhere().then(setState); }, []);
  useEffect(() => { if (insideApp()) refresh(); }, [refresh]);
  if (!insideApp()) return null;

  const download = async () => {
    setError(null);
    setProgress({ done: 0, total: state.totalBytes });
    try {
      await installVoiceModel((done, total) => setProgress({ done, total }));
      setProgress(null);
      refresh();
    } catch (failure) {
      setProgress(null);
      setError(typeof failure === "string" ? failure : failure instanceof Error ? failure.message : "Não deu para baixar a voz. Tente de novo.");
      refresh();
    }
  };

  return (
    <Card data-voice-download={state.where}>
      <CardHeader><CardTitle className="text-lg">Arquivos da voz</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {state.where === "loading" ? <p className="text-sm text-muted-foreground">Conferindo a voz…</p> : null}
        {state.where === "bundled" ? <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />A voz está instalada junto com o app.</p> : null}
        {state.where === "downloaded" ? <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />A voz está baixada e conferida neste aparelho. As atualizações do app não precisam baixá-la de novo.</p> : null}
        {state.where === "missing" ? (
          <>
            <p className="text-sm">A voz ainda não está neste aparelho. Baixe uma vez só ({megabytes(state.missingBytes || state.totalBytes)}, melhor no Wi-Fi). Depois ela funciona sem internet e as atualizações do app não a baixam de novo.</p>
            {progress ? (
              <div className="space-y-1" aria-label="Progresso do download da voz">
                <p className="text-sm">Baixando a voz: {megabytes(progress.done)} de {megabytes(progress.total)} ({progress.total ? Math.floor((progress.done / progress.total) * 100) : 0}%)</p>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
                  <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress.total ? Math.min(100, (progress.done / progress.total) * 100) : 0}%` }} />
                </div>
              </div>
            ) : (
              <Button onClick={() => void download()} className="gap-2"><Download className="h-4 w-4" aria-hidden="true" />Baixar a voz</Button>
            )}
          </>
        ) : null}
        {error ? <p className="flex items-start gap-2 text-sm text-destructive" role="alert"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}</p> : null}
        {progress ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />Pode continuar usando o app. Se fechar, toque em baixar de novo: ele continua do que já chegou.</p> : null}
      </CardContent>
    </Card>
  );
}

/** A small notice on every screen while the voice is missing, pointing to Configurações > Voz. Closable for the run. */
export function VoiceMissingNotice() {
  const [missing, setMissing] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!insideApp()) return;
    let active = true;
    void voiceWhere().then((state) => { if (active) setMissing(state.where === "missing"); });
    return () => { active = false; };
  }, []);
  if (!missing || closed) return null;
  return (
    <div className="mx-auto mt-2 flex max-w-2xl items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm" role="status" data-voice-missing-notice>
      <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1">A voz ainda não foi baixada neste aparelho.</span>
      <Link to="/settings/voice" className="shrink-0 font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setClosed(true)}>Baixar</Link>
      <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Fechar aviso" onClick={() => setClosed(true)}><X className="h-4 w-4" aria-hidden="true" /></button>
    </div>
  );
}
