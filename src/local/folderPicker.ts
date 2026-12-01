import { invoke } from "@tauri-apps/api/core";

/**
 * Choice of the backup folder through the native Windows folder dialog. The Rust command `pick_backup_folder`
 * (src-tauri/src/folder_picker.rs) shows the dialog and answers with the path only: it grants no asset or filesystem
 * scope, so the webview cannot read the folder. Cancelling is not an error, and every outcome other than "selected"
 * leaves the caller's previous choice untouched. The card that calls this runs only on the Windows personal edition.
 */
export type BackupFolderChoice =
  | { status: "selected"; folder: string }
  | { status: "cancelled" }
  | { status: "invalid" }
  | { status: "failed" };

export interface FolderPickerDependencies {
  /** Resolves with the chosen folder, or with null when the user cancels. */
  pickFolder(): Promise<unknown>;
}

export const productionFolderPicker: FolderPickerDependencies = {
  pickFolder: () => invoke<string | null>("pick_backup_folder"),
};

export async function chooseBackupFolder(
  dependencies: FolderPickerDependencies = productionFolderPicker,
): Promise<BackupFolderChoice> {
  let picked: unknown;
  try {
    picked = await dependencies.pickFolder();
  } catch {
    return { status: "failed" };
  }
  if (picked === null) return { status: "cancelled" };
  if (typeof picked === "string" && picked.trim() !== "") return { status: "selected", folder: picked };
  return { status: "invalid" };
}
