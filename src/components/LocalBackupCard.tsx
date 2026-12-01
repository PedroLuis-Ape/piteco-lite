import { useState } from "react";
import { isLiteEdition } from "@/editions/edition";
import { invoke } from "@tauri-apps/api/core";
import { appConfigDir } from "@tauri-apps/api/path";
import { Archive, CheckCircle2, FolderOpen, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { chooseBackupFolder } from "@/local/folderPicker";
import { isDesktopLocalRuntime } from "@/local/runtime";
import { createSqliteBackup, type SqliteBackupResult } from "@/local/sqliteBackup";
import { listStudyDocumentBackupAssociations } from "@/local/listDocumentRepository";

type DocumentBackupResult = { bundlePath: string; uniqueFiles: number; associations: number; totalBytes: number };
type BackupResult = Exclude<SqliteBackupResult, { ok: true }>
  | { ok: false; code: "documents-incomplete"; message: string; leftover: true; detail?: string }
  | (Extract<SqliteBackupResult, { ok: true }> & { documents: DocumentBackupResult });

/** Backup of the local database as one verified SQLite file. Windows personal edition only. */
export function LocalBackupCard() {
  const [folder, setFolder] = useState("");
  const [pickerMessage, setPickerMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BackupResult | null>(null);
  if (!isDesktopLocalRuntime()) return null;

  async function pickFolder() {
    setPickerMessage(null);
    const choice = await chooseBackupFolder();
    if (choice.status === "selected") {
      setFolder(choice.folder);
      setResult(null);
    } else if (choice.status === "failed") {
      setPickerMessage("Não foi possível abrir a janela de seleção de pasta. A escolha anterior não foi alterada.");
    } else if (choice.status === "invalid") {
      setPickerMessage("O Windows não devolveu uma pasta válida. A escolha anterior não foi alterada.");
    }
    // A cancelled dialog keeps the previous choice and shows nothing.
  }

  async function runBackup() {
    setBusy(true);
    setResult(null);
    try {
      // The data folder comes from the same path API the database uses, so a backup can never target it.
      const dataFolder = await appConfigDir().catch(() => null);
      const database = await createSqliteBackup({ folder, dataFolder });
      if (database.ok === false) { setResult(database); return; }
      try {
        const associations = await listStudyDocumentBackupAssociations();
        const documents = await invoke<DocumentBackupResult>("document_backup", { backupFile: database.path, associations });
        setResult({ ...database, documents });
      } catch {
        setResult({ ok: false, code: "documents-incomplete", leftover: true,
          message: "O SQLite foi verificado, mas os PDFs não foram incluídos. Este arquivo .db, sozinho, não é um backup completo. Baixe os PDFs que faltam e tente novamente." });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Archive className="h-5 w-5" />
          Fazer backup dos meus dados
        </CardTitle>
        <CardDescription>
          {isLiteEdition()
            ? "Cria uma cópia conferida de toda a biblioteca num arquivo .db, na pasta que você escolher. A biblioteca atual não é alterada."
            : "Cria um backup verificado do SQLite e dos PDFs anexados às listas. Os PDFs originais ficam em um pacote ao lado, deduplicados por hash. O banco atual não é alterado."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-medium">Pasta de destino</p>
          <p className="break-all text-sm">{folder === "" ? "Nenhuma pasta escolhida." : folder}</p>
          <Button variant="outline" onClick={() => void pickFolder()} disabled={busy}>
            <FolderOpen className="mr-2 h-4 w-4" />
            Escolher pasta
          </Button>
          {pickerMessage !== null && <p role="alert" className="text-sm text-destructive">{pickerMessage}</p>}
          <p className="text-sm text-muted-foreground">
            Imagens e áudios gerados não entram nesta cópia. PDFs precisam estar baixados no aparelho; o backup nunca sobrescreve um arquivo existente e nunca grava dentro
            da pasta de dados do Piteco.
          </p>
        </div>
        <Button onClick={() => void runBackup()} disabled={busy || folder === ""}>
          Fazer backup
        </Button>
        <div role="status" aria-live="polite" className="space-y-3">
          {busy && <p className="text-sm text-muted-foreground">Criando e verificando o backup...</p>}
          {result !== null && result.ok === true && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Backup criado e verificado</AlertTitle>
              <AlertDescription>
                {`${result.path}. ${result.counts.flashcards} cartões, ${result.counts.lists} listas, ${result.counts.folders} pastas e ${result.counts.study_sessions} sessões. ${result.documents.uniqueFiles} PDFs originais (${result.documents.associations} associações) em ${result.documents.bundlePath}. Versão do esquema ${result.schemaVersion}.`}
              </AlertDescription>
            </Alert>
          )}
          {result !== null && result.ok === false && (
            <Alert>
              <TriangleAlert className="h-4 w-4" />
              <AlertTitle>Backup não concluído</AlertTitle>
              <AlertDescription>{result.message}</AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
