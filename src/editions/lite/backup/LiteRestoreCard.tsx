/**
 * Restore a Piteco Lite backup (Rust side: src-tauri/src/lite_restore.rs).
 *
 * 1. "Escolher cópia…" opens the system dialog; the file is copied aside and checked (never the live library).
 * 2. The student sees what the copy holds and must confirm: the current library is replaced, but it is kept in
 *    the app folder (backups/antes-de-restaurar-…), never deleted.
 * 3. The app restarts and opens the restored library.
 */
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { History, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

interface RestoreSummary {
  folders: number;
  lists: number;
  cards: number;
  schema: number;
  bytes: number;
}

export function LiteRestoreCard() {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [understood, setUnderstood] = useState(false);

  const pick = async () => {
    setBusy(true);
    setError(null);
    setSummary(null);
    setUnderstood(false);
    try {
      const staged = await invoke<RestoreSummary | null>("lite_restore_pick_and_stage");
      setSummary(staged);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setSummary(null);
    setUnderstood(false);
    await invoke("lite_restore_discard").catch(() => undefined);
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await invoke("lite_restore_commit");
    } catch (reason) {
      setError(String(reason));
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <History className="h-5 w-5 text-primary" aria-hidden="true" />
          Restaurar uma cópia
        </CardTitle>
        <CardDescription>
          Volta a biblioteca para o que estava numa cópia de segurança do Piteco Lite. A biblioteca atual não é apagada: fica guardada
          na pasta do app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!summary && (
          <Button variant="outline" className="min-h-[44px]" onClick={() => void pick()} disabled={busy}>
            {busy ? "Conferindo a cópia…" : "Escolher cópia…"}
          </Button>
        )}
        {error && (
          <Alert variant="destructive">
            <TriangleAlert className="h-4 w-4" />
            <AlertTitle>Nada foi alterado</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {summary && (
          <div className="space-y-3 rounded-[12px] border border-border p-3" role="status">
            <p className="text-sm font-semibold">A cópia está em ordem e tem:</p>
            <ul className="grid grid-cols-3 gap-2 text-center">
              <li className="rounded-lg bg-muted/50 p-2"><span className="block text-xl font-bold tabular-nums">{summary.folders}</span><span className="text-xs">pastas</span></li>
              <li className="rounded-lg bg-muted/50 p-2"><span className="block text-xl font-bold tabular-nums">{summary.lists}</span><span className="text-xs">listas</span></li>
              <li className="rounded-lg bg-muted/50 p-2"><span className="block text-xl font-bold tabular-nums">{summary.cards}</span><span className="text-xs">cards</span></li>
            </ul>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={understood} onCheckedChange={(value) => setUnderstood(value === true)} className="mt-0.5" />
              <span>Entendi: a biblioteca atual vai ser trocada por esta cópia (a atual fica guardada) e o app vai reiniciar.</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-[44px]" disabled={!understood || busy} onClick={() => void confirm()}>
                Restaurar e reiniciar
              </Button>
              <Button variant="ghost" className="min-h-[44px]" disabled={busy} onClick={() => void cancel()}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
