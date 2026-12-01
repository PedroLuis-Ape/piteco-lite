/**
 * The Lite has one personal library and never shows institutions (spec 3.1).
 *
 * The shared repositories and screens still file folders and lists under an institution, so before the shell
 * renders, this gate makes sure that exactly one exists: "Minha biblioteca", with a fixed id so a backup restored on
 * another computer lands in the same place. It never renames, merges or deletes anything that already exists.
 */
import { useEffect, useState, type ReactNode } from "react";
import { openLocalDatabase } from "@/local/database";
import { createLocalInstitution, listLocalInstitutions } from "@/local/institutionRepository";
import { adoptLooseLists } from "../defaultFolder";
import { LITE_LIBRARY_ID, LITE_LIBRARY_NAME, LITE_OWNER_ID } from "../liteLibrary";

let ensured: Promise<void> | null = null;

export function ensureLiteLibrary(): Promise<void> {
  ensured ??= (async () => {
    // Marks this database as the Lite's: a restore accepts only files with this mark (src-tauri/src/lite_restore.rs).
    await (await openLocalDatabase()).execute("INSERT OR IGNORE INTO local_schema_meta(key, value) VALUES ('edition', 'lite')");
    const existing = await listLocalInstitutions(LITE_OWNER_ID);
    if (existing.length > 0) {
      await adoptLooseLists(LITE_OWNER_ID, existing[existing.length - 1].id).catch(() => 0);
      return;
    }
    await createLocalInstitution(LITE_OWNER_ID, {
      id: LITE_LIBRARY_ID,
      name: LITE_LIBRARY_NAME,
      study_kind: "language",
      lang_a: "en",
      lang_b: "pt-BR",
      tts_enabled: true,
    });
  })().catch((error) => {
    ensured = null;
    throw error;
  });
  return ensured;
}

export function LiteLibraryGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    ensureLiteLibrary()
      .then(() => !cancelled && setState("ready"))
      .catch((error) => {
        console.error("[lite] library bootstrap failed", error);
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "ready") return <>{children}</>;
  if (state === "error") {
    return (
      <div role="alert" className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-lg font-bold">Não deu para abrir a sua biblioteca.</p>
        <p className="text-sm text-muted-foreground">Feche o Piteco Lite e abra de novo. Os seus cards continuam guardados neste aparelho.</p>
        <button
          type="button"
          className="rounded-[10px] border border-border px-4 py-2 font-bold hover:bg-muted"
          onClick={() => window.location.reload()}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
  return <div className="min-h-screen" aria-busy="true" />;
}
